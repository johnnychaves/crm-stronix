// A camada de dados da ponte com o STRONIX Coach. É o único arquivo da ponte
// que conhece o Firestore: o _coach.js (rotas e regras) e o _coachAlunos.js
// (o que vai para o Coach) só recebem e devolvem objetos simples. Na migração
// do Stronilead para o Supabase, troca-se este arquivo e o contrato com o
// Coach fica igual.
import { adminDb, adminAuth, admin } from './_firebaseAdmin.js';
import { colecaoDaAcademia, tenantRef } from './_catracaBase.js';
import { COACH_PAGINA, contratoEmUsoDe } from './_coachAlunos.js';
import { alunoDoCoach, professorServe } from './_coachProfessor.js';
import { professorChangePatch } from '../src/lib/professorHistory.js';

const SERVER_TS = () => admin.firestore.FieldValue.serverTimestamp();
const porId = (snap) => new Map(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));

// O documento da academia, ou null.
export async function lerAcademia(tenantId) {
  const snap = await tenantRef(tenantId).get();
  return snap.exists ? snap.data() : null;
}

// Grava campos da integração (integrations.coach), com merge. Os campos com
// valor `AGORA` recebem a hora do servidor.
export const AGORA = Symbol('agora');
export async function gravarIntegracao(tenantId, campos) {
  const coach = {};
  for (const [k, v] of Object.entries(campos)) coach[k] = v === AGORA ? SERVER_TS() : v;
  await tenantRef(tenantId).set({ integrations: { coach } }, { merge: true });
}

// Uma página dos clientes da academia, com o que a montagem do aluno precisa:
// os contratos em uso, os planos, as modalidades, os professores e o e-mail de
// login de cada professor.
export async function lerPaginaDeAlunos(tenantId, cursor, agora) {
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
  const emailDoProfessor = new Map();
  for (const d of usuariosSnap.docs) {
    const u = d.data();
    const email = typeof u.email === 'string' ? u.email.trim().toLowerCase() : '';
    if (typeof u.professorId === 'string' && u.professorId && email) emailDoProfessor.set(u.professorId, email);
  }
  return {
    leads,
    contratos: new Map(contratosSnaps.filter((s) => s.exists).map((s) => [s.id, { id: s.id, ...s.data() }])),
    planos: porId(planosSnap),
    modalidades: porId(modalidadesSnap),
    professores: porId(professoresSnap),
    emailDoProfessor,
  };
}

// Um aluno só, para o aviso de que ele mudou (coach-aluno): o lead e o que a
// montagem dele precisa, lendo só o necessário (o contrato em uso, o plano dele,
// as modalidades, o professor e o login do professor). Devolve { lead: null }
// quando o lead não existe mais ou deixou de ser cliente.
export async function lerUmAluno(tenantId, leadId, agora) {
  const snap = await colecaoDaAcademia(tenantId, 'stronix_leads').doc(leadId).get();
  const lead = snap.exists ? { id: snap.id, ...snap.data() } : null;
  const vazio = { contratos: new Map(), planos: new Map(), modalidades: new Map(), professores: new Map(), emailDoProfessor: new Map() };
  if (!lead || lead.lifecycleBucket !== 'cliente') return { lead: null, ...vazio };

  const contratoId = contratoEmUsoDe(lead, agora).id;
  const professorId = typeof lead.professorId === 'string' && lead.professorId ? lead.professorId : null;
  const [contratoSnap, modalidadesSnap, professorSnap, usuariosSnap] = await Promise.all([
    contratoId ? colecaoDaAcademia(tenantId, 'stronix_contratos').doc(contratoId).get() : Promise.resolve(null),
    colecaoDaAcademia(tenantId, 'stronix_modalities').get(),
    professorId ? colecaoDaAcademia(tenantId, 'stronix_professores').doc(professorId).get() : Promise.resolve(null),
    professorId
      ? colecaoDaAcademia(tenantId, 'stronix_users').where('professorId', '==', professorId).get()
      : Promise.resolve(null),
  ]);
  const contrato = contratoSnap?.exists ? { id: contratoSnap.id, ...contratoSnap.data() } : null;
  const planoSnap = contrato?.planId ? await colecaoDaAcademia(tenantId, 'stronix_planos').doc(contrato.planId).get() : null;
  const emailDoProfessor = new Map();
  for (const d of usuariosSnap?.docs ?? []) {
    const email = typeof d.data().email === 'string' ? d.data().email.trim().toLowerCase() : '';
    if (email) { emailDoProfessor.set(professorId, email); break; }
  }
  return {
    lead,
    contratos: contrato ? new Map([[contrato.id, contrato]]) : new Map(),
    planos: planoSnap?.exists ? new Map([[planoSnap.id, { id: planoSnap.id, ...planoSnap.data() }]]) : new Map(),
    modalidades: porId(modalidadesSnap),
    professores: professorSnap?.exists ? new Map([[professorSnap.id, { id: professorSnap.id, ...professorSnap.data() }]]) : new Map(),
    emailDoProfessor,
  };
}

// O e-mail da conta de login, em minúsculas, ou null.
export async function emailDoLogin(uid) {
  try {
    const u = await adminAuth.getUser(uid);
    return typeof u.email === 'string' ? u.email.toLowerCase() : null;
  } catch {
    return null;
  }
}

// A conta de um ID token do Firebase, ou null quando o token não vale
// (assinatura, validade ou sessão revogada). Só os campos que a ponte usa.
export async function contaDoToken(idToken) {
  if (typeof idToken !== 'string' || !idToken || idToken.length > 8192) return null;
  try {
    const t = await adminAuth.verifyIdToken(idToken, true);
    return {
      uid: t.uid,
      email: typeof t.email === 'string' ? t.email.toLowerCase() : null,
      tenantId: typeof t.tenantId === 'string' ? t.tenantId : null,
      superAdmin: t.superAdmin === true,
      impersonatedTenant: t.impersonatedTenant || null,
    };
  } catch {
    return null;
  }
}

// O cadastro da equipe de um login, pelos caminhos do login do app: o authUid
// e, no legado, o cadastro achado pelo e-mail cujo id é o próprio uid (ver
// findMember em _passwordResetRepo.js).
export async function membroDoLogin(tenantId, uid, email) {
  const col = colecaoDaAcademia(tenantId, 'stronix_users');
  const porUid = await col.where('authUid', '==', uid).limit(1).get();
  if (!porUid.empty) return porUid.docs[0].data() || {};
  if (!email) return null;
  const porEmail = await col.where('email', '==', email).limit(1).get();
  if (porEmail.empty) return null;
  const legado = porEmail.docs[0];
  return legado.id === uid ? legado.data() || {} : null;
}

// A equipe com login: cada cadastro com authUid, com o uid ao lado.
export async function equipeComLogin(tenantId) {
  const snap = await colecaoDaAcademia(tenantId, 'stronix_users').get();
  return snap.docs
    .map((d) => d.data() || {})
    .filter((u) => typeof u.authUid === 'string' && u.authUid)
    .map((u) => ({ uid: u.authUid, membro: u }));
}

// Troca o professor de um aluno a pedido do Coach, numa transação que relê o
// lead e o professor. O histórico de professor sai do professorChangePatch, como
// em toda troca. Devolve { erro } quando o aluno ou o professor não servem, ou
// { mudou, professor } com o professor que ficou ({ id, nome, email } ou null).
// A troca de um aluno, numa transação que relê lead e professor. O e-mail do
// login do professor fica para quem chama.
async function trocarNumaTransacao(tenantId, leadId, professorId, agora) {
  const leadRef = colecaoDaAcademia(tenantId, 'stronix_leads').doc(leadId);
  const profRef = professorId ? colecaoDaAcademia(tenantId, 'stronix_professores').doc(professorId) : null;
  return adminDb.runTransaction(async (tx) => {
    const leadSnap = await tx.get(leadRef);
    const lead = leadSnap.exists ? { id: leadId, ...leadSnap.data() } : null;
    if (!alunoDoCoach(lead)) return { erro: 'aluno' };
    const profSnap = profRef ? await tx.get(profRef) : null;
    const prof = profSnap?.exists ? profSnap.data() || {} : null;
    if (profRef && !professorServe(prof)) return { erro: 'professor' };
    const patch = professorChangePatch(lead, professorId, prof?.nome ?? null, agora);
    if (patch) tx.update(leadRef, patch);
    return { mudou: !!patch, nome: prof?.nome ?? null };
  });
}

async function emailDoProfessor(tenantId, professorId) {
  const login = await colecaoDaAcademia(tenantId, 'stronix_users').where('professorId', '==', professorId).limit(1).get();
  const email = login.empty ? null : login.docs[0].data()?.email;
  return typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null;
}

const retratoDoProfessor = (professorId, nome, email) => ({
  id: professorId,
  nome: typeof nome === 'string' ? nome.trim() : '',
  email,
});

export async function trocarProfessorDoAluno(tenantId, leadId, professorId, agora) {
  const resultado = await trocarNumaTransacao(tenantId, leadId, professorId, agora);
  if (resultado.erro) return resultado;
  if (!professorId) return { mudou: resultado.mudou, professor: null };
  return { mudou: resultado.mudou, professor: retratoDoProfessor(professorId, resultado.nome, await emailDoProfessor(tenantId, professorId)) };
}

// O lote do Coach: uma transação por aluno, em grupos de 20, e o retrato de
// cada professor uma vez só. Um aluno que falha não para os outros.
export async function trocarProfessoresDosAlunos(tenantId, trocas, agora) {
  const resultados = [];
  const nomes = new Map();
  for (let i = 0; i < trocas.length; i += 20) {
    const grupo = trocas.slice(i, i + 20);
    const feitos = await Promise.all(grupo.map(async (t) => {
      try {
        const r = await trocarNumaTransacao(tenantId, t.leadId, t.professorId, agora);
        if (!r.erro && t.professorId) nomes.set(t.professorId, r.nome);
        return r.erro ? { leadId: t.leadId, erro: r.erro } : { leadId: t.leadId, mudou: r.mudou, professorId: t.professorId };
      } catch (e) {
        console.error('coach-alunos-professor-item', { codigo: e?.code ?? null });
        return { leadId: t.leadId, erro: 'falhou' };
      }
    }));
    resultados.push(...feitos);
  }
  const professores = {};
  for (const [id, nome] of nomes) professores[id] = retratoDoProfessor(id, nome, await emailDoProfessor(tenantId, id));
  return { resultados, professores };
}
