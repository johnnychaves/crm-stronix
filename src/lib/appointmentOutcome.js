// Escrita do desfecho de um agendamento (visita/aula) — fonte ÚNICA para os
// lugares que confirmam presença na Meta Diária: a Agenda de hoje e a correção
// do "Feitos hoje". O desfecho do bloco Agora grava pelo handleOutcome do
// DailyGoalView, que usa a mesma regra de promoção (planPromotion).
//
// A rule de leads permite qualquer membro do tenant dar UPDATE desde que o
// DONO (consultantAuthUid) fique inalterado — este helper nunca o toca, então
// funciona mesmo quando quem marca não é o dono (agenda compartilhada). O
// crédito da Meta vem da interaction daily_goal_done, e o autor não importa:
// a marca grava quem tem a tarefa na hora (goalOwnerId, do goalOwnerFields em
// src/lib/leads.js), o dono do lead ou o consultor que agendou a visita ou a
// aula no lead dele, e o crédito fica com essa pessoa mesmo que o próximo
// agendamento passe a tarefa do lead para outra.
//
// O que o Compareceu e o Cancelou mudam no lead é o consumedFields
// (outcomeCorrection.js): tira o eco do agendamento no próximo contato e, no
// Cancelou, o agendamento, e o Cancelou grava o newLeadHandledAt, que tira o
// lead novo da regra de Atrasados (newLeadDueOf). Mesma regra para lead e
// cliente. Caminho novo que cancele um agendamento passa pelo consumedFields,
// senão o lead novo volta a Atrasados contado do cadastro.
//
// Flags:
//   promote — em comparecimento de visita/aula, empurra o lead para a etapa
//     "Negociação" do funil e guarda de onde ele saiu (appointmentPromotedFrom).
//   writeGoalDone — grava a interaction daily_goal_done (crédito da Meta).
//     A agenda passa false quando a categoria já foi concluída hoje, p/ não
//     duplicar a marca no feed a cada clique.
//   correction — a marca do dia é de correção: texto "↩️ Desfecho corrigido" e
//     outcomeCorrection: true.
//   extraPatch — campos a mais no mesmo updateDoc do lead (a correção manda a
//     volta da etapa e do próximo contato).
//
// Correção (correctAppointmentOutcome): regras puras em outcomeCorrection.js.

import { doc, collection, updateDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { stageChangeFields } from './stageMove.js';
import { appId, LEADS_PATH, INTERACTIONS_PATH } from './firebase.js';
import {
  APPOINTMENT_OUTCOMES,
  getAppointmentOutcomeMeta,
  getInteractionSecurityFields,
  outcomeAppliesToAula,
  goalOwnerFields
} from './leads.js';
import { applyOutcomeToAula, clearAulaOutcome } from './aulasWrites.js';
import { logInteraction } from './interactions.js';
import { withBucket } from './leadDerived.js';
import { marcaDeOutroDia, nomeDoDesfecho } from './desfechoAtrasado.js';
import { planPromotion, planAttendedUndo, correctionText, revertStageText, consumedFields } from './outcomeCorrection.js';

const leadRef = (db, id) => doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, id);

// Desmarca o desfecho (volta para "aguardando"). Só zera os campos de
// desfecho no lead, mais o que vier em extraPatch (a correção manda a volta
// da etapa e do próximo contato). A marca daily_goal_done do dia (se houver)
// não é apagada aqui (delete de interaction é restrito ao dono/admin pela
// rule); some sozinha na virada do dia. Preserva o DONO, então funciona para
// qualquer membro do tenant.
export async function clearAppointmentOutcome({ db, lead, categorySlug = null, extraPatch = null }) {
  await updateDoc(leadRef(db, lead.id), {
    ...(extraPatch || {}),
    appointmentOutcome: null,
    appointmentOutcomeAt: null,
    appointmentOutcomeBy: null
  });
  // Dual-write best-effort: só desfecho de aula toca o histórico (guarda #1).
  if (outcomeAppliesToAula(categorySlug)) {
    try { await clearAulaOutcome({ db, lead }); } catch (e) { console.error('clearAulaOutcome falhou', e); }
  }
}

export async function writeAppointmentOutcome({
  db,
  lead,
  outcome,
  categorySlug,
  appUser,
  statuses = null,
  promote = true,
  writeGoalDone = true,
  sourceLabel = 'Meta Diária',
  correction = false,
  extraPatch = null
}) {
  if (!APPOINTMENT_OUTCOMES.includes(outcome)) {
    throw new Error(`Desfecho inválido: ${outcome}`);
  }
  const meta = getAppointmentOutcomeMeta(outcome);
  const categoryLabel = nomeDoDesfecho(lead, categorySlug);
  const { toStatus, promotedFrom } = planPromotion({ lead, outcome, categorySlug, statuses, promote });

  const leadUpdate = {
    ...(extraPatch || {}),
    appointmentOutcome: outcome,
    appointmentOutcomeAt: serverTimestamp(),
    appointmentOutcomeBy: appUser.authUid || appUser.id || null,
    appointmentPromotedFrom: promotedFrom
  };
  if (toStatus) {
    leadUpdate.status = toStatus;
    leadUpdate.statusEnteredAt = serverTimestamp();
  }
  // Comparecimento PRESERVA o agendamento (appointmentScheduledFor+appointmentType)
  // para a pessoa NUNCA sumir da tela Visitas/Aulas e o desfecho refletir lá e na
  // Meta (regra do Johnny). Tira só o eco do agendamento no próximo contato.
  // Cancelamento remove o compromisso de vez.
  Object.assign(leadUpdate, consumedFields(outcome, lead));
  // O lead, a marca do dia e a troca de fase vão num lote só. Separados, a
  // marca que falhava deixava o lead com "Compareceu" e a tarefa pendente, e a
  // nova tentativa pela Agenda não gravava nada (o desfecho já era o mesmo).
  const interactionsCol = collection(db, 'artifacts', appId, 'public', 'data', INTERACTIONS_PATH);
  const both = writeGoalDone && Boolean(toStatus);
  const batch = writeBatch(db);
  batch.update(leadRef(db, lead.id), leadUpdate);
  if (writeGoalDone) {
    batch.set(doc(interactionsCol), {
      ...(both ? { batchSeq: 0 } : {}),
      leadId: lead.id,
      consultantName: appUser.name,
      ...getInteractionSecurityFields(lead, appUser),
      text: correction
        ? correctionText({ outcome, sourceLabel, categoryLabel })
        : `${meta.icon} ${meta.label} — ${sourceLabel} (${categoryLabel})`,
      type: 'daily_goal_done',
      dailyGoalCategory: categorySlug,
      ...goalOwnerFields(lead, categorySlug),
      // O desfecho de outro dia fecha o Atrasado do dono do lead.
      ...marcaDeOutroDia(lead, categorySlug),
      appointmentOutcome: outcome,
      ...(correction ? { outcomeCorrection: true } : {}),
      createdAt: serverTimestamp()
    });
  }
  if (toStatus) {
    batch.set(doc(interactionsCol), {
      ...(both ? { batchSeq: 1 } : {}),
      leadId: lead.id,
      consultantName: appUser.name,
      ...getInteractionSecurityFields(lead, appUser),
      text: `Fase alterada para [${toStatus}] após comparecimento em ${categoryLabel}.`,
      type: 'status_change',
      ...stageChangeFields(lead, toStatus),
      createdAt: serverTimestamp()
    });
  }
  await batch.commit();
  // Dual-write best-effort: SÓ desfecho de aula toca o histórico de aulas
  // (guarda #1 — desfecho de visita não pode mexer numa aula antiga do lead).
  if (outcomeAppliesToAula(categorySlug)) {
    try { await applyOutcomeToAula({ db, lead, outcome }); } catch (e) { console.error('applyOutcomeToAula falhou', e); }
  }

  return { promoted: Boolean(toStatus), negStatusName: toStatus };
}

// Corrige o desfecho de hoje, pela Agenda de hoje ou pelo "Feitos hoje".
//   from: o desfecho gravado ('attended' ou 'no_show')
//   to  : 'attended', 'no_show', ou null para desfazer
// Trocar para Compareceu é um Compareceu comum, com a marca de correção.
// Trocar para Não compareceu e desfazer tiram o que o Compareceu fez: a etapa
// e a limpeza do próximo contato (planAttendedUndo). A marca de correção é
// uma daily_goal_done: o relatório de visitas fica com o último desfecho do
// dia (visitOutcomesByLead) e o Operacional não conta de novo a tarefa da
// mesma pessoa no mesmo dia (tasksByType). Desfazer não grava marca, como antes.
// A marca de correção passa pelo writeAppointmentOutcome, como a primeira
// marcação da agenda, para o crédito ficar com o dono da tarefa e não com quem
// clicou. Só o status_change da volta da etapa vai por logInteraction,
// que registra quem corrigiu (e status_change não conta como tarefa).
export async function correctAppointmentOutcome({
  db,
  lead,
  from,
  to,
  categorySlug,
  appUser,
  statuses = null,
  isClient = false,
  sourceLabel = 'Meta Diária'
}) {
  if (from === to) return { revertedTo: null, promotedTo: null };
  if (to === 'attended') {
    const { negStatusName } = await writeAppointmentOutcome({
      db, lead, outcome: 'attended', categorySlug, appUser, statuses,
      promote: !isClient, writeGoalDone: true, sourceLabel, correction: true
    });
    return { revertedTo: null, promotedTo: negStatusName };
  }
  if (to !== 'no_show' && to !== null) throw new Error(`Correção inválida: ${to}`);

  const { patch, revertedTo } = planAttendedUndo({ lead, fromOutcome: from, isClient });
  // lifecycleBucket só recalcula quando a etapa muda.
  const bucketed = (p) => (p.status ? withBucket(p, lead) : p);

  if (to === 'no_show') {
    await writeAppointmentOutcome({
      db, lead, outcome: 'no_show', categorySlug, appUser, statuses,
      promote: false, writeGoalDone: true, sourceLabel, correction: true,
      extraPatch: bucketed(patch)
    });
  } else {
    await clearAppointmentOutcome({ db, lead, categorySlug, extraPatch: bucketed(patch) });
  }

  if (revertedTo) {
    await logInteraction(db, lead, appUser, {
      text: revertStageText(revertedTo),
      type: 'status_change',
      ...stageChangeFields(lead, revertedTo)
    });
  }
  return { revertedTo, promotedTo: null };
}
