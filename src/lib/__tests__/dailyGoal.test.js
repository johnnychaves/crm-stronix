// Testes de CARACTERIZAÇÃO da Meta Diária (dailyGoal.js). Cada caso congela o
// comportamento ATUAL das funções puras — inclusive comportamentos estranhos,
// que ficam documentados em comentário (não "corrigidos" aqui). Datas sempre
// construídas em horário LOCAL, como o app faz. O relógio é falso e fixado em
// quarta-feira 15/07/2026 10:00 (funções que leem `new Date()` dependem disso).

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  computeDailyGoalSlots,
  computeVolumeInRange,
  computeDailyVolume,
  interactionOwnerAuthUid,
  buildInteractionsByLead,
  countMetaDaysInMonth,
  volumeTargetFor,
  overdueDaysOf,
  computeRitmo,
  slotTotals,
  dgDateKey,
  DG_CATEGORY_ORDER,
  DG_CATEGORY_META,
  COLOR_TONES,
  tomorrowAppointmentsOf,
  newLeadDueOf,
  newLeadHandledPatch,
  isMetaOverdue,
  withDayAgendaLeads,
  renewedGoalDoneInteraction,
  clientTouchCount
} from '../dailyGoal.js';
import { DAILY_GOAL_CATEGORIES } from '../leads.js';
import { contactDone, contactReschedule, followUpChannelOf } from '../contactGoal.js';
import { consumedFields } from '../outcomeCorrection.js';
import { buildSchedulePatch } from '../schedulePatch.js';
import { computeDayAgenda } from '../dayAgenda.js';

// Quarta-feira, 15 de julho de 2026, 10:00 local — "agora" de referência.
const NOW = new Date(2026, 6, 15, 10, 0, 0);

let seq = 0;
const lead = (over = {}) => ({
  id: over.id || `l${++seq}`,
  name: 'Lead Teste',
  status: 'Contato',
  consultantId: 'u1',
  createdAt: new Date(2026, 6, 10),
  nextFollowUp: null,
  ...over
});

// Interações mínimas com os campos que as funções leem.
const goalDone = (leadId, category, createdAt = new Date(2026, 6, 15, 9, 0)) => ({
  leadId,
  type: 'daily_goal_done',
  dailyGoalCategory: category,
  createdAt
});

// computeDailyGoalSlots exige o Map de interações por lead (não aceita array).
// O 4º argumento agora são os MARCOS de renovação (renewalCheckpoints), não
// mais um threshold único — ver src/lib/renewalGoal.js.
const slots = (leads, interactions = [], renewalCheckpoints = undefined) =>
  computeDailyGoalSlots(leads, buildInteractionsByLead(interactions), 'u1', renewalCheckpoints);

const byId = (arr, id) => arr.find((l) => l.id === id);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('computeDailyGoalSlots — categorias', () => {
  it('novo_24h: só lead criado ANTES de hoje e dentro das últimas 24h', () => {
    const dentro = lead({ createdAt: new Date(2026, 6, 14, 15, 0) }); // ontem 15:00
    const criadoHoje = lead({ createdAt: new Date(2026, 6, 15, 9, 0) }); // hoje não entra
    const result = slots([dentro, criadoHoje]);
    expect(byId(result, dentro.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.NOVO_24H]);
    expect(byId(result, criadoHoje.id)).toBeUndefined();
  });

  it('novo_24h EXPIRA 24h após o cadastro, não no fim do dia seguinte (janela [agora-24h, 00:00 de hoje))', () => {
    // Caracterização: às 10:00 de hoje, um lead criado ontem às 08:00 já saiu
    // da categoria (mais de 24h atrás) — a tarefa "some" no meio do dia.
    const expirado = lead({ createdAt: new Date(2026, 6, 14, 8, 0) });
    expect(slots([expirado])).toEqual([]);
  });

  it('atrasado: nextFollowUp vencido antes de hoje; follow-up de hoje NÃO é atraso', () => {
    const atrasado = lead({ nextFollowUp: new Date(2026, 6, 13, 9, 0) });
    const deHoje = lead({ nextFollowUp: new Date(2026, 6, 15, 9, 0) });
    const result = slots([atrasado, deHoje]);
    expect(byId(result, atrasado.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.ATRASADO]);
    // O follow-up de hoje (mesmo com hora já passada) cai em contato_hoje.
    expect(byId(result, deHoje.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
  });

  it('visita_hoje: agendamento tipo visita com data dentro de hoje', () => {
    const hoje = lead({ appointmentType: 'visita', appointmentScheduledFor: new Date(2026, 6, 15, 14, 0) });
    const amanha = lead({ appointmentType: 'visita', appointmentScheduledFor: new Date(2026, 6, 16, 14, 0) });
    const result = slots([hoje, amanha]);
    expect(byId(result, hoje.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.VISITA_HOJE]);
    expect(byId(result, amanha.id)).toBeUndefined();
  });

  it('campos legados (nextFollowUpType) normalizam pra visita/aula e NÃO caem em contato_hoje', () => {
    const visitaLegada = lead({ nextFollowUpType: 'Visita', nextFollowUp: new Date(2026, 6, 15, 14, 0) });
    const aulaLegada = lead({ nextFollowUpType: 'Aula Experimental', nextFollowUp: new Date(2026, 6, 15, 11, 0) });
    const result = slots([visitaLegada, aulaLegada]);
    expect(byId(result, visitaLegada.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.VISITA_HOJE]);
    expect(byId(result, aulaLegada.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.AULA_HOJE]);
  });

  it('aula_hoje: agendamento aula_experimental hoje', () => {
    const l = lead({ appointmentType: 'aula_experimental', appointmentScheduledFor: new Date(2026, 6, 15, 18, 0) });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.AULA_HOJE]);
  });

  it('contato_hoje: nextFollowUp hoje sem tipo de agendamento', () => {
    const l = lead({ nextFollowUp: new Date(2026, 6, 15, 16, 0) });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
  });

  // Regressão do bug relatado em 18/08/2026: agendar mensagem depois de uma aula
  // apagava a aula. Com o compromisso PRESERVADO, a categoria 5 não pode mais se
  // esconder pelo TIPO do agendamento, senão a mensagem some da Meta e o
  // consultor perde a tarefa. O critério passa a ser a DATA.
  it('contato_hoje: aparece mesmo com aula FUTURA marcada no lead', () => {
    const l = lead({
      appointmentType: 'aula_experimental',
      appointmentScheduledFor: new Date(2026, 6, 20, 18, 0), // semana que vem
      nextFollowUp: new Date(2026, 6, 15, 16, 0),            // mensagem de hoje
    });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
  });

  it('contato_hoje: aparece mesmo com visita FUTURA marcada no lead', () => {
    const l = lead({
      appointmentType: 'visita',
      appointmentScheduledFor: new Date(2026, 6, 22, 9, 0),
      nextFollowUp: new Date(2026, 6, 15, 16, 0),
    });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
  });

  // A supressão existe porque agendar uma AULA também grava nextFollowUp: sem
  // ela, todo lead com aula hoje apareceria como Contato Hoje por tabela. O
  // critério é o CANAL do follow-up, não a data: 'Aula Experimental' no
  // nextFollowUpType é só o eco do compromisso.
  it('contato_hoje NÃO duplica com o eco da própria aula', () => {
    const l = lead({
      appointmentType: 'aula_experimental',
      appointmentScheduledFor: new Date(2026, 6, 15, 18, 0),
      nextFollowUp: new Date(2026, 6, 15, 18, 0),
      nextFollowUpType: 'Aula Experimental',
    });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.AULA_HOJE]);
  });

  // Cenário que o Johnny testou ao vivo em 18/08/2026: aula marcada para hoje
  // E mensagem de confirmação marcada para hoje. São DUAS tarefas reais — a
  // aula para atender e a mensagem para mandar — e as duas têm que aparecer.
  it('aula hoje + mensagem hoje geram as DUAS tarefas', () => {
    const l = lead({
      appointmentType: 'aula_experimental',
      appointmentScheduledFor: new Date(2026, 6, 15, 18, 0),
      nextFollowUp: new Date(2026, 6, 15, 18, 0),
      nextFollowUpType: 'Mensagem',
    });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([
      DAILY_GOAL_CATEGORIES.AULA_HOJE,
      DAILY_GOAL_CATEGORIES.CONTATO_HOJE,
    ]);
  });

  it('visita hoje + ligação hoje geram as DUAS tarefas', () => {
    const l = lead({
      appointmentType: 'visita',
      appointmentScheduledFor: new Date(2026, 6, 15, 9, 0),
      nextFollowUp: new Date(2026, 6, 15, 15, 0),
      nextFollowUpType: 'Ligação',
    });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([
      DAILY_GOAL_CATEGORIES.VISITA_HOJE,
      DAILY_GOAL_CATEGORIES.CONTATO_HOJE,
    ]);
  });

  it('contato_hoje: aparece mesmo com aula FUTURA marcada no lead', () => {
    const l = lead({
      appointmentType: 'aula_experimental',
      appointmentScheduledFor: new Date(2026, 6, 20, 18, 0), // semana que vem
      nextFollowUp: new Date(2026, 6, 15, 16, 0),            // mensagem de hoje
    });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
  });

  it('contato_hoje: aparece mesmo com visita FUTURA marcada no lead', () => {
    const l = lead({
      appointmentType: 'visita',
      appointmentScheduledFor: new Date(2026, 6, 22, 9, 0),
      nextFollowUp: new Date(2026, 6, 15, 16, 0),
    });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
  });


  it('um lead pode ocupar mais de uma categoria (uma entrada, vários slugs)', () => {
    // Criado ontem 20:00 (dentro da janela 24h) E com follow-up vencido.
    const l = lead({ createdAt: new Date(2026, 6, 14, 20, 0), nextFollowUp: new Date(2026, 6, 13, 9, 0) });
    const result = slots([l]);
    expect(result.length).toBe(1);
    expect(result[0].categorySlugs.sort()).toEqual(
      [DAILY_GOAL_CATEGORIES.NOVO_24H, DAILY_GOAL_CATEGORIES.ATRASADO].sort()
    );
  });

  it('filtra por consultantId: lead de outro consultor não gera slot', () => {
    const outro = lead({ consultantId: 'u2', nextFollowUp: new Date(2026, 6, 13) });
    expect(slots([outro])).toEqual([]);
  });

  it('ordena por createdAt decrescente (mais novo primeiro)', () => {
    const antigo = lead({ createdAt: new Date(2026, 6, 10), nextFollowUp: new Date(2026, 6, 13) });
    const novo = lead({ createdAt: new Date(2026, 6, 14, 20, 0) });
    const result = slots([antigo, novo]);
    expect(result.map((l) => l.id)).toEqual([novo.id, antigo.id]);
  });
});

describe('computeDailyGoalSlots — renovação (marcos configuráveis, renewalGoal.js)', () => {
  const cliente = (over = {}) =>
    lead({
      lifecycleStage: 'cliente',
      status: 'Venda',
      convertedAt: new Date(2026, 5, 1),
      currentContractStatus: 'ativo',
      renewalHandledCheckpoints: [],
      renewalDeclined: false,
      ...over
    });

  it('cliente com marco ativo (default [90,60,30]) entra em renovacao mesmo sendo status Venda', () => {
    const c = cliente({ currentContractEndsAt: new Date(2026, 6, 30) }); // vence em 15 dias → marco 30
    const result = slots([c]);
    expect(byId(result, c.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.RENOVACAO]);
    expect(byId(result, c.id).categoryStatus[DAILY_GOAL_CATEGORIES.RENOVACAO]).toBe(false);
  });

  it('os marcos SUBSTITUEM o threshold único: 40 dias fora já entra no marco 60 (default), sem marco nenhum com [30] só', () => {
    const c = cliente({ currentContractEndsAt: new Date(2026, 7, 24) }); // +40 dias
    // Default [90,60,30]: 40 dias cai no marco 60 (menor marco >= 40).
    expect(byId(slots([c]), c.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.RENOVACAO]);
    // Com um único marco de 30, 40 dias ainda não alcançou nenhum marco.
    expect(slots([c], [], [30])).toEqual([]);
  });

  it('marco já tratado (renewalHandledCheckpoints) some da meta; outro marco ainda não tratado volta a entrar', () => {
    const tratado = cliente({ currentContractEndsAt: new Date(2026, 6, 30), renewalHandledCheckpoints: [30] }); // marco ativo = 30, já tratado
    expect(slots([tratado])).toEqual([]);
    const outroMarco = cliente({ currentContractEndsAt: new Date(2026, 7, 9), renewalHandledCheckpoints: [90] }); // +25 dias → marco 30, 90 é outro marco
    expect(byId(slots([outroMarco]), outroMarco.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.RENOVACAO]);
  });

  it('renewalDeclined=true nunca entra, mesmo com marco ativo não tratado', () => {
    const c = cliente({ currentContractEndsAt: new Date(2026, 6, 30), renewalDeclined: true });
    expect(slots([c])).toEqual([]);
  });

  it('cliente REAGENDADO (marco em handled + nextFollowUp hoje) sai de Renovações e vira Contato', () => {
    // Efeito do desfecho "Reagendar": marca o marco atual como tratado e grava
    // um nextFollowUp de contato. O cliente (status Venda) passa a aparecer em
    // Contatos — não mais em Renovações (regra em src/lib/renewalGoal.js +
    // exceção de cliente na categoria Contato).
    const c = cliente({
      currentContractEndsAt: new Date(2026, 6, 30), // marco ativo era 30
      renewalHandledCheckpoints: [30],
      nextFollowUp: new Date(2026, 6, 15, 14, 0),   // hoje
      nextFollowUpType: 'Mensagem'
    });
    expect(byId(slots([c]), c.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
  });

  it('cliente REAGENDADO volta a Renovações quando chega o PRÓXIMO marco', () => {
    // handled=[90] (reagendou no marco 90). Quando o prazo cai pra faixa do 60,
    // o marco ativo (60) não está em handled → reaparece em Renovações. Sem
    // nextFollowUp de hoje aqui (a data do contato anterior já passou).
    const c = cliente({ currentContractEndsAt: new Date(2026, 7, 29), renewalHandledCheckpoints: [90] }); // +45 dias → marco 60
    expect(byId(slots([c]), c.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.RENOVACAO]);
  });

  // Decisão de 02/12/2026: reagendou no marco 90 para um dia que já é o do
  // marco 60. Eram duas tarefas do mesmo cliente no mesmo dia (Renovação e
  // Contato); fica só a Renovação, que é quem trata o marco.
  it('renovação reagendada que cai no dia do marco seguinte vira uma tarefa só, a Renovação', () => {
    const c = cliente({
      currentContractEndsAt: new Date(2026, 7, 29), // +45 dias → marco 60
      renewalHandledCheckpoints: [90],
      nextFollowUp: new Date(2026, 6, 15, 14, 0),
      nextFollowUpType: 'Mensagem'
    });
    expect(byId(slots([c]), c.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.RENOVACAO]);
    // Feita a Renovação ("Não vai renovar", que não apaga o contato de hoje), o
    // Contato não volta como tarefa nova no mesmo dia.
    const tratado = { ...c, renewalHandledCheckpoints: [90, 60], renewalDeclined: true };
    expect(byId(slots([tratado], [goalDone(c.id, DAILY_GOAL_CATEGORIES.RENOVACAO)]), c.id).categorySlugs)
      .toEqual([DAILY_GOAL_CATEGORIES.RENOVACAO]);
  });

  it('contrato vencido não entra mais em Renovações — vira tarefa do funil Vencidos', () => {
    // Comportamento MUDOU de propósito: antes esse cliente ainda entrava aqui,
    // dentro da tolerância de 15 dias depois do vencimento. Agora a Renovação
    // para no dia do vencimento (corte limpo, src/lib/renewalGoal.js) e quem
    // venceu vira tarefa do funil Vencidos (src/lib/expiredGoal.js) — a
    // categoria já está ligada em computeDailyGoalSlots (Task 3).
    const vencido = cliente({ currentContractEndsAt: new Date(2026, 6, 14) }); // ontem
    const result = slots([vencido]);
    expect(byId(result, vencido.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.VENCIDO]);
  });

  it('contrato cancelado, sem endsAt ou sem lifecycleStage cliente não entram', () => {
    const cancelado = cliente({ currentContractEndsAt: new Date(2026, 6, 30), currentContractStatus: 'cancelado' });
    const semVigencia = cliente({ currentContractEndsAt: null }); // legado
    const semStage = lead({ status: 'Venda', currentContractStatus: 'ativo', currentContractEndsAt: new Date(2026, 6, 20) });
    expect(slots([cancelado, semVigencia, semStage])).toEqual([]);
  });

  it('renovacao fecha por daily_goal_done da categoria', () => {
    const c = cliente({ currentContractEndsAt: new Date(2026, 6, 30) });
    const result = slots([c], [goalDone(c.id, DAILY_GOAL_CATEGORIES.RENOVACAO)]);
    expect(byId(result, c.id).categoryStatus[DAILY_GOAL_CATEGORIES.RENOVACAO]).toBe(true);
  });

  it('cliente convertido HOJE com marco ativo nasce com renovacao já concluída (isLeadResolvedToday)', () => {
    // Caracterização: convertedAt >= 00:00 de hoje + status Venda auto-conclui
    // a categoria — única categoria em que esse auto-done é observável, porque
    // as demais excluem status Venda antes de olhar a conclusão.
    const c = cliente({ convertedAt: new Date(2026, 6, 15, 9, 0), currentContractEndsAt: new Date(2026, 6, 30) });
    const result = slots([c]);
    expect(byId(result, c.id).categoryStatus[DAILY_GOAL_CATEGORIES.RENOVACAO]).toBe(true);
  });
});

describe('computeDailyGoalSlots — conclusão e guards de Venda/Perda', () => {
  it('daily_goal_done de hoje marca a categoria como feita; de ontem não', () => {
    const l = lead({ nextFollowUp: new Date(2026, 6, 13) });
    const feito = slots([l], [goalDone(l.id, DAILY_GOAL_CATEGORIES.ATRASADO)]);
    expect(byId(feito, l.id).categoryStatus[DAILY_GOAL_CATEGORIES.ATRASADO]).toBe(true);

    const ontem = slots([l], [goalDone(l.id, DAILY_GOAL_CATEGORIES.ATRASADO, new Date(2026, 6, 14, 18, 0))]);
    expect(byId(ontem, l.id).categoryStatus[DAILY_GOAL_CATEGORIES.ATRASADO]).toBe(false);
  });

  it('aceita a categoria também em metadata.category (formato antigo)', () => {
    const l = lead({ nextFollowUp: new Date(2026, 6, 13) });
    const interaction = {
      leadId: l.id,
      type: 'daily_goal_done',
      metadata: { category: DAILY_GOAL_CATEGORIES.ATRASADO },
      createdAt: new Date(2026, 6, 15, 9, 0)
    };
    const result = slots([l], [interaction]);
    expect(byId(result, l.id).categoryStatus[DAILY_GOAL_CATEGORIES.ATRASADO]).toBe(true);
  });

  it('tarefa concluída hoje continua visível como FEITA mesmo saindo da condição viva', () => {
    // Concluir um Contato agenda o próximo toque (nextFollowUp amanhã) — o lead
    // sai da categoria viva, mas o passe de "concluídas hoje" readiciona o slot.
    const l = lead({ nextFollowUp: new Date(2026, 6, 16, 9, 0) });
    const result = slots([l], [goalDone(l.id, DAILY_GOAL_CATEGORIES.CONTATO_HOJE)]);
    expect(byId(result, l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
    expect(byId(result, l.id).categoryStatus[DAILY_GOAL_CATEGORIES.CONTATO_HOJE]).toBe(true);
  });

  it('lead vendido HOJE some dos slots MESMO com tarefa concluída hoje', () => {
    // Caracterização: o guard status==='Venda' vale nas condições vivas E no
    // passe de concluídas — vender o lead apaga o slot (feito) do dia, então o
    // total de tarefas do consultor DIMINUI em vez de contar como concluído.
    const vendido = lead({
      status: 'Venda',
      convertedAt: new Date(2026, 6, 15, 9, 30),
      nextFollowUp: new Date(2026, 6, 13)
    });
    const result = slots([vendido], [goalDone(vendido.id, DAILY_GOAL_CATEGORIES.ATRASADO, new Date(2026, 6, 15, 8, 0))]);
    expect(result).toEqual([]);
  });

  it('lead perdido hoje também some dos slots', () => {
    const perdido = lead({ status: 'Perda', lostAt: new Date(2026, 6, 15, 9, 0), nextFollowUp: new Date(2026, 6, 13) });
    expect(slots([perdido])).toEqual([]);
  });

  it('hasOtherActivityToday: nota de hoje liga o badge; observação de cadastro e daily_goal_done não', () => {
    const comNota = lead({ nextFollowUp: new Date(2026, 6, 13) });
    const comCadastro = lead({ nextFollowUp: new Date(2026, 6, 13) });
    const interactions = [
      { leadId: comNota.id, type: 'note', text: 'liguei e combinei visita', createdAt: new Date(2026, 6, 15, 9, 0) },
      { leadId: comCadastro.id, type: 'note', text: 'OBSERVAÇÃO DO CADASTRO: veio do insta', createdAt: new Date(2026, 6, 15, 9, 0) }
    ];
    const result = slots([comNota, comCadastro], interactions);
    expect(byId(result, comNota.id).hasOtherActivityToday).toBe(true);
    expect(byId(result, comCadastro.id).hasOtherActivityToday).toBe(false);
  });
});

describe('slotTotals', () => {
  it('soma slots por lead×categoria e arredonda o progresso', () => {
    const processed = [
      { categorySlugs: ['a', 'b', 'c'], categoryStatus: { a: true, b: false, c: false } }
    ];
    expect(slotTotals(processed)).toEqual({ totalSlots: 3, doneSlots: 1, progress: 33 });
  });

  it('meta vazia = 100%', () => {
    expect(slotTotals([])).toEqual({ totalSlots: 0, doneSlots: 0, progress: 100 });
  });
});

describe('computeVolumeInRange', () => {
  const FROM = new Date(2026, 6, 13, 0, 0, 0, 0);
  const TO = new Date(2026, 6, 15, 0, 0, 0, 0);

  it('leads novos: createdAt em [from, to) do consultor certo', () => {
    const leads = [
      lead({ createdAt: new Date(2026, 6, 13, 0, 0) }), // exatamente em from → conta
      lead({ createdAt: new Date(2026, 6, 14, 23, 0) }),
      lead({ createdAt: new Date(2026, 6, 12, 23, 59) }), // antes → não
      lead({ createdAt: new Date(2026, 6, 15, 0, 0) }), // exatamente em to → não (exclusivo)
      lead({ consultantId: 'u2', createdAt: new Date(2026, 6, 14) }) // outro consultor
    ];
    const v = computeVolumeInRange(leads, [], 'u1', 'a1', FROM, TO);
    expect(v).toEqual({ total: 2, agendamentos: 0, leadsNovos: 2 });
  });

  it('agendamentos: interações com volumeKind cujo actorAuthUid é o consultor', () => {
    const interactions = [
      { actorAuthUid: 'a1', volumeKind: 'visita', createdAt: new Date(2026, 6, 14, 10, 0) },
      { actorAuthUid: 'a1', volumeKind: 'mensagem', createdAt: new Date(2026, 6, 14, 11, 0) },
      { actorAuthUid: 'a1', type: 'note', createdAt: new Date(2026, 6, 14, 12, 0) }, // sem volumeKind → não
      { actorAuthUid: 'a2', volumeKind: 'visita', createdAt: new Date(2026, 6, 14, 13, 0) } // outro autor → não
    ];
    const v = computeVolumeInRange([], interactions, 'u1', 'a1', FROM, TO);
    expect(v).toEqual({ total: 2, agendamentos: 2, leadsNovos: 0 });
  });

  it('PR C: interação só com leadConsultantAuthUid (sem actor/consultant) AGORA conta (fallback)', () => {
    // Antes da PR C o filtro olhava direto i.consultantAuthUid (sempre ausente),
    // então interações antigas/importadas que só carregam leadConsultantAuthUid
    // eram ignoradas e "agendamentos" ficava subcontado. Com interactionOwnerAuthUid
    // o dono cai no dono do LEAD quando não há autor da ação — passa a contar.
    const interactions = [
      { leadConsultantAuthUid: 'a1', volumeKind: 'visita', createdAt: new Date(2026, 6, 14, 10, 0) }
    ];
    const v = computeVolumeInRange([], interactions, 'u1', 'a1', FROM, TO);
    expect(v).toEqual({ total: 1, agendamentos: 1, leadsNovos: 0 });
  });

  it('precedência do autor: actorAuthUid de OUTRO usuário não conta, mesmo com leadConsultantAuthUid do consultor', () => {
    // A ação foi FEITA por a2 (actor) sobre um lead cujo dono é a1. Volume é
    // esforço de quem AGIU: actorAuthUid tem precedência, então não entra no
    // volume de a1 (nem seria contado como se a1 tivesse trabalhado).
    const interactions = [
      { actorAuthUid: 'a2', leadConsultantAuthUid: 'a1', volumeKind: 'visita', createdAt: new Date(2026, 6, 14, 10, 0) }
    ];
    const v = computeVolumeInRange([], interactions, 'u1', 'a1', FROM, TO);
    expect(v).toEqual({ total: 0, agendamentos: 0, leadsNovos: 0 });
    // ...e conta pro autor real (a2), pela mesma régua.
    const vAutor = computeVolumeInRange([], interactions, 'u1', 'a2', FROM, TO);
    expect(vAutor.agendamentos).toBe(1);
  });

  it('metaWeekdays: ação em dia fora da meta não entra (lead nem interação)', () => {
    const segASex = [1, 2, 3, 4, 5];
    const leads = [
      lead({ createdAt: new Date(2026, 6, 15, 8, 0) }), // quarta → conta
      lead({ createdAt: new Date(2026, 6, 18, 8, 0) }) // sábado → não
    ];
    const interactions = [
      { actorAuthUid: 'a1', volumeKind: 'ligacao', createdAt: new Date(2026, 6, 14, 10, 0) }, // terça → conta
      { actorAuthUid: 'a1', volumeKind: 'ligacao', createdAt: new Date(2026, 6, 18, 10, 0) } // sábado → não
    ];
    const v = computeVolumeInRange(leads, interactions, 'u1', 'a1', FROM, new Date(2026, 6, 20), segASex);
    expect(v).toEqual({ total: 2, agendamentos: 1, leadsNovos: 1 });
  });

  it('createdAt que não é Date (ex.: Timestamp cru) é ignorado', () => {
    const leads = [lead({ createdAt: { seconds: new Date(2026, 6, 14).getTime() / 1000 } })];
    const v = computeVolumeInRange(leads, [], 'u1', 'a1', FROM, TO);
    expect(v.leadsNovos).toBe(0);
  });
});

describe('computeDailyVolume (janela = hoje, relógio falso)', () => {
  it('conta lead criado hoje e interação de hoje; ontem fica fora', () => {
    const leads = [
      lead({ createdAt: new Date(2026, 6, 15, 8, 0) }),
      lead({ createdAt: new Date(2026, 6, 14, 23, 0) })
    ];
    const interactions = [
      { actorAuthUid: 'a1', volumeKind: 'visita', createdAt: new Date(2026, 6, 15, 9, 0) },
      { actorAuthUid: 'a1', volumeKind: 'visita', createdAt: new Date(2026, 6, 14, 9, 0) }
    ];
    const v = computeDailyVolume(leads, interactions, 'u1', 'a1');
    expect(v).toEqual({ total: 2, agendamentos: 1, leadsNovos: 1 });
  });

  it('a janela de hoje é ABERTA no fim: ação datada de amanhã também conta', () => {
    // Caracterização: computeDailyVolume passa só o início do dia (to = null),
    // então qualquer createdAt futuro entra na conta de hoje.
    const interactions = [
      { consultantAuthUid: 'a1', volumeKind: 'mensagem', createdAt: new Date(2026, 6, 16, 9, 0) }
    ];
    const v = computeDailyVolume([], interactions, 'u1', 'a1');
    expect(v.agendamentos).toBe(1);
  });
});

describe('interactionOwnerAuthUid (dono da ação p/ volume — PR C)', () => {
  it('precedência: actorAuthUid > consultantAuthUid > leadConsultantAuthUid', () => {
    expect(interactionOwnerAuthUid({ actorAuthUid: 'a', consultantAuthUid: 'b', leadConsultantAuthUid: 'c' })).toBe('a');
    expect(interactionOwnerAuthUid({ consultantAuthUid: 'b', leadConsultantAuthUid: 'c' })).toBe('b');
    expect(interactionOwnerAuthUid({ leadConsultantAuthUid: 'c' })).toBe('c');
  });
  it('sem nenhum dono → null; usa ?? (string vazia é valor válido, não cai)', () => {
    expect(interactionOwnerAuthUid({})).toBe(null);
    expect(interactionOwnerAuthUid(null)).toBe(null);
    expect(interactionOwnerAuthUid({ actorAuthUid: '' })).toBe('');
  });
});

describe('buildInteractionsByLead', () => {
  it('agrupa por leadId preservando a ordem de chegada', () => {
    const i1 = { leadId: 'l1', type: 'note', createdAt: new Date(2026, 6, 14) };
    const i2 = { leadId: 'l2', type: 'note', createdAt: new Date(2026, 6, 14) };
    const i3 = { leadId: 'l1', type: 'daily_goal_done', createdAt: new Date(2026, 6, 15) };
    const map = buildInteractionsByLead([i1, i2, i3]);
    expect(map.size).toBe(2);
    expect(map.get('l1')).toEqual([i1, i3]);
    expect(map.get('l2')).toEqual([i2]);
  });

  it('entrada nula vira Map vazio', () => {
    expect(buildInteractionsByLead(null).size).toBe(0);
  });
});

describe('countMetaDaysInMonth', () => {
  const SEG_A_SEX = [1, 2, 3, 4, 5];

  it('conta dias programados de 1º até a data de referência', () => {
    // Julho/2026 até dia 15: úteis = 1,2,3,6,7,8,9,10,13,14,15 → 11.
    expect(countMetaDaysInMonth(SEG_A_SEX, new Date(2026, 6, 15, 10, 0))).toBe(11);
    // Só sábados: 4 e 11 → 2.
    expect(countMetaDaysInMonth([6], new Date(2026, 6, 15, 10, 0))).toBe(2);
  });

  it('metaWeekdays null é seguro: nenhum dia conta', () => {
    expect(countMetaDaysInMonth(null, new Date(2026, 6, 15))).toBe(0);
  });
});

describe('volumeTargetFor (100% individual, sem padrão de academia)', () => {
  it('sem usuário → 0; alvo próprio vence e é capado em 500 (com floor)', () => {
    expect(volumeTargetFor(null)).toBe(0);
    expect(volumeTargetFor({ dailyVolumeTarget: 7 })).toBe(7);
    expect(volumeTargetFor({ dailyVolumeTarget: 7.9 })).toBe(7);
    expect(volumeTargetFor({ dailyVolumeTarget: 900 })).toBe(500);
  });

  it('0, vazio ou inválido = prospecção DESABILITADA', () => {
    expect(volumeTargetFor({ dailyVolumeTarget: 0 })).toBe(0);
    expect(volumeTargetFor({ dailyVolumeTarget: '' })).toBe(0);
    expect(volumeTargetFor({ dailyVolumeTarget: 'abc' })).toBe(0);
    expect(volumeTargetFor({ role: 'consultant' })).toBe(0); // sem alvo → sem meta
  });

  it('vale igual para consultor e gestor: só o alvo individual conta', () => {
    expect(volumeTargetFor({ role: 'admin', dailyVolumeTarget: 12 })).toBe(12);
    expect(volumeTargetFor({ role: 'consultant', dailyVolumeTarget: 10 })).toBe(10);
    // 2º argumento antigo (academyDefault) é ignorado — não existe mais padrão.
    expect(volumeTargetFor({ role: 'consultant' }, 10)).toBe(0);
  });
});

describe('overdueDaysOf', () => {
  const REF = new Date(2026, 6, 15, 10, 0);

  it('sem follow-up, follow-up de hoje ou futuro → 0', () => {
    expect(overdueDaysOf(lead({ nextFollowUp: null }), REF)).toBe(0);
    expect(overdueDaysOf(lead({ nextFollowUp: new Date(2026, 6, 15, 9, 0) }), REF)).toBe(0); // dia parcial não conta
    expect(overdueDaysOf(lead({ nextFollowUp: new Date(2026, 6, 20) }), REF)).toBe(0);
  });

  it('vencido: mínimo 1 (ontem à noite) e ceil de dias cheios', () => {
    expect(overdueDaysOf(lead({ nextFollowUp: new Date(2026, 6, 14, 23, 0) }), REF)).toBe(1);
    // 13/07 12:00 → 1,5 dia até 15/07 00:00 → arredonda pra cima: 2.
    expect(overdueDaysOf(lead({ nextFollowUp: new Date(2026, 6, 13, 12, 0) }), REF)).toBe(2);
  });
});

describe('dgDateKey', () => {
  it('gera YYYY-MM-DD em hora local com zero à esquerda', () => {
    expect(dgDateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(dgDateKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });
});

describe('computeRitmo (só com metaWeekdays válido — array)', () => {
  // NÃO testar metaWeekdays undefined: computeRitmo chama .includes direto
  // (crash conhecido/latente, fora do escopo desta caracterização).
  const SEG_A_SEX = [1, 2, 3, 4, 5];

  it('monthTarget conta TODOS os dias ativos do mês; hits fora de dia ativo não pontuam', () => {
    const history = [
      { date: '2026-07-13' },
      { date: '2026-07-14' },
      { date: '2026-07-11' } // sábado: dia inativo, não entra em monthHits
    ];
    const r = computeRitmo(history, SEG_A_SEX);
    // O mês INTEIRO: julho/2026 tem 23 dias úteis. A régua enche até o alvo do
    // mês, e a leitura de ritmo vem da marca de posição esperada na barra.
    expect(r.monthTarget).toBe(23);
    expect(r.monthHits).toBe(2);
  });

  it('sequência: hoje sem hit não quebra; dia ativo sem hit quebra; inativos são pulados', () => {
    // Hits em seg 13 e ter 14; hoje (qua 15) ainda sem hit; sex 10 sem hit.
    // Caminhada: 15 (hoje, pula) → 14 ✓ → 13 ✓ → 12/11 (inativos) → 10 ✗ quebra.
    const r = computeRitmo([{ date: '2026-07-13' }, { date: '2026-07-14' }], SEG_A_SEX);
    expect(r.streak).toBe(2);

    const comHoje = computeRitmo(
      [{ date: '2026-07-13' }, { date: '2026-07-14' }, { date: '2026-07-15' }],
      SEG_A_SEX
    );
    expect(comHoje.streak).toBe(3);

    const soHoje = computeRitmo([{ date: '2026-07-15' }], SEG_A_SEX);
    expect(soHoje.streak).toBe(1); // ontem (ter 14) ativo sem hit quebra depois de contar hoje
  });

  it('history14 tem 14 dias, o último é hoje, e marca hit/active por dia', () => {
    const r = computeRitmo([{ date: '2026-07-14' }], SEG_A_SEX);
    expect(r.history14.length).toBe(14);
    expect(r.history14[13].isToday).toBe(true);
    expect(r.history14[13].active).toBe(true); // quarta
    expect(r.history14[12].hit).toBe(true); // ontem (14/07) tem hit
    expect(r.history14[9].active).toBe(false); // 11/07, sábado
  });
});

describe('computeRitmo — o mês inteiro é o denominador', () => {
  const WEEKDAYS = [1, 2, 3, 4, 5];

  it('conta todos os dias programados do mês, inclusive os que não chegaram', () => {
    const { monthTarget } = computeRitmo([], WEEKDAYS);
    expect(monthTarget).toBe(23);
  });

  it('conta a meta batida hoje no numerador', () => {
    const history = [{ date: '2026-07-14' }, { date: '2026-07-15' }];
    const { monthHits, monthTarget } = computeRitmo(history, WEEKDAYS);
    expect(monthHits).toBe(2);
    expect(monthTarget).toBe(23);
  });

  it('nunca passa de 100%: numerador e denominador são da mesma escala', () => {
    // Todos os dias úteis de julho batidos.
    const todos = [];
    for (let d = 1; d <= 31; d++) {
      const dia = new Date(2026, 6, d);
      if (WEEKDAYS.includes(dia.getDay())) todos.push({ date: dgDateKey(dia) });
    }
    const { monthHits, monthTarget } = computeRitmo(todos, WEEKDAYS);
    expect(monthHits).toBe(monthTarget);
  });

  it('mantém hoje na sequência e na régua de 14 dias', () => {
    const history = [{ date: '2026-07-14' }, { date: '2026-07-15' }];
    const { streak, history14 } = computeRitmo(history, WEEKDAYS);
    expect(streak).toBe(2);
    expect(history14[13]).toMatchObject({ isToday: true, hit: true });
  });
});

// ── A configuração de marcos precisa CHEGAR até computeDailyGoalSlots ───────
// A função respeita o 4º argumento; quem chamava sem ele caía no padrão e
// divergia da tela do consultor.
describe('computeDailyGoalSlots — marcos de renovação vêm da configuração', () => {
  const cliente = (endsAt) => lead({
    id: 'c1',
    status: 'Venda',
    lifecycleStage: 'cliente',
    createdAt: new Date(2026, 0, 10),
    currentContractEndsAt: endsAt,
  });

  it('não surfa o cliente quando o marco configurado ainda não chegou', () => {
    // Vence em 13/09/2026, 60 dias depois de hoje (15/07). Só o marco de 30
    // está configurado, então ainda não é hora de falar com ele.
    const leads = [cliente(new Date(2026, 8, 13))];
    expect(computeDailyGoalSlots(leads, new Map(), 'u1', [30])).toHaveLength(0);
  });

  it('surfa o cliente quando o marco configurado é o de 60 dias', () => {
    const leads = [cliente(new Date(2026, 8, 13))];
    const slots = computeDailyGoalSlots(leads, new Map(), 'u1', [60]);
    expect(slots).toHaveLength(1);
    expect(slots[0].categorySlugs).toContain(DAILY_GOAL_CATEGORIES.RENOVACAO);
  });
});

describe('computeDailyGoalSlots — funil Vencidos', () => {
  const CONSULTOR = 'u1';

  const clienteVencido = (over = {}) => {
    const endsAt = new Date();
    endsAt.setHours(0, 0, 0, 0);
    endsAt.setDate(endsAt.getDate() - 3);
    return {
      id: 'v1',
      name: 'Cliente Vencido',
      consultantId: CONSULTOR,
      status: 'Venda',
      lifecycleStage: 'cliente',
      createdAt: new Date(2025, 0, 10),
      currentContractStartsAt: new Date(2025, 0, 10),
      currentContractEndsAt: endsAt,
      ...over
    };
  };

  const slugsOf = (leads, id) => {
    const found = leads.find((l) => l.id === id);
    return found ? found.categorySlugs : [];
  };

  it('cliente vencido aparece em Vencidos e não em Renovações', () => {
    const out = computeDailyGoalSlots([clienteVencido()], new Map(), CONSULTOR, [90, 60, 30], 15);
    expect(slugsOf(out, 'v1')).toContain(DAILY_GOAL_CATEGORIES.VENCIDO);
    expect(slugsOf(out, 'v1')).not.toContain(DAILY_GOAL_CATEGORIES.RENOVACAO);
  });

  it('fora do período não aparece em nenhum dos dois', () => {
    const endsAt = new Date();
    endsAt.setHours(0, 0, 0, 0);
    endsAt.setDate(endsAt.getDate() - 40);
    const out = computeDailyGoalSlots([clienteVencido({ currentContractEndsAt: endsAt })], new Map(), CONSULTOR, [90, 60, 30], 15);
    expect(slugsOf(out, 'v1')).toEqual([]);
  });

  it('cliente vencido com contato marcado para hoje aparece só em Contatos', () => {
    const hoje = new Date();
    hoje.setHours(9, 0, 0, 0);
    const out = computeDailyGoalSlots([clienteVencido({ nextFollowUp: hoje, nextFollowUpType: 'Mensagem' })], new Map(), CONSULTOR, [90, 60, 30], 15);
    expect(slugsOf(out, 'v1')).toContain(DAILY_GOAL_CATEGORIES.CONTATO_HOJE);
    expect(slugsOf(out, 'v1')).not.toContain(DAILY_GOAL_CATEGORIES.VENCIDO);
  });

  it('a categoria entra na ordem e nos metadados visuais', () => {
    expect(DG_CATEGORY_ORDER).toContain(DAILY_GOAL_CATEGORIES.VENCIDO);
    const meta = DG_CATEGORY_META[DAILY_GOAL_CATEGORIES.VENCIDO];
    expect(meta.short).toBe('Vencidos');
    expect(COLOR_TONES[meta.color]).toBeTruthy();
  });

  it('tarefa de cliente concluída hoje continua visível como feita', () => {
    const hoje = new Date();
    hoje.setHours(11, 0, 0, 0);
    const endsAt = new Date();
    endsAt.setHours(0, 0, 0, 0);
    endsAt.setDate(endsAt.getDate() - 3);
    // O desfecho "não vai voltar" grava renewalDeclined (tira da condição viva)
    // e a marca daily_goal_done. Sem o conserto, o cartão sumia da tela.
    const lead = clienteVencido({ renewalDeclined: true, currentContractEndsAt: endsAt });
    const byLead = new Map([[lead.id, [{
      leadId: lead.id,
      type: 'daily_goal_done',
      dailyGoalCategory: DAILY_GOAL_CATEGORIES.VENCIDO,
      createdAt: hoje
    }]]]);
    const out = computeDailyGoalSlots([lead], byLead, CONSULTOR, [90, 60, 30], 15);
    expect(slugsOf(out, 'v1')).toContain(DAILY_GOAL_CATEGORIES.VENCIDO);
    const found = out.find((l) => l.id === 'v1');
    expect(found.categoryStatus[DAILY_GOAL_CATEGORIES.VENCIDO]).toBe(true);
  });

  // Bug de 21/10/2026: o "Contato feito" no contato de hoje do cliente vencido
  // apaga o próximo contato, e o Vencidos voltava a cobrar o cliente no mesmo
  // dia, como tarefa pendente. A marca do contato também sumia da tela.
  it('depois do "Contato feito" o cliente vencido não volta como pendente', () => {
    const hoje = new Date();
    hoje.setHours(10, 0, 0, 0);
    const lead = clienteVencido({ ...contactDone() });
    const byLead = new Map([[lead.id, [{
      leadId: lead.id,
      type: 'daily_goal_done',
      dailyGoalCategory: DAILY_GOAL_CATEGORIES.CONTATO_HOJE,
      goalOwnerId: CONSULTOR,
      createdAt: hoje
    }]]]);
    const out = computeDailyGoalSlots([lead], byLead, CONSULTOR, [90, 60, 30], 15);
    expect(slugsOf(out, 'v1')).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
    expect(slotTotals(out)).toMatchObject({ totalSlots: 1, doneSlots: 1 });
  });

  // Review de 01/12/2026: o contato de hoje do cliente vencido foi delegado ao
  // Bruno. A marca do "Contato feito" é dele (goalOwnerId), e o Vencidos voltava
  // para a Meta da dona do lead no mesmo dia.
  it('o "Contato feito" do colega que recebeu o contato também segura o Vencidos da dona do lead', () => {
    const hoje = new Date();
    hoje.setHours(10, 0, 0, 0);
    const lead = clienteVencido({ ...contactDone() });
    const byLead = new Map([[lead.id, [{
      leadId: lead.id,
      type: 'daily_goal_done',
      dailyGoalCategory: DAILY_GOAL_CATEGORIES.CONTATO_HOJE,
      goalOwnerId: 'bruno',
      createdAt: hoje
    }]]]);
    const out = computeDailyGoalSlots([lead], byLead, CONSULTOR, [90, 60, 30], 15);
    expect(slugsOf(out, 'v1')).not.toContain(DAILY_GOAL_CATEGORIES.VENCIDO);
  });

  // Bug de 22/10/2026: o Compareceu e o Cancelou apagam o eco da aula no
  // próximo contato, e o mesmo cliente voltava como "Contrato vencido" no
  // bloco Agora, como se o comparecimento não tivesse sido gravado.
  describe('visita e aula de hoje no cliente vencido', () => {
    const hoje8 = new Date(2026, 6, 15, 8, 0);
    const marca = (lead, category) => new Map([[lead.id, [{
      leadId: lead.id,
      type: 'daily_goal_done',
      dailyGoalCategory: category,
      goalOwnerId: CONSULTOR,
      createdAt: new Date(2026, 6, 15, 9, 30)
    }]]]);
    const comAgendamento = (appointmentType, nextFollowUpType) => clienteVencido({
      appointmentType,
      appointmentScheduledFor: hoje8,
      nextFollowUp: hoje8,
      nextFollowUpType
    });

    it('depois do Compareceu da aula, o Vencidos não volta e a aula fica feita; no dia seguinte volta', () => {
      const antes = comAgendamento('aula_experimental', 'Aula Experimental');
      const lead = { ...antes, ...consumedFields('attended', antes), appointmentOutcome: 'attended' };
      expect(lead.nextFollowUp).toBeNull();
      const out = computeDailyGoalSlots([lead], marca(lead, DAILY_GOAL_CATEGORIES.AULA_HOJE), CONSULTOR, [90, 60, 30], 15);
      expect(slugsOf(out, 'v1')).toEqual([DAILY_GOAL_CATEGORIES.AULA_HOJE]);
      expect(slotTotals(out)).toMatchObject({ totalSlots: 1, doneSlots: 1 });

      const amanha = new Date(2026, 6, 16, 10, 0);
      vi.setSystemTime(amanha);
      const depois = computeDailyGoalSlots([lead], new Map(), CONSULTOR, [90, 60, 30], 15, amanha);
      expect(slugsOf(depois, 'v1')).toEqual([DAILY_GOAL_CATEGORIES.VENCIDO]);
    });

    it('depois do Cancelou da aula, o Vencidos não volta no mesmo dia', () => {
      const antes = comAgendamento('aula_experimental', 'Aula Experimental');
      const lead = { ...antes, ...consumedFields('cancelled', antes, new Date(2026, 6, 15, 9, 30)) };
      expect(lead.appointmentScheduledFor).toBeNull();
      const out = computeDailyGoalSlots([lead], marca(lead, DAILY_GOAL_CATEGORIES.AULA_HOJE), CONSULTOR, [90, 60, 30], 15);
      expect(slugsOf(out, 'v1')).not.toContain(DAILY_GOAL_CATEGORIES.VENCIDO);
    });

    it('depois do Compareceu da visita, o Vencidos não volta', () => {
      const antes = comAgendamento('visita', 'Visita');
      const lead = { ...antes, ...consumedFields('attended', antes), appointmentOutcome: 'attended' };
      const out = computeDailyGoalSlots([lead], marca(lead, DAILY_GOAL_CATEGORIES.VISITA_HOJE), CONSULTOR, [90, 60, 30], 15);
      expect(slugsOf(out, 'v1')).toEqual([DAILY_GOAL_CATEGORIES.VISITA_HOJE]);
      expect(slotTotals(out)).toMatchObject({ totalSlots: 1, doneSlots: 1 });
    });
  });
});

describe('renewedGoalDoneInteraction', () => {
  it('o Renovou e o Reativou gravam a marca da própria categoria', () => {
    expect(renewedGoalDoneInteraction(DAILY_GOAL_CATEGORIES.RENOVACAO))
      .toMatchObject({ type: 'daily_goal_done', dailyGoalCategory: DAILY_GOAL_CATEGORIES.RENOVACAO });
    expect(renewedGoalDoneInteraction(DAILY_GOAL_CATEGORIES.VENCIDO))
      .toMatchObject({ type: 'daily_goal_done', dailyGoalCategory: DAILY_GOAL_CATEGORIES.VENCIDO });
    expect(renewedGoalDoneInteraction(DAILY_GOAL_CATEGORIES.CONTATO_HOJE)).toBeNull();
  });

  it('com a marca, a renovação da cópia antiga do cliente conta como feita', () => {
    const endsAt = new Date();
    endsAt.setHours(0, 0, 0, 0);
    endsAt.setDate(endsAt.getDate() - 3);
    const c = {
      id: 'v1', name: 'Cliente', consultantId: 'u1', status: 'Venda', lifecycleStage: 'cliente',
      createdAt: new Date(2025, 0, 10), currentContractStartsAt: new Date(2025, 0, 10), currentContractEndsAt: endsAt,
    };
    const mark = { leadId: 'v1', createdAt: new Date(), ...renewedGoalDoneInteraction(DAILY_GOAL_CATEGORIES.VENCIDO) };
    const out = computeDailyGoalSlots([c], new Map([['v1', [mark]]]), 'u1', [90, 60, 30], 15);
    expect(slotTotals(out)).toMatchObject({ totalSlots: 1, doneSlots: 1 });
  });
});

describe('contato delegado a outro consultor', () => {
  const hoje = new Date(2026, 6, 15, 16, 0);

  it('aparece na Meta de quem RECEBEU, mesmo não sendo dono do lead', () => {
    const l = lead({ consultantId: 'outro', nextFollowUp: hoje, nextFollowUpType: 'Mensagem', nextFollowUpOwnerId: 'u1' });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
  });

  it('SOME da Meta do dono do lead quando delegado', () => {
    const l = lead({ consultantId: 'u1', nextFollowUp: hoje, nextFollowUpType: 'Mensagem', nextFollowUpOwnerId: 'outro' });
    expect(byId(slots([l]), l.id)).toBeUndefined();
  });

  it('delegação NÃO arrasta as outras tarefas do lead para quem recebeu', () => {
    const l = lead({
      consultantId: 'outro', nextFollowUp: hoje, nextFollowUpType: 'Mensagem', nextFollowUpOwnerId: 'u1',
      appointmentType: 'aula_experimental', appointmentScheduledFor: new Date(2026, 6, 15, 18, 0),
      createdAt: new Date(2026, 6, 14, 12, 0),
    });
    // A aula de hoje e o novo 24h continuam sendo do dono do lead.
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
  });

  it('sem o campo, a tarefa continua indo para o dono do lead', () => {
    const l = lead({ consultantId: 'u1', nextFollowUp: hoje, nextFollowUpType: 'Mensagem' });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
  });

  it('delegar não cria tarefa quando o contato não é de hoje', () => {
    const l = lead({ consultantId: 'outro', nextFollowUp: new Date(2026, 6, 20, 10, 0), nextFollowUpType: 'Mensagem', nextFollowUpOwnerId: 'u1' });
    expect(byId(slots([l]), l.id)).toBeUndefined();
  });
});

// A marca de feito do contato fica com quem tinha a tarefa na hora da marcação
// (goalOwnerId, com o contactOwnerId do lead), como a da visita e a da aula. O
// "Contato feito" limpa o próximo contato e o Reagendar o leva para outro dia,
// então o contato sai da condição viva, e o feito de hoje só era procurado nos
// leads do dono do lead: o feito sumia da Meta de quem recebeu o contato e
// aparecia na Meta do dono, que não o fez.
describe('o contato feito fica com quem tinha a tarefa na marcação', () => {
  const CONTATO = DAILY_GOAL_CATEGORIES.CONTATO_HOJE;
  const ANA = 'u-ana'; // dona do lead
  const BRUNO = 'u-bruno'; // recebeu o contato
  const slotsDe = (consultantId, leads, interactions = []) =>
    computeDailyGoalSlots(leads, buildInteractionsByLead(interactions), consultantId);
  const marcaDe = (leadId, goalOwnerId) => ({ ...goalDone(leadId, CONTATO), goalOwnerId });
  const delegadoAoBruno = (over = {}) =>
    lead({ consultantId: ANA, nextFollowUpOwnerId: BRUNO, nextFollowUpOwnerName: 'Bruno', ...over });

  it('o "Contato feito" de quem recebeu fica na Meta dele e não aparece na da dona', () => {
    // Depois do ContactOutcomeModal: o próximo contato limpo e a marca do Bruno.
    const l = delegadoAoBruno({ nextFollowUp: null, nextFollowUpType: null });
    const feito = [marcaDe(l.id, BRUNO)];
    const doBruno = byId(slotsDe(BRUNO, [l], feito), l.id);
    expect(doBruno?.categorySlugs).toEqual([CONTATO]);
    expect(doBruno?.categoryStatus[CONTATO]).toBe(true);
    // A Ana não fez o contato. Sem outras tarefas, a Meta dela fica vazia, e
    // não com 1 de 1, que o App gravaria como dia batido.
    const daAna = slotsDe(ANA, [l], feito);
    expect(daAna).toEqual([]);
    expect(slotTotals(daAna).totalSlots).toBe(0);
  });

  it('o contato reagendado para outro dia também fica feito só na Meta de quem recebeu', () => {
    const l = delegadoAoBruno({ nextFollowUp: new Date(2026, 6, 16, 9, 0), nextFollowUpType: 'Mensagem' });
    const feito = [marcaDe(l.id, BRUNO)];
    expect(byId(slotsDe(BRUNO, [l], feito), l.id)?.categoryStatus[CONTATO]).toBe(true);
    expect(slotsDe(ANA, [l], feito)).toEqual([]);
  });

  it('o contato reagendado para mais tarde hoje continua feito só na Meta de quem recebeu', () => {
    const l = delegadoAoBruno({ nextFollowUp: new Date(2026, 6, 15, 17, 0), nextFollowUpType: 'Mensagem' });
    const feito = [marcaDe(l.id, BRUNO)];
    expect(byId(slotsDe(BRUNO, [l], feito), l.id)?.categoryStatus[CONTATO]).toBe(true);
    expect(slotsDe(ANA, [l], feito)).toEqual([]);
  });

  it('o contato que a dona marca para ela depois do feito nasce pendente, e o feito continua do Bruno', () => {
    // O Agendar da ficha grava nextFollowUpOwnerId null quando o contato é do
    // dono do lead.
    const l = lead({ consultantId: ANA, nextFollowUpOwnerId: null, nextFollowUp: new Date(2026, 6, 15, 17, 0), nextFollowUpType: 'Ligação' });
    const feito = [marcaDe(l.id, BRUNO)];
    const daAna = byId(slotsDe(ANA, [l], feito), l.id);
    expect(daAna.categorySlugs).toEqual([CONTATO]);
    expect(daAna.categoryStatus[CONTATO]).toBe(false);
    const doBruno = byId(slotsDe(BRUNO, [l], feito), l.id);
    expect(doBruno?.categorySlugs).toEqual([CONTATO]);
    expect(doBruno?.categoryStatus[CONTATO]).toBe(true);
  });

  it('o contato da própria dona continua com ela, pendente e feito', () => {
    const pendente = lead({ consultantId: ANA, nextFollowUp: new Date(2026, 6, 15, 11, 0), nextFollowUpType: 'Mensagem' });
    const feito = lead({ consultantId: ANA, nextFollowUp: null, nextFollowUpType: null });
    const marcas = [marcaDe(feito.id, ANA)];
    const daAna = slotsDe(ANA, [pendente, feito], marcas);
    expect(byId(daAna, pendente.id).categoryStatus[CONTATO]).toBe(false);
    expect(byId(daAna, feito.id).categoryStatus[CONTATO]).toBe(true);
    expect(slotsDe(BRUNO, [pendente, feito], marcas)).toEqual([]);
  });

  it('a marca sem o campo e sem o autor vale para quem tem o contato agora', () => {
    const l = delegadoAoBruno({ nextFollowUp: null, nextFollowUpType: null });
    const antiga = [goalDone(l.id, CONTATO)];
    expect(byId(slotsDe(BRUNO, [l], antiga), l.id)?.categoryStatus[CONTATO]).toBe(true);
    expect(slotsDe(ANA, [l], antiga)).toEqual([]);
  });

  // A marca de antes do campo (a do dia do deploy e a de uma aba aberta com o
  // código antigo, que não recarrega sozinha) vale para quem a gravou
  // (actorId): só quem tem o contato o vê na Meta e o conclui. Sem isso, o
  // feito da Ana iria para o Bruno quando ela passasse a ele o próximo contato.
  describe('a marca de antes do campo vale para quem a gravou', () => {
    const marcaAntigaDe = (leadId, actorId) => ({ ...goalDone(leadId, CONTATO), actorId });

    it('a Ana conclui o próprio contato e passa o próximo ao Bruno para amanhã: o feito continua na Meta dela', () => {
      const l = delegadoAoBruno({ nextFollowUp: new Date(2026, 6, 16, 9, 0), nextFollowUpType: 'Mensagem' });
      const marcas = [marcaAntigaDe(l.id, ANA)];
      const daAna = slotsDe(ANA, [l], marcas);
      expect(byId(daAna, l.id)?.categoryStatus).toEqual({ [CONTATO]: true });
      expect(slotTotals(daAna)).toMatchObject({ totalSlots: 1, doneSlots: 1 });
      expect(slotsDe(BRUNO, [l], marcas)).toEqual([]);
    });

    it('a Ana conclui o próprio contato e passa o próximo ao Bruno para hoje: o contato do Bruno nasce pendente', () => {
      const l = delegadoAoBruno({ nextFollowUp: new Date(2026, 6, 15, 17, 0), nextFollowUpType: 'Mensagem' });
      const marcas = [marcaAntigaDe(l.id, ANA)];
      expect(slotTotals(slotsDe(ANA, [l], marcas))).toMatchObject({ totalSlots: 1, doneSlots: 1 });
      const doBruno = slotsDe(BRUNO, [l], marcas);
      expect(byId(doBruno, l.id)?.categoryStatus).toEqual({ [CONTATO]: false });
      expect(slotTotals(doBruno)).toMatchObject({ totalSlots: 1, doneSlots: 0 });
    });

    it('o Bruno conclui o contato que recebeu e a Ana pega o próximo para hoje: o feito fica com ele e o contato dela nasce pendente', () => {
      const l = lead({ consultantId: ANA, nextFollowUpOwnerId: null, nextFollowUp: new Date(2026, 6, 15, 17, 0), nextFollowUpType: 'Mensagem' });
      const marcas = [marcaAntigaDe(l.id, BRUNO)];
      expect(byId(slotsDe(BRUNO, [l], marcas), l.id)?.categoryStatus).toEqual({ [CONTATO]: true });
      expect(byId(slotsDe(ANA, [l], marcas), l.id)?.categoryStatus).toEqual({ [CONTATO]: false });
    });
  });

  // O "Contato feito" tira o dono do contato (contactDone). O próximo contato
  // que nasce por um caminho que não escolhe dono, como o "Próximo contato?"
  // depois do Compareceu, que grava só a data e o tipo, fica com o dono do
  // lead, e não com o antigo delegado. O Reagendar leva o mesmo contato para
  // outro dia, e ele continua com quem o tinha.
  describe('o próximo contato depois do "Contato feito"', () => {
    const concluidoPeloBruno = () => ({
      ...delegadoAoBruno({ nextFollowUp: new Date(2026, 6, 15, 9, 0), nextFollowUpType: 'Mensagem' }),
      ...contactDone(),
    });
    const proximoSemDono = (l, when) => ({ ...l, nextFollowUp: when, nextFollowUpType: 'Mensagem' });
    const amanha = new Date(2026, 6, 16, 9, 0);

    it('o próximo contato de hoje criado sem dono vai para a Ana, e o feito continua do Bruno', () => {
      const l = proximoSemDono(concluidoPeloBruno(), new Date(2026, 6, 15, 17, 0));
      const feito = [marcaDe(l.id, BRUNO)];
      expect(byId(slotsDe(ANA, [l], feito), l.id)?.categoryStatus).toEqual({ [CONTATO]: false });
      expect(byId(slotsDe(BRUNO, [l], feito), l.id)?.categoryStatus).toEqual({ [CONTATO]: true });
    });

    it('o próximo contato de amanhã criado sem dono entra na prévia da Ana, e não na do Bruno', () => {
      const l = proximoSemDono(concluidoPeloBruno(), amanha);
      expect(tomorrowAppointmentsOf([l], ANA)).toEqual([{ lead: l, when: amanha }]);
      expect(tomorrowAppointmentsOf([l], BRUNO)).toEqual([]);
    });

    it('o contato que o Bruno reagenda para amanhã continua com ele, na prévia de amanhã', () => {
      const delegado = delegadoAoBruno({ nextFollowUp: new Date(2026, 6, 15, 9, 0), nextFollowUpType: 'Mensagem' });
      const l = { ...delegado, ...contactReschedule(delegado, amanha) };
      expect(tomorrowAppointmentsOf([l], BRUNO)).toEqual([{ lead: l, when: amanha }]);
      expect(tomorrowAppointmentsOf([l], ANA)).toEqual([]);
    });
  });

  it('o cliente com o contato de renovação delegado entra como hoje, na Meta de quem recebeu', () => {
    const cliente = delegadoAoBruno({
      status: 'Venda', lifecycleStage: 'cliente', nextFollowUp: new Date(2026, 6, 15, 17, 0), nextFollowUpType: 'Mensagem',
    });
    expect(byId(slotsDe(BRUNO, [cliente]), cliente.id).categoryStatus[CONTATO]).toBe(false);
    const feito = [marcaDe(cliente.id, BRUNO)];
    expect(byId(slotsDe(BRUNO, [cliente], feito), cliente.id).categoryStatus[CONTATO]).toBe(true);
    expect(slotsDe(ANA, [cliente], feito)).toEqual([]);
  });

  it('lead em Perda continua fora, com ou sem a marca', () => {
    const perdido = delegadoAoBruno({ status: 'Perda', nextFollowUp: new Date(2026, 6, 15, 17, 0), nextFollowUpType: 'Mensagem' });
    const feito = [marcaDe(perdido.id, BRUNO)];
    expect(slotsDe(BRUNO, [perdido], feito)).toEqual([]);
    expect(slotsDe(ANA, [perdido], feito)).toEqual([]);
  });

  it('o Atrasado do lead continua com a dona, mesmo com o contato delegado', () => {
    const l = delegadoAoBruno({ nextFollowUp: new Date(2026, 6, 13, 9, 0), nextFollowUpType: 'Mensagem' });
    expect(byId(slotsDe(ANA, [l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.ATRASADO]);
    expect(slotsDe(BRUNO, [l])).toEqual([]);
    // A Ana conclui o Atrasado: o "Contato feito" limpa o próximo contato.
    const concluido = { ...l, nextFollowUp: null, nextFollowUpType: null };
    const feito = [goalDone(l.id, DAILY_GOAL_CATEGORIES.ATRASADO)];
    expect(byId(slotsDe(ANA, [concluido], feito), l.id).categoryStatus[DAILY_GOAL_CATEGORIES.ATRASADO]).toBe(true);
    expect(slotsDe(BRUNO, [concluido], feito)).toEqual([]);
  });

  // A visita e a aula gravam o eco no nextFollowUp, por cima do contato
  // delegado. O dono daquele contato não pode ficar para trás: depois do "Não
  // veio", o Reagendar transforma o eco em mensagem, e ela ia para a Meta do
  // Bruno, que recebeu um contato que já não existia.
  describe('a visita agendada depois de um contato delegado', () => {
    const visita = new Date(2026, 6, 14, 19, 0);
    const as16 = new Date(2026, 6, 15, 16, 0);

    it('a Ana agenda a visita, marca "Não veio" e reagenda: o contato fica na Meta dela, e não na do Bruno', () => {
      const delegado = delegadoAoBruno({ nextFollowUp: new Date(2026, 6, 14, 9, 0), nextFollowUpType: 'Mensagem' });
      const agendado = { ...delegado, ...buildSchedulePatch({ typeLabel: 'Visita', date: visita, unidade: 'Centro' }) };
      const naoVeio = { ...agendado, appointmentOutcome: 'no_show' };
      const reagendado = { ...naoVeio, ...contactReschedule(naoVeio, as16) };
      expect(slotsDe(BRUNO, [reagendado])).toEqual([]);
      expect(byId(slotsDe(ANA, [reagendado]), reagendado.id)?.categorySlugs).toContain(CONTATO);
    });

    it('o lead antigo, com o eco e o dono do Bruno já gravados, volta para a Ana no Reagendar', () => {
      const antigo = delegadoAoBruno({
        appointmentType: 'visita', appointmentScheduledFor: visita, nextFollowUp: visita, nextFollowUpType: 'Visita', appointmentOutcome: 'no_show',
      });
      const reagendado = { ...antigo, ...contactReschedule(antigo, as16) };
      expect(slotsDe(BRUNO, [reagendado])).toEqual([]);
      expect(byId(slotsDe(ANA, [reagendado]), reagendado.id)?.categorySlugs).toContain(CONTATO);
    });

    // A reprodução da revisão (18/10/2026): o assistente sugere o mesmo horário
    // para a visita e para a mensagem, e o horário igual não faz da mensagem
    // com dono um eco. A Meta mostra o contato ao Bruno, e o Reagendar dele o
    // mantém com ele.
    it('mensagem passada ao Bruno no mesmo minuto da visita: o Reagendar dele a mantém com ele', () => {
      const T = new Date(2026, 6, 15, 11, 0);
      let l = lead({ consultantId: ANA });
      l = { ...l, ...buildSchedulePatch({ typeLabel: 'Visita', date: new Date(T), unidade: 'Centro' }) };
      l = { ...l, ...buildSchedulePatch({ typeLabel: 'Mensagem', date: new Date(T), contactOwnerId: BRUNO, contactOwnerName: 'Bruno' }) };
      expect(byId(slotsDe(BRUNO, [l]), l.id)?.categorySlugs).toEqual([CONTATO]);
      const amanha = new Date(2026, 6, 16, 9, 0);
      const reagendado = { ...l, ...contactReschedule(l, amanha) };
      expect(reagendado.nextFollowUpOwnerId).toBe(BRUNO);
      expect(tomorrowAppointmentsOf([reagendado], BRUNO)).toEqual([{ lead: reagendado, when: amanha }]);
      expect(tomorrowAppointmentsOf([reagendado], ANA)).toEqual([]);
    });

    // O "Próximo contato?" que a Meta abre depois do Compareceu e do Cancelou
    // (commitNextContact, no DailyGoalView) grava só a data e o tipo. O dono do
    // contato antigo sai antes, junto com o eco, no desfecho (consumedFields).
    describe('o "Próximo contato?" depois do desfecho, no lead antigo', () => {
      const as9 = new Date(2026, 6, 15, 9, 0);
      const antigoDeHoje = () => delegadoAoBruno({
        appointmentType: 'visita', appointmentScheduledFor: as9, nextFollowUp: as9, nextFollowUpType: 'Visita',
      });
      // O que o commitNextContact grava, com o lead de antes do desfecho.
      const proximoContato = (l, when) => ({ nextFollowUp: when, nextFollowUpType: followUpChannelOf(l).type });

      for (const outcome of ['attended', 'cancelled']) {
        it(`${outcome}: o contato novo fica na Meta da Ana, e não na do Bruno`, () => {
          const antes = antigoDeHoje();
          const desfecho = { ...antes, appointmentOutcome: outcome, ...consumedFields(outcome, antes) };
          const depois = { ...desfecho, ...proximoContato(antes, as16) };
          expect(slotsDe(BRUNO, [depois])).toEqual([]);
          expect(byId(slotsDe(ANA, [depois]), depois.id)?.categorySlugs).toContain(CONTATO);
        });
      }

      it('o contato delegado de verdade, marcado à parte, continua com o Bruno depois do Compareceu', () => {
        const antes = delegadoAoBruno({
          appointmentType: 'visita', appointmentScheduledFor: as9, nextFollowUp: as16, nextFollowUpType: 'Mensagem',
        });
        const depois = { ...antes, appointmentOutcome: 'attended', ...consumedFields('attended', antes) };
        expect(byId(slotsDe(BRUNO, [depois]), depois.id)?.categorySlugs).toEqual([CONTATO]);
        expect(byId(slotsDe(ANA, [depois]), depois.id)?.categorySlugs ?? []).not.toContain(CONTATO);
      });
    });
  });
});

// Visita e aula experimental que um consultor agendou no lead de outro
// (decisão do dono, em 05/10/2026): a tarefa do dia vai para quem agendou
// (appointmentOwnerId, lido por appointmentTaskOwnerId em leads.js). Quem
// recebeu vê só a visita ou a aula daquele lead; o dono do lead fica com o
// resto (Novo 24h, Atrasado, contato) e deixa de ver o agendamento.
describe('visita e aula agendadas por outro consultor', () => {
  const as16 = new Date(2026, 6, 15, 16, 0);
  const visitaDeHoje = (over = {}) => lead({
    appointmentType: 'visita', appointmentScheduledFor: as16, nextFollowUp: as16, nextFollowUpType: 'Visita', ...over
  });
  const aulaDeHoje = (over = {}) => lead({
    appointmentType: 'aula_experimental', appointmentScheduledFor: as16, nextFollowUp: as16, nextFollowUpType: 'Aula Experimental', ...over
  });
  const slotsDe = (consultantId, leads, interactions = []) =>
    computeDailyGoalSlots(leads, buildInteractionsByLead(interactions), consultantId);

  it('a visita aparece na Meta de quem agendou, mesmo não sendo dono do lead', () => {
    const l = visitaDeHoje({ consultantId: 'outro', appointmentOwnerId: 'u1', appointmentOwnerName: 'Ana' });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.VISITA_HOJE]);
    expect(byId(slots([l]), l.id).categoryStatus[DAILY_GOAL_CATEGORIES.VISITA_HOJE]).toBe(false);
  });

  it('a aula aparece em Aulas exp. de quem agendou', () => {
    const l = aulaDeHoje({ consultantId: 'outro', appointmentOwnerId: 'u1' });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.AULA_HOJE]);
  });

  it('some da Meta do dono do lead', () => {
    const visita = visitaDeHoje({ consultantId: 'u1', appointmentOwnerId: 'outro' });
    const aula = aulaDeHoje({ consultantId: 'u1', appointmentOwnerId: 'outro' });
    expect(slots([visita, aula])).toEqual([]);
  });

  it('o dono do lead continua com o Novo 24h, o Atrasado e o contato do lead', () => {
    const novo = visitaDeHoje({ consultantId: 'u1', appointmentOwnerId: 'outro', createdAt: new Date(2026, 6, 14, 12, 0) });
    const atrasado = visitaDeHoje({ consultantId: 'u1', appointmentOwnerId: 'outro', nextFollowUp: new Date(2026, 6, 13, 9, 0), nextFollowUpType: 'Mensagem' });
    const contato = visitaDeHoje({ consultantId: 'u1', appointmentOwnerId: 'outro', nextFollowUp: new Date(2026, 6, 15, 11, 0), nextFollowUpType: 'Mensagem' });
    const result = slots([novo, atrasado, contato]);
    expect(byId(result, novo.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.NOVO_24H]);
    expect(byId(result, atrasado.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.ATRASADO]);
    expect(byId(result, contato.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
  });

  it('quem recebeu não ganha o Novo 24h, o Atrasado nem o contato daquele lead', () => {
    const novo = visitaDeHoje({ consultantId: 'outro', appointmentOwnerId: 'u1', createdAt: new Date(2026, 6, 14, 12, 0) });
    const atrasado = aulaDeHoje({ consultantId: 'outro', appointmentOwnerId: 'u1', nextFollowUp: new Date(2026, 6, 13, 9, 0), nextFollowUpType: 'Mensagem' });
    const contato = visitaDeHoje({ consultantId: 'outro', appointmentOwnerId: 'u1', nextFollowUp: new Date(2026, 6, 15, 11, 0), nextFollowUpType: 'Ligação' });
    const result = slots([novo, atrasado, contato]);
    expect(byId(result, novo.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.VISITA_HOJE]);
    expect(byId(result, atrasado.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.AULA_HOJE]);
    expect(byId(result, contato.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.VISITA_HOJE]);
  });

  it('a mesma pessoa pode receber o contato e o agendamento do lead: as duas tarefas', () => {
    const l = visitaDeHoje({
      consultantId: 'outro', appointmentOwnerId: 'u1',
      nextFollowUp: new Date(2026, 6, 15, 11, 0), nextFollowUpType: 'Mensagem', nextFollowUpOwnerId: 'u1'
    });
    expect(byId(slots([l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.VISITA_HOJE, DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
    expect(slotsDe('outro', [l])).toEqual([]);
  });

  it('o cliente em Venda e o lead em Perda entram (qualquer fase conta)', () => {
    const vendido = visitaDeHoje({ consultantId: 'outro', appointmentOwnerId: 'u1', status: 'Venda', lifecycleStage: 'cliente' });
    const perdido = aulaDeHoje({ consultantId: 'outro', appointmentOwnerId: 'u1', status: 'Perda' });
    const result = slots([vendido, perdido]);
    expect(byId(result, vendido.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.VISITA_HOJE]);
    expect(byId(result, perdido.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.AULA_HOJE]);
  });

  it('agendamento de outro dia não vira tarefa de hoje para ninguém', () => {
    const amanha = visitaDeHoje({ consultantId: 'outro', appointmentOwnerId: 'u1', appointmentScheduledFor: new Date(2026, 6, 16, 16, 0), nextFollowUp: new Date(2026, 6, 16, 16, 0) });
    expect(slots([amanha])).toEqual([]);
    expect(slotsDe('outro', [amanha])).toEqual([]);
  });

  it('agendamento sem delegado volta para o dono do lead', () => {
    const l = visitaDeHoje({ consultantId: 'outro', appointmentOwnerId: null, appointmentOwnerName: null });
    expect(slots([l])).toEqual([]);
    expect(byId(slotsDe('outro', [l]), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.VISITA_HOJE]);
  });

  it('o desfecho marcado hoje conclui a tarefa na Meta de quem recebeu, e não na do dono', () => {
    const l = visitaDeHoje({ consultantId: 'outro', appointmentOwnerId: 'u1', appointmentOutcome: 'attended' });
    const feito = [goalDone(l.id, DAILY_GOAL_CATEGORIES.VISITA_HOJE)];
    expect(byId(slots([l], feito), l.id).categoryStatus[DAILY_GOAL_CATEGORIES.VISITA_HOJE]).toBe(true);
    expect(slotsDe('outro', [l], feito)).toEqual([]);
  });

  it('feita hoje e fora da condição viva (cancelada ou remarcada), continua visível só para quem recebeu', () => {
    const cancelada = lead({ consultantId: 'outro', appointmentOwnerId: 'u1', appointmentType: null, appointmentScheduledFor: null });
    const remarcada = aulaDeHoje({ consultantId: 'outro', appointmentOwnerId: 'u1', appointmentScheduledFor: new Date(2026, 6, 17, 16, 0), nextFollowUp: new Date(2026, 6, 17, 16, 0) });
    const feitos = [goalDone(cancelada.id, DAILY_GOAL_CATEGORIES.VISITA_HOJE), goalDone(remarcada.id, DAILY_GOAL_CATEGORIES.AULA_HOJE)];
    const result = slots([cancelada, remarcada], feitos);
    expect(byId(result, cancelada.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.VISITA_HOJE]);
    expect(byId(result, cancelada.id).categoryStatus[DAILY_GOAL_CATEGORIES.VISITA_HOJE]).toBe(true);
    expect(byId(result, remarcada.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.AULA_HOJE]);
    expect(slotsDe('outro', [cancelada, remarcada], feitos)).toEqual([]);
  });

  it('a marca de outra categoria do mesmo lead continua com o dono', () => {
    const l = visitaDeHoje({ consultantId: 'outro', appointmentOwnerId: 'u1', nextFollowUp: new Date(2026, 6, 16, 9, 0), nextFollowUpType: 'Mensagem' });
    const feitos = [goalDone(l.id, DAILY_GOAL_CATEGORIES.CONTATO_HOJE)];
    expect(byId(slots([l], feitos), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.VISITA_HOJE]);
    expect(byId(slotsDe('outro', [l], feitos), l.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.CONTATO_HOJE]);
  });

  it('o cliente com a visita agendada por outra pessoa fica feito na Meta dela', () => {
    const cliente = visitaDeHoje({ consultantId: 'outro', appointmentOwnerId: 'u1', status: 'Venda', lifecycleStage: 'cliente' });
    const result = slots([cliente], [goalDone(cliente.id, DAILY_GOAL_CATEGORIES.VISITA_HOJE)]);
    expect(byId(result, cliente.id).categoryStatus[DAILY_GOAL_CATEGORIES.VISITA_HOJE]).toBe(true);
    expect(slotsDe('outro', [cliente], [goalDone(cliente.id, DAILY_GOAL_CATEGORIES.VISITA_HOJE)])).toEqual([]);
  });
});

// A marca de feito da visita e da aula fica com quem tinha a tarefa na hora da
// marcação (goalOwnerId, gravado pelo goalOwnerFields de leads.js). O dono da
// tarefa muda a cada agendamento novo, e sem o campo a visita feita mudava de
// Meta junto: saía do "Feitos hoje" de quem a fez e aparecia feita na Meta de
// quem agendou o passo seguinte.
describe('a visita e a aula feitas ficam com quem tinha a tarefa na marcação', () => {
  const VISITA = DAILY_GOAL_CATEGORIES.VISITA_HOJE;
  const AULA = DAILY_GOAL_CATEGORIES.AULA_HOJE;
  const ANA = 'u-ana';
  const BRUNO = 'u-bruno';
  const amanha16 = new Date(2026, 6, 16, 16, 0);
  const hoje18 = new Date(2026, 6, 15, 18, 0);
  const slotsDe = (consultantId, leads, interactions = []) =>
    computeDailyGoalSlots(leads, buildInteractionsByLead(interactions), consultantId);
  const marcaDe = (leadId, category, goalOwnerId) => ({ ...goalDone(leadId, category), goalOwnerId });
  const aulaDeAmanha = (over = {}) => lead({
    appointmentType: 'aula_experimental', appointmentScheduledFor: amanha16, nextFollowUp: amanha16, nextFollowUpType: 'Aula Experimental', ...over
  });

  it('o passo seguinte agendado por outra pessoa não tira a visita feita de quem a fez', () => {
    // A visita da Ana (dona do lead) de hoje está como Compareceu. À tarde o
    // Bruno agenda pelo Stronizap a aula de amanhã no mesmo lead.
    const l = aulaDeAmanha({ consultantId: ANA, appointmentOwnerId: BRUNO, appointmentOwnerName: 'Bruno' });
    const feita = [marcaDe(l.id, VISITA, ANA)];
    const daAna = byId(slotsDe(ANA, [l], feita), l.id);
    expect(daAna.categorySlugs).toEqual([VISITA]);
    expect(daAna.categoryStatus[VISITA]).toBe(true);
    // O Bruno não ganha a visita feita. Sem outras tarefas, a Meta dele fica
    // vazia, e não com 1 de 1, que o App gravaria como dia batido.
    const doBruno = slotsDe(BRUNO, [l], feita);
    expect(doBruno).toEqual([]);
    expect(slotTotals(doBruno).totalSlots).toBe(0);
  });

  it('a Ana ou o gestor agendam o passo seguinte de uma visita que o Bruno fez: ela continua do Bruno', () => {
    // A visita que o Bruno agendou no lead da Ana está como Compareceu. Depois a
    // Ana, ou o gestor, agenda a aula de amanhã, e a tarefa do agendamento
    // volta para a dona do lead (appointmentOwnerId null).
    const l = aulaDeAmanha({ consultantId: ANA, appointmentOwnerId: null, appointmentOwnerName: null });
    const feita = [marcaDe(l.id, VISITA, BRUNO)];
    const doBruno = byId(slotsDe(BRUNO, [l], feita), l.id);
    expect(doBruno.categorySlugs).toEqual([VISITA]);
    expect(doBruno.categoryStatus[VISITA]).toBe(true);
    expect(slotsDe(ANA, [l], feita)).toEqual([]);
  });

  it('uma visita nova do Bruno, mais tarde no mesmo dia, nasce pendente mesmo com a da Ana marcada', () => {
    const l = lead({
      consultantId: ANA, appointmentOwnerId: BRUNO, appointmentOwnerName: 'Bruno',
      appointmentType: 'visita', appointmentScheduledFor: hoje18, nextFollowUp: hoje18, nextFollowUpType: 'Visita'
    });
    const feita = [marcaDe(l.id, VISITA, ANA)];
    const doBruno = byId(slotsDe(BRUNO, [l], feita), l.id);
    expect(doBruno.categorySlugs).toEqual([VISITA]);
    expect(doBruno.categoryStatus[VISITA]).toBe(false);
    expect(byId(slotsDe(ANA, [l], feita), l.id).categoryStatus[VISITA]).toBe(true);
    // Quando a visita do Bruno é marcada, cada um fica com a sua.
    const asDuas = [...feita, marcaDe(l.id, VISITA, BRUNO)];
    expect(byId(slotsDe(BRUNO, [l], asDuas), l.id).categoryStatus[VISITA]).toBe(true);
    expect(byId(slotsDe(ANA, [l], asDuas), l.id).categoryStatus[VISITA]).toBe(true);
  });

  it('a aula feita segue a mesma regra', () => {
    const l = lead({
      consultantId: ANA, appointmentOwnerId: null,
      appointmentType: 'visita', appointmentScheduledFor: amanha16, nextFollowUp: amanha16, nextFollowUpType: 'Visita'
    });
    const feita = [marcaDe(l.id, AULA, BRUNO)];
    expect(byId(slotsDe(BRUNO, [l], feita), l.id).categorySlugs).toEqual([AULA]);
    expect(slotsDe(ANA, [l], feita)).toEqual([]);
  });

  it('a marca de antes do campo continua com o dono da tarefa de agora', () => {
    const l = aulaDeAmanha({ consultantId: ANA, appointmentOwnerId: BRUNO });
    const antiga = [goalDone(l.id, VISITA)];
    expect(byId(slotsDe(BRUNO, [l], antiga), l.id).categoryStatus[VISITA]).toBe(true);
    expect(slotsDe(ANA, [l], antiga)).toEqual([]);
  });

  it('cliente, Venda e Perda ficam com a visita feita de quem fez', () => {
    const cliente = aulaDeAmanha({ consultantId: ANA, status: 'Venda', lifecycleStage: 'cliente' });
    const vendido = aulaDeAmanha({ consultantId: ANA, status: 'Venda' });
    const perdido = aulaDeAmanha({ consultantId: ANA, status: 'Perda' });
    const feitas = [cliente, vendido, perdido].map((l) => marcaDe(l.id, VISITA, BRUNO));
    const doBruno = slotsDe(BRUNO, [cliente, vendido, perdido], feitas);
    expect(doBruno.map((l) => l.id).sort()).toEqual([cliente.id, vendido.id, perdido.id].sort());
    for (const l of doBruno) expect(l.categoryStatus[VISITA]).toBe(true);
  });
});

// Prévia de AMANHÃ da Meta (o chip "Amanhã" do DailyGoalView): não conta na
// meta de hoje. A visita e a aula seguem o dono da tarefa do agendamento, e o
// contato segue quem tem o contato (contactOwnerId), como na Meta de hoje.
describe('tomorrowAppointmentsOf', () => {
  const amanha16 = new Date(2026, 6, 16, 16, 0);
  const visitaDeAmanha = (over = {}) => lead({
    appointmentType: 'visita', appointmentScheduledFor: amanha16, nextFollowUp: amanha16, nextFollowUpType: 'Visita', ...over
  });
  const ids = (out) => out.map((x) => x.lead.id);

  it('a visita de amanhã sem delegado é do dono do lead', () => {
    const l = visitaDeAmanha({ consultantId: 'u1' });
    expect(tomorrowAppointmentsOf([l], 'u1')).toEqual([{ lead: l, when: amanha16 }]);
    expect(tomorrowAppointmentsOf([l], 'outro')).toEqual([]);
  });

  it('a visita ou a aula delegada aparece para quem agendou e some do dono', () => {
    const visita = visitaDeAmanha({ consultantId: 'outro', appointmentOwnerId: 'u1' });
    const aula = visitaDeAmanha({ consultantId: 'outro', appointmentOwnerId: 'u1', appointmentType: 'aula_experimental', nextFollowUpType: 'Aula Experimental' });
    expect(ids(tomorrowAppointmentsOf([visita, aula], 'u1'))).toEqual([visita.id, aula.id]);
    expect(tomorrowAppointmentsOf([visita, aula], 'outro')).toEqual([]);
  });

  it('o contato de amanhã sem delegado continua com o dono do lead, mesmo com a visita de outra pessoa', () => {
    const l = lead({ consultantId: 'outro', nextFollowUp: amanha16, nextFollowUpType: 'Mensagem', appointmentOwnerId: 'u1' });
    expect(ids(tomorrowAppointmentsOf([l], 'outro'))).toEqual([l.id]);
    expect(tomorrowAppointmentsOf([l], 'u1')).toEqual([]);
  });

  it('o contato delegado de amanhã aparece na prévia de quem recebeu e sai da do dono', () => {
    const mensagem = lead({ consultantId: 'outro', nextFollowUp: amanha16, nextFollowUpType: 'Mensagem', nextFollowUpOwnerId: 'u1' });
    const ligacao = lead({ consultantId: 'outro', nextFollowUp: new Date(2026, 6, 16, 9, 0), nextFollowUpType: 'Ligação', nextFollowUpOwnerId: 'u1' });
    expect(tomorrowAppointmentsOf([mensagem, ligacao], 'u1')).toEqual([
      { lead: ligacao, when: new Date(2026, 6, 16, 9, 0) },
      { lead: mensagem, when: amanha16 },
    ]);
    expect(tomorrowAppointmentsOf([mensagem, ligacao], 'outro')).toEqual([]);
  });

  it('a visita de amanhã fica com o dono da tarefa da visita, mesmo com o contato do lead com outra pessoa', () => {
    const l = visitaDeAmanha({ consultantId: 'outro', nextFollowUpOwnerId: 'u1' });
    expect(ids(tomorrowAppointmentsOf([l], 'outro'))).toEqual([l.id]);
    expect(tomorrowAppointmentsOf([l], 'u1')).toEqual([]);
  });

  it('o contato delegado de amanhã num lead em Perda fica de fora', () => {
    const l = lead({ consultantId: 'outro', status: 'Perda', nextFollowUp: amanha16, nextFollowUpType: 'Mensagem', nextFollowUpOwnerId: 'u1' });
    expect(tomorrowAppointmentsOf([l], 'u1')).toEqual([]);
    expect(tomorrowAppointmentsOf([l], 'outro')).toEqual([]);
  });

  // A visita e a aula valem em qualquer fase, como na Meta (21/10/2026): a
  // Meta de amanhã vai cobrar as duas.
  it('a visita de amanhã aparece também em Venda e em Perda', () => {
    const vendido = visitaDeAmanha({ consultantId: 'outro', appointmentOwnerId: 'u1', status: 'Venda', lifecycleStage: 'cliente' });
    const perdido = visitaDeAmanha({ consultantId: 'outro', appointmentOwnerId: 'u1', status: 'Perda' });
    expect(ids(tomorrowAppointmentsOf([vendido, perdido], 'u1'))).toEqual([vendido.id, perdido.id]);
  });

  it('o contato de amanhã segue o Contato Hoje: Perda e Venda que não é cliente ficam de fora', () => {
    const contato = (over) => lead({ consultantId: 'u1', nextFollowUp: amanha16, nextFollowUpType: 'Mensagem', ...over });
    const cliente = contato({ status: 'Venda', lifecycleStage: 'cliente' });
    const perdido = contato({ status: 'Perda' });
    const vendaSemCliente = contato({ status: 'Venda' });
    expect(ids(tomorrowAppointmentsOf([cliente, perdido, vendaSemCliente], 'u1'))).toEqual([cliente.id]);
  });

  it('hoje e depois de amanhã ficam de fora, e a lista sai por horário', () => {
    const hoje = visitaDeAmanha({ appointmentScheduledFor: new Date(2026, 6, 15, 18, 0) });
    const depois = visitaDeAmanha({ appointmentScheduledFor: new Date(2026, 6, 17, 9, 0) });
    const tarde = visitaDeAmanha({ appointmentScheduledFor: new Date(2026, 6, 16, 19, 0) });
    const cedo = visitaDeAmanha({ appointmentScheduledFor: new Date(2026, 6, 16, 8, 0) });
    expect(ids(tomorrowAppointmentsOf([hoje, depois, tarde, cedo], 'u1'))).toEqual([cedo.id, tarde.id]);
  });

  // Atrasado de uma visita perdida ontem: o Reagendar do card marcou uma
  // mensagem para amanhã e o agendamento vencido continuou no lead. O
  // agendamento de um dia que já passou escondia o contato da prévia.
  it('a visita perdida reagendada como contato aparece pelo contato', () => {
    const l = lead({
      appointmentType: 'visita', appointmentScheduledFor: new Date(2026, 6, 14, 16, 0),
      nextFollowUp: amanha16, nextFollowUpType: 'Mensagem',
    });
    expect(tomorrowAppointmentsOf([l], 'u1')).toEqual([{ lead: l, when: amanha16 }]);
  });

  it('aceita a data de referência', () => {
    const l = visitaDeAmanha({ appointmentScheduledFor: new Date(2026, 6, 20, 10, 0) });
    expect(ids(tomorrowAppointmentsOf([l], 'u1', new Date(2026, 6, 19, 23, 0)))).toEqual([l.id]);
  });
});

// No dia do vencimento o cliente é cobrado só em Vencidos. A Renovação lia o
// contrato à meia-noite, quando ele ainda não estava vencido, e o mesmo cliente
// entrava nos dois funis enquanto o marco de 30 dias não tivesse sido tratado.
describe('dia do vencimento: o cliente fica só em Vencidos', () => {
  const HOJE_10H = new Date(2026, 9, 16, 10, 0);
  const cliente = (endsAt) => lead({
    status: 'Venda', lifecycleStage: 'cliente',
    createdAt: new Date(2025, 9, 16),
    currentContractStartsAt: new Date(2025, 9, 16),
    currentContractEndsAt: endsAt,
  });

  beforeEach(() => { vi.setSystemTime(HOJE_10H); });

  it('o contrato que venceu à meia-noite de hoje entra em Vencidos e não em Renovações', () => {
    const c = cliente(new Date(2026, 9, 16));
    const out = computeDailyGoalSlots([c], new Map(), 'u1', [90, 60, 30], 15);
    expect(byId(out, c.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.VENCIDO]);
  });

  it('o que vence amanhã continua em Renovações, sem Vencidos', () => {
    const c = cliente(new Date(2026, 9, 17));
    const out = computeDailyGoalSlots([c], new Map(), 'u1', [90, 60, 30], 15);
    expect(byId(out, c.id).categorySlugs).toEqual([DAILY_GOAL_CATEGORIES.RENOVACAO]);
  });
});

// O lead novo nasce sem próximo contato. Passada a janela de 24h, ele vira
// Atrasado até alguém concluir o contato pela Meta ou marcar o próximo passo,
// em vez de sair de toda categoria da Meta.
describe('lead novo sem próximo passo vira Atrasado', () => {
  const AGORA = new Date(2026, 9, 20, 10, 0); // terça, 20/10/2026, 10:00
  const novo = (over = {}) => lead({ createdAt: new Date(2026, 9, 19, 8, 0), lastInteractionAt: null, ...over });
  const slugsDe = (l, now) => byId(computeDailyGoalSlots([l], new Map(), 'u1', undefined, undefined, now), l.id)?.categorySlugs || [];

  beforeEach(() => { vi.setSystemTime(AGORA); });

  it('passada a janela de 24h, sai do Novo lead e entra em Atrasados', () => {
    expect(slugsDe(novo())).toEqual([DAILY_GOAL_CATEGORIES.ATRASADO]);
  });

  it('com a janela aberta continua só no Novo lead', () => {
    expect(slugsDe(novo({ createdAt: new Date(2026, 9, 19, 15, 0) }))).toEqual([DAILY_GOAL_CATEGORIES.NOVO_24H]);
  });

  it('a troca acontece no minuto em que a janela fecha, pelo relógio da tela', () => {
    const l = novo();
    expect(slugsDe(l, new Date(2026, 9, 20, 7, 59))).toEqual([DAILY_GOAL_CATEGORIES.NOVO_24H]);
    expect(slugsDe(l, new Date(2026, 9, 20, 8, 1))).toEqual([DAILY_GOAL_CATEGORIES.ATRASADO]);
  });

  it('mexer no lead sem concluir não tira: ele continua sem próximo passo', () => {
    // Mudou de fase no Pipeline ou ganhou uma anotação na ficha.
    expect(slugsDe(novo({ lastInteractionAt: new Date(2026, 9, 19, 9, 0) }))).toEqual([DAILY_GOAL_CATEGORIES.ATRASADO]);
  });

  it('o lead tratado pela Meta sai (o newLeadHandledAt do "Contato feito" e do Concluir)', () => {
    expect(slugsDe(novo({ ...contactDone(new Date(2026, 9, 19, 9, 0)) }))).toEqual([]);
  });

  // O Cancelou apaga o agendamento e grava o newLeadHandledAt
  // (consumedFields). Sem ele, o lead cuja visita foi cancelada voltava na hora
  // para Atrasados, com o atraso contado do cadastro.
  it('a visita cancelada não devolve o lead a Atrasados', () => {
    const cancelada = novo({
      ...consumedFields('cancelled', { nextFollowUpType: 'Visita' }, new Date(2026, 9, 20, 9, 0)),
      nextFollowUpType: 'Visita',
    });
    expect(slugsDe(cancelada)).toEqual([]);
  });

  it('a visita que aconteceu também tira, porque o agendamento fica', () => {
    const veio = novo({ appointmentType: 'visita', appointmentScheduledFor: new Date(2026, 9, 19, 18, 0) });
    expect(slugsDe(veio)).toEqual([]);
  });

  it('lead com próximo contato ou com agendamento segue a regra de sempre', () => {
    expect(slugsDe(novo({ nextFollowUp: new Date(2026, 9, 22, 9, 0), nextFollowUpType: 'Mensagem' }))).toEqual([]);
    expect(slugsDe(novo({ appointmentType: 'visita', appointmentScheduledFor: new Date(2026, 9, 23, 9, 0) }))).toEqual([]);
  });

  it('lead cadastrado antes da regra, importado, em Perda ou cliente fica fora', () => {
    expect(slugsDe(novo({ createdAt: new Date(2026, 9, 16, 8, 0) }))).toEqual([]);
    expect(slugsDe(novo({ importBatchId: 'b1' }))).toEqual([]);
    expect(slugsDe(novo({ status: 'Perda' }))).toEqual([]);
    expect(newLeadDueOf(novo({ lifecycleStage: 'cliente' }))).toBeNull();
  });

  it('os dias de atraso contam do fim da janela', () => {
    // Cadastrado 17/10 às 08:00, a janela fechou 18/10 às 08:00: de lá até a
    // meia-noite de 20/10 são 1,7 dia, que arredonda para 2.
    expect(overdueDaysOf(novo({ createdAt: new Date(2026, 9, 17, 8, 0) }), AGORA)).toBe(2);
    // No mesmo dia em que a janela fecha, ainda não tem dia de atraso.
    expect(overdueDaysOf(novo(), AGORA)).toBe(0);
  });

  // Regra única do Atrasado: a Meta, o "Atrasados agora" do Operacional e o
  // "Contato atrasado" de Leads parados perguntam ao isMetaOverdue.
  it('isMetaOverdue: o lead novo é atrasado já no dia em que a janela fecha, o contato só no dia seguinte', () => {
    expect(isMetaOverdue(novo(), AGORA)).toBe(true);
    expect(isMetaOverdue(novo(), new Date(2026, 9, 20, 7, 59))).toBe(false);
    // O contato de hoje cedo ainda não é atrasado; o de ontem já é.
    expect(isMetaOverdue(novo({ nextFollowUp: new Date(2026, 9, 20, 8, 0) }), AGORA)).toBe(false);
    expect(isMetaOverdue(novo({ nextFollowUp: new Date(2026, 9, 19, 18, 0) }), AGORA)).toBe(true);
    expect(isMetaOverdue(novo({ status: 'Venda', nextFollowUp: new Date(2026, 9, 19, 18, 0) }), AGORA)).toBe(false);
    expect(isMetaOverdue(null, AGORA)).toBe(false);
  });
});

// O Concluir da Meta grava no Novo lead que ele foi tratado, e em nenhuma
// outra categoria.
describe('newLeadHandledPatch', () => {
  it('no Novo lead grava o newLeadHandledAt, e nas outras categorias nada', () => {
    const at = new Date(2026, 9, 20, 10, 0);
    expect(newLeadHandledPatch(DAILY_GOAL_CATEGORIES.NOVO_24H, at)).toEqual({ newLeadHandledAt: at });
    expect(newLeadHandledPatch(DAILY_GOAL_CATEGORIES.ATRASADO, at)).toBeNull();
    expect(newLeadHandledPatch(DAILY_GOAL_CATEGORIES.CONTATO_HOJE, at)).toBeNull();
  });
});

// Toda visita e toda aula de hoje contam na Meta, em qualquer fase e com
// qualquer contrato, Perda incluída, como na Agenda de hoje (decisão do
// Johnny, 21/10/2026: o lead perdido pode voltar).
// Até ali a Meta só pulava a fase escrita "Venda": o cliente numa etapa com
// outro nome ("Matriculado") entrava, e o da fase Venda ficava só na Agenda
// (caso da Catia e do Vinicius no Hosiel, contra a Magda e a Guiomar).
describe('visita e aula de hoje em qualquer fase', () => {
  const hoje18 = new Date(2026, 6, 15, 18, 0);
  const AULA = DAILY_GOAL_CATEGORIES.AULA_HOJE;
  const VISITA = DAILY_GOAL_CATEGORIES.VISITA_HOJE;
  const clienteComAula = (over = {}) => lead({
    lifecycleStage: 'cliente',
    status: 'Venda',
    isConverted: true,
    convertedAt: new Date(2026, 0, 10),
    currentContractStatus: 'ativo',
    currentContractStartsAt: new Date(2026, 0, 10),
    currentContractEndsAt: new Date(2027, 0, 10),
    appointmentType: 'aula_experimental',
    appointmentScheduledFor: hoje18,
    nextFollowUp: hoje18,
    nextFollowUpType: 'Aula Experimental',
    ...over
  });
  const slotsDe = (id, leads, interactions = []) =>
    computeDailyGoalSlots(leads, buildInteractionsByLead(interactions), id);

  it('o cliente na fase Venda tem a aula na Meta do dono', () => {
    const c = clienteComAula();
    expect(byId(slots([c]), c.id).categorySlugs).toEqual([AULA]);
  });

  it('a fase e o contrato não decidem: Venda, Matriculado, vencido, trancado, cancelado e sem contrato contam', () => {
    const casos = [
      clienteComAula(),
      clienteComAula({ status: 'Matriculado', isConverted: false }),
      clienteComAula({ currentContractEndsAt: new Date(2026, 5, 1) }),
      clienteComAula({ currentContractStatus: 'trancado' }),
      clienteComAula({ currentContractStatus: 'cancelado' }),
      clienteComAula({ currentContractStatus: null, currentContractStartsAt: null, currentContractEndsAt: null }),
      clienteComAula({ lifecycleStage: undefined, isConverted: false, status: 'Venda' })
    ];
    const result = slots(casos);
    for (const c of casos) expect(byId(result, c.id).categorySlugs).toContain(AULA);
  });

  it('a visita segue a mesma regra, e o lead em Perda entra só com a visita', () => {
    const visita = clienteComAula({ appointmentType: 'visita', nextFollowUpType: 'Visita' });
    // O próximo contato vencido não acende o Atrasado da Perda: só a visita conta.
    const perdido = lead({ status: 'Perda', appointmentType: 'visita', appointmentScheduledFor: hoje18, nextFollowUp: new Date(2026, 6, 10, 9, 0), nextFollowUpType: 'Mensagem' });
    const result = slots([visita, perdido]);
    expect(byId(result, visita.id).categorySlugs).toContain(VISITA);
    expect(byId(result, perdido.id).categorySlugs).toEqual([VISITA]);
  });

  it('a aula que outro consultor agendou no cliente fica com quem agendou', () => {
    const c = clienteComAula({ consultantId: 'hosiel', appointmentOwnerId: 'u1' });
    expect(byId(slots([c]), c.id).categorySlugs).toEqual([AULA]);
    expect(slotsDe('hosiel', [c])).toEqual([]);
  });

  it('depois do Compareceu, sem o eco no próximo contato, a aula continua como feita', () => {
    const c = clienteComAula({ nextFollowUp: null, nextFollowUpType: null, appointmentOutcome: 'attended' });
    const result = slots([c], [goalDone(c.id, AULA)]);
    expect(byId(result, c.id).categoryStatus[AULA]).toBe(true);
  });

  it('withDayAgendaLeads junta à base quem está na agenda, Perda incluída, sem repetir', () => {
    const ativo = lead({ id: 'a1' });
    const naBase = clienteComAula({ id: 'c1' });
    const daAgenda = clienteComAula({ id: 'c2' });
    const leadDaAgenda = lead({ id: 'l9' });
    const perdido = lead({ id: 'p1', status: 'Perda' });
    const base = [ativo, naBase];
    const copiaDaAgenda = { ...naBase, name: 'cópia' };
    const out = withDayAgendaLeads(base, [copiaDaAgenda, daAgenda, leadDaAgenda, perdido]);
    expect(out.map((l) => l.id)).toEqual(['a1', 'c1', 'c2', 'l9', 'p1']);
    expect(byId(out, 'c1')).toBe(copiaDaAgenda);
    expect(withDayAgendaLeads(base, [])).toBe(base);
  });

  // Bug de 21/10/2026: o cliente com aula hoje vinha também do "contato marcado
  // para hoje", lido uma vez na abertura do app. A cópia velha vencia a da
  // agenda ao vivo, e depois do Compareceu a Agenda de hoje e o "Feitos hoje"
  // seguiam sem o desfecho, como se o comparecimento não tivesse sido marcado.
  it('depois do Compareceu, a Meta e a Agenda leem a cópia da agenda ao vivo, não a da abertura do app', () => {
    const velha = clienteComAula({ id: 'c7' });
    const viva = { ...velha, nextFollowUp: null, appointmentOutcome: 'attended', appointmentOutcomeAt: new Date(2026, 6, 15, 18, 5) };
    const goal = withDayAgendaLeads([velha], [viva]);
    expect(byId(goal, 'c7').appointmentOutcome).toBe('attended');
    const { rows } = computeDayAgenda({ liveLeads: goal, agendaLeads: [viva], usersById: new Map(), viewerId: 'u1', now: new Date(2026, 6, 15, 18, 10) });
    expect(rows[0].outcome).toBe('attended');
    const result = computeDailyGoalSlots(goal, buildInteractionsByLead([goalDone('c7', AULA, new Date(2026, 6, 15, 18, 5))]), 'u1');
    expect(byId(result, 'c7').categoryStatus[AULA]).toBe(true);
  });
});

// Bug de 21/10/2026: depois do Compareceu, do Renovou ou de uma troca no
// cadastro do cliente, a Meta só mudava com F5, porque os clientes da base vêm
// de consultas únicas. O App relê as duas quando esta contagem sobe.
describe('clientTouchCount', () => {
  const clientIds = new Set(['c1']);
  const liveIds = new Set(['l1']);

  it('conta a interação em cliente da base e a de quem está logado fora dos ativos', () => {
    const interactions = [
      { leadId: 'c1', actorId: 'outro' },
      { leadId: 'c2', actorId: 'u1' },
      { leadId: 'l1', actorId: 'u1' },
      { leadId: 'c3', actorId: 'outro' },
      { actorId: 'u1' },
    ];
    expect(clientTouchCount(interactions, clientIds, liveIds, 'u1')).toBe(2);
  });

  it('sobe quando chega a marca do dia num cliente', () => {
    const before = clientTouchCount([], clientIds, liveIds, 'u1');
    const after = clientTouchCount([{ leadId: 'c1', type: 'daily_goal_done' }], clientIds, liveIds, 'u1');
    expect(after).toBeGreaterThan(before);
  });

  it('a linha de sinal da conversa pelo Stronizap não mexe no total', () => {
    const base = [{ leadId: 'c1', actorId: 'outro' }, { leadId: 'c2', actorId: 'u1' }];
    const sinais = [
      { leadId: 'c1', type: 'zap_signal', actorId: 'outro' },
      { leadId: 'c2', type: 'zap_signal', actorId: 'u1' },
      { leadId: 'c1', type: 'zap_signal' }
    ];
    expect(clientTouchCount([...base, ...sinais], clientIds, liveIds, 'u1'))
      .toBe(clientTouchCount(base, clientIds, liveIds, 'u1'));
    expect(clientTouchCount(sinais, clientIds, liveIds, 'u1')).toBe(clientTouchCount([], clientIds, liveIds, 'u1'));
  });
});

// Review de 01/12/2026: o cliente numa etapa com outro nome ("Matriculado")
// também é cliente, como no newLeadDueOf.
describe('cliente numa etapa com nome de matrícula', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 6, 15, 15, 0)); });
  afterEach(() => { vi.useRealTimers(); });

  it('não cai em Atrasados com um contato vencido', () => {
    const matriculado = lead({ status: 'Matriculado', lifecycleStage: 'cliente', nextFollowUp: new Date(2026, 6, 14, 9, 0) });
    expect(isMetaOverdue(matriculado)).toBe(false);
  });

  it('o lead matriculado hoje por essa etapa sai do Novo 24h', () => {
    const novo = lead({ status: 'Matriculado', createdAt: new Date(2026, 6, 14, 18, 0), convertedAt: new Date(2026, 6, 15, 10, 0) });
    const out = computeDailyGoalSlots([novo], new Map(), 'u1', [90, 60, 30], 15);
    const slugs = out.find((l) => l.id === novo.id)?.categorySlugs || [];
    expect(slugs).not.toContain(DAILY_GOAL_CATEGORIES.NOVO_24H);
  });
});
