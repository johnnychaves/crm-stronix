import { DAILY_GOAL_CATEGORIES as C, DAILY_GOAL_CATEGORY_LABEL, getLeadAppointmentDate, getLeadAppointmentType, isClientLead } from './leads.js';
import { isAppointmentEcho } from './outcomeCorrection.js';

// A visita ou a aula de um dia que já passou e ficou sem desfecho. Depois da
// meia-noite ela sai de Visitas e Aulas exp. de hoje, e o lead fica em
// Atrasados pelo eco do agendamento (isMetaOverdue). É aqui que a Meta e a
// ficha descobrem que o atraso é um desfecho que falta, e não um contato, para
// oferecer Compareceu e Não compareceu (decisão do Johnny, 22/12/2026).
const SLUG = { visita: C.VISITA_HOJE, aula_experimental: C.AULA_HOJE };
const NOME = { [C.VISITA_HOJE]: 'Visita', [C.AULA_HOJE]: 'Aula experimental' };

// O agendamento do lead quando é de um dia que já passou: { slug, at }, ou null.
// `slug` é a categoria do tipo, a que os gravadores de desfecho recebem.
function deOutroDia(lead, now) {
  const slug = SLUG[getLeadAppointmentType(lead)];
  const at = getLeadAppointmentDate(lead);
  const hoje = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return slug && at && at < hoje ? { slug, at } : null;
}

// Só do lead que a Meta cobra: cliente e Perda não entram em Atrasados. E só
// enquanto o próximo contato ainda é o eco: um contato marcado depois, ou o
// "Contato feito", já tirou o compromisso da frente. Devolve { slug, at } ou null.
export function desfechoAtrasadoOf(lead, now = new Date()) {
  if (!lead || lead.appointmentOutcome || lead.status === 'Perda' || isClientLead(lead)) return null;
  const tarde = deOutroDia(lead, now);
  return tarde && isAppointmentEcho(lead) ? tarde : null;
}

// A categoria que a tela mostra para a tarefa: a do compromisso no atraso que é
// um desfecho que falta, e a dela mesma no resto.
export const tipoDaTarefa = ({ slug, lead }, now) =>
  (slug === C.ATRASADO && desfechoAtrasadoOf(lead, now)?.slug) || slug;

// O que muda na marca do dia quando o desfecho é de outro dia: a tarefa que se
// fecha é o Atrasado, do dono do lead, e não a visita ou a aula "de hoje", que
// não existe. `outcomeCategory` diz de que compromisso é o desfecho (o CRM lê o
// da visita). Vai por cima da marca de sempre; objeto vazio no desfecho do dia.
// Olha só a data, para valer também na correção, quando o lead já tem desfecho.
export function marcaDeOutroDia(lead, categorySlug, now = new Date()) {
  if (deOutroDia(lead, now)?.slug !== categorySlug) return {};
  return { dailyGoalCategory: C.ATRASADO, goalOwnerId: lead.consultantId || null, outcomeCategory: categorySlug };
}

// O nome do compromisso no texto do desfecho: "Aula Experimental Hoje" no dia,
// "Aula experimental de 22/12" depois.
export function nomeDoDesfecho(lead, categorySlug, now = new Date()) {
  const outro = deOutroDia(lead, now);
  if (outro?.slug !== categorySlug) return DAILY_GOAL_CATEGORY_LABEL[categorySlug] || categorySlug;
  return `${NOME[categorySlug]} de ${outro.at.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
}
