// As contas de Aulas e Visitas que as duas telas dividem (a do Stronilead e a da
// Gestão): a situação, o resultado e a data de cada compromisso.
import { ArrowUpRight, Ban, Clock, TrendingUp } from 'lucide-react';
import { getAppointmentOutcomeMeta, getLeadAppointmentDate, isLeadConverted } from './leads.js';
import { isUpgradeAppointment, upgradeClosed } from './apptUpgrade.js';

// Estado de comparecimento derivado do appointmentOutcome persistido no lead
// (ou de conversão legada). Helpers puros, fora do componente.
export function getApptAttendanceState(lead) {
  // BLINDAGEM: o desfecho persistido só vale para o compromisso ATUAL. Quando o
  // lead é remarcado, o desfecho antigo continua gravado no doc, e sem esta
  // checagem a tela mostrava "não veio" num compromisso que ainda nem
  // aconteceu. Só confia no desfecho registrado a partir do dia do compromisso
  // atual. Registro legado sem appointmentOutcomeAt segue valendo (não dá pra
  // datar, e mudar isso apagaria histórico verdadeiro da tela).
  const apptDate = getLeadAppointmentDate(lead);
  const outcomeAtMs = lead.appointmentOutcomeAt instanceof Date ? lead.appointmentOutcomeAt.getTime() : null;
  const outcomeIsCurrent =
    !apptDate || outcomeAtMs === null ||
    outcomeAtMs >= new Date(apptDate.getFullYear(), apptDate.getMonth(), apptDate.getDate()).getTime();
  const outcome = outcomeIsCurrent ? lead.appointmentOutcome : null;
  const meta = outcome ? getAppointmentOutcomeMeta(outcome) : null;
  if (meta) return { key: outcome, label: meta.label, icon: meta.icon, badgeClass: meta.badgeClass };
  // REMARCADO: existe desfecho, mas ele é anterior ao compromisso atual — ou
  // seja, a pessoa teve um resultado e o compromisso foi movido depois disso.
  // Antes isso caía em "Agendado" e a informação se perdia; dizer que foi
  // remarcado explica por que a linha voltou a ficar em aberto.
  if (!outcomeIsCurrent && lead.appointmentOutcome) {
    return { key: 'rescheduled', label: 'Remarcado', icon: '🔁', badgeClass: 'bg-brand-500/10 text-brand-700 dark:text-brand-300' };
  }
  // Sem desfecho explícito: se converteu, obviamente compareceu (legado). Não
  // vale para quem já era cliente na hora do compromisso (upgrade): ele ainda
  // pode nem ter vindo.
  if (isLeadConverted(lead) && !isUpgradeAppointment(lead)) {
    const a = getAppointmentOutcomeMeta('attended');
    return { key: 'attended', label: a.label, icon: a.icon, badgeClass: a.badgeClass };
  }
  const d = getLeadAppointmentDate(lead);
  if (d && d.getTime() < Date.now()) {
    return { key: 'pending', label: 'Aguardando desfecho', icon: '⏳', badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-400' };
  }
  return { key: 'scheduled', label: 'Agendado', icon: '📅', badgeClass: 'bg-brand-500/10 text-brand-700 dark:text-brand-300' };
}

export function getApptFinalState(lead, contratos) {
  // Quem já era cliente na hora do compromisso não "matriculou": é upgrade, e só
  // vira "feito" quando há contrato vendido depois do compromisso.
  if (isUpgradeAppointment(lead)) {
    return upgradeClosed(lead, contratos)
      ? { label: 'Upgrade feito', Icon: TrendingUp, tone: 'emerald' }
      : { label: 'Upgrade', Icon: ArrowUpRight, tone: 'brand' };
  }
  if (lead.status === 'Venda' || isLeadConverted(lead)) return { label: 'Matriculado', Icon: TrendingUp, tone: 'emerald' };
  if (lead.status === 'Perda') return { label: 'Perdido', Icon: Ban, tone: 'rose', reason: lead.lossReason };
  return { label: 'Em andamento', Icon: Clock, tone: 'slate' };
}

export function isApptSameDay(d, ref = new Date()) {
  if (!(d instanceof Date) || isNaN(d.getTime())) return false;
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth() && d.getDate() === ref.getDate();
}

export const DAY_MS = 86400000;

export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// "Hoje · 17:00" / "Amanhã · 08:00" / "Ontem · 10:00" / "10/07 · 15:00"
export function fmtApptDateLine(d) {
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(new Date()).getTime()) / DAY_MS);
  const day = diff === 0 ? 'Hoje'
    : diff === 1 ? 'Amanhã'
      : diff === -1 ? 'Ontem'
        : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  return `${day} · ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

// Rótulo da coluna Situação (Visitas) — texto exato do handoff, na cor do quadrado.
export const getSituacaoLabel = (attKey) =>
  attKey === 'attended' ? 'Compareceu'
    : attKey === 'no_show' ? 'Não compareceu'
      : attKey === 'rescheduled' ? 'Remarcado'
        : 'Agendado';

export const fromDateInput = (s) => {
  const [y, m, d] = String(s || '').split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
};
