// As contas do cartão do freepass que corre, na aba Contratos da ficha: quanto
// já foi, o que falta agendar e as aulas numeradas. Puro: as duas telas
// (Stronilead e STRONIX Gestão) só desenham.
import { AULA_STATUS } from './aulas.js';
import { aulasCountText, shortDay } from './aulasPlan.js';
import { calendarDaysBetween, getSafeDateOrNull } from './dates.js';
import { SOLO_TRAINING_LABEL } from './professores.js';
import { FREEPASS_KINDS, freepassShortText } from './visitante.js';

const ddmm = (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const hhmm = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const cap = (t) => t.charAt(0).toLocaleUpperCase() + t.slice(1);

export function elapsedPct(fp, now) {
  if (fp.kind === FREEPASS_KINDS.AULAS) return Math.round(((fp.aulas || 0) / fp.total) * 100);
  const passed = calendarDaysBetween(fp.startsAt, now) + 1;
  return Math.max(0, Math.min(100, Math.round((passed / fp.total) * 100)));
}

// O andamento e, embaixo, o fim ou o que
// falta. No por aulas com vaga, o que falta agendar vem em cima.
export function progressOf(fp, now) {
  if (fp.kind === FREEPASS_KINDS.AULAS) {
    const aulas = fp.aulas || 0;
    const free = Math.max(0, fp.total - aulas);
    if (free) return { main: `${aulasCountText(free)} a agendar`, sub: `${aulas} de ${fp.total} agendadas` };
    const end = getSafeDateOrNull(fp.endsAt);
    return { main: `${aulas} de ${fp.total} aulas agendadas`, sub: end ? `até ${ddmm(end)}` : '' };
  }
  const end = getSafeDateOrNull(fp.endsAt);
  return { main: cap(freepassShortText(fp, now)), sub: end ? `até ${ddmm(end)}` : '' };
}

export function aulaText(a) {
  const at = getSafeDateOrNull(a.scheduledFor);
  const who = a.soloTraining ? SOLO_TRAINING_LABEL : a.professorName ? `Prof. ${a.professorName}` : '';
  return [at ? `${shortDay(at)} às ${hhmm(at)}` : 'Sem dia', who].filter(Boolean).join(' · ');
}

// As aulas do freepass (os registros com o freepassId dele, em ordem de data)
// numeradas, as vagas que faltam agendar e os dias das outras aulas, que o
// Remarcar não pode repetir. A cancelada fica sem número: devolveu a vaga.
export function aulasDoFreepass(freepass, aulas = []) {
  let n = 0;
  const rows = aulas.map((a) => ({ a, number: a.status === AULA_STATUS.CANCELLED ? null : ++n }));
  const free = freepass.kind === FREEPASS_KINDS.AULAS ? Math.max(0, freepass.total - (freepass.aulas ?? 0)) : 0;
  return {
    rows,
    vagas: Array.from({ length: free }, (_, k) => n + k + 1),
    takenBut: (id) => rows.filter((r) => r.number && r.a.id !== id).map((r) => getSafeDateOrNull(r.a.scheduledFor)).filter(Boolean),
  };
}
