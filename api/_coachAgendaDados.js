// A camada de dados da agenda do aluno pelo app do STRONIX Coach. Como o
// _coachDados.js, é o único arquivo dessas ações que conhece o Firestore: o
// _coachAgenda.js (rotas) e o _coachAgendaRegras.js (o que o aluno pode) só
// recebem objetos simples. Na migração para o Supabase, troca-se este arquivo.
// A gravação passa pela mesma conta do navegador (src/lib/agenda/reservas.js).
import { adminDb, admin } from './_firebaseAdmin.js';
import { colecaoDaAcademia } from './_catracaBase.js';
import { somarDias } from '../src/lib/faltosos/dias.js';
import { docDaAula, horarioParaLer, montarLido } from '../src/lib/agenda/reservas.js';
import { ehGradeDeAula } from '../src/lib/agenda/grades.js';
import { configBloqueio } from '../src/lib/financeiro/config.js';
import { bloqueioDoCliente, travaEm, vencidasPorCliente } from '../src/lib/bloqueioInadimplencia.js';

const COL = Object.freeze({
  LEADS: 'stronix_leads',
  GRADES: 'stronix_grades',
  FIXOS: 'stronix_agenda_fixos',
  AULAS: 'stronix_agenda_aulas',
  CONTRATOS: 'stronix_contratos',
  PLANOS: 'stronix_planos',
  MODALIDADES: 'stronix_modalities',
  PRESENCAS: 'stronix_presencas',
  TITULOS: 'stronix_titulos',
  CONFIG: 'stronix_config',
  EXPERIMENTAIS: 'stronix_aulas',
  FREEPASS: 'stronix_freepass',
  INTERACOES: 'stronix_interactions',
});
const IN_MAX = 30;

const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const col = (tenantId, nome) => colecaoDaAcademia(tenantId, nome);

// O aluno ou null, com o dono do lead para a linha do tempo.
export async function lerAluno(tenantId, leadId) {
  const snap = await col(tenantId, COL.LEADS).doc(leadId).get();
  if (!snap.exists) return null;
  const { name = null, bloqueioLiberado = null, consultantId = null, consultantAuthUid = null } = snap.data() ?? {};
  return { id: snap.id, name, bloqueioLiberado, consultantId, consultantAuthUid };
}

// O bloqueio por inadimplência vale para o aluno marcar aula pelo app hoje? As
// parcelas dele só são lidas com o bloqueio ligado para o app.
export const lerBloqueioNoApp = (tenantId, aluno, hoje) => lerBloqueio(tenantId, aluno, hoje, 'app');

// `onde` é o lugar da trava na configuração: 'app' (o aluno) ou 'equipe'.
export async function lerBloqueio(tenantId, aluno, hoje, onde) {
  const snap = await col(tenantId, COL.CONFIG).doc('financeiro').get();
  const config = snap.exists ? snap.data() : null;
  const regra = configBloqueio(config?.bloqueio);
  if (!regra.ligado || !regra[onde]) return false;
  const titulos = docs(await col(tenantId, COL.TITULOS).where('leadId', '==', aluno.id).get());
  const maisAntiga = vencidasPorCliente(titulos, hoje).get(aluno.id)?.maisAntiga;
  return travaEm(bloqueioDoCliente({ maisAntiga, lead: aluno, config, hoje }), onde, config);
}

// As aulas gravadas em que o aluno tem reserva (o alunoIds guarda também as
// canceladas): o saldo de reposição e as próximas aulas saem daqui.
export async function lerAulasDoAluno(tenantId, leadId) {
  return docs(await col(tenantId, COL.AULAS).where('alunoIds', 'array-contains', leadId).get());
}

// Os documentos com o campo numa lista de valores, em consultas de 30 (o limite do `in`).
async function lerPorCampo(tenantId, nome, campo, valores) {
  const unicos = [...new Set(valores.filter(Boolean))];
  const partes = [];
  for (let i = 0; i < unicos.length; i += IN_MAX) partes.push(unicos.slice(i, i + IN_MAX));
  const snaps = await Promise.all(partes.map((p) => col(tenantId, nome).where(campo, 'in', p).get()));
  return snaps.flatMap(docs);
}

export const lerContratosDe = (tenantId, leadIds) => lerPorCampo(tenantId, COL.CONTRATOS, 'leadId', leadIds);

// Os mesmos contratos, guardados por 5 minutos na função: a agenda da equipe
// pergunta a cada minuto, e aqui eles só dizem quem não ocupa vaga. Quem grava
// lê de novo pelo lerContratosDe.
export const CONTRATOS_GUARDADOS_MS = 5 * 60 * 1000;
const guardados = new Map();
export const esquecerContratos = () => guardados.clear();
export async function lerContratosGuardados(tenantId, leadIds, agora = new Date()) {
  const ids = [...new Set(leadIds.filter(Boolean))];
  const chave = (id) => `${tenantId}|${id}`;
  const vale = (id) => agora.getTime() - (guardados.get(chave(id))?.em ?? -Infinity) < CONTRATOS_GUARDADOS_MS;
  const faltam = ids.filter((id) => !vale(id));
  if (faltam.length) {
    const lidos = await lerContratosDe(tenantId, faltam);
    faltam.forEach((id) => guardados.set(chave(id), { em: agora.getTime(), contratos: lidos.filter((c) => c.leadId === id) }));
  }
  return ids.flatMap((id) => guardados.get(chave(id))?.contratos ?? []);
}

// Só as grades de aulas: as de aula experimental e de visita não viram aula.
const gradesDeAula = (lidas) => lidas.filter(ehGradeDeAula);

// O que a semana precisa: grades, fixos, planos, modalidades, as aulas gravadas
// da semana, os contratos do aluno e as aulas dele.
export async function lerSemana(tenantId, leadId, segunda) {
  const [grades, fixos, planos, modalidades, docsDaSemana, contratos, docsDoAluno] = await Promise.all([
    col(tenantId, COL.GRADES).get().then(docs).then(gradesDeAula),
    col(tenantId, COL.FIXOS).get().then(docs),
    col(tenantId, COL.PLANOS).get().then(docs),
    col(tenantId, COL.MODALIDADES).get().then(docs),
    col(tenantId, COL.AULAS).where('dia', '>=', segunda).where('dia', '<=', somarDias(segunda, 6)).get().then(docs),
    col(tenantId, COL.CONTRATOS).where('leadId', '==', leadId).get().then(docs),
    lerAulasDoAluno(tenantId, leadId),
  ]);
  return { grades, fixos, planos, modalidades, docsDaSemana, contratos, docsDoAluno };
}

// O dia do modo turma: grades, fixos, modalidades e as aulas gravadas do dia.
export async function lerDiaDaTurma(tenantId, dia) {
  const [grades, fixos, modalidades, docsDoDia] = await Promise.all([
    col(tenantId, COL.GRADES).get().then(docs).then(gradesDeAula),
    col(tenantId, COL.FIXOS).get().then(docs),
    col(tenantId, COL.MODALIDADES).get().then(docs),
    col(tenantId, COL.AULAS).where('dia', '==', dia).get().then(docs),
  ]);
  return { grades, fixos, modalidades, docsDoDia };
}

// A semana da equipe: o que as turmas precisam e as aulas experimentais entre os
// dois instantes, com o lead, os passes de cada pessoa e as outras aulas do passe.
export async function lerSemanaDaEquipe(tenantId, segunda, { de, ate }) {
  const [grades, fixos, planos, modalidades, docsDaSemana, daSemana] = await Promise.all([
    col(tenantId, COL.GRADES).get().then(docs).then(gradesDeAula),
    col(tenantId, COL.FIXOS).get().then(docs),
    col(tenantId, COL.PLANOS).get().then(docs),
    col(tenantId, COL.MODALIDADES).get().then(docs),
    col(tenantId, COL.AULAS).where('dia', '>=', segunda).where('dia', '<=', somarDias(segunda, 6)).get().then(docs),
    col(tenantId, COL.EXPERIMENTAIS).where('scheduledFor', '>=', de).where('scheduledFor', '<', ate).get().then(docs),
  ]);
  const leadIds = [...new Set(daSemana.map((r) => r.leadId).filter(Boolean))];
  const [leads, passes] = leadIds.length === 0 ? [[], []] : await Promise.all([
    adminDb.getAll(...leadIds.map((id) => col(tenantId, COL.LEADS).doc(id)))
      .then((snaps) => snaps.filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() }))),
    lerPorCampo(tenantId, COL.FREEPASS, 'leadId', leadIds),
  ]);
  const registros = await lerPorCampo(tenantId, COL.EXPERIMENTAIS, 'freepassId', passes.map((p) => p.id));
  return { grades, fixos, planos, modalidades, docsDaSemana, experimentais: { daSemana, leads, passes, registros } };
}

// O dia de presença de cada aluno (dias[dia] do stronix_presencas), pelo id:
// { leadId: { hora, horas, ... } }, só de quem passou.
export async function lerPresencasDoDia(tenantId, leadIds, dia) {
  const ids = [...new Set(leadIds.filter(Boolean))];
  if (ids.length === 0) return {};
  const snaps = await adminDb.getAll(...ids.map((id) => col(tenantId, COL.PRESENCAS).doc(`${id}_${dia.slice(0, 7)}`)));
  return Object.fromEntries(snaps.flatMap((s, i) => {
    const doDia = s.exists ? s.data()?.dias?.[dia] : null;
    return doDia ? [[ids[i], doDia]] : [];
  }));
}

// Relê a aula e os fixos do horário numa transação, monta o documento como o
// navegador (montarLido), chama `mudar(lido)` e grava o documento inteiro.
// `mudar` devolve { reservas, extra, resultado } ou lança o erro da agenda.
// `porId` vai em atualizadoPorId: aqui não há usuário do CRM.
export async function gravarNaAula({ mudar, aula, grade, ...resto }) {
  return gravarNasAulas({
    ...resto, partes: [{ aula, grade }],
    mudar: ([lido]) => {
      const { resultado = null, linha = null, ...parte } = mudar(lido);
      return { partes: [parte], resultado, linha };
    },
  });
}

// O mesmo, sobre uma ou mais aulas numa transação só: no reagendar, o aluno só
// sai da antiga se a nova o aceitar. `mudar(lidos)` devolve { partes: [{ reservas,
// extra }], resultado, linha }, na ordem das aulas. `linha` é a interação que
// entra junto na linha do tempo da ficha.
export async function gravarNasAulas({ tenantId, partes, agora, porId, mudar }) {
  const alvos = partes.map(({ aula, grade }) => {
    const horario = horarioParaLer(aula, grade);
    return {
      aula, grade, ref: col(tenantId, COL.AULAS).doc(aula.chave),
      fixosRef: horario ? col(tenantId, COL.FIXOS).doc(`${grade.id}_${horario.id}`) : null,
    };
  });
  return adminDb.runTransaction(async (tx) => {
    const lidos = await Promise.all(alvos.map(async ({ aula, grade, ref, fixosRef }) => {
      const [aSnap, fSnap] = await Promise.all([tx.get(ref), fixosRef ? tx.get(fixosRef) : null]);
      return montarLido({
        aula, grade, gravado: aSnap.exists ? aSnap.data() : null, fixosDoc: fSnap?.exists ? fSnap.data() : null, agora,
      });
    }));
    const { partes: mudadas, resultado = null, linha = null } = mudar(lidos);
    const carimbo = admin.firestore.FieldValue.serverTimestamp();
    mudadas.forEach(({ reservas, extra = {} }, i) => {
      tx.set(alvos[i].ref, docDaAula(lidos[i], reservas, { tenantId, porId, carimbo }, extra));
    });
    if (linha) tx.set(col(tenantId, COL.INTERACOES).doc(), { ...linha, createdAt: carimbo });
    return resultado;
  });
}

// O que o professor conta da aula experimental, no registro dela e na linha do
// tempo do lead. `montar(registro, lead)` devolve { patch, linha } ou { erro }. O
// desfecho e a fase do lead continuam com o consultor.
export async function gravarRecadoDaExperimental({ tenantId, id, montar }) {
  const ref = col(tenantId, COL.EXPERIMENTAIS).doc(id);
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const registro = snap.exists ? { id, ...snap.data() } : null;
    const leadSnap = registro?.leadId ? await tx.get(col(tenantId, COL.LEADS).doc(registro.leadId)) : null;
    const r = montar(registro, leadSnap?.exists ? { id: leadSnap.id, ...leadSnap.data() } : null);
    if (r.erro) return r;
    tx.update(ref, r.patch);
    tx.set(col(tenantId, COL.INTERACOES).doc(), { ...r.linha, createdAt: admin.firestore.FieldValue.serverTimestamp() });
    return { ok: true };
  });
}
