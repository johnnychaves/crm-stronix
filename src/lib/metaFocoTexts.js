import { DAILY_GOAL_CATEGORIES as C, getLeadAppointmentDate } from './leads.js';
import { followUpChannelOf } from './contactGoal.js';
import { expiredLabel } from './expiredGoal.js';
import { activeRenewalCheckpoint, daysToExpiryOf, DEFAULT_RENEWAL_CHECKPOINTS } from './renewalGoal.js';
import { overdueDaysOf, DEFAULT_SLA_OVERDUE_DAYS } from './dailyGoal.js';
import { getSafeDateOrNull } from './dates.js';
import { formatHourLabel } from './format.js';
import { dayRefText } from './whenPicker.js';
import { firstName } from './guardian.js';
import { FOCO_ESPERA, FOCO_ORDER, URGENT_WINDOW_MIN, inFoco, isAppt, rankFoco } from './metaFoco.js';
import { esperaSince } from './metaEspera.js';
import { appointmentFreepassOf } from './visitante.js';
import { desfechoAtrasadoOf, tipoDaTarefa } from './desfechoAtrasado.js';

// Os textos da tela da Meta (Foco agora, mockup B): o motivo de cada
// tarefa estar onde está na fila, os fatos do bloco Agora e o que a barra "Foco
// em" mostra. Puro e testado em node; a ordem da fila continua em metaFoco.js.

const MIN_MS = 60 * 1000;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const slaOf = (opts) => (Number.isFinite(opts?.sla) && opts.sla > 0 ? opts.sla : DEFAULT_SLA_OVERDUE_DAYS);

// Os nomes da barra "Foco em", na ordem de FOCO_ORDER.
export const FOCO_LABEL = Object.freeze({
  all: 'Todos',
  compromissos: 'Visitas e aulas',
  [C.CONTATO_HOJE]: 'Contatos',
  [C.NOVO_24H]: 'Novos leads',
  [C.ATRASADO]: 'Atrasados',
  [FOCO_ESPERA]: 'Aguardando você',
  [C.RENOVACAO]: 'Renovações',
  [C.VENCIDO]: 'Vencidos',
});

// O nome de uma tarefa de cada categoria, no singular, para o Agora e a fila.
export const CATEGORY_ONE = Object.freeze({
  [C.VISITA_HOJE]: 'Visita',
  [C.AULA_HOJE]: 'Aula experimental',
  [C.CONTATO_HOJE]: 'Contato',
  [C.NOVO_24H]: 'Novo lead',
  [C.ATRASADO]: 'Atrasado',
  [FOCO_ESPERA]: 'Respondeu, aguardando você',
  [C.RENOVACAO]: 'Renovação',
  [C.VENCIDO]: 'Contrato vencido',
});

// A ordem da fila em palavras, para o "Como a ordem é definida".
// A linha da espera só entra quando há espera na tela, para quem não usa o
// Stronizap ver a lista de sempre.
export const focoRules = (sla = DEFAULT_SLA_OVERDUE_DAYS, { espera = false } = {}) => [
  'Visita ou aula que já passou do horário e ainda está sem desfecho',
  `O que vence em até ${URGENT_WINDOW_MIN} minutos: visita, aula, contato marcado ou fim da janela de 24h de um lead novo`,
  `Visita ou aula de outro dia ainda sem desfecho e atrasados críticos, a partir de ${plural(sla, 'dia', 'dias')}`,
  'O restante do que tem horário, pela hora',
  'Atrasados',
  ...(espera ? ['Quem escreveu e espera resposta, do mais antigo'] : []),
  'Renovações, do vencimento mais próximo',
  'Vencidos, do vencimento mais recente',
];

// "40 min", "1h30" ou "2h".
export function durationText(ms) {
  const m = Math.round(Math.abs(ms) / MIN_MS);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return `${h}h${r ? String(r).padStart(2, '0') : ''}`;
}

// O fim da janela de 24h do lead novo, ou null.
const newLeadCloses = (lead) => {
  const created = getSafeDateOrNull(lead?.createdAt);
  return created ? new Date(created.getTime() + 24 * 60 * MIN_MS) : null;
};

// Por que a tarefa está aqui, numa frase curta, e o tom: late (passou ou
// crítico), now (vence em até 90 minutos), warn (atrasado) e calm (o resto).
export function whyOf({ slug, lead }, now, opts = {}) {
  const soon = (ms) => (ms <= URGENT_WINDOW_MIN * MIN_MS ? 'now' : 'calm');
  if (isAppt(slug)) {
    const at = getLeadAppointmentDate(lead);
    if (!at) return { text: 'Sem horário', tone: 'calm' };
    const ms = at - now;
    return ms < 0 ? { text: `Passou há ${durationText(ms)}`, tone: 'late' } : { text: `Em ${durationText(ms)}`, tone: soon(ms) };
  }
  if (slug === C.CONTATO_HOJE) {
    const { type } = followUpChannelOf(lead);
    const at = getSafeDateOrNull(lead?.nextFollowUp);
    if (!at) return { text: type, tone: 'calm' };
    const ms = at - now;
    return ms < 0 ? { text: `${type} era às ${formatHourLabel(at)}`, tone: 'late' } : { text: `${type} em ${durationText(ms)}`, tone: soon(ms) };
  }
  if (slug === C.NOVO_24H) {
    const at = newLeadCloses(lead);
    if (!at) return { text: 'Lead novo', tone: 'calm' };
    const ms = at - now;
    return ms <= URGENT_WINDOW_MIN * MIN_MS ? { text: `Fecha em ${durationText(Math.max(0, ms))}`, tone: 'now' } : { text: `Fecha às ${formatHourLabel(at)}`, tone: 'calm' };
  }
  if (slug === C.ATRASADO) {
    const days = overdueDaysOf(lead, now);
    // `tipo` é a categoria que a fila mostra no lugar de "Atrasado".
    const tarde = desfechoAtrasadoOf(lead, now);
    if (tarde) return { text: `Sem desfecho há ${plural(days, 'dia', 'dias')}`, tone: 'late', tipo: tarde.slug };
    // O lead novo que acabou de passar da janela de 24h ainda não tem dia de
    // atraso. Depois, o texto continua dizendo que ele nunca teve próximo passo.
    if (days === 0) return { text: 'Sem próximo passo', tone: 'warn' };
    const semPasso = !getSafeDateOrNull(lead?.nextFollowUp);
    // O crítico vai escrito, e não só na cor.
    const critico = days >= slaOf(opts);
    const base = `${plural(days, 'dia', 'dias')} ${semPasso ? 'sem próximo passo' : 'de atraso'}`;
    return { text: critico ? `${base}, crítico` : base, tone: critico ? 'late' : 'warn' };
  }
  if (slug === C.RENOVACAO) {
    const d = daysToExpiryOf(lead?.currentContractEndsAt, now);
    if (d == null) return { text: 'Renovação', tone: 'calm' };
    return { text: d <= 0 ? 'Vence hoje' : `Vence em ${plural(d, 'dia', 'dias')}`, tone: 'calm' };
  }
  if (slug === FOCO_ESPERA) {
    // O tempo real, mesmo fora do expediente (spec, ponto 3). A marca com a
    // hora adiantada do servidor do Stronizap não vira tempo negativo.
    const since = esperaSince(lead);
    return { text: since ? `Esperando há ${durationText(Math.max(0, now - since))}` : 'Esperando resposta', tone: 'warn' };
  }
  return { text: expiredLabel(lead, now) || 'Contrato vencido', tone: 'calm' };
}

const fullDate = (d) => d.toLocaleDateString('pt-BR');

// Até quatro fatos do bloco Agora, como [rótulo, valor]: o que o consultor
// precisa ver antes de falar com a pessoa.
export function factsOf({ slug, lead }, now, opts = {}) {
  const out = [];
  const apptAt = getLeadAppointmentDate(lead);
  // O atraso que é um desfecho que falta mostra os fatos da visita ou da aula.
  slug = tipoDaTarefa({ slug, lead }, now);
  if (slug === C.AULA_HOJE) {
    const qty = Number(lead?.trialClassesPlanned) || 1;
    const quem = lead?.appointmentProfessorName ? ` com ${lead.appointmentProfessorName}` : lead?.appointmentSoloTraining ? ', treina sozinho' : '';
    // Com freepass, a quantidade sai dele, num fato próprio.
    const fp = appointmentFreepassOf(lead, now);
    out.push(['Aula', `${lead?.appointmentModality || 'Sem modalidade'}${quem}${fp ? '' : `, ${plural(qty, 'aula', 'aulas')}`}`]);
    if (apptAt) out.push(['Horário', dayRefText(apptAt, now)]);
    if (fp) out.push(['Freepass', fp.shortText]);
  } else if (slug === C.VISITA_HOJE) {
    if (lead?.appointmentUnit) out.push(['Unidade', lead.appointmentUnit]);
    if (apptAt) out.push(['Horário', dayRefText(apptAt, now)]);
  } else if (slug === C.CONTATO_HOJE) {
    const at = getSafeDateOrNull(lead?.nextFollowUp);
    if (at) out.push(['Combinado', `${followUpChannelOf(lead).type}, ${dayRefText(at, now)}`]);
  } else if (slug === C.NOVO_24H) {
    const created = getSafeDateOrNull(lead?.createdAt);
    const closes = newLeadCloses(lead);
    if (created) out.push(['Entrou', dayRefText(created, now)]);
    if (closes) out.push(['Sai desta lista', `às ${formatHourLabel(closes)}`]);
  } else if (slug === C.ATRASADO) {
    const days = overdueDaysOf(lead, now);
    const semPasso = !getSafeDateOrNull(lead?.nextFollowUp);
    out.push(['Atraso', days ? plural(days, 'dia', 'dias') : 'Sem próximo passo desde o cadastro']);
    if (days && semPasso) out.push(['Próximo passo', 'Nenhum desde o cadastro']);
    const created = getSafeDateOrNull(lead?.createdAt);
    if (created && !lead?.createdAtMissing) out.push(['Cadastro', fullDate(created)]);
  } else if (slug === C.RENOVACAO) {
    if (lead?.currentPlanName) out.push(['Plano', lead.currentPlanName]);
    const d = daysToExpiryOf(lead?.currentContractEndsAt, now);
    const cp = d == null ? null : activeRenewalCheckpoint(d, opts.renewalCheckpoints || DEFAULT_RENEWAL_CHECKPOINTS);
    // "Vence hoje", como no motivo, e não "em 0 dias".
    if (d != null) out.push(['Vence', `${d <= 0 ? 'hoje' : `em ${plural(d, 'dia', 'dias')}`}${cp != null ? `, marco de ${cp}` : ''}`]);
  } else if (slug === C.VENCIDO) {
    if (lead?.currentPlanName) out.push(['Plano', lead.currentPlanName]);
    const endsAt = getSafeDateOrNull(lead?.currentContractEndsAt);
    if (endsAt) out.push(['Venceu em', fullDate(endsAt)]);
  } else if (slug === FOCO_ESPERA) {
    const since = esperaSince(lead);
    if (since) out.push(['Escreveu', dayRefText(since, now)]);
    if (lead?.awaitingReplyPreview) out.push(['Mensagem', `“${lead.awaitingReplyPreview}”`]);
  }
  const cliente = slug === C.RENOVACAO || slug === C.VENCIDO;
  if (!cliente && lead?.source) out.push(['Origem', lead.source]);
  if (lead?.dor) out.push(['Interesse', lead.dor]);
  return out.slice(0, 4);
}

// A frase grande do bloco Agora (visual da Meta do professor, 27/11/2026): o
// que está acontecendo, em linguagem de gente. Volta pedaços, texto ou
// { b, u }, para a tela pôr em negrito o número que importa (u: vermelho).
export function fraseOf({ slug, lead }, now, opts = {}) {
  const b = (t, u = false) => ({ b: t, u });
  const tarde = slug === C.ATRASADO ? desfechoAtrasadoOf(lead, now) : null;
  if (tarde) {
    return [`A ${tarde.slug === C.AULA_HOJE ? 'aula experimental' : 'visita'} era `, b(dayRefText(tarde.at, now), true), ' e ainda está sem desfecho.'];
  }
  if (isAppt(slug)) {
    const at = getLeadAppointmentDate(lead);
    const nome = slug === C.AULA_HOJE ? 'A aula experimental' : 'A visita';
    if (!at) return [`${nome} está sem horário marcado.`];
    if (at < now) return [`${nome} era às `, b(formatHourLabel(at), true), ' e ainda está sem desfecho.'];
    const onde = slug === C.AULA_HOJE
      ? (lead?.appointmentProfessorName ? `, com ${lead.appointmentProfessorName}` : '')
      : (lead?.appointmentUnit ? `, na unidade ${lead.appointmentUnit}` : '');
    return [`${nome} é ${calendarWord(at, now)}às `, b(formatHourLabel(at)), `${onde}.`];
  }
  if (slug === C.CONTATO_HOJE) {
    const { type } = followUpChannelOf(lead);
    const at = getSafeDateOrNull(lead?.nextFollowUp);
    if (!at) return [`${type} combinada para hoje.`];
    return at < now
      ? [`${type} combinada para as `, b(formatHourLabel(at), true), ', e a hora já passou.']
      : [`${type} combinada para hoje às `, b(formatHourLabel(at)), '.'];
  }
  if (slug === C.NOVO_24H) {
    const closes = newLeadCloses(lead);
    return closes
      ? ['Lead novo, ainda sem contato. Sai desta lista às ', b(formatHourLabel(closes)), '.']
      : ['Lead novo, ainda sem contato.'];
  }
  if (slug === C.ATRASADO) {
    const days = overdueDaysOf(lead, now);
    if (days === 0) return ['Passou das 24 horas de lead novo sem nenhum próximo passo.'];
    const critico = days >= slaOf(opts);
    return getSafeDateOrNull(lead?.nextFollowUp)
      ? ['O contato está atrasado há ', b(plural(days, 'dia', 'dias'), critico), '.']
      : ['Está há ', b(plural(days, 'dia', 'dias'), critico), ' sem próximo passo desde o cadastro.'];
  }
  if (slug === C.RENOVACAO) {
    const d = daysToExpiryOf(lead?.currentContractEndsAt, now);
    if (d == null) return ['O contrato está chegando ao fim.'];
    return d <= 0 ? ['O contrato vence ', b('hoje'), '.'] : ['O contrato vence em ', b(plural(d, 'dia', 'dias')), '.'];
  }
  if (slug === FOCO_ESPERA) {
    const since = esperaSince(lead);
    return since
      ? ['Escreveu pelo Stronizap e espera resposta há ', b(durationText(Math.max(0, now - since))), '.']
      : ['Escreveu pelo Stronizap e espera resposta.'];
  }
  const endsAt = getSafeDateOrNull(lead?.currentContractEndsAt);
  return endsAt ? ['O contrato venceu em ', b(fullDate(endsAt)), ' e não foi renovado.'] : ['O contrato venceu e não foi renovado.'];
}

// "" no dia de hoje, "amanhã " e "em 28/11 " nos outros, antes do "às".
const calendarWord = (at, now) => dayRefText(at, now).replace(/às \d\d:\d\d$/, '').replace(/^hoje /, '');

// A frase da faixa de urgência, que avisa da tarefa mais urgente que o Agora:
// "Mateus chega em 10 min", "Bia passou do horário há 12 min, sem desfecho",
// "Ligação para Carla em 40 min". Chegam aqui as classes 0 e 1 e a espera com
// 30 minutos de expediente ("Bruna escreveu há 42 min e ninguém respondeu").
export function urgentText({ slug, lead }, now) {
  const nome = firstName(lead?.name);
  const quem = nome || 'O lead';
  // No minuto do horário a conta arredonda para zero, e a faixa não diz "0 min".
  const falta = (ms) => durationText(Math.max(Math.abs(ms), MIN_MS));
  if (isAppt(slug)) {
    const at = getLeadAppointmentDate(lead);
    if (!at) return `${quem}: ${CATEGORY_ONE[slug].toLowerCase()} sem horário`;
    const ms = at - now;
    if (ms < 0) return `${quem} passou do horário há ${falta(ms)}, sem desfecho`;
    return slug === C.AULA_HOJE ? `${quem} tem aula em ${falta(ms)}` : `${quem} chega em ${falta(ms)}`;
  }
  if (slug === C.CONTATO_HOJE) {
    const { type } = followUpChannelOf(lead);
    const praQuem = nome || 'o lead';
    const at = getSafeDateOrNull(lead?.nextFollowUp);
    if (!at) return `${type} para ${praQuem}`;
    const ms = at - now;
    return ms < 0 ? `${type} para ${praQuem} era às ${formatHourLabel(at)}` : `${type} para ${praQuem} em ${falta(ms)}`;
  }
  if (slug === C.NOVO_24H) {
    const at = newLeadCloses(lead);
    return at ? `${quem} sai dos novos leads em ${falta(at - now)}` : `${quem} é lead novo`;
  }
  if (slug === FOCO_ESPERA) {
    const since = esperaSince(lead);
    return since ? `${quem} escreveu há ${falta(now - since)} e ninguém respondeu` : `${quem} espera resposta`;
  }
  return `${quem}: ${whyOf({ slug, lead }, now).text}`;
}

// A linha da manhã, antes da primeira tarefa feita: quantas o dia tem e
// quantas têm hora marcada (visita, aula e contato).
export function morningText(entries) {
  const n = (entries || []).length;
  if (!n) return '';
  const timed = entries.filter((e) => isAppt(e.slug) || e.slug === C.CONTATO_HOJE).length;
  return `Você começa o dia com ${plural(n, 'tarefa', 'tarefas')}${timed ? `, ${timed} com horário` : ''}.`;
}

// A barra "Foco em": para cada foco, quantas faltam e o aviso do ponto, que
// é vermelho quando a primeira da fila já passou e azul quando vence em até 90
// minutos. `entries` são as pendentes de todas as categorias. A aba da espera só
// aparece quando há espera, para a barra de quem não usa o Stronizap ficar igual.
export function focoTabs(entries, now, opts = {}) {
  return FOCO_ORDER.map((id) => {
    const scoped = (entries || []).filter((e) => inFoco(e.slug, id));
    const top = id === 'all' ? null : rankFoco(scoped, now, opts)[0] || null;
    const why = top ? whyOf(top, now, opts) : null;
    return {
      id,
      label: FOCO_LABEL[id],
      pending: scoped.length,
      why: why ? why.text : null,
      dot: why && (why.tone === 'late' || why.tone === 'now') ? why.tone : null,
    };
  }).filter((t) => t.id !== FOCO_ESPERA || t.pending > 0);
}

// A prova do contato de hoje pelo Stronizap (Parte B, PR 3), no bloco Agora e
// no Concluir contato: "Você respondeu às 14:40 pelo Stronizap". "Você" quando
// quem olha é quem enviou (o id do usuário, e o authUid de reserva), o primeiro
// nome quando foi outra pessoa e "A equipe" quando a mensagem saiu sem autor,
// pelo celular da academia. Quem puxou a conversa "escreveu". Sem prova, ''.
export function zapProofText(proof, me) {
  if (!proof) return '';
  const mine = Boolean(
    (proof.actorId && me?.id && proof.actorId === me.id)
    || (proof.actorAuthUid && me?.authUid && proof.actorAuthUid === me.authUid)
  );
  const quem = mine ? 'Você' : (firstName(proof.consultantName) || 'A equipe');
  const verbo = proof.answering === true ? 'respondeu' : 'escreveu';
  return `${quem} ${verbo} às ${formatHourLabel(proof.createdAt)} pelo Stronizap`;
}
