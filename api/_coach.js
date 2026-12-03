// A ponte com o STRONIX Coach. Três ações, todas pelo POST do api/zap.js:
// - coach-alunos: do próprio Coach, autenticada pela chave sck_ (cabeçalho
//   x-coach-key). Devolve uma página dos alunos da academia, com a lista de
//   campos fechada do _coachAlunos.js. Só lê.
// - coach-ligar e coach-desligar: do gestor (ou de quem tem cfg.conexoes), pela
//   tela de Conexões. Ligar gera a chave e a entrega ao Coach de servidor para
//   servidor. A chave nunca volta ao navegador.
// Spec: coach-app docs/superpowers/specs/2026-12-03-ponte-stronilead-design.md.
import { adminDb, adminAuth, admin } from './_firebaseAdmin.js';
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { MODULES, hasModule } from '../src/lib/modules.js';
import { TENANT_RE, abrirComoGestor, colecaoDaAcademia, responder, tenantRef } from './_catracaBase.js';
import { generateCoachKey, verifyCoachKey } from './_coachKey.js';
import { COACH_PAGINA, alunoDe, contratoEmUsoDe, cursorValido } from './_coachAlunos.js';

const HORA = 60 * 60 * 1000;
export const COACH_LIMITE = Object.freeze({ limit: 120, windowMs: HORA });
export const COACH_TEMPO_MS = 15000;

export const COACH_MENSAGENS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  cursor: 'Cursor inválido.',
  naoLigou: 'Não deu para ligar. Tente de novo.',
  semConfig: 'A ponte com o STRONIX Coach não está configurada.',
});

const SERVER_TS = () => admin.firestore.FieldValue.serverTimestamp();
const credencialInvalida = () => refusal(401, 'credencial_invalida', 'Credencial inválida.');

export async function handleCoach(req, res) {
  const acao = req.body?.action;
  if (acao === 'coach-alunos') return handleAlunos(req, res);
  if (acao === 'coach-ligar') return handleLigar(req, res);
  if (acao === 'coach-desligar') return handleDesligar(req, res);
  return res.status(400).json({ error: 'Ação inválida' });
}

// Autentica o Coach. Toda falha (academia que não existe, chave errada ou
// revogada, Stronix 2.0 desligado) responde igual, para não dizer o que existe.
// A academia bloqueada não é recusada: o aluno que já entra no app segue
// entrando, só sem atualização quando a ponte é desligada.
async function abrirPeloCoach(req) {
  const chave = req.headers?.['x-coach-key'];
  const tenantId = req.body?.tenant;
  if (!chave || !tenantId) return { refusal: refusal(401, 'credencial_ausente', 'Credencial ausente.') };
  if (typeof tenantId !== 'string' || !TENANT_RE.test(tenantId)) return { refusal: credencialInvalida() };
  const snap = await tenantRef(tenantId).get();
  const tenant = snap.exists ? snap.data() : null;
  const coach = tenant?.integrations?.coach;
  if (!coach?.keyHash || coach.revokedAt || !verifyCoachKey(chave, coach.keyHash)) return { refusal: credencialInvalida() };
  if (!hasModule(tenant, MODULES.FALTOSOS)) return { refusal: credencialInvalida() };
  return { tenantId, tenant };
}

const porId = (snap) => new Map(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));

async function handleAlunos(req, res) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    const limite = await checkRateLimit(`coach-alunos:${tenantId}`, COACH_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', COACH_MENSAGENS.limite));
    const cursor = req.body?.cursor ?? null;
    if (!cursorValido(cursor)) return responder(res, invalidData('cursor', COACH_MENSAGENS.cursor));

    const agora = new Date();
    let consulta = colecaoDaAcademia(tenantId, 'stronix_leads')
      .where('lifecycleBucket', '==', 'cliente')
      .orderBy('__name__');
    if (cursor) consulta = consulta.startAfter(cursor);
    const leadsSnap = await consulta.limit(COACH_PAGINA).get();
    const leads = leadsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    const contratosCol = colecaoDaAcademia(tenantId, 'stronix_contratos');
    const idsDosContratos = [...new Set(leads.map((l) => contratoEmUsoDe(l, agora).id).filter(Boolean))];
    const [contratosSnaps, planosSnap, modalidadesSnap, professoresSnap, usuariosSnap] = await Promise.all([
      // getAll sem referência lança erro.
      idsDosContratos.length ? adminDb.getAll(...idsDosContratos.map((id) => contratosCol.doc(id))) : Promise.resolve([]),
      colecaoDaAcademia(tenantId, 'stronix_planos').get(),
      colecaoDaAcademia(tenantId, 'stronix_modalities').get(),
      colecaoDaAcademia(tenantId, 'stronix_professores').get(),
      colecaoDaAcademia(tenantId, 'stronix_users').get(),
    ]);
    const contratos = new Map(contratosSnaps.filter((s) => s.exists).map((s) => [s.id, { id: s.id, ...s.data() }]));
    const emailDoProfessor = new Map();
    for (const d of usuariosSnap.docs) {
      const u = d.data();
      const email = typeof u.email === 'string' ? u.email.trim().toLowerCase() : '';
      if (typeof u.professorId === 'string' && u.professorId && email) emailDoProfessor.set(u.professorId, email);
    }
    const ctx = {
      agora,
      contratos,
      planos: porId(planosSnap),
      modalidades: porId(modalidadesSnap),
      professores: porId(professoresSnap),
      emailDoProfessor,
    };
    const alunos = leads.map((lead) => alunoDe(lead, ctx));
    const proximo = leads.length === COACH_PAGINA ? leads[leads.length - 1].id : null;
    return res.status(200).json({ geradoEm: agora.toISOString(), alunos, proximo });
  } catch (e) {
    throw scrubbedError('coach-alunos', e);
  }
}

// Chama a função ponte-stronilead do Coach. O endereço e o segredo moram nas
// variáveis da Vercel, nunca no código. Devolve true quando o Coach confirmou.
async function chamarCoach(corpo) {
  const url = process.env.COACH_PONTE_URL;
  const segredo = process.env.COACH_PONTE_SEGREDO;
  if (!url || !segredo) return false;
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), COACH_TEMPO_MS);
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ponte-segredo': segredo },
      body: JSON.stringify(corpo),
      signal: controle.signal,
    });
    return r.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function emailDe(uid) {
  try {
    const u = await adminAuth.getUser(uid);
    return typeof u.email === 'string' ? u.email.toLowerCase() : null;
  } catch {
    return null;
  }
}

async function handleLigar(req, res) {
  try {
    const acesso = await abrirComoGestor(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { auth, tenantId, tenant } = acesso;
    if (!process.env.COACH_PONTE_URL || !process.env.COACH_PONTE_SEGREDO) {
      return responder(res, refusal(503, 'ponte_desligada', COACH_MENSAGENS.semConfig));
    }
    const { key, keyHash, keyPrefix } = generateCoachKey();
    const ref = tenantRef(tenantId);
    await ref.set({ integrations: { coach: {
      keyHash, keyPrefix, revokedAt: null, createdAt: SERVER_TS(), createdBy: auth.uid, estado: 'ligando',
    } } }, { merge: true });

    const ok = await chamarCoach({
      acao: 'ligar',
      tenant: tenantId,
      nome: tenant?.displayName || tenantId,
      gestorEmail: await emailDe(auth.uid),
      chave: key,
    });
    if (!ok) {
      await ref.set({ integrations: { coach: { estado: 'erro', revokedAt: SERVER_TS() } } }, { merge: true });
      return responder(res, refusal(502, 'coach_fora', COACH_MENSAGENS.naoLigou));
    }
    await ref.set({ integrations: { coach: { estado: 'ligado', ligadoEm: SERVER_TS() } } }, { merge: true });
    return res.status(200).json({ ok: true, estado: 'ligado' });
  } catch (e) {
    throw scrubbedError('coach-ligar', e);
  }
}

// Desligar revoga a chave primeiro: o Coach para de ler na hora, mesmo que o
// aviso não chegue. Os alunos continuam no app, só sem atualização.
async function handleDesligar(req, res) {
  try {
    const acesso = await abrirComoGestor(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    await tenantRef(tenantId).set({ integrations: { coach: { estado: 'desligado', revokedAt: SERVER_TS() } } }, { merge: true });
    await chamarCoach({ acao: 'desligar', tenant: tenantId });
    return res.status(200).json({ ok: true, estado: 'desligado' });
  } catch (e) {
    throw scrubbedError('coach-desligar', e);
  }
}
