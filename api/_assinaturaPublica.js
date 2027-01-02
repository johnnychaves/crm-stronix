// A página pública de assinatura do contrato (/assinar/<academia>/<id>; etapa
// 2 dos modelos de contrato, proposta aprovada pelo Johnny em 14/12/2026). Três
// ações POST na api/tenant-resolve.js, a única função pública, para não gastar
// função da Vercel (continuam 11 de 12):
//   { action: 'assinatura-info', slug, id } → a academia e a situação, sem o texto
//   { action: 'assinatura-abrir', slug, id, cpf, nascimento } → o texto, depois de
//     conferir o CPF de quem assina e a data de nascimento do aluno
//   { action: 'assinatura-assinar', slug, id, cpf, nascimento, desenho, concordo }
//
// Link quebrado, academia fora, documento de outra academia ou substituído: a
// mesma resposta, { found: false }. CPF e data errados: uma frase só, e a
// resposta demora no mínimo 1,2 s, para o tempo não dizer nada. O CPF, a data
// e o id nunca vão ao log nem ao Sentry.
//
// O que fica guardado na assinatura: nome e CPF (só o final) de quem assinou,
// o papel (aluno ou responsável), a hora do servidor, o IP, o aparelho, o
// desenho e o código de verificação do texto que ele leu.
import { admin, adminDb } from './_firebaseAdmin.js';
import { dataCollection } from './_auth.js';
import { checkRateLimit, clientIp } from './_rateLimit.js';
import { captureError } from './_sentry.js';
import { isJsonBody } from './_passwordResetRoute.js';
import { TENANT_SLUG_READ_RE, idDaAcademia, isReservedTenantSlug } from '../src/lib/tenantSlug.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { ASSINATURAS, hashDoTexto } from './_assinaturaBase.js';
import {
  DESENHO_MAX, DESENHO_RE, ID_ASSINATURA_RE, STATUS, confereIdentidade, cpfFinal, primeiroNome, situacaoDoEnvio, termosMudaram,
} from '../src/lib/contratoModelos/assinatura.js';

const ACOES = new Set(['assinatura-info', 'assinatura-abrir', 'assinatura-assinar']);
export const isAssinaturaAction = (a) => ACOES.has(a);

export const ASSINATURA_MIN_MS = 1200;
const NAO = Object.freeze({ found: false });
const ERRADO = Object.freeze({ error: 'nao_confere', message: 'O CPF ou a data de nascimento não conferem.' });
const dormir = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function comPiso(trabalho) {
  const inicio = Date.now();
  try {
    return await trabalho();
  } finally {
    const falta = ASSINATURA_MIN_MS - (Date.now() - inicio);
    if (falta > 0) await dormir(falta);
  }
}

const dataDe = (v) => (v && typeof v.toDate === 'function' ? v.toDate() : v instanceof Date ? v : null);
const iso = (v) => dataDe(v)?.toISOString() ?? null;

async function falhou(err, acao, req, res) {
  const limpo = new Error(`${acao} falhou (${err?.code ?? 'sem código'})`);
  limpo.stack = `${limpo.message}\n${String(err?.stack || '').split('\n').slice(1).join('\n')}`;
  console.error(limpo.message);
  await captureError(limpo, req);
  return res.status(500).json({ error: 'erro', message: 'Não deu para abrir agora. Tente de novo em instantes.' });
}

// A academia e o documento, ou null. O substituído some: o link novo é o que vale.
async function lerDocumento(slug, id) {
  const tSnap = await adminDb.collection('tenants').doc(slug).get();
  if (!tSnap.exists) return null;
  const tenant = tSnap.data() || {};
  if (tenant.archived === true || tenant.status === 'suspended' || !hasModule(tenant, MODULES.FALTOSOS)) return null;
  const ref = dataCollection(slug, ASSINATURAS).doc(id);
  const snap = await ref.get();
  if (!snap.exists) return null;
  const a = snap.data() || {};
  if (a.tenantId !== slug || a.status === STATUS.SUBSTITUIDO) return null;
  return { tenant, ref, a };
}

// O que a página mostra antes do CPF: a academia, quem assina (o primeiro
// nome), a situação. Nada do texto.
export function capaPublica(tenant, slug, a, agora = new Date()) {
  const s = tenant.settings || {};
  return {
    found: true,
    academia: tenant.displayName || slug,
    logoUrl: s.logoUrl || null,
    logoEscuroUrl: s.logoFundoEscuroUrl || null,
    cor: s.accentColor || null,
    papel: a.papel === 'responsavel' ? 'responsavel' : 'aluno',
    primeiroNome: primeiroNome(a.nome),
    situacao: situacaoDoEnvio(a, agora),
    codigo: a.codigo,
  };
}

// O documento inteiro, depois do CPF.
export function documentoPublico(a, agora = new Date()) {
  return {
    codigo: a.codigo,
    versao: a.versao,
    nome: a.nome,
    papel: a.papel === 'responsavel' ? 'responsavel' : 'aluno',
    nomeDoAluno: a.nomeDoAluno || '',
    blocos: Array.isArray(a.blocos) ? a.blocos : [],
    hash: a.hash,
    situacao: situacaoDoEnvio(a, agora),
    assinatura: a.status === STATUS.ASSINADO && a.assinatura ? {
      nome: a.assinatura.nome,
      cpfFinal: a.assinatura.cpfFinal,
      em: iso(a.assinatura.em),
      desenho: a.assinatura.desenho,
    } : null,
  };
}

function lerPedido(req) {
  const slug = idDaAcademia(String(req.body?.slug || '').trim().toLowerCase());
  const id = String(req.body?.id || '').trim();
  const ok = TENANT_SLUG_READ_RE.test(slug) && !isReservedTenantSlug(slug) && ID_ASSINATURA_RE.test(id);
  return ok ? { slug, id } : null;
}

export async function handleAssinaturaPublica(req, res) {
  const acao = req.body?.action;
  if (!isJsonBody(req)) return res.status(415).json({ error: 'formato', message: 'Pedido inválido.' });
  const pedido = lerPedido(req);
  if (!pedido) return res.status(200).json(NAO);
  const ip = clientIp(req);
  try {
    if (acao === 'assinatura-info') {
      const rl = await checkRateLimit(`assinatura-info:${ip}`, { limit: 60, windowMs: 5 * 60 * 1000 });
      if (!rl.ok) return res.status(429).json({ error: 'limite', message: 'Muitas tentativas. Aguarde um momento.' });
      const lido = await lerDocumento(pedido.slug, pedido.id);
      return res.status(200).json(lido ? capaPublica(lido.tenant, pedido.slug, lido.a) : NAO);
    }
    // Abrir e assinar conferem o CPF: limite por IP e por documento, para
    // ninguém tentar CPF por CPF.
    const rlIp = await checkRateLimit(`assinatura-cpf:${ip}`, { limit: 30, windowMs: 15 * 60 * 1000 });
    const rlDoc = await checkRateLimit(`assinatura-doc:${pedido.slug}:${pedido.id}`, { limit: 20, windowMs: 60 * 60 * 1000 });
    if (!rlIp.ok || !rlDoc.ok) return res.status(429).json({ error: 'limite', message: 'Muitas tentativas. Aguarde um pouco e tente de novo.' });
    if (acao === 'assinatura-abrir') return await comPiso(() => abrir(req, res, pedido));
    if (acao === 'assinatura-assinar') return await comPiso(() => assinar(req, res, pedido, ip));
    return res.status(400).json({ error: 'acao_invalida' });
  } catch (err) {
    return falhou(err, acao, req, res);
  }
}

// O envio que espera não vale mais quando a academia cancelou o contrato ou
// mudou plano, valor, início ou adicionais depois de mandar (code review de
// 15/12/2026). O já assinado continua abrindo: é o registro do que foi assinado.
export function recusaDoContrato(a, contrato) {
  if (a?.status !== STATUS.ENVIADO || !contrato) return null;
  if (contrato.status === 'cancelado') return 'cancelado';
  if (termosMudaram(a.termos, contrato)) return 'mudou';
  return null;
}

const recusar = (res, recusa) => {
  const [status, message] = RECUSAS[recusa];
  return res.status(status).json({ error: recusa, message });
};

async function abrir(req, res, { slug, id }) {
  const lido = await lerDocumento(slug, id);
  if (!lido) return res.status(200).json(NAO);
  if (!confereIdentidade(req.body || {}, lido.a.conferir)) return res.status(403).json(ERRADO);
  if (lido.a.status === STATUS.ENVIADO && lido.a.contratoId) {
    const contrato = await dataCollection(slug, 'stronix_contratos').doc(lido.a.contratoId).get();
    const recusa = recusaDoContrato(lido.a, contrato.exists ? contrato.data() : null);
    if (recusa) return recusar(res, recusa);
  }
  // A primeira abertura fica guardada ("abriu hoje às 09:12"), e cada uma conta.
  await lido.ref.update({
    aberturas: admin.firestore.FieldValue.increment(1),
    ...(lido.a.abertoEm ? {} : { abertoEm: admin.firestore.FieldValue.serverTimestamp() }),
  });
  return res.status(200).json({ ...capaPublica(lido.tenant, slug, lido.a), documento: documentoPublico(lido.a) });
}

const RECUSAS = Object.freeze({
  'ja-assinado': [409, 'Este contrato já foi assinado.'],
  vencido: [410, 'O link passou do prazo. Peça um novo à academia.'],
  substituido: [410, 'Este link foi trocado por um mais novo. Use o último que a academia mandou.'],
  cancelado: [410, 'Este contrato foi cancelado pela academia. Fale com a academia.'],
  mudou: [409, 'A academia mudou este contrato depois de mandar. Peça o contrato novo à academia.'],
  texto: [409, 'O contrato mudou desde que você abriu. Abra o link de novo.'],
});

async function assinar(req, res, { slug, id }, ip) {
  const corpo = req.body || {};
  if (corpo.concordo !== true) return res.status(400).json({ error: 'concordo', message: 'Marque que leu e concorda com o contrato.' });
  const desenho = typeof corpo.desenho === 'string' ? corpo.desenho : '';
  if (!desenho || desenho.length > DESENHO_MAX || !DESENHO_RE.test(desenho)) {
    return res.status(400).json({ error: 'desenho', message: 'Desenhe a sua assinatura no quadro.' });
  }
  const lido = await lerDocumento(slug, id);
  if (!lido) return res.status(200).json(NAO);
  if (!confereIdentidade(corpo, lido.a.conferir)) return res.status(403).json(ERRADO);
  const aparelho = String(req.headers?.['user-agent'] || '').slice(0, 300);
  const agora = new Date();
  const contratoRef = dataCollection(slug, 'stronix_contratos').doc(lido.a.contratoId);
  let recusa = null;
  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(lido.ref);
    const a = snap.data() || {};
    const contrato = await tx.get(contratoRef);
    if (a.status === STATUS.ASSINADO) { recusa = 'ja-assinado'; return; }
    if (a.status === STATUS.SUBSTITUIDO) { recusa = 'substituido'; return; }
    if (situacaoDoEnvio(a, agora) === 'vencido') { recusa = 'vencido'; return; }
    // O envio recusa contrato cancelado; o link mandado antes do cancelamento
    // também não assina (code review de 15/12/2026).
    const doContrato = recusaDoContrato(a, contrato.exists ? contrato.data() : null);
    if (doContrato) { recusa = doContrato; return; }
    // O código confere o texto guardado com o que a página recebeu ao abrir.
    if (typeof corpo.hash === 'string' && corpo.hash !== a.hash) { recusa = 'texto'; return; }
    if (hashDoTexto(a.blocos) !== a.hash) { recusa = 'texto'; return; }
    const em = admin.firestore.FieldValue.serverTimestamp();
    tx.update(lido.ref, {
      status: STATUS.ASSINADO,
      assinatura: {
        nome: a.nome,
        cpfFinal: cpfFinal(a.conferir?.cpf),
        papel: a.papel,
        em,
        ip: String(ip || '').slice(0, 64),
        aparelho,
        desenho,
        hash: a.hash,
      },
    });
    // O resumo no contrato: a assinatura nova passa a valer. A anterior, se
    // havia, fica no histórico como substituída.
    if (contrato.exists) {
      const resumo = contrato.data()?.assinatura || {};
      if (resumo.assinadoId && resumo.assinadoId !== snap.id) {
        tx.update(dataCollection(slug, ASSINATURAS).doc(resumo.assinadoId), {
          status: STATUS.SUBSTITUIDO, substituidoEm: em, substituidoPor: snap.id,
        });
      }
      tx.update(contratoRef, {
        'assinatura.assinadoId': snap.id,
        'assinatura.assinadoEm': em,
        'assinatura.assinadaVersao': a.versao ?? null,
        'assinatura.assinadoTermos': a.termos ?? null,
        ...(resumo.ultimoId === snap.id ? { 'assinatura.ultimoStatus': STATUS.ASSINADO } : {}),
      });
    }
  });
  if (recusa) return recusar(res, recusa);
  const depois = await lido.ref.get();
  return res.status(200).json({ ...capaPublica(lido.tenant, slug, depois.data()), documento: documentoPublico(depois.data()) });
}
