// Regra pura da RENOVAÇÃO por marcos (checkpoints) configuráveis — a
// categoria RENOVACAO da Meta Diária. Substitui o antigo gatilho de
// threshold único (deriveLeadContractStatus === 'a_vencer') como condição de
// ENTRADA na Meta: o cliente aparece UMA vez em cada marco (ex.: 90/60/30
// dias antes de vencer), não todo dia.
//
// O status "A vencer" do SISTEMA (badge/anel em ClientsView, ficha, etc.)
// continua no `contractThresholdDays` (deriveLeadContractStatus, em
// contracts.js) — separado dos marcos daqui, não muda.
//
// Ver spec: docs/superpowers/specs/2026-07-23-meta-renovacao-checkpoints-design.md
//
// Campos do lead (resetam quando um novo contrato é criado — buildMatriculaWrites):
//   renewalHandledCheckpoints: number[] — marcos já tratados no ciclo atual.
//   renewalDeclined: boolean — "não renova neste ciclo".

import { getSafeDateOrNull, fromDateInputValue } from './dates.js';
import { deriveLeadContractStatus, CONTRACT_STATUS } from './contracts.js';
// A api/ lê este arquivo (o cartão do Stronizap): outcomeCorrection.js só chega
// a leads.js e dates.js, sem pacote (newLeadImports.test.js segue a cadeia).
import { echoContactOwnerCleared } from './outcomeCorrection.js';

// Default da academia (Regras gerais → Renovação de contrato → marcos).
export const DEFAULT_RENEWAL_CHECKPOINTS = [90, 60, 30];

// Por quantos dias DEPOIS do vencimento o cliente continua sendo cobrado como
// renovação. Passado isso ele é um inativo: a conversa deixa de ser "renove" e
// vira reativação, e a Meta Diária para de empurrar.
// 15 é o meio-termo: cobre quem atrasou o pagamento ou viajou, sem encher a
// meta de quem já saiu há meses. Ajustável em Configurações → Metas & ritmo.
export const DEFAULT_RENEWAL_GRACE_DAYS = 15;

export const normalizeRenewalGraceDays = (raw) => {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return DEFAULT_RENEWAL_GRACE_DAYS;
  return Math.min(Math.max(n, 0), 90);
};

// Tipo de follow-up gravado ao REAGENDAR um contato de renovação. O contato
// passa a viver na categoria Contatos da Meta Diária (dirigida por
// nextFollowUp), como um follow-up comum. 'Mensagem' é o canal-padrão que o
// app usa pra follow-up simples (mesmo default de commitNextContact em
// DailyGoalView) — normaliza pra categoria Contato (não vira visita/aula).
export const RENEWAL_RESCHEDULE_FOLLOWUP_TYPE = 'Mensagem';

const DAY_MS = 24 * 60 * 60 * 1000;

// Dias até o vencimento do contrato vigente (pode ser negativo se já venceu).
// null quando não há vigência gravada (currentContractEndsAt ausente/inválido).
export function daysToExpiryOf(endsAt, now = new Date()) {
  const end = getSafeDateOrNull(endsAt);
  if (!end) return null;
  const ref = getSafeDateOrNull(now) || new Date();
  return Math.ceil((end.getTime() - ref.getTime()) / DAY_MS);
}

// Marco ATIVO = o menor marco configurado que ainda cobre o prazo restante:
// min{ C ∈ checkpoints : C >= daysToExpiry }. null quando daysToExpiry não é
// finito, quando não há marcos válidos (>0), ou quando o prazo restante é
// maior que o MAIOR marco (o cliente ainda não entrou na janela de nenhum).
export function activeRenewalCheckpoint(daysToExpiry, checkpoints) {
  if (!Number.isFinite(daysToExpiry)) return null;
  const valid = (Array.isArray(checkpoints) ? checkpoints : [])
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  const candidates = valid.filter((c) => c >= daysToExpiry);
  if (!candidates.length) return null;
  return Math.min(...candidates);
}

// O contrato que o cartão do aluno renova sozinho (STRONIX Pay): ninguém liga
// para renovar. Quem grava é o servidor (api/_payRenovacao.js), com o id do
// contrato, então a marca deixa de valer sozinha quando o contrato muda.
export const renovaSozinho = (lead) => Boolean(lead?.renovacaoAutomatica && lead.renovacaoAutomatica === lead.currentContractId);

// Decide se o CLIENTE entra na categoria Renovação da Meta Diária hoje.
//   1. renewalDeclined → nunca mais entra neste ciclo (reseta só numa nova
//      matrícula/renovação — buildMatriculaWrites).
//   2. Contrato cancelado (currentContractStatus === 'cancelado') ou VENCIDO
//      (corte limpo no dia do vencimento — a cobrança passa para o funil
//      VENCIDOS, ver src/lib/expiredGoal.js) → mesmo efeito do declined: nada
//      a renovar. Guarda extra (não estava no texto literal da spec) para o
//      cliente não voltar pedindo renovação de um contrato que o próprio
//      consultor já cancelou pela ficha.
//   3. Entra se existir um marco ATIVO (ver activeRenewalCheckpoint) e ele
//      ainda não estiver em renewalHandledCheckpoints.
// Reagendar NÃO é mais tratado aqui: reagendar marca o marco atual como
// tratado (handled) e joga o contato pra categoria Contatos (via nextFollowUp)
// — ver renewalReschedule. Assim o cliente sai de Renovações no marco atual e
// só volta no PRÓXIMO marco (que ainda não está em handled).
export function shouldPromptRenewal(lead, now, checkpoints) {
  if (!lead) return false;
  if (lead.renewalDeclined) return false;
  if (lead.currentContractStatus === CONTRACT_STATUS.CANCELADO) return false;
  if (renovaSozinho(lead)) return false;
  // Contrato trancado não se renova: a vigência está congelada e volta a
  // correr na reativação.
  if (lead.currentContractStatus === CONTRACT_STATUS.TRANCADO) return false;

  const ref = getSafeDateOrNull(now) || new Date();

  // Corte limpo no vencimento: a partir do dia em que o contrato vence a
  // cobrança passa para o funil VENCIDOS (src/lib/expiredGoal.js). Sem isto os
  // dois funis cobrariam o mesmo cliente. Mesma fonte do "venceu" que a ficha
  // usa para mostrar INATIVO.
  if (deriveLeadContractStatus(lead, ref) === CONTRACT_STATUS.VENCIDO) return false;

  const daysToExpiry = daysToExpiryOf(lead.currentContractEndsAt, ref);

  const activeCheckpoint = activeRenewalCheckpoint(daysToExpiry, checkpoints);
  if (activeCheckpoint == null) return false;

  const handled = Array.isArray(lead.renewalHandledCheckpoints) ? lead.renewalHandledCheckpoints : [];
  return !handled.includes(activeCheckpoint);
}

// QUANDO e POR QUÊ do "Não vai renovar/voltar", com o motivo da mesma lista
// fixa do cancelamento (CONTRACT_CANCEL_REASONS). Quem não pergunta o motivo
// (o arrasto para a Perda no board) grava 'Outro'. Sem a data, o Operacional
// não sabe em que mês a recusa aconteceu.
export function renewalDeclineStamp({ reason = null, at = new Date() } = {}) {
  return {
    renewalDeclined: true,
    renewalDeclinedAt: at,
    renewalDeclineReason: reason || 'Outro'
  };
}

// Patch do desfecho "Não vai renovar": marca o ciclo como declinado, some o
// marco atual dos próximos marcos (idempotente) e grava quando e por quê
// (renewalDeclineStamp). NÃO mexe em status/lifecycleStage: perda de venda !=
// perda de funil.
export function renewalDecline(lead, activeCheckpoint, { reason = null, at = new Date() } = {}) {
  const handled = Array.isArray(lead?.renewalHandledCheckpoints) ? lead.renewalHandledCheckpoints : [];
  const next = (activeCheckpoint != null && !handled.includes(activeCheckpoint))
    ? [...handled, activeCheckpoint]
    : handled;
  return {
    ...renewalDeclineStamp({ reason, at }),
    renewalHandledCheckpoints: next
  };
}

// Desfaz a recusa (board: sair da Perda de volta para uma etapa ou um marco).
// Data e motivo saem junto com a flag, para uma recusa futura não herdar os
// desta. NÃO devolve o marco de renewalHandledCheckpoints: o consultor já
// conversou naquele marco, e quem pega o cliente de novo é o marco seguinte.
export function renewalUndoDecline() {
  return {
    renewalDeclined: false,
    renewalDeclinedAt: null,
    renewalDeclineReason: null
  };
}

// Patch do desfecho "Reagendar": o contato deixa de ser tarefa de Renovação e
// vira um follow-up comum na categoria Contatos, na data escolhida. Grava:
//   • nextFollowUp = data escolhida (dirige a categoria Contatos da Meta) +
//     nextFollowUpType genérico de contato (Mensagem).
//   • renewalHandledCheckpoints += activeCheckpoint (idempotente) → o MARCO
//     atual conta como RESOLVIDO, some de Renovações. Volta a Renovações só no
//     PRÓXIMO marco (ex.: 90 → 60), que ainda não está em handled.
//   • O dono do contato só muda quando o próximo contato era o eco de um
//     agendamento (echoContactOwnerCleared): aí o contato novo é do dono do
//     cliente. Um contato delegado de verdade continua com quem o recebeu.
// NÃO toca status/lifecycleStage: continua cliente (perda de venda != funil).
// Aceita Date ou string 'yyyy-mm-dd' (formato de <input type="date">).
//
// Nota: "Renovou" não tem builder aqui — fecha o RenewalOutcomeModal e abre
// o ContractModal (mode='renovacao') existente, que já reseta os campos
// de renovação ao gravar o novo contrato (buildMatriculaWrites).
export function renewalReschedule(lead, dateStr, activeCheckpoint, followUpType = RENEWAL_RESCHEDULE_FOLLOWUP_TYPE) {
  const date = dateStr instanceof Date ? dateStr : fromDateInputValue(dateStr);
  const handled = Array.isArray(lead?.renewalHandledCheckpoints) ? lead.renewalHandledCheckpoints : [];
  const next = (activeCheckpoint != null && !handled.includes(activeCheckpoint))
    ? [...handled, activeCheckpoint]
    : handled;
  return {
    nextFollowUp: date,
    nextFollowUpType: followUpType,
    renewalHandledCheckpoints: next,
    ...echoContactOwnerCleared(lead)
  };
}
