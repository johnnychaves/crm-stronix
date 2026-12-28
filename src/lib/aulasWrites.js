// Escrita no histórico de aulas (stronix_aulas). Dual-write: chamado ao lado
// das escritas existentes do lead. Consultas por campo único (índice automático).
import { collection, doc, addDoc, getDoc, getDocs, updateDoc, query, where, serverTimestamp } from 'firebase/firestore';
import { appId, AULAS_PATH, LEADS_PATH } from './firebase.js';
import { professorChangePatch, treinaSemProfessor } from './professorHistory.js';
import {
  AULA_STATUS, APPOINTMENT_RECORD_TYPES, isAulaRecord, outcomeToAulaStatus, pickConvertingAula, aulaRecordFields,
  recordPlanFor, recordMatchesAppointment
} from './aulas.js';

const aulasCol = (db) => collection(db, 'artifacts', appId, 'public', 'data', AULAS_PATH);
const aulaDoc = (db, id) => doc(db, 'artifacts', appId, 'public', 'data', AULAS_PATH, id);

// Ao agendar: atualiza o registro em aberto se houver (só ajuste antes do
// compromisso acontecer); senão cria um novo. Devolve o id do registro — no
// caso de AULA o caller grava em lead.currentAulaId.
export async function upsertScheduledAppointment({ db, lead, type = APPOINTMENT_RECORD_TYPES.AULA, fields }) {
  const isVisita = type === APPOINTMENT_RECORD_TYPES.VISITA;
  const patch = appointmentPatch(type, fields);
  const openId = isVisita
    ? await findOpenVisitaId(db, lead.id)
    : await findOpenAulaId(db, lead.currentAulaId);
  if (openId) {
    await updateDoc(aulaDoc(db, openId), patch);
    return openId;
  }
  const ref = await addDoc(aulasCol(db), { ...newRecordData(lead, type, patch), createdAt: serverTimestamp() });
  return ref.id;
}

// Visita sem `unit` no pedido (o Remarcar da Meta Diária, que não escolhe
// unidade) só troca a data e mantém a unidade do registro em aberto.
function appointmentPatch(type, fields) {
  return type === APPOINTMENT_RECORD_TYPES.VISITA
    ? { ...(fields.unit !== undefined && { unit: fields.unit || null }), scheduledFor: fields.scheduledFor || null }
    : {
        professorId: fields.professorId || null,
        professorName: fields.professorName || null,
        soloTraining: Boolean(fields.soloTraining),
        modality: fields.modality || null,
        scheduledFor: fields.scheduledFor || null,
        // Sem a chave no pedido (Remarcar da Meta, ponte do Stronizap), o registro mantém o freepass.
        ...(fields.freepassId !== undefined && { freepassId: fields.freepassId || null }),
        // A lista de professores vem só do Agendar da ficha; sem ela, o registro mantém a que tinha.
        ...(Array.isArray(fields.professorIds) && {
          professorIds: fields.professorIds.filter(Boolean),
          professorNames: (Array.isArray(fields.professorNames) ? fields.professorNames : []).map((n) => n || null),
        }),
      };
}

function newRecordData(lead, type, patch) {
  return aulaRecordFields({
    type,
    leadId: lead.id,
    leadName: lead.name || lead.nome || null,
    consultantId: lead.consultantId || null,
    consultantAuthUid: lead.consultantAuthUid || null,
    consultantName: lead.consultantName || null,
    status: AULA_STATUS.AGENDADA,
    ...patch,
  });
}

// O registro do Remarcar da Meta Diária sem gravar: a mesma regra do
// closeOpenAppointment e do upsertScheduledAppointment, mas sobre os registros
// do lead já lidos (`records`), para tudo entrar no lote do lead
// (logInteractions) e gravar junto ou nada. Antes eram gravações soltas antes
// do lote, e uma falha no meio deixava um registro sem o lead apontar para ele.
// `plan` é o recordPlanFor; `aula` e `visita` são os campos do registro do
// tipo agendado (null quando não é o tipo). Devolve o currentAulaId que o lead
// passa a guardar, os registros como ficam (o freepass reconta por eles) e
// `apply(batch)`.
export function rescheduleRecordWrites({ db, lead, plan, records, aula = null, visita = null }) {
  const list = (records || []).map((r) => ({ ...r }));
  const ops = [];
  const openOf = (type) => (type === APPOINTMENT_RECORD_TYPES.VISITA
    ? list.find((r) => !isAulaRecord(r) && r.status === AULA_STATUS.AGENDADA)
    : list.find((r) => r.id === lead.currentAulaId && r.status === AULA_STATUS.AGENDADA)) || null;

  if (plan?.close) {
    const open = openOf(plan.close.type);
    if (open && recordMatchesAppointment(open, lead)) {
      const { status } = plan.close;
      ops.push((b) => b.update(aulaDoc(db, open.id), { status, outcomeAt: serverTimestamp() }));
      Object.assign(open, { status, outcomeAt: new Date() });
    }
  }

  const upsert = (type, fields) => {
    const patch = appointmentPatch(type, fields);
    const open = openOf(type);
    if (open) {
      ops.push((b) => b.update(aulaDoc(db, open.id), patch));
      Object.assign(open, patch);
      return open.id;
    }
    const ref = doc(aulasCol(db));
    const data = newRecordData(lead, type, patch);
    ops.push((b) => b.set(ref, { ...data, createdAt: serverTimestamp() }));
    list.push({ id: ref.id, ...data });
    return ref.id;
  };

  let currentAulaId = lead.currentAulaId || null;
  let visitaId = null;
  if (aula) currentAulaId = upsert(APPOINTMENT_RECORD_TYPES.AULA, aula);
  if (visita && plan?.upsertVisita) visitaId = upsert(APPOINTMENT_RECORD_TYPES.VISITA, visita);
  return { currentAulaId, visitaId, records: list, apply: (batch) => ops.forEach((op) => op(batch)) };
}

// Compatibilidade: os chamadores de aula seguem com a assinatura antiga.
export const upsertScheduledAula = ({ db, lead, fields }) =>
  upsertScheduledAppointment({ db, lead, type: APPOINTMENT_RECORD_TYPES.AULA, fields });

// Fecha o registro em aberto de um tipo (a visita agendada do lead, ou a aula
// do currentAulaId) com o status dado e a hora do servidor. É o que o Remarcar
// da Meta Diária faz com o agendamento que não vai acontecer
// (rescheduleRecordPlan, em aulas.js). Registro já resolvido fica como está.
// Mesma guarda do applyOutcomeToAula: registro aberto com data diferente da do
// agendamento do lead pode ser histórico antigo, e não é fechado.
// Devolve o id fechado, ou null.
export async function closeOpenAppointment({ db, lead, type, status }) {
  const openId = type === APPOINTMENT_RECORD_TYPES.VISITA
    ? await findOpenVisitaId(db, lead.id)
    : await findOpenAulaId(db, lead.currentAulaId);
  if (!openId) return null;

  const snap = await getDoc(aulaDoc(db, openId));
  if (!recordMatchesAppointment(snap.exists() ? snap.data() : null, lead)) {
    console.warn('closeOpenAppointment: registro aberto de outra data; não fechado', { leadId: lead.id, aulaId: openId });
    return null;
  }

  await updateDoc(aulaDoc(db, openId), { status, outcomeAt: serverTimestamp() });
  return openId;
}

// O registro em stronix_aulas de um agendamento novo de visita ou aula pelo
// assistente da ficha (handleWizardConfirm), na regra do Remarcar da Meta
// Diária (recordPlanFor, em aulas.js): primeiro fecha o registro do agendamento
// que o lead tinha, quando ele não vai mais acontecer (com o desfecho que o
// lead tem, ou cancelado na troca de tipo), e depois move o registro em aberto
// do tipo novo ou abre um. A ponte com o Stronizap faz o mesmo numa transação
// (scheduleRecordChanges, em api/_zapSchedule.js): mudou aqui, mude lá.
// Best-effort como todo o dual-write: o passo que falha vai para o console e
// não derruba o agendamento do lead. Mensagem e ligação não têm registro.
// Devolve o currentAulaId que o lead passa a guardar: o registro da aula
// agendada, ou o que ele já tinha.
// `fresh` (só aula): o "Agendar" do cartão do freepass abre uma aula nova sem
// fechar nem mover a pendente, e devolve o id dela.
export async function recordNewAppointment({ db, lead, appointmentType, fields, fresh = false }) {
  const kept = lead.currentAulaId || null;
  if (appointmentType !== 'visita' && appointmentType !== 'aula_experimental') return kept;

  if (fresh && appointmentType === 'aula_experimental') {
    try {
      const record = aulaRecordFields({
        type: APPOINTMENT_RECORD_TYPES.AULA,
        leadId: lead.id,
        leadName: lead.name || lead.nome || null,
        consultantId: lead.consultantId || null,
        consultantAuthUid: lead.consultantAuthUid || null,
        consultantName: lead.consultantName || null,
        status: AULA_STATUS.AGENDADA,
        professorId: fields.professorId,
        professorName: fields.professorName,
        soloTraining: fields.soloTraining,
        modality: fields.modality,
        scheduledFor: fields.scheduledFor,
        freepassId: fields.freepassId,
      });
      const ref = await addDoc(aulasCol(db), { ...record, createdAt: serverTimestamp() });
      return ref.id;
    } catch (e) {
      console.error('recordNewAppointment (fresh) falhou', e);
      return kept;
    }
  }

  const plan = recordPlanFor(lead, { type: appointmentType, at: fields.scheduledFor });
  if (plan.close) {
    try {
      await closeOpenAppointment({ db, lead, ...plan.close });
    } catch (e) {
      console.error('closeOpenAppointment falhou', e);
    }
  }

  if (plan.upsertVisita) {
    try {
      await upsertScheduledAppointment({ db, lead, type: APPOINTMENT_RECORD_TYPES.VISITA, fields });
    } catch (e) {
      console.error('upsertScheduledAppointment (visita) falhou', e);
    }
    return kept;
  }
  try {
    return await upsertScheduledAula({ db, lead, fields });
  } catch (e) {
    console.error('upsertScheduledAula falhou', e);
    return kept;
  }
}

// Aula: atalho barato pelo ponteiro que já existia no lead.
async function findOpenAulaId(db, currentId) {
  if (!currentId) return null;
  const snap = await getDoc(aulaDoc(db, currentId));
  return snap.exists() && snap.data().status === AULA_STATUS.AGENDADA ? currentId : null;
}

// Visita: o lead ainda NÃO guarda ponteiro de visita (só passa a guardar no PR
// da virada), então o registro em aberto é achado por query em leadId.
async function findOpenVisitaId(db, leadId) {
  const snap = await getDocs(query(aulasCol(db), where('leadId', '==', leadId)));
  const open = snap.docs.find(
    (d) => !isAulaRecord(d.data()) && d.data().status === AULA_STATUS.AGENDADA
  );
  return open ? open.id : null;
}

// Ao marcar presença: aplica attended/no_show/cancelled no registro atual.
//
// GUARDA (auditoria de 30/07/2026): só carimba a aula que corresponde ao
// compromisso ATUAL do lead. O dual-write da remarcação é best-effort — quando
// ele falha, o caller mantém o currentAulaId antigo, que aponta para uma aula
// já resolvida. Sem esta checagem, o desfecho de hoje sobrescrevia um registro
// histórico verdadeiro e bagunçava a carteira do professor em silêncio.
// Divergiu, não grava e avisa no console: deixar de carimbar é perda pequena,
// reescrever histórico é perda grande.
const millisOf = (v) => {
  if (!v) return null;
  if (typeof v.toMillis === 'function') return v.toMillis();
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
};

export async function applyOutcomeToAula({ db, lead, outcome }) {
  const status = outcomeToAulaStatus(outcome);
  if (!status || !lead?.currentAulaId) return;

  const snap = await getDoc(aulaDoc(db, lead.currentAulaId));
  if (!snap.exists()) return;

  const aulaMs = millisOf(snap.data().scheduledFor);
  const compromissoMs = millisOf(lead.appointmentScheduledFor);
  if (aulaMs !== null && compromissoMs !== null && aulaMs !== compromissoMs) {
    console.warn('applyOutcomeToAula: currentAulaId aponta para outra data; desfecho não aplicado ao histórico', {
      leadId: lead.id, aulaId: lead.currentAulaId
    });
    return;
  }

  await updateDoc(aulaDoc(db, lead.currentAulaId), { status, outcomeAt: serverTimestamp() });
}

// Ao desfazer o desfecho (atalho reversível das Aulas): volta pra 'agendada'.
// A mesma conferência de data do applyOutcomeToAula: um currentAulaId que
// ficou apontando para a aula de outro dia não pode ter o desfecho dela
// apagado pelo desfazer de hoje.
export async function clearAulaOutcome({ db, lead }) {
  if (!lead?.currentAulaId) return;
  const snap = await getDoc(aulaDoc(db, lead.currentAulaId));
  if (!snap.exists()) return;
  const aulaMs = millisOf(snap.data().scheduledFor);
  const compromissoMs = millisOf(lead.appointmentScheduledFor);
  if (aulaMs !== null && compromissoMs !== null && aulaMs !== compromissoMs) {
    console.warn('clearAulaOutcome: currentAulaId aponta para outra data; desfecho do histórico mantido', {
      leadId: lead.id, aulaId: lead.currentAulaId
    });
    return;
  }
  await updateDoc(aulaDoc(db, lead.currentAulaId), { status: AULA_STATUS.AGENDADA, outcomeAt: null });
}

// Ao converter: marca a última aula atendida do lead como convertida.
// `carimbaProfessor` false é quando a venda já disse quem é o professor.
export async function markConvertingAula({ db, leadId, carimbaProfessor = true }) {
  if (!leadId) return;
  const snap = await getDocs(query(aulasCol(db), where('leadId', '==', leadId)));
  const aulas = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const chosen = pickConvertingAula(aulas);
  if (!chosen) return;
  await updateDoc(aulaDoc(db, chosen.id), { converted: true, convertedAt: serverTimestamp() });
  // Carteira do professor: ao converter, carimba no lead o professor da aula que
  // fechou a venda (a menos que seja treino solo / sem professor). Cobre os três
  // caminhos de conversão (ficha, ContractModal, Kanban) num lugar só.
  if (carimbaProfessor && chosen.professorId && !chosen.soloTraining) {
    // Lê o lead para a troca entrar no histórico (professorHistory.js). O
    // mesmo professor não regrava nada.
    const leadRef = doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, leadId);
    const leadSnap = await getDoc(leadRef);
    const lead = leadSnap.exists() ? leadSnap.data() : {};
    // Quem disse "Sem professor" fica sem: o da aula não entra no lugar.
    if (treinaSemProfessor(lead)) return;
    const patch = professorChangePatch(lead, chosen.professorId, chosen.professorName || null);
    if (patch) await updateDoc(leadRef, patch);
  }
}

// Ao desfazer a venda: desmarca a(s) aula(s) convertida(s) do lead. Filtro de
// converted client-side p/ não exigir índice composto (leadId+converted).
export async function unmarkConvertedAula({ db, leadId }) {
  if (!leadId) return;
  const snap = await getDocs(query(aulasCol(db), where('leadId', '==', leadId)));
  await Promise.all(
    snap.docs
      // Só aula tem conversão. Redundante hoje (pickConvertingAula já nunca
      // marca visita) e mantido como segunda trava contra dado legado.
      .filter((d) => isAulaRecord(d.data()) && d.data().converted)
      .map((d) => updateDoc(aulaDoc(db, d.id), { converted: false, convertedAt: null }))
  );
}
