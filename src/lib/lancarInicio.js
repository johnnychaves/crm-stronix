// src/lib/lancarInicio.js
// O passo Início da gaveta de lançamento (LancarContratoGaveta): a data de
// início, o encaixe com o contrato atual, as recusas da renovação e a faixa de
// vigência. É um ESPELHO da conta do ContractModal.jsx (das linhas de refDoc até
// startProblem): mantenha os dois iguais. O lancarInicioParidade.test.js monta o
// modal e compara a faixa dele com a saída daqui. Pura: devolve tudo que a tela
// mostra, e a tela não refaz conta.
import { buildMatriculaWrites, computeEndsAt, liveRenewalOf, renewalStartProblem } from './contracts.js';
import { calendarDaysBetween, fromDateInputValue, getSafeDateOrNull, toDateInputValue } from './dates.js';
import { SEAM_KIND, computeSeam, seamStart, seamWarning } from './renewal.js';
import { startStatusOf } from './contractModalView.js';

export const fmtDate = (d) => (d ? d.toLocaleDateString('pt-BR') : '—');
export const daysLabel = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

// Aviso do contrato que já tem renovação de pé: qual é e onde ver. O plano ou a
// data que faltarem saem da frase.
export const renewedAlreadyText = (renewal) => {
  const start = getSafeDateOrNull(renewal?.startsAt);
  const when = start
    ? `${calendarDaysBetween(start, new Date()) > 0 ? 'começou' : 'começa'} em ${fmtDate(start)}`
    : '';
  const detail = [renewal?.planName ? `Plano ${renewal.planName}` : '', when].filter(Boolean).join(', ');
  return `Este contrato já foi renovado${detail ? ` (${detail})` : ''}. Abra a ficha do cliente para ver o contrato novo.`;
};

// `modo`: 'emendar' | 'hoje' | 'outra', ou null para o padrão (emendar, quando há
// contrato vigente a emendar; senão hoje). `value` e `adicionais` são os do ContractModal
// (o plano com o desconto e as linhas dos adicionais), para a prévia do encurtamento passar o
// mesmo que a gravação. `dataCustom`: texto AAAA-MM-DD do campo
// "Outra data", ou null para o padrão.
export function inicioDoLancamento({
  lead, mode = 'matricula', currentContract = null, renewedFromId = null, contratos = [], plan = null,
  modo = null, dataCustom = null, appUser = null, agora = new Date(), value = null, adicionais = [],
} = {}) {
  const isRenewal = mode === 'renovacao';
  // O documento do contrato atual: a ficha passa, e a Meta Diária e o Kanban não.
  const currentDoc = currentContract || (contratos || []).find((c) => c.id === lead?.currentContractId) || null;
  // Na renovação, fim, início e status saem do mesmo documento que a gravação usa;
  // sem ele, e na matrícula, vale o resumo do lead (que pode estar velho).
  const refDoc = isRenewal && currentDoc?.id && currentDoc.id === lead?.currentContractId ? currentDoc : null;
  const refEnd = getSafeDateOrNull(refDoc ? refDoc.endsAt : lead?.currentContractEndsAt);
  const refStart = refDoc
    ? getSafeDateOrNull(refDoc.startsAt) || getSafeDateOrNull(refDoc.createdAt)
    : getSafeDateOrNull(lead?.currentContractStartsAt);
  const refStatus = refDoc ? refDoc.status : lead?.currentContractStatus;
  const refValue = Number(lead?.currentContractValue) || 0;
  const refDaysLeft = refEnd ? Math.ceil((refEnd.getTime() - agora.getTime()) / 86400000) : null;
  // Emendar só faz sentido com contrato vigente.
  const emendaDate = isRenewal ? seamStart(refEnd) : null;

  const modoAtual = modo === 'emendar' && !emendaDate ? 'hoje' : (modo ?? (emendaDate ? 'emendar' : 'hoje'));
  const dataAtual = dataCustom ?? toDateInputValue(emendaDate || agora);
  const startsAt = modoAtual === 'emendar' ? emendaDate : modoAtual === 'hoje' ? agora : fromDateInputValue(dataAtual);
  const planMonths = Number(plan?.durationMonths) || 0;
  const endsAt = plan && startsAt ? computeEndsAt(startsAt, planMonths) : null;

  const renewFromId = isRenewal ? (renewedFromId || lead?.currentContractId || null) : null;
  // O que a gravação faz com o contrato atual, pela própria função que grava (é ela
  // que diz se ele é encurtado e até quando).
  const previewFor = (at) => buildMatriculaWrites({
    lead, plan, value: value ?? (Number(plan?.value) || 0), startsAt: at, appUser, mode, renewedFromId: renewFromId, previousContract: currentDoc, adicionais,
  });
  const shortenTo = isRenewal && plan && startsAt ? previewFor(startsAt).previousPatch?.endsAt || null : null;

  const seam = isRenewal ? computeSeam(refEnd, startsAt) : null;
  const startOfToday = new Date(agora); startOfToday.setHours(0, 0, 0, 0);
  const offsetDays = startsAt ? (calendarDaysBetween(startOfToday, startsAt) || 0) : 0;
  const severe = isRenewal && seam?.kind === SEAM_KIND.SOBREPOSICAO;
  // Na sobreposição, o aviso só promete encurtar o atual quando a gravação encurta.
  const warning = isRenewal
    ? severe && !shortenTo
      ? `O contrato atual continua até ${fmtDate(refEnd)}, e os dois valem juntos por ${daysLabel(seam.overlapDays)}.`
      : seamWarning(seam, startsAt)
    : offsetDays < 0
      ? `Matrícula retroativa. A vigência começa em ${fmtDate(startsAt)}, então ${Math.abs(offsetDays)} ${Math.abs(offsetDays) === 1 ? 'dia já terá passado' : 'dias já terão passado'} quando o contrato for criado.`
      : offsetDays > 0
        ? `A vigência só começa em ${fmtDate(startsAt)}. Até lá, o cliente não conta como ativo nos relatórios.`
        : null;

  // Renovação que não pode ser gravada: contrato trancado ou cancelado, que ainda
  // não começou, início a menos de dois dias do início do renovado, ou já renovado.
  const liveRenewal = isRenewal ? liveRenewalOf(renewFromId, contratos) : null;
  const startProblem = isRenewal
    ? renewalStartProblem({ status: refStatus, startsAt: refStart }, startsAt)
      || (liveRenewal ? renewedAlreadyText(liveRenewal) : null)
    : null;

  // O cartão "Hoje": quantos dias do atual ele toma, e se a gravação o encurtaria.
  const todaySeam = isRenewal && refEnd ? computeSeam(refEnd, agora) : null;
  const todayOverlap = todaySeam?.kind === SEAM_KIND.SOBREPOSICAO ? todaySeam.overlapDays : 0;
  const todayShortens = Boolean(todayOverlap && plan && previewFor(agora).previousPatch);

  const startStatus = startStatusOf({ problem: startProblem, warning, severe, startsAt, endsAt, seam, planMonths });
  return {
    isRenewal, currentDoc, refEnd, refStart, refStatus, refValue, refDaysLeft, emendaDate, modo: modoAtual, dataCustom: dataAtual,
    startsAt, endsAt, planMonths, renewFromId, shortenTo, seam, warning, severe, startProblem, todayOverlap, todayShortens, startStatus,
  };
}
