// As ações da STRONIX TV em POST /api/zap (roteadas por api/zap.js): a TV pede
// os acessos da catraca e os aniversariantes (tv-reconhecimento, chave tvk_ no
// cabeçalho x-tv-key, só leitura), e o gestor gera e revoga a chave pela tela
// de Conexões (tv-generate, tv-revoke). Só com o Stronix 2.0.
// Spec: stronix-tv/docs/superpowers/specs/2026-12-03-reconhecimento-pelo-stronilead-design.md.
import { adminDb, admin } from './_firebaseAdmin.js';
import { checkRateLimit } from './_rateLimit.js';
import { refusal, scrubbedError, tenantBlocked, ZAP_LEAD_MESSAGES } from './_zapLead.js';
import { CATRACA_MENSAGENS as MSG } from './_catracaMensagens.js';
import { PATHS, TENANT_RE, abrirComoGestor, colecaoDaAcademia, responder, tenantRef } from './_catracaBase.js';
import { MODULES, hasModule } from '../src/lib/modules.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { generateTvKey, verifyTvKey } from './_tvKey.js';
import {
  mesesDaJanela, idDoContratoEmUso, alunosDosLeads, montarAcessos, montarAniversariantes, sinalDaCatraca,
} from './_tvReconhecimento.js';

const CONTRATOS = 'stronix_contratos';
// A TV pede no máximo três vezes por dia, mais o "Atualizar agora" e a busca de nomes do painel.
const LIMITE = Object.freeze({ limit: 30, windowMs: 60 * 60 * 1000 });
const CAMPOS_DO_LEAD = [
  'name', 'birthMonthDay', 'currentPlanName', 'currentContractStatus', 'currentContractStartsAt', 'currentContractEndsAt',
  'currentContractSeamless', 'inUseContractId', 'inUseContractStatus', 'inUseContractEndsAt', 'teste',
];
const SERVER_TS = () => admin.firestore.FieldValue.serverTimestamp();
const credencialInvalida = () => refusal(401, 'credencial_invalida', 'Credencial inválida.');

export async function handleTv(req, res) {
  const acao = req.body?.action;
  if (acao === 'tv-reconhecimento') return handleReconhecimento(req, res);
  if (acao === 'tv-generate' || acao === 'tv-revoke') return handleGestor(req, res, acao);
  return res.status(400).json({ error: 'Ação inválida' });
}

// Mesmo molde do abrirPelaChave da catraca, com a chave da TV.
async function abrirPelaChaveDaTv(req) {
  const chave = req.headers?.['x-tv-key'];
  const tenantId = req.body?.tenant;
  if (!chave || !tenantId) return { refusal: refusal(401, 'credencial_ausente', 'Credencial ausente.') };
  if (typeof tenantId !== 'string' || !TENANT_RE.test(tenantId)) return { refusal: credencialInvalida() };
  const snap = await tenantRef(tenantId).get();
  const tenant = snap.exists ? snap.data() : null;
  const tv = tenant?.integrations?.tv;
  if (!tv?.keyHash || tv.revokedAt || !verifyTvKey(chave, tv.keyHash)) return { refusal: credencialInvalida() };
  if (tenantBlocked(tenant, new Date())) return { refusal: refusal(403, 'academia_bloqueada', ZAP_LEAD_MESSAGES.blocked) };
  if (!hasModule(tenant, MODULES.FALTOSOS)) return { refusal: refusal(403, 'modulo_desligado', MSG.moduloDesligado) };
  return { tenantId, tenant };
}

// Só lê. A única gravação é o lastSeenAt da TV, para a tela de Conexões.
async function handleReconhecimento(req, res) {
  try {
    const acesso = await abrirPelaChaveDaTv(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    if (!(await checkRateLimit(`tv-reconhecimento:${tenantId}`, LIMITE)).ok) return responder(res, refusal(429, 'limite', MSG.rateLimited));

    const agora = new Date();
    const [leadsSnap, presencasSnap] = await Promise.all([
      colecaoDaAcademia(tenantId, PATHS.LEADS).select(...CAMPOS_DO_LEAD).get(),
      colecaoDaAcademia(tenantId, PATHS.PRESENCAS).where('mes', 'in', mesesDaJanela(hojeEmBrasilia(agora))).get(),
    ]);
    const leads = leadsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const idsEmUso = [...new Set(leads.map((l) => idDoContratoEmUso(l, agora)).filter(Boolean))];
    const planosEmUso = new Map();
    if (idsEmUso.length) {
      const snaps = await adminDb.getAll(...idsEmUso.map((id) => colecaoDaAcademia(tenantId, CONTRATOS).doc(id)));
      snaps.forEach((s, k) => { if (s.exists) planosEmUso.set(idsEmUso[k], s.data()?.planName ?? null); });
    }
    const alunos = alunosDosLeads(leads, planosEmUso, agora);

    await tenantRef(tenantId).set({ integrations: { tv: { lastSeenAt: SERVER_TS() } } }, { merge: true });
    return res.status(200).json({
      acessos: montarAcessos(presencasSnap.docs.map((d) => d.data()), alunos),
      aniversariantes: montarAniversariantes(leads, agora),
      catraca: sinalDaCatraca(tenant?.integrations?.catraca),
    });
  } catch (e) {
    throw scrubbedError('tv-reconhecimento', e);
  }
}

async function handleGestor(req, res, acao) {
  try {
    const acesso = await abrirComoGestor(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { auth, tenantId } = acesso;
    if (acao === 'tv-generate') {
      const { key, keyPrefix, keyHash } = generateTvKey();
      await tenantRef(tenantId).set({
        integrations: { tv: { keyHash, keyPrefix, revokedAt: null, createdAt: SERVER_TS(), createdBy: auth.uid, lastSeenAt: null } },
      }, { merge: true });
      return res.status(200).json({ key, keyPrefix });
    }
    await tenantRef(tenantId).set({ integrations: { tv: { revokedAt: SERVER_TS() } } }, { merge: true });
    return res.status(200).json({ ok: true });
  } catch (e) {
    throw scrubbedError(acao, e);
  }
}
