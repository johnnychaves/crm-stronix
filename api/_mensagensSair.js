// O "Não quero mais receber" do e-mail das mensagens automáticas de
// relacionamento (parte 2). O link é /sair/<academia>/<token>; o token leva o
// id do aluno e uma assinatura HMAC, então ninguém tira outra pessoa da lista
// trocando o id. A página pública (src/views/public/SairScreen.jsx) pergunta
// antes de gravar, para o leitor de links do e-mail não descadastrar sozinho.
//
// Duas ações POST na api/tenant-resolve.js, a única função pública:
//   { action: 'mensagens-sair-info', slug, token } → o nome da academia
//   { action: 'mensagens-sair', slug, token } → grava a saída do e-mail
// Link quebrado ou de outra academia: { found: false }. O id do aluno nunca
// vai ao log nem ao Sentry.
import crypto from 'node:crypto';
import { adminDb } from './_firebaseAdmin.js';
import { dataCollection } from './_auth.js';
import { checkRateLimit, clientIp } from './_rateLimit.js';
import { captureError } from './_sentry.js';
import { isJsonBody } from './_passwordResetRoute.js';
import { TENANT_SLUG_READ_RE, idDaAcademia, isReservedTenantSlug } from '../src/lib/tenantSlug.js';
import { hasModule, MODULES } from '../src/lib/modules.js';

const ACOES = new Set(['mensagens-sair-info', 'mensagens-sair']);
export const isMensagensSairAction = (a) => ACOES.has(a);

const SAIDAS = 'stronix_mensagens_saidas';
const LEADS = 'stronix_leads';
const NAO = Object.freeze({ found: false });
const LEAD_RE = /^[A-Za-z0-9_-]{1,128}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{2,200}\.[A-Za-z0-9_-]{43}$/;

function chave(segredo = process.env.FIREBASE_ADMIN_PRIVATE_KEY) {
  if (typeof segredo !== 'string' || !segredo) throw new Error('mensagens-sair: falta o segredo');
  return crypto.createHmac('sha256', segredo).update('stronilead:mensagens-sair').digest();
}
const b64 = (buf) => Buffer.from(buf).toString('base64url');
const assinatura = (k, tenantId, leadId) => b64(crypto.createHmac('sha256', k).update(`${tenantId}:${leadId}`).digest());

// O token do link: o id do aluno em base64url, um ponto e a assinatura.
export function assinarSaida(tenantId, leadId, segredo) {
  return `${b64(leadId)}.${assinatura(chave(segredo), tenantId, leadId)}`;
}

// O id do aluno, ou null quando o token não confere com a academia.
export function lerSaida(tenantId, token, segredo) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
  const [corpo, veio] = token.split('.');
  const leadId = Buffer.from(corpo, 'base64url').toString('utf8');
  if (!LEAD_RE.test(leadId) || b64(leadId) !== corpo) return null;
  const esperado = Buffer.from(assinatura(chave(segredo), tenantId, leadId));
  const recebido = Buffer.from(veio);
  return esperado.length === recebido.length && crypto.timingSafeEqual(esperado, recebido) ? leadId : null;
}

export const SAIR_LIMITE = Object.freeze({ limit: 60, windowMs: 10 * 60 * 1000 });

export async function handleMensagensSair(req, res, deps = {}) {
  const ler = deps.lerAcademia ?? (async (id) => {
    const s = await adminDb.collection('tenants').doc(id).get();
    return s.exists ? s.data() : null;
  });
  try {
    if (!isJsonBody(req)) return res.status(415).json(NAO);
    const limite = await (deps.checkRateLimit ?? checkRateLimit)(`mensagens-sair:${clientIp(req)}`, SAIR_LIMITE);
    if (!limite.ok) return res.status(429).json({ error: 'limite', message: 'Muitos pedidos. Tente de novo daqui a pouco.' });
    const slug = idDaAcademia(String(req.body?.slug || '').trim().toLowerCase());
    if (!TENANT_SLUG_READ_RE.test(slug) || isReservedTenantSlug(slug)) return res.status(404).json(NAO);
    const leadId = lerSaida(slug, req.body?.token);
    if (!leadId) return res.status(404).json(NAO);
    const tenant = await ler(slug);
    if (!tenant || !hasModule(tenant, MODULES.FALTOSOS)) return res.status(404).json(NAO);
    const academia = tenant.displayName || slug;
    if (req.body.action === 'mensagens-sair-info') {
      // A marca pública da academia, como no contrato e no cartão.
      const s = tenant.settings || {};
      return res.status(200).json({ found: true, academia, logoUrl: s.logoUrl || null, logoEscuroUrl: s.logoFundoEscuroUrl || null, cor: s.accentColor || null });
    }

    const gravar = deps.gravar ?? (async () => {
      const lead = await dataCollection(slug, LEADS).doc(leadId).get();
      if (!lead.exists) return false;
      await dataCollection(slug, SAIDAS).doc(leadId).set({
        tenantId: slug, leadId, nome: String(lead.data().name || '').slice(0, 120), email: new Date().toISOString(), emailOrigem: 'link', atualizadoEm: new Date(),
      }, { merge: true });
      return true;
    });
    if (!(await gravar(slug, leadId))) return res.status(404).json(NAO);
    return res.status(200).json({ found: true, academia, saiu: true });
  } catch (err) {
    const limpo = new Error(`mensagens-sair falhou (${err?.code ?? 'sem código'})`);
    console.error(limpo.message);
    await captureError(limpo, req);
    return res.status(500).json({ error: 'erro', message: 'Não deu agora. Tente de novo daqui a pouco.' });
  }
}
