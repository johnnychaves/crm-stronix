// Agendamentos do CRM, pela coleção stronix_aulas (visitas e aulas). Puro.
// Aula e visita se separam por isAulaRecord, nunca por where no `type`: o
// registro antigo não tem o campo (src/lib/aulas.js). Os registros chegam com
// scheduledFor e createdAt em Date (o hook converte). O desfecho da visita vem
// do espelho do lead, quando ele é do mesmo agendamento, ou da linha do tempo
// (effectiveStatus), porque o app ainda não o grava no registro.

import { AULA_STATUS, isAulaRecord, isSoloTrainingRecord, outcomeToAulaStatus } from '../aulas.js';
import { getSafeDateOrNull } from '../dates.js';
import { DAILY_GOAL_CATEGORIES } from '../leads.js';
import { pct, rankCounts } from './stats.js';
import { firstEnrolledAtOf } from './cohort.js';

const inWindow = (d, start, end) => d instanceof Date && d >= start && d < end;

// Instante em que o agendamento foi marcado: o mais cedo entre createdAt e a
// data marcada. Os backfills gravaram createdAt no dia em que rodaram, depois
// da data de muitos registros, e um agendamento nunca é marcado depois da
// própria data. O registro da carga inicial não tem createdAt: vale a data.
function bookedAt(r) {
  const created = r?.createdAt || null;
  const when = r?.scheduledFor || null;
  if (created && when) return created < when ? created : when;
  return created || when;
}

// Desfechos de visita pela linha do tempo: leadId → [{ at (ms), status }] em
// ordem, sem repetir id. O app ainda não grava o desfecho no registro da
// visita (applyOutcomeToAula só vale para aula), mas a Meta e a tela de
// Visitas registram cada desfecho numa interação daily_goal_done de
// visita_hoje (appointmentOutcome.js). O reagendamento fica fora
// (outcomeToAulaStatus): sem desfecho, ele move o registro; com desfecho, o
// registro fecha com ele antes de o agendamento novo abrir outro
// (rescheduleRecordPlan, em aulas.js).
export function visitOutcomesByLead(interactions) {
  const map = new Map();
  const seen = new Set();
  (interactions || []).forEach((i) => {
    // O desfecho marcado noutro dia fecha o Atrasado e diz o compromisso no
    // outcomeCategory (marcaDeOutroDia, em desfechoAtrasado.js).
    if (i?.type !== 'daily_goal_done' || (i.outcomeCategory || i.dailyGoalCategory) !== DAILY_GOAL_CATEGORIES.VISITA_HOJE) return;
    const status = outcomeToAulaStatus(i.appointmentOutcome);
    if (!status || !i.leadId || !(i.createdAt instanceof Date)) return;
    if (i.id) {
      if (seen.has(i.id)) return;
      seen.add(i.id);
    }
    const list = map.get(i.leadId) || [];
    list.push({ at: i.createdAt.getTime(), status });
    map.set(i.leadId, list);
  });
  map.forEach((list) => list.sort((a, b) => a.at - b.at));
  return map;
}

// Desfecho que o próprio lead guarda para o registro: vale quando o
// agendamento do lead (appointmentScheduledFor) é o mesmo instante do registro
// e o desfecho é "veio" ou "não veio". Todo desfecho grava o lead. A correção
// pela Meta (correctAppointmentOutcome, desde 29/09/2026) também grava uma
// marca daily_goal_done com outcomeCorrection, então a linha do tempo fica com
// o último desfecho mesmo depois de remarcar. Correção de antes disso chegava
// só ao lead. O cancelamento limpa o appointmentScheduledFor e segue pela
// linha do tempo.
const MIRROR_OUTCOMES = new Set(['attended', 'no_show']);
function mirrorStatusOf(r, lead) {
  if (!MIRROR_OUTCOMES.has(lead?.appointmentOutcome)) return null;
  const at = getSafeDateOrNull(lead.appointmentScheduledFor);
  return at && at.getTime() === r.scheduledFor.getTime() ? outcomeToAulaStatus(lead.appointmentOutcome) : null;
}

// Desfecho desfeito: o agendamento do lead (appointmentScheduledFor) é o
// mesmo instante do registro e o desfecho do lead está vazio. O único caminho
// que limpa o desfecho e mantém o instante é o desfazer
// (clearAppointmentOutcome, em appointmentOutcome.js), e ele não apaga a
// marca do dia na linha do tempo: a visita volta a esperar o desfecho. O
// agendamento novo também nasce sem desfecho, com o lead e o registro já na
// data nova, e o status do registro vale do mesmo jeito. "Reagendado" segue
// pela linha do tempo.
const EMPTY_OUTCOMES = new Set([undefined, null, '']);
function undoneOnLead(r, lead) {
  if (!lead || !EMPTY_OUTCOMES.has(lead.appointmentOutcome)) return false;
  const at = getSafeDateOrNull(lead.appointmentScheduledFor);
  return Boolean(at) && at.getTime() === r.scheduledFor.getTime();
}

// Status que vale nas contas. A visita que segue "agendada" no registro
// assume o desfecho do espelho do lead do mesmo agendamento (mirrorStatusOf).
// Com o espelho do mesmo agendamento sem desfecho, fica como está
// (undoneOnLead). Sem nenhum dos dois, o último desfecho do lead registrado na
// linha do tempo no dia marcado ou no seguinte (do início do dia marcado até
// dois dias depois, em horário local), para a correção ganhar: "Veio" no dia,
// corrigido para "Faltou" no dia seguinte, conta como falta. Sem desfecho
// nessa janela, fica como está. O cancelamento registrado em outro dia não
// aparece e o registro segue "agendada": limite conhecido até o app gravar o
// desfecho no próprio registro.
export function effectiveStatus(r, visitOutcomes, lead = null) {
  if (isAulaRecord(r) || r.status !== AULA_STATUS.AGENDADA || !(r.scheduledFor instanceof Date)) return r.status;
  const mirror = mirrorStatusOf(r, lead);
  if (mirror) return mirror;
  if (undoneOnLead(r, lead)) return r.status;
  if (!visitOutcomes) return r.status;
  const d = r.scheduledFor;
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const to = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 2).getTime();
  // A lista vem em ordem de registro (visitOutcomesByLead): fica o último.
  let hit = null;
  (visitOutcomes.get(r.leadId) || []).forEach((o) => { if (o.at >= from && o.at < to) hit = o; });
  return hit ? hit.status : r.status;
}

// Agendamentos do mês (spec §4, faixa): scheduledFor em [start, end), sem os
// cancelados. Pessoa e funil saem do lead do registro. Um reagendamento sem
// desfecho move o registro, então ele não conta duas vezes; com desfecho, o
// registro antigo fecha e conta no mês dele. O agendamento com data a partir
// da primeira matrícula (firstEnrolledAtOf, como na safra: quem virou cliente
// sem contrato só tem o convertedAt) não é funil de lead e fica fora: a aula
// de upgrade e o registro de visita reaproveitado, que guarda o createdAt de
// quando a pessoa ainda era lead (upsertScheduledAppointment acha o registro
// em aberto e só troca a data). O que foi marcado depois da matrícula também
// tem data depois dela, então a data basta.
export function appointmentsOf(records, opts) {
  let came = 0;
  let missed = 0;
  let pending = 0;
  appointmentRowsOf(records, opts).forEach(({ status }) => {
    if (status === AULA_STATUS.ATTENDED) came += 1;
    else if (status === AULA_STATUS.NO_SHOW) missed += 1;
    else pending += 1;
  });
  const decided = came + missed;
  return { total: came + missed + pending, came, missed, pending, decided, rate: pct(came, decided) };
}

// Os agendamentos que o appointmentsOf conta, um por um, na regra dele
// (comentário acima): o registro, o lead do registro e o status que vale. Os
// Relatórios mostram a lista, e a contagem do painel soma o que esta função
// devolve.
export function appointmentRowsOf(records, { start, end, leadOf, inScope, visitOutcomes = null }) {
  const out = [];
  const seen = new Set();
  (records || []).forEach((r) => {
    if (!r?.id || seen.has(r.id)) return;
    seen.add(r.id);
    if (!inWindow(r.scheduledFor, start, end)) return;
    const lead = leadOf(r.leadId);
    const status = effectiveStatus(r, visitOutcomes, lead);
    if (status === AULA_STATUS.CANCELLED) return;
    if (!inScope(lead)) return;
    const enrolledAt = firstEnrolledAtOf(lead);
    if (enrolledAt && r.scheduledFor >= enrolledAt) return;
    out.push({ record: r, lead, status });
  });
  return out;
}

// Registros por lead, sem repetir id, com a primeira cópia de cada um: quem
// chama passa a cópia mais nova primeiro (metrics.js). Serve aos marcos da
// safra, que olham todos os meses carregados.
export function recordsByLeadOf(records) {
  const map = new Map();
  const seen = new Set();
  (records || []).forEach((r) => {
    if (!r?.leadId || !r.id || seen.has(r.id)) return;
    seen.add(r.id);
    const list = map.get(r.leadId) || [];
    list.push(r);
    map.set(r.leadId, list);
  });
  return map;
}

// Agendamento em aberto no próprio lead (o espelho do registro atual).
// Reagendado continua em aberto; atendido, falta e cancelado não.
const OPEN_OUTCOMES = new Set([undefined, null, '', 'rescheduled']);
const hasOpenAppointment = (lead) =>
  Boolean(getSafeDateOrNull(lead?.appointmentScheduledFor)) && OPEN_OUTCOMES.has(lead?.appointmentOutcome);

// Marcos da safra no instante asOf (spec §4, "Funil por marcos"). Agendou: tem
// registro não cancelado marcado até asOf, de qualquer mês carregado, ou, sem
// corte, um agendamento em aberto no próprio lead, que cobre a aula marcada
// para depois dos meses carregados. Com corte (safra acompanhada até um
// instante antes de agora) o espelho do lead fica de fora, porque ele é o
// retrato de hoje. Compareceu: tem registro attended com data até asOf e antes
// da primeira matrícula. Quem compareceu também agendou. O status da visita é
// o efetivo, com o espelho do lead da safra e o desfecho da linha do tempo
// (effectiveStatus). O registro marcado na primeira matrícula do lead ou
// depois dela fica fora, como em appointmentsOf: a aula de quem já matriculou
// (upgrade) não é funil de lead. O registro de visita reaproveitado depois da
// matrícula (upsertScheduledAppointment só troca a data) guarda o createdAt de
// quando a pessoa era lead e segue valendo no agendou, mas a data dele já é a
// da visita nova: por isso o compareceu também pede a data antes da matrícula.
export function cohortMilestones(cohort, opts) {
  let sched = 0;
  let came = 0;
  (cohort || []).forEach((l) => {
    const m = cohortMilestoneOf(l, opts);
    if (m.booked) sched += 1;
    if (m.attended) came += 1;
  });
  return { sched, came };
}

// Marcos de um lead da safra no instante asOf, na regra do cohortMilestones
// (comentário acima): agendou e compareceu. Os Relatórios mostram os dois lead
// por lead, e a contagem do painel soma o que esta função devolve.
export function cohortMilestoneOf(l, { asOf, cut, recordsByLead, visitOutcomes = null }) {
  const enrolledAt = firstEnrolledAtOf(l);
  const recs = (recordsByLead.get(l.id) || [])
    .filter((r) => !(enrolledAt && bookedAt(r) && bookedAt(r) >= enrolledAt))
    .map((r) => ({ r, status: effectiveStatus(r, visitOutcomes, l) }));
  const attended = recs.some(({ r, status }) => status === AULA_STATUS.ATTENDED && r.scheduledFor
    && r.scheduledFor <= asOf && !(enrolledAt && r.scheduledFor >= enrolledAt));
  const booked = attended
    || recs.some(({ r, status }) => status !== AULA_STATUS.CANCELLED && bookedAt(r) && bookedAt(r) <= asOf)
    // O espelho do lead não diz quando foi marcado: com o lead já matriculado,
    // ele é a aula de cliente, que os registros (bookedAt >= enrolledAt) e o
    // appointmentsOf já deixam de fora.
    || (!cut && !enrolledAt && hasOpenAppointment(l));
  return { booked, attended };
}

// A regra do treino sozinho mora em aulas.js, porque as contas do perfil do
// professor (src/lib/professor/) não podem importar este arquivo.
export { isSoloTrainingRecord };

// Aulas experimentais por professor, da academia inteira (spec §4): registros
// de aula, sem visitas, marcados em [start, end). Realizadas = attended,
// faltas = no_show, matrículas = realizada com `converted` (pickConvertingAula
// marca a última aula atendida antes da matrícula), modalidade das realizadas.
// "Treina sozinho" (soloTraining ou sem professor) vai à parte, fora do
// ranking. Professor sem realizada nem falta no mês não aparece.
export function professorsOf(records, { start, end }) {
  const byProf = new Map();
  let solo = null;
  const seen = new Set();
  const bucket = (id, name, isSolo) => ({ id, name, solo: isSolo, done: 0, missed: 0, enrolled: 0, mods: new Map() });
  (records || []).forEach((r) => {
    if (!r?.id || seen.has(r.id) || !isAulaRecord(r) || !inWindow(r.scheduledFor, start, end)) return;
    seen.add(r.id);
    let b;
    if (isSoloTrainingRecord(r)) {
      if (!solo) solo = bucket(null, 'Treina sozinho', true);
      b = solo;
    } else {
      if (!byProf.has(r.professorId)) byProf.set(r.professorId, bucket(r.professorId, r.professorName || 'Professor', false));
      b = byProf.get(r.professorId);
    }
    if (r.status === AULA_STATUS.ATTENDED) {
      b.done += 1;
      if (r.converted === true) b.enrolled += 1;
      const mod = String(r.modality || '').trim() || 'Sem modalidade';
      b.mods.set(mod, (b.mods.get(mod) || 0) + 1);
    } else if (r.status === AULA_STATUS.NO_SHOW) {
      b.missed += 1;
    }
  });
  const finish = (b) => ({ ...b, conv: pct(b.enrolled, b.done), mods: rankCounts(b.mods) });
  const active = (b) => b.done > 0 || b.missed > 0;
  const rows = [...byProf.values()].filter(active).map(finish)
    .sort((a, b) => (b.conv ?? -1) - (a.conv ?? -1) || b.done - a.done || a.name.localeCompare(b.name, 'pt-BR'));
  const soloRow = solo && active(solo) ? finish(solo) : null;
  const done = rows.reduce((a, b) => a + b.done, 0) + (soloRow ? soloRow.done : 0);
  return { rows, solo: soloRow, done };
}
