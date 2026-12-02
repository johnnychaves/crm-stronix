import { AlertCircle, BookOpen, Building2, MessageCircle, MessageSquare, RefreshCw, UserX, Zap } from 'lucide-react';
import { FOCO_ESPERA } from './metaFocoCodes.js';
import {
  DAILY_GOAL_CATEGORIES,
  DAILY_GOAL_CATEGORY_LABEL,
  getLeadAppointmentType,
  getLeadAppointmentDate,
  hasGoalDoneToday,
  hasGoalDoneTodayFor,
  isLeadResolvedToday,
  hasActiveInteractionToday,
  contactOwnerId,
  appointmentTaskOwnerId,
  TASK_OWNER_GOAL_CATEGORIES,
  isTaskOwnerGoalCategory,
  isClientLead,
  isZapSignalInteraction,
  FINANCEIRO_TYPE,
  zapTeamLineToday,
  APPOINTMENT_GOAL_CATEGORIES
} from './leads.js';
import { getSafeDateOrNull, normalizeAppointmentType } from './dates.js';
import { shouldPromptRenewal, DEFAULT_RENEWAL_CHECKPOINTS, DEFAULT_RENEWAL_GRACE_DAYS } from './renewalGoal.js';
import { shouldPromptExpired } from './expiredGoal.js';

// ============================================================================
// Lógica da META DIÁRIA, usada pela tela de cada pessoa (DailyGoalView), pela
// badge de pendências do menu e pelos painéis da Visão geral.
// FILOSOFIA META-ONLY (regra única): uma tarefa só é "feita" quando o lead
// virou Venda/Perda hoje OU existe interaction `daily_goal_done` da categoria
// criada hoje. Qualquer outra atividade NÃO marca a tarefa.
// ============================================================================

// Metadados visuais das 5 categorias (slug → label/cor/ícone).
export const DG_CATEGORY_META = {
  [DAILY_GOAL_CATEGORIES.NOVO_24H]: { label: DAILY_GOAL_CATEGORY_LABEL.novo_24h, short: 'Novos leads', color: 'blue', Icon: Zap },
  [DAILY_GOAL_CATEGORIES.VISITA_HOJE]: { label: DAILY_GOAL_CATEGORY_LABEL.visita_hoje, short: 'Visitas', color: 'violet', Icon: Building2 },
  [DAILY_GOAL_CATEGORIES.AULA_HOJE]: { label: DAILY_GOAL_CATEGORY_LABEL.aula_hoje, short: 'Aulas exp.', color: 'amber', Icon: BookOpen },
  [DAILY_GOAL_CATEGORIES.CONTATO_HOJE]: { label: DAILY_GOAL_CATEGORY_LABEL.contato_hoje, short: 'Contatos', color: 'teal', Icon: MessageSquare },
  [DAILY_GOAL_CATEGORIES.ATRASADO]: { label: DAILY_GOAL_CATEGORY_LABEL.atrasado, short: 'Atrasados', color: 'rose', Icon: AlertCircle },
  [DAILY_GOAL_CATEGORIES.RENOVACAO]: { label: DAILY_GOAL_CATEGORY_LABEL.renovacao, short: 'Renovações', color: 'emerald', Icon: RefreshCw },
  [DAILY_GOAL_CATEGORIES.VENCIDO]: { label: DAILY_GOAL_CATEGORY_LABEL.vencido, short: 'Vencidos', color: 'slate', Icon: UserX },
  // Não é categoria da meta (metaEspera.js): a entrada existe só para a fila e
  // o Agora do Foco agora acharem o ícone.
  [FOCO_ESPERA]: { label: 'Respondeu, aguardando você', short: 'Aguardando você', color: 'amber', Icon: MessageCircle }
};

export const DG_CATEGORY_ORDER = [
  DAILY_GOAL_CATEGORIES.NOVO_24H,
  DAILY_GOAL_CATEGORIES.VISITA_HOJE,
  DAILY_GOAL_CATEGORIES.AULA_HOJE,
  DAILY_GOAL_CATEGORIES.CONTATO_HOJE,
  DAILY_GOAL_CATEGORIES.ATRASADO,
  DAILY_GOAL_CATEGORIES.RENOVACAO,
  DAILY_GOAL_CATEGORIES.VENCIDO
];

export const COLOR_TONES = {
  blue: { dot: 'bg-blue-500', text: 'text-blue-700', soft: 'bg-blue-50', strong: 'bg-blue-600', border: 'border-blue-200', darkText: 'dark:text-blue-300', darkSoft: 'dark:bg-blue-500/10' },
  violet: { dot: 'bg-violet-500', text: 'text-violet-700', soft: 'bg-violet-50', strong: 'bg-violet-600', border: 'border-violet-200', darkText: 'dark:text-violet-300', darkSoft: 'dark:bg-violet-500/10' },
  amber: { dot: 'bg-amber-500', text: 'text-amber-700', soft: 'bg-amber-50', strong: 'bg-amber-600', border: 'border-amber-200', darkText: 'dark:text-amber-300', darkSoft: 'dark:bg-amber-500/10' },
  teal: { dot: 'bg-teal-500', text: 'text-teal-700', soft: 'bg-teal-50', strong: 'bg-teal-600', border: 'border-teal-200', darkText: 'dark:text-teal-300', darkSoft: 'dark:bg-teal-500/10' },
  rose: { dot: 'bg-rose-500', text: 'text-rose-700', soft: 'bg-rose-50', strong: 'bg-rose-600', border: 'border-rose-200', darkText: 'dark:text-rose-300', darkSoft: 'dark:bg-rose-500/10' },
  emerald: { dot: 'bg-emerald-500', text: 'text-emerald-700', soft: 'bg-emerald-50', strong: 'bg-emerald-600', border: 'border-emerald-200', darkText: 'dark:text-emerald-300', darkSoft: 'dark:bg-emerald-500/10' },
  slate: { dot: 'bg-slate-500', text: 'text-slate-700', soft: 'bg-slate-100', strong: 'bg-slate-500', border: 'border-slate-200', darkText: 'dark:text-slate-300', darkSoft: 'dark:bg-white/[0.06]' }
};

// Chave de dia em hora LOCAL ('YYYY-MM-DD'), usada como ID do histórico de
// metas batidas. Local (não UTC) para o dia bater com o fuso do consultor.
export function dgDateKey(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// ── SLA de atrasados ────────────────────────────────────────────────────────
// A partir de QUANTOS dias de atraso um lead vira "crítico" (destaque na Meta
// Diária). Política da academia, editável em Configurações Gerais (campo
// slaOverdueDays do config geral).
export const DEFAULT_SLA_OVERDUE_DAYS = 3;

// ── Meta por VOLUME (piso de esforço diário) ───────────────────────────────
// Régua de PIPELINE (critérios v2 do Johnny, 2026-06-11) — cada ação vale 1:
//   • AGENDAMENTO criado: visita, aula experimental, mensagem ou ligação
//     (interações com volumeKind, gravadas pelo wizard/remarcação — cobre o
//     "reaquecimento": reagendar lead parado É um agendamento; conta mesmo
//     quando o reagendamento também fecha a tarefa da Meta do dia)
//   • lead NOVO cadastrado (prospecção)
//   (Venda/Perda do dia NÃO entram — fechamento é resultado, não prospecção.)
// FORA da régua: concluir tarefa da Meta SEM uma ação acima — daily_goal_done
// puro (marcar "concluído" ou registrar comparecimento) NÃO é prospecção
// (decisão do Johnny, 2026-06-16); anotações soltas, observação automática de
// cadastro, "adiar p/ amanhã" (snooze, não recebe volumeKind) e mudanças de fase.
// Volume NÃO trava o "dia batido" — quem bate pendências E volume ganha o
// selo "dia perfeito ⚡". Gestor (role admin) fica fora da régua.
// Retorna { total, agendamentos, leadsNovos }.

// Contagem num INTERVALO [from, to) — base do "hoje" e do acumulado do mês.
// metaWeekdays (opcional): quando passado, só conta ações em dias PROGRAMADOS
// da meta (mesma régua do alvo mensal e do "ritmo do mês") — ação feita em dia
// fora da meta (ex.: sábado) NÃO entra na contabilização. Sem ele = todo dia.
// Dono de uma interação para efeito de VOLUME/prospecção: quem FEZ a ação.
// A partir da PR C toda interação grava actorAuthUid (o autor da ação); as
// antigas caem no dono do LEAD (leadConsultantAuthUid). consultantAuthUid fica
// só como camada defensiva — NUNCA foi gravado em interação.
// IMPORTANTE (mudança de comportamento): antes o volume filtrava direto por
// i.consultantAuthUid, sempre ausente, então "agendamentos" NUNCA contava
// (volume = só leads novos). Com este resolvedor os agendamentos passam a
// contar. Quem agrupa interações por dono (o Operacional, em
// src/lib/operacional/routine.js) DEVE usar a MESMA função, senão a fatia não
// bate com o filtro.
export const interactionOwnerAuthUid = (i) =>
  i?.actorAuthUid ?? i?.consultantAuthUid ?? i?.leadConsultantAuthUid ?? null;

export function computeVolumeInRange(leads, interactions, consultantId, consultantAuthUid, from, to = null, metaWeekdays = null) {
  const onMetaDay = (d) => !metaWeekdays || metaWeekdays.includes(d.getDay());
  const inRange = (d) => d instanceof Date && d >= from && (!to || d < to) && onMetaDay(d);
  const r = { agendamentos: 0, leadsNovos: 0 };
  (leads || []).forEach((l) => {
    if (l.consultantId !== consultantId) return;
    if (inRange(l.createdAt)) r.leadsNovos++;
  });
  (interactions || []).forEach((i) => {
    if (interactionOwnerAuthUid(i) !== consultantAuthUid) return;
    if (!inRange(i.createdAt)) return;
    if (i.volumeKind) r.agendamentos++;
  });
  return { total: r.agendamentos + r.leadsNovos, ...r };
}

export function computeDailyVolume(leads, interactions, consultantId, consultantAuthUid, refDate = new Date()) {
  const todayStart = new Date(refDate);
  todayStart.setHours(0, 0, 0, 0);
  return computeVolumeInRange(leads, interactions, consultantId, consultantAuthUid, todayStart);
}

// Dias de META decorridos no mês (1..hoje, respeitando metaWeekdays) — régua
// p/ alvo MENSAL de prospecção (alvo/dia × dias) e p/ "X de Y dias batidos".
export function countMetaDaysInMonth(metaWeekdays, refDate = new Date()) {
  const today = new Date(refDate);
  today.setHours(0, 0, 0, 0);
  let n = 0;
  for (let day = 1; day <= today.getDate(); day++) {
    const d = new Date(today.getFullYear(), today.getMonth(), day);
    if ((metaWeekdays || []).includes(d.getDay())) n++;
  }
  return n;
}

// Composição legível do volume ("2 agendamentos · 1 lead novo").
export function volumeBreakdownLabel(v) {
  if (!v) return '';
  const parts = [];
  if (v.agendamentos) parts.push(`${v.agendamentos} agendamento${v.agendamentos === 1 ? '' : 's'}`);
  if (v.leadsNovos) parts.push(`${v.leadsNovos} lead${v.leadsNovos === 1 ? '' : 's'} novo${v.leadsNovos === 1 ? '' : 's'}`);
  return parts.join(' · ') || 'nenhuma ação ainda';
}

// Alvo de volume de um usuário: o próprio (doc do consultor) > default da
// academia. 0 = sem régua. Inclui o GESTOR (admin) — prospecção vale p/ todos.
// Alvo de prospecção do usuário — 100% INDIVIDUAL. Não existe padrão de
// academia: cada consultor (e o gestor, se for o caso) define o próprio alvo
// de ações/dia no seu doc. 0 (ou vazio) significa prospecção DESABILITADA —
// quem não tem alvo, não tem meta de prospecção. (O 2º argumento antigo,
// academyDefault, foi removido; os callers podem seguir passando qualquer
// coisa, é ignorado.)
export function volumeTargetFor(user) {
  if (!user) return 0;
  const own = Math.floor(Number(user.dailyVolumeTarget));
  return Number.isFinite(own) && own > 0 ? Math.min(own, 500) : 0;
}

// ── Lead novo sem próximo passo ────────────────────────────────────────────
// O lead novo nasce sem próximo contato (newLead.js), e o Atrasado só olhava o
// nextFollowUp: quem passava da janela de 24h do Novo lead sem ser tratado saía
// de toda categoria da Meta para sempre. Decisão do Johnny, 17/10/2026: passada
// a janela, ele vira Atrasado até alguém concluir o contato pela Meta ou marcar
// o próximo passo. Mexer nele (mudar de fase, anotar na ficha) não basta: ele
// continua sem próximo passo. Vale só para lead cadastrado a partir dessa data,
// para não encher a Meta com os leads antigos sem próximo passo.
export const NEW_LEAD_OVERDUE_SINCE = new Date(2026, 9, 17);
const NEW_LEAD_WINDOW_MS = 24 * 60 * 60 * 1000;

// Quando vence o primeiro contato do lead novo sem próximo passo: o fim da
// janela de 24h. null para todo o resto: lead com próximo contato ou com
// agendamento, já tratado pela Meta (newLeadHandledAt, gravado pelo "Contato
// feito", pelo Concluir do Novo lead e pelo Cancelou do agendamento), cliente,
// importado, Venda, Perda ou de antes da data.
export function newLeadDueOf(lead) {
  if (!lead || lead.nextFollowUp || lead.newLeadHandledAt || lead.createdAtMissing) return null;
  if (lead.status === 'Venda' || lead.status === 'Perda' || isClientLead(lead)) return null;
  if (lead.importBatchId || lead.importSource) return null;
  const created = getSafeDateOrNull(lead.createdAt);
  if (!created || created < NEW_LEAD_OVERDUE_SINCE) return null;
  if (getLeadAppointmentDate(lead)) return null;
  return new Date(created.getTime() + NEW_LEAD_WINDOW_MS);
}

// O que o Concluir da Meta grava no lead, além da marca: no Novo lead, o sinal
// de que ele foi tratado (newLeadHandledAt), senão ele voltaria como Atrasado
// quando a janela de 24h fechasse. Nas outras categorias, nada.
export const newLeadHandledPatch = (categorySlug, at = new Date()) =>
  (categorySlug === DAILY_GOAL_CATEGORIES.NOVO_24H ? { newLeadHandledAt: at } : null);

// A marca do dia que o "Renovou" (Renovação) e o "Reativou" (Contrato vencido)
// gravam depois que o contrato novo é salvo. Até 21/10/2026 os dois só abriam o
// contrato e não gravavam marca: a tarefa seguia pendente na cópia do cliente
// que a Meta tinha e o dia não batia. Devolve null fora dessas duas categorias.
export function renewedGoalDoneInteraction(categorySlug) {
  if (categorySlug === DAILY_GOAL_CATEGORIES.RENOVACAO) {
    return { text: '✅ Renovação — Meta Diária concluída (renovou).', type: 'daily_goal_done', dailyGoalCategory: categorySlug };
  }
  if (categorySlug === DAILY_GOAL_CATEGORIES.VENCIDO) {
    return { text: '✅ Contrato vencido — Meta Diária concluída (reativou).', type: 'daily_goal_done', dailyGoalCategory: categorySlug };
  }
  return null;
}

// O prazo do próximo contato: o nextFollowUp, ou o do lead novo sem próximo passo.
export const followUpDueOf = (lead) => lead?.nextFollowUp || newLeadDueOf(lead);

// O lead está em Atrasados na Meta? O próximo contato venceu antes de hoje, ou a
// janela de 24h do lead novo sem próximo passo já fechou. Cliente e Perda nunca:
// o cliente numa etapa com outro nome ("Matriculado") também é cliente
// (isClientLead), como no newLeadDueOf. Regra única da categoria, do
// "Atrasados agora" do Operacional e do "Contato atrasado" de Leads parados;
// os dias de atraso são os do overdueDaysOf.
export function isMetaOverdue(lead, now = new Date()) {
  if (!lead || lead.status === 'Venda' || lead.status === 'Perda' || isClientLead(lead)) return false;
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  if (lead.nextFollowUp) return lead.nextFollowUp < todayStart;
  const due = newLeadDueOf(lead);
  return Boolean(due && due < now);
}

// Dias de atraso de um lead (follow-up vencido antes de hoje). 0 = em dia.
// Mesma régua do card da Meta: dia parcial não conta, mínimo 1.
export function overdueDaysOf(lead, refDate = new Date()) {
  const due = followUpDueOf(lead);
  if (!due) return 0;
  const todayStart = new Date(refDate);
  todayStart.setHours(0, 0, 0, 0);
  if (!(due < todayStart)) return 0;
  return Math.max(1, Math.ceil((todayStart - due) / 86400000));
}

// Índice de interações por leadId — varrer TODAS as interações por lead é
// O(leads × interações) e trava a UI em volume. O(interações) p/ montar +
// lookups O(1). hasGoalDoneTodayFor/hasActiveInteractionToday filtram por leadId
// internamente, então passar só as do lead dá EXATAMENTE o mesmo resultado.
export function buildInteractionsByLead(interactions) {
  const map = new Map();
  (interactions || []).forEach(i => {
    const arr = map.get(i.leadId);
    if (arr) arr.push(i); else map.set(i.leadId, [i]);
  });
  return map;
}

// Quantas interações do mês tocam um cliente que a Meta lê por consulta única (a
// renovação e o contato marcado para hoje, useRenewalClients e
// useClientsWithContactToday, que não são ao vivo). Quando o número muda, o App
// relê essas duas listas, e a Meta não precisa de F5 depois de um desfecho, de
// um contrato ou de uma troca no cadastro do cliente. Conta a interação em
// cliente da base (`clientIds`) e a de quem está logado num lead fora da
// assinatura de leads ativos (`liveIds`): é o cliente que ganhou agora um
// contato para hoje e ainda não está na base. O resto não conta, para cada
// ação num lead comum não reler as listas.
export function clientTouchCount(interactions, clientIds, liveIds, userId) {
  let n = 0;
  (interactions || []).forEach((i) => {
    // A linha de sinal da conversa pelo Stronizap e o recebimento do
    // Financeiro não releem as listas da Meta.
    if (!i?.leadId || isZapSignalInteraction(i) || i.type === FINANCEIRO_TYPE) return;
    if (clientIds.has(i.leadId)) n += 1;
    else if (userId && i.actorId === userId && !liveIds.has(i.leadId)) n += 1;
  });
  return n;
}

// A base da Meta com quem tem visita ou aula hoje (`dayLeads`, a leitura ao
// vivo do useDayAgenda), a mesma lista da Agenda de hoje, Perda incluída. A
// base de leads ativos não traz cliente, e o "contato marcado para hoje"
// (useClientsWithContactToday) só o traz pelo eco do agendamento, que o
// Compareceu apaga: depois de um F5 a aula feita sumiria da Meta.
// A cópia da agenda vence a da base. A do "contato marcado para hoje" é lida
// uma vez na abertura do app, e o cliente com aula hoje está nas duas, por
// causa do eco: com a cópia velha, a Agenda de hoje e o "Feitos hoje" seguiam
// sem o Compareceu marcado (bug de 21/10/2026). A dos leads ativos também é ao
// vivo, então trocar uma pela outra não perde nada.
export function withDayAgendaLeads(baseLeads, dayLeads) {
  const extra = dayLeads || [];
  if (!extra.length) return baseLeads || [];
  const byId = new Map();
  (baseLeads || []).forEach((l) => byId.set(l.id, l));
  extra.forEach((l) => { if (l?.id) byId.set(l.id, l); });
  return Array.from(byId.values());
}

// Monta os "slots" da meta de UM consultor: cada lead alvo sai com
// categorySlugs[] e categoryStatus{slug:bool} (par lead×categoria = 1 slot;
// um lead pode estar feito numa categoria e pendente noutra).
// renewalGraceDays: hoje governa o funil VENCIDOS (por quantos dias o cliente
// vencido continua sendo cobrado), não mais a Renovação — essa parou no
// vencimento (corte limpo, ver src/lib/renewalGoal.js).
// `now` é o relógio da tela. Sem ele vale o relógio de agora; com ele, a tela que
// recalcula a cada minuto vê a janela do lead novo fechar na hora certa.
export function computeDailyGoalSlots(leads, interactionsByLead, consultantId, renewalCheckpoints = DEFAULT_RENEWAL_CHECKPOINTS, renewalGraceDays = DEFAULT_RENEWAL_GRACE_DAYS, now = new Date()) {
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(now);
  todayEnd.setHours(23, 59, 59, 999);
  const oneDayAgo = new Date(now.getTime() - NEW_LEAD_WINDOW_MS);
  // Horário REAL, não meia-noite: a regra de vencidos compara a vigência com o
  // instante atual (ver o cabeçalho de shouldPromptExpired). Passar todayStart
  // atrasaria em um dia a entrada de quem vence hoje.
  const nowRef = new Date(now);

  const myLeads = (leads || []).filter(l => l.consultantId === consultantId);
  // Contato DELEGADO: lead de OUTRO consultor cuja tarefa de contato foi
  // atribuída a mim. Fica FORA de myLeads de propósito — delegar um contato não
  // arrasta visita, aula, atrasado nem novo 24h do lead (spec, decisão 3).
  const delegatedContactLeads = (leads || []).filter(
    l => l.consultantId !== consultantId && l.nextFollowUpOwnerId === consultantId
  );
  // Visita ou aula que EU agendei no lead de OUTRO consultor (decisão do dono,
  // em 05/10/2026): a tarefa do dia é minha (appointmentTaskOwnerId). Também
  // fica fora de myLeads: recebo só a visita ou a aula, nunca o Novo 24h, o
  // Atrasado ou o contato do lead, que continuam com o dono.
  const delegatedAppointmentLeads = (leads || []).filter(
    l => l.consultantId !== consultantId && l.appointmentOwnerId === consultantId
  );
  // As duas categorias do agendamento (APPOINTMENT_GOAL_CATEGORIES, em
  // leads.js) seguem o dono da tarefa do agendamento, e não o dono do lead.
  const ownsAppointmentTask = (lead) => appointmentTaskOwnerId(lead) === consultantId;
  const allTargetLeadsMap = new Map();
  const leadInteractions = (id) => interactionsByLead.get(id) || [];
  // A marca do dia da categoria que vale para este consultor. Na visita, na
  // aula e no contato, é a marca de quem tinha a tarefa na hora da marcação
  // (goalOwnerId), e não a do dono da tarefa de agora (hasGoalDoneTodayFor, em
  // leads.js).
  const isMarkedDoneToday = (lead, categorySlug) =>
    hasGoalDoneTodayFor(lead, categorySlug, leadInteractions(lead.id), todayStart, consultantId);

  // Regra única: tarefa é considerada "feita" SOMENTE se
  //   (a) lead virou Venda/Perda hoje (auto-conclui todas as
  //       categorias do lead — decisão de produto), OU
  //   (b) há uma interaction type='daily_goal_done' criada hoje
  //       com dailyGoalCategory matching aquela categoria (na visita, na
  //       aula e no contato, a de quem tinha a tarefa quando ela foi marcada).
  // Mover no Kanban, anotar no LeadDetailsModal, mudar fase, etc
  // NÃO marcam a tarefa. O consultor precisa confirmar pela Meta.
  const isCategoryDone = (lead, categorySlug) => {
    if (isLeadResolvedToday(lead, todayStart)) return true;
    return isMarkedDoneToday(lead, categorySlug);
  };

  const addTarget = (lead, categoryLabel, categorySlug) => {
    if (!allTargetLeadsMap.has(lead.id)) {
      allTargetLeadsMap.set(lead.id, {
        ...lead,
        categories: [],
        categorySlugs: [],
        categoryStatus: {},
        hasOtherActivityToday: hasActiveInteractionToday(lead, leadInteractions(lead.id), todayStart),
        // A prova do contato de hoje pelo Stronizap (Parte B): só mostra, não
        // conclui nada. O bloco Agora e o Concluir contato a leem.
        zapProofToday: zapTeamLineToday(leadInteractions(lead.id), todayStart)
      });
    }
    const entry = allTargetLeadsMap.get(lead.id);
    if (!entry.categorySlugs.includes(categorySlug)) {
      entry.categories.push(categoryLabel);
      entry.categorySlugs.push(categorySlug);
      entry.categoryStatus[categorySlug] = isCategoryDone(lead, categorySlug);
    }
  };

  // Categoria 5 — Contato Hoje. Extraída porque roda em DOIS conjuntos: os leads
  // do consultor e os contatos delegados a ele por colegas.
  const addContactTodayIfDue = (lead) => {
    // Dono da TAREFA, que pode não ser o dono do lead.
    if (contactOwnerId(lead) !== consultantId) return;
    if (lead.status === 'Perda') return;
    // CLIENTE ('Venda' + lifecycleStage) entra: é o contato de renovação
    // reagendado, mesma exceção de antes da extração.
    if (lead.status === 'Venda' && lead.lifecycleStage !== 'cliente') return;
    if (!lead.nextFollowUp || lead.nextFollowUp < todayStart || lead.nextFollowUp > todayEnd) return;
    // Eco do compromisso: agendar visita/aula também grava nextFollowUp.
    if (normalizeAppointmentType(lead.nextFollowUpType)) return;
    addTarget(lead, DAILY_GOAL_CATEGORY_LABEL.contato_hoje, DAILY_GOAL_CATEGORIES.CONTATO_HOJE);
  };

  // Categorias 3 e 4 — Visitas Hoje e Aulas Exp. Hoje. Extraídas pelo mesmo
  // motivo do contato: rodam nos leads do consultor e nas visitas e aulas que
  // ele agendou no lead de um colega.
  const addAppointmentTodayIfDue = (lead) => {
    // Dono da TAREFA do agendamento, que pode não ser o dono do lead.
    if (!ownsAppointmentTask(lead)) return;
    // Toda visita e toda aula de hoje contam, em qualquer fase e com qualquer
    // contrato, Perda incluída, como na Agenda de hoje (decisão do Johnny,
    // 21/10/2026: o lead perdido pode voltar). O Compareceu não tira o lead da
    // Perda (planPromotion).
    const apptType = getLeadAppointmentType(lead);
    const apptDate = getLeadAppointmentDate(lead);
    if (!(apptDate >= todayStart && apptDate <= todayEnd)) return;
    if (apptType === 'visita') {
      addTarget(lead, DAILY_GOAL_CATEGORY_LABEL.visita_hoje, DAILY_GOAL_CATEGORIES.VISITA_HOJE);
    }
    if (apptType === 'aula_experimental') {
      addTarget(lead, DAILY_GOAL_CATEGORY_LABEL.aula_hoje, DAILY_GOAL_CATEGORIES.AULA_HOJE);
    }
  };

  const renovacaoHoje = (lead) => lead.lifecycleStage === 'cliente' && (
    shouldPromptRenewal(lead, nowRef, renewalCheckpoints)
    || hasGoalDoneToday(lead, DAILY_GOAL_CATEGORIES.RENOVACAO, leadInteractions(lead.id), todayStart)
  );

  myLeads.forEach(lead => {
    // 1. Novo Lead 24h
    // A regra entra em vigor APENAS no dia seguinte ao cadastro: leads
    // criados hoje não aparecem nessa categoria (o consultor acabou de
    // cadastrar — não precisa de lembrete imediato). Critério: criado
    // antes do início de hoje E dentro das últimas 24h.
    if (
      lead.createdAt &&
      lead.createdAt < todayStart &&
      lead.createdAt >= oneDayAgo &&
      // O matriculado por uma etapa com outro nome ("Matriculado") também sai.
      lead.status !== 'Venda' && lead.status !== 'Perda' && !isClientLead(lead)
    ) {
      addTarget(lead, DAILY_GOAL_CATEGORY_LABEL.novo_24h, DAILY_GOAL_CATEGORIES.NOVO_24H);
    }

    // 2. Atrasados: o próximo contato venceu antes de hoje, ou o lead novo
    // passou da janela de 24h sem ninguém mexer nele (isMetaOverdue). O lead
    // novo entra assim que a janela fecha, então ele nunca fica sem categoria.
    if (isMetaOverdue(lead, nowRef)) {
      addTarget(lead, DAILY_GOAL_CATEGORY_LABEL.atrasado, DAILY_GOAL_CATEGORIES.ATRASADO);
    }

    // 3 e 4. Visitas Hoje e Aulas Exp. Hoje — regra em addAppointmentTodayIfDue
    // (acima): a visita ou a aula que um colega agendou neste lead é dele.
    addAppointmentTodayIfDue(lead);

    // 5. Contato Hoje — regra em addContactTodayIfDue (acima), porque ela roda
    // também sobre os contatos delegados a este consultor por colegas.
    // O cliente com a Renovação de hoje (pendente ou feita) não ganha também o
    // Contato: a renovação reagendada que cai no dia do marco seguinte virava
    // duas tarefas do mesmo cliente (decisão de 02/12/2026). Fica a Renovação,
    // porque é ela que trata o marco.
    if (!renovacaoHoje(lead)) addContactTodayIfDue(lead);

    // 6. Renovação — CLIENTE com um MARCO configurável ativo (ex.: 90/60/30
    // dias antes de vencer) ainda não tratado neste ciclo, OU com um
    // reagendamento de contato vencido. É a ÚNICA categoria que NÃO carrega o
    // guard status!=='Venda' (clientes SÃO 'Venda'). Os marcos SUBSTITUEM o
    // threshold único como gatilho da Meta — o status "A vencer" do sistema
    // (badge/anel em ClientsView, ficha) continua em deriveLeadContractStatus
    // com contractThresholdDays, sem relação com isto (regra em
    // src/lib/renewalGoal.js). Legados sem endsAt nunca entram aqui.
    // A tarefa fecha por daily_goal_done (isCategoryDone) OU some quando o
    // marco é tratado / o cliente renova (shouldPromptRenewal volta a false).
    // O horário real, como no Vencidos: com a meia-noite, no dia do vencimento
    // o contrato ainda não lia como vencido e o cliente entrava nos dois funis.
    if (
      lead.lifecycleStage === 'cliente' &&
      shouldPromptRenewal(lead, nowRef, renewalCheckpoints)
    ) {
      addTarget(lead, DAILY_GOAL_CATEGORY_LABEL.renovacao, DAILY_GOAL_CATEGORIES.RENOVACAO);
    }

    // 7. Vencidos — CLIENTE com contrato vencido dentro do período configurado
    // (renewalGraceDays) e sem contato, visita ou aula marcada para hoje/futuro. Cobrado TODO
    // dia enquanto durar o período; sai por desfecho (reativou / não vai voltar
    // / reagendou) ou quando o período acaba. Regra em src/lib/expiredGoal.js.
    // O "Contato feito" de hoje no cliente vencido já tratou o cliente: ele
    // apaga o próximo contato, e sem esta guarda o Vencidos voltava a cobrá-lo
    // no mesmo dia, como tarefa nova e pendente (bug de 21/10/2026). Vale o
    // mesmo para a visita e a aula de hoje: o Cancelou apaga o agendamento, que
    // segurava a cobrança em shouldPromptExpired (bug de 22/10/2026).
    // A marca de hoje vale de qualquer dono: o colega que recebeu o contato
    // delegado, ou que agendou a aula, fecha a tarefa no nome dele, e o
    // Vencidos voltava para o dono do lead no mesmo dia.
    const feitoHojePorAlguem = (slug) => hasGoalDoneToday(lead, slug, leadInteractions(lead.id), todayStart);
    if (
      shouldPromptExpired(lead, nowRef, renewalGraceDays) &&
      !feitoHojePorAlguem(DAILY_GOAL_CATEGORIES.CONTATO_HOJE) &&
      !feitoHojePorAlguem(DAILY_GOAL_CATEGORIES.VISITA_HOJE) &&
      !feitoHojePorAlguem(DAILY_GOAL_CATEGORIES.AULA_HOJE)
    ) {
      addTarget(lead, DAILY_GOAL_CATEGORY_LABEL.vencido, DAILY_GOAL_CATEGORIES.VENCIDO);
    }
  });

  // Visitas e aulas que este consultor agendou no lead de colegas: SÓ as
  // categorias 3 e 4.
  delegatedAppointmentLeads.forEach(addAppointmentTodayIfDue);

  // Contatos que colegas delegaram a este consultor: SÓ a categoria 5.
  delegatedContactLeads.forEach(addContactTodayIfDue);

  // Tarefas CONCLUÍDAS hoje continuam visíveis (como FEITAS) mesmo que a ação de
  // conclusão tenha tirado o lead da condição viva da categoria. Ex.: concluir um
  // Contato/Atrasado agenda o próximo toque (nextFollowUp futuro), o que remove o
  // lead da categoria — sem isto a marca daily_goal_done ficaria órfã e a tarefa
  // sumiria em vez de contar como feita. addTarget deduplica, então não recria
  // slots já adicionados pela condição viva acima. (mesma correção da PR #125)
  // Categorias cujo alvo é CLIENTE. Cliente é status 'Venda', então o guard
  // abaixo o excluía do laço e a tarefa concluída hoje SUMIA da tela em vez de
  // ficar marcada como feita. Aqui ele mantém visível só o que concluiu nestas
  // duas — nada de lead muda de comportamento.
  const CLIENT_CATEGORY_SLUGS = [DAILY_GOAL_CATEGORIES.RENOVACAO, DAILY_GOAL_CATEGORIES.VENCIDO];
  const addDoneToday = (lead, slugs) => slugs.forEach(slug => {
    if (isMarkedDoneToday(lead, slug)) {
      addTarget(lead, DAILY_GOAL_CATEGORY_LABEL[slug] || slug, slug);
    }
  });
  myLeads.forEach(lead => {
    const isCliente = lead.lifecycleStage === 'cliente';
    if (!isCliente && (lead.status === 'Venda' || lead.status === 'Perda')) return;
    const slugs = isCliente ? CLIENT_CATEGORY_SLUGS : Object.values(DAILY_GOAL_CATEGORIES);
    // A visita, a aula e o contato ficam para o laço de baixo, que olha o dono
    // da marca.
    addDoneToday(lead, slugs.filter(slug => !isTaskOwnerGoalCategory(slug)));
  });
  // A visita, a aula e o contato feitos hoje são de quem tinha a tarefa quando
  // foram marcados (goalOwnerId; a marca de antes do campo vale, no contato,
  // para quem a gravou, e no resto para o dono da tarefa de agora, pelo
  // goalDoneOwnerId). Vale em qualquer lead da base: depois da marca, o passo
  // seguinte agendado por outra pessoa troca o dono da tarefa do agendamento, e
  // o "Contato feito" limpa o próximo contato que o colega recebeu, e a tarefa
  // feita não muda de Meta por isso. Mesmo guard dos leads dele: cliente não
  // tem o contato aqui. O cliente entra com o contato feito hoje (o contato de
  // renovação reagendado), para a tarefa concluída seguir como feita depois do
  // "Contato feito", que apaga o próximo contato. A visita e a aula do cliente e
  // da Perda entram, como no pendente.
  (leads || []).forEach(lead => {
    if (isClientLead(lead)) {
      addDoneToday(lead, TASK_OWNER_GOAL_CATEGORIES);
      return;
    }
    if (lead.status === 'Perda') {
      addDoneToday(lead, APPOINTMENT_GOAL_CATEGORIES);
      return;
    }
    addDoneToday(lead, TASK_OWNER_GOAL_CATEGORIES);
  });

  return Array.from(allTargetLeadsMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// Prévia de AMANHÃ da Meta (o chip "Amanhã" do DailyGoalView): visitas, aulas
// e contatos marcados para o dia seguinte. Não conta na meta de hoje. Cada lead
// entra uma vez, pelo compromisso quando tem, senão pelo próximo contato. A
// visita e a aula vão para o dono da tarefa do agendamento
// (appointmentTaskOwnerId) e o contato vai para quem tem o contato
// (contactOwnerId), que pode ser o colega que o recebeu, como na Meta de hoje.
// A visita e a aula entram em qualquer fase, como na Meta (decisão de
// 21/10/2026); o contato segue o Contato Hoje: Perda fica fora, e Venda só
// quando é cliente. Devolve [{ lead, when }] por horário.
export function tomorrowAppointmentsOf(leads, consultantId, refDate = new Date()) {
  const tStart = new Date(refDate); tStart.setHours(0, 0, 0, 0); tStart.setDate(tStart.getDate() + 1);
  const tEnd = new Date(tStart); tEnd.setHours(23, 59, 59, 999);
  const isTomorrow = (d) => d instanceof Date && !isNaN(d.getTime()) && d >= tStart && d <= tEnd;
  const contatoValido = (l) => l.status !== 'Perda' && (l.status !== 'Venda' || l.lifecycleStage === 'cliente');
  return (leads || [])
    .map(l => {
      // O agendamento só vale quando cai amanhã. O de um dia que já passou (a
      // visita perdida que virou Atrasado e foi reagendada como contato) não
      // pode esconder o contato marcado para amanhã.
      // O próximo contato com tipo de compromisso é eco de agendamento, e não
      // contato: fica de fora, como no Contato Hoje da Meta.
      const appointmentAt = getLeadAppointmentDate(l);
      if (isTomorrow(appointmentAt)) return { lead: l, when: appointmentAt, owner: appointmentTaskOwnerId(l) };
      if (contatoValido(l) && isTomorrow(l.nextFollowUp) && !normalizeAppointmentType(l.nextFollowUpType)) {
        return { lead: l, when: l.nextFollowUp, owner: contactOwnerId(l) };
      }
      return { lead: l, when: null, owner: null };
    })
    .filter(x => x.owner === consultantId && x.when)
    .sort((a, b) => a.when - b.when)
    .map(({ lead, when }) => ({ lead, when }));
}

// Totais de slots de um conjunto processado. Sem tarefas = 100% (meta vazia).
export function slotTotals(processedLeads) {
  const totalSlots = processedLeads.reduce((acc, l) => acc + l.categorySlugs.length, 0);
  const doneSlots = processedLeads.reduce(
    (acc, l) => acc + l.categorySlugs.filter(s => Boolean(l.categoryStatus?.[s])).length,
    0
  );
  return { totalSlots, doneSlots, progress: totalSlots > 0 ? Math.round((doneSlots / totalSlots) * 100) : 100 };
}

// Ritmo do mês a partir do histórico de metas batidas (docs com {date}).
// metaWeekdays = dias da semana em que a meta vale (política da academia);
// a sequência pula dias inativos (não quebram nem contam).
export function computeRitmo(history, metaWeekdays) {
  const hits = new Set((history || []).map(h => h.date).filter(Boolean));
  const isActive = (d) => metaWeekdays.includes(d.getDay());

  const history14 = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
    history14.push({ hit: hits.has(dgDateKey(d)), active: isActive(d), isToday: i === 0, label: d.toLocaleDateString('pt-BR') });
  }

  const today = new Date(); today.setHours(0, 0, 0, 0);
  // Denominador = o mês INTEIRO de dias programados, e hoje entra no numerador.
  // A régua enche até o alvo do mês, então "45%" é "cumpriu 45% da meta do mês".
  // A leitura de ritmo vem da marca de posição esperada na barra, não de
  // encurtar o denominador — encurtar fazia quem batia a meta de manhã aparecer
  // acima de 100%.
  const ultimoDia = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  let monthHits = 0, monthTarget = 0;
  for (let day = 1; day <= ultimoDia; day++) {
    const d = new Date(today.getFullYear(), today.getMonth(), day);
    if (!isActive(d)) continue;
    monthTarget++;
    if (hits.has(dgDateKey(d))) monthHits++;
  }

  // Sequência: anda para trás a partir de hoje; pula dias inativos; um dia
  // ativo SEM hit quebra (exceto hoje, que ainda está em andamento).
  let streak = 0;
  for (let i = 0; i < 400; i++) {
    const d = new Date(today); d.setDate(d.getDate() - i);
    if (!isActive(d)) continue;
    if (hits.has(dgDateKey(d))) streak++;
    else if (i === 0) continue;
    else break;
  }

  return { history14, monthHits, monthTarget, streak };
}
