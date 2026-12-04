// A camada de dados da ponte com o STRONIX Coach. É o único arquivo da ponte
// que conhece o Firestore: o _coach.js (rotas e regras) e o _coachAlunos.js
// (o que vai para o Coach) só recebem e devolvem objetos simples. Na migração
// do Stronilead para o Supabase, troca-se este arquivo e o contrato com o
// Coach fica igual.
import { adminDb, adminAuth, admin } from './_firebaseAdmin.js';
import { colecaoDaAcademia, tenantRef } from './_catracaBase.js';
import { COACH_PAGINA, contratoEmUsoDe } from './_coachAlunos.js';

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

// O e-mail da conta de login, em minúsculas, ou null.
export async function emailDoLogin(uid) {
  try {
    const u = await adminAuth.getUser(uid);
    return typeof u.email === 'string' ? u.email.toLowerCase() : null;
  } catch {
    return null;
  }
}
