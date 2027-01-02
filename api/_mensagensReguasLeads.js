// A aba Leads das réguas, lida pelo servidor (parte 4 da proposta aprovada
// pelo Johnny em 21/12/2026: https://claude.ai/artifact/R8vqeZHtkoBAF4qnLkPeXC).
// O estado de cada lead (stronix_mensagens_reguas_leads) só o servidor lê e
// grava, então a tela pergunta aqui. Sem função nova na Vercel: o api/zap.js
// delega para cá.
//
// Da equipe logada com a permissão mensagens.montar, pelo ID token:
// - mensagens-reguas-leads: os números de 30 dias de cada régua e a lista
//   "Na régua agora".
// - mensagens-reguas-tirar: tira um lead da régua (para com o motivo tirado).
import { adminDb, verifyRequest } from './_firebaseAdmin.js';
import { dataCollection } from './_auth.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { lerAcademia } from './_coachDados.js';
import { captureError } from './_sentry.js';
import { ACTIONS, can } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { normalizarAjustes } from '../src/lib/mensagens/ajustes.js';
import { RESULTADOS_DIAS, naReguaAgora, resultadosDasReguas } from '../src/lib/mensagens/reguasTela.js';
import { REGUAS_PATHS } from './_mensagensReguas.js';

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;
export const REGUAS_TELA_LIMITES = Object.freeze({
  leads: { limit: 240, windowMs: HORA },
  tirar: { limit: 120, windowMs: HORA },
});
const LEAD_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export const REGUAS_TELA_MSG = Object.freeze({
  login: 'Entre de novo na Gestão.',
  semPermissao: 'O seu acesso não monta mensagens automáticas.',
  soGestao: 'As mensagens automáticas são da STRONIX Gestão.',
  limite: 'Muitos pedidos seguidos. Tente de novo daqui a pouco.',
  invalido: 'Pedido inválido.',
  jaSaiu: 'Esse lead já não está numa régua.',
  erro: 'Não deu para ler as réguas agora. Tente de novo daqui a pouco.',
});

const col = (t, nome) => dataCollection(t, nome);
const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

async function porIds(t, nome, ids) {
  const unicos = [...new Set(ids.filter(Boolean))];
  const out = [];
  for (let i = 0; i < unicos.length; i += 100) {
    const refs = unicos.slice(i, i + 100).map((id) => col(t, nome).doc(id));
    if (refs.length) out.push(...(await adminDb.getAll(...refs)).filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() })));
  }
  return out;
}

// O banco, de verdade (o teste troca por um de memória).
export const bancoDaTela = {
  reguas: async (t) => docs(await col(t, REGUAS_PATHS.REGUAS).get()),
  ajustes: async (t) => { const s = await col(t, 'stronix_mensagens_config').doc('ajustes').get(); return s.exists ? s.data() : null; },
  estadosAtivos: async (t) => docs(await col(t, REGUAS_PATHS.ESTADOS).where('status', '==', 'ativa').limit(2000).get()),
  // Quem entrou desde `desde` (ms): as vezes anteriores dentro dos 30 dias
  // moram em estados que entraram depois delas.
  estadosDesde: async (t, desde) => docs(await col(t, REGUAS_PATHS.ESTADOS).where('entrouEm', '>=', desde).limit(5000).get()),
  leadsPorIds: async (t, ids) => porIds(t, REGUAS_PATHS.LEADS, ids),
  // Tira da régua numa transação: só a que ainda corre. Devolve se tirou.
  tirar: async (t, leadId, quem, agoraMs) => {
    const ref = col(t, REGUAS_PATHS.ESTADOS).doc(leadId);
    return adminDb.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists || s.data().status !== 'ativa') return false;
      tx.update(ref, { status: 'parou', motivo: 'tirado', paradaEm: agoraMs, tiradoPorNome: quem, atualizadoEm: new Date(agoraMs) });
      return true;
    });
  },
};

async function conferirQuem(req, res, tipo) {
  const auth = await verifyRequest(req);
  if (!auth?.tenantId) { res.status(401).json({ error: 'nao_autenticado', message: REGUAS_TELA_MSG.login }); return null; }
  const quem = await podeNoServidor(auth.tenantId, auth.uid, ACTIONS.MENSAGENS_MONTAR);
  if (!quem.membro || !can(quem.membro, ACTIONS.MENSAGENS_MONTAR)) {
    res.status(403).json({ error: 'sem_permissao', message: REGUAS_TELA_MSG.semPermissao });
    return null;
  }
  const tenant = await lerAcademia(auth.tenantId);
  if (!tenant || !hasModule(tenant, MODULES.FALTOSOS)) { res.status(403).json({ error: 'so_gestao', message: REGUAS_TELA_MSG.soGestao }); return null; }
  const limite = await checkRateLimit(`mensagens-reguas-${tipo}:${auth.tenantId}:${auth.uid}`, REGUAS_TELA_LIMITES[tipo]);
  if (!limite.ok) { res.status(429).json({ error: 'limite', message: REGUAS_TELA_MSG.limite }); return null; }
  return { tenantId: auth.tenantId, nome: String(quem.membro.name || quem.membro.nome || '').trim().slice(0, 80) || null };
}

// O que a aba Leads mostra.
export async function lerTelaDasReguas(db, tenantId, agoraMs) {
  const [reguas, ajustes, ativos, recentes] = await Promise.all([
    db.reguas(tenantId), db.ajustes(tenantId), db.estadosAtivos(tenantId), db.estadosDesde(tenantId, agoraMs - RESULTADOS_DIAS * DIA),
  ]);
  const estados = new Map([...recentes, ...ativos].map((e) => [e.leadId || e.id, { ...e, leadId: e.leadId || e.id }]));
  const lista = [...estados.values()];
  const leads = new Map((await db.leadsPorIds(tenantId, lista.map((e) => e.leadId))).map((l) => [l.id, l]));
  const { linhas, total } = naReguaAgora({ estados: lista, reguas, leads, ajustes: normalizarAjustes(ajustes), agoraMs });
  return { resultados: resultadosDasReguas({ estados: lista, leads, agoraMs }), linhas, total, dias: RESULTADOS_DIAS };
}

export async function handleMensagensReguas(req, res, db = bancoDaTela, agora = () => Date.now()) {
  const acao = req.body?.action;
  const tipo = acao === 'mensagens-reguas-leads' ? 'leads' : acao === 'mensagens-reguas-tirar' ? 'tirar' : null;
  if (!tipo) return res.status(400).json({ error: 'invalido', message: REGUAS_TELA_MSG.invalido });
  try {
    const quem = await conferirQuem(req, res, tipo);
    if (!quem) return undefined;
    res.setHeader?.('Cache-Control', 'no-store');
    if (tipo === 'leads') return res.status(200).json({ ok: true, ...(await lerTelaDasReguas(db, quem.tenantId, agora())) });
    const leadId = typeof req.body?.leadId === 'string' ? req.body.leadId : '';
    if (!LEAD_ID_RE.test(leadId)) return res.status(400).json({ error: 'invalido', message: REGUAS_TELA_MSG.invalido });
    const tirou = await db.tirar(quem.tenantId, leadId, quem.nome, agora());
    if (!tirou) return res.status(409).json({ error: 'ja_saiu', message: REGUAS_TELA_MSG.jaSaiu });
    return res.status(200).json({ ok: true });
  } catch (err) {
    const limpo = new Error(`${acao} falhou (${err?.code ?? 'sem código'})`);
    console.error(limpo.message);
    await captureError(limpo, req);
    return res.status(500).json({ error: 'erro', message: REGUAS_TELA_MSG.erro });
  }
}
