// O agendamento feito pelo Stronizap precisa ser lido pelo Stronilead como um
// agendamento do assistente da ficha. Este teste pega o que a ponte grava
// (buildScheduleWrites, em api/_zapSchedule.js) e passa pelas regras que leem
// o agendamento: a linha do tempo (parseAppointment, classifyInteraction), o
// "Já interagido hoje" (hasActiveInteractionToday) e a Meta Diária (volume de
// quem agendou e, no dia, a tarefa de quem agendou no lead de outro consultor,
// ou do dono quando é ele que agenda). Se uma delas deixar de reconhecer o
// registro, a ficha ou a Meta mudam sem ninguém perceber.
//
// As datas do app são locais; o texto que a ponte grava sai no horário de
// Brasília. O processo roda em UTC, como a função da Vercel (lá o TZ é
// variável reservada) e como o CI. A máquina de desenvolvimento fica em
// Brasília, e nela um texto escrito na hora do processo em vez da de Brasília
// passaria despercebido, porque as duas horas coincidem. Em UTC o teste o pega,
// e os testes da Meta Diária deixam de depender do fuso da máquina (de UTC+2
// em diante, a aula ou a visita cai noutro dia).

/* global process -- o lint de src/ é o do navegador, e este teste troca o fuso do processo do Node */
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';

// O fuso vai para UTC antes dos imports (o vi.hoisted roda primeiro), como em
// zapRoute.test.js e em zapFuso.test.js (PR #227). O primeiro teste confere que
// a troca pegou.
const fusoDaMaquina = vi.hoisted(() => {
  const antes = process.env.TZ;
  process.env.TZ = 'UTC';
  return antes;
});

import { buildScheduleWrites } from '../../../api/_zapSchedule.js';
import { parseAppointment, classifyInteraction, timelineTypeLabel } from '../timeline.js';
import { hasActiveInteractionToday, ZAP_VIA } from '../leads.js';
import { computeDailyVolume, computeDailyGoalSlots, buildInteractionsByLead } from '../dailyGoal.js';

afterAll(() => {
  if (fusoDaMaquina === undefined) delete process.env.TZ;
  else process.env.TZ = fusoDaMaquina;
});

// 01/10/2026 às 18:00 e 02/10/2026 às 19:00 de Brasília.
const VISITA_EM = new Date('2026-10-01T21:00:00.000Z');
const AULA_EM = new Date('2026-10-02T22:00:00.000Z');

const ANA = { id: 'u-ana', name: 'Ana Souza', authUid: 'auth-ana', role: 'consultant' };
const BRUNO = { id: 'u-bruno', name: 'Bruno Lima', authUid: 'auth-bruno', role: 'consultant' };
// Lead do Bruno, atrasado desde ontem.
const lead = () => ({
  id: 'L1', name: 'Mariana Lima', status: 'Primeiro contato', lifecycleStage: 'lead',
  consultantId: 'u-bruno', consultantName: 'Bruno Lima', consultantAuthUid: 'auth-bruno',
  createdAt: new Date(2026, 8, 1, 10, 0), nextFollowUp: new Date(2026, 8, 30, 10, 0), nextFollowUpType: 'Ligação'
});
const PROFESSORES = [{ id: 'p1', nome: 'Carla Dias', modalidadeIds: ['m2'] }];

// Os marcadores que a ponte manda no lugar da hora do servidor e do "mais um".
const HORA = 'HORA';
const MAIS_UM = 'MAIS_UM';

// O que a ponte grava quando a Ana agenda (ou outra pessoa, em `actor`), com as
// datas como o Firestore devolve: só os dois marcadores são trocados (a hora do
// servidor vira agora, e o "mais um" soma no que o lead já tinha). O resto fica
// como a ponte mandou, então um campo que ela deixe de gravar, como o
// createdAt da interação, continua faltando e o teste falha.
function agendar(schedule, at, actor = ANA) {
  const { interaction, leadPatch } = buildScheduleWrites({
    lead: lead(), actor, schedule, at, professors: PROFESSORES, channelName: 'Recepção',
    newRecordId: 'rec-1', serverTime: HORA, increment: MAIS_UM
  });
  const agora = new Date();
  const gravado = (dados, anterior = {}) => Object.fromEntries(Object.entries(dados).map(([campo, valor]) => [
    campo,
    valor === HORA ? agora : valor === MAIS_UM ? (Number(anterior[campo]) || 0) + 1 : valor
  ]));
  return { interaction: { id: 'i1', ...gravado(interaction) }, lead: { ...lead(), ...gravado(leadPatch, lead()) } };
}

const VISITA = { type: 'visita', unit: 'Centro', modality: null, professorId: null, soloTraining: false, quantity: null, note: 'Vem depois do trabalho.' };
const AULA = { type: 'aula_experimental', unit: null, modality: 'Pilates', professorId: 'p1', soloTraining: false, quantity: 1, note: null };

describe('processo em UTC, como a função da Vercel', () => {
  it('o fuso do processo é UTC de verdade', () => {
    expect(new Date(2026, 0, 15).getTimezoneOffset()).toBe(0);
  });
});

describe('o agendamento da ponte na linha do tempo', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 9, 1, 10, 0)); });
  afterEach(() => { vi.useRealTimers(); });

  // A Ana agenda no lead do Bruno, então a tarefa fica com ela e o texto
  // termina com " · tarefa de Ana Souza", que o cartão da ficha mostra.
  it('visita: parseAppointment lê tipo, dia, hora, unidade, anotação e de quem é a tarefa', () => {
    const { interaction } = agendar(VISITA, VISITA_EM);
    expect(parseAppointment(interaction)).toMatchObject({
      kind: 'visit', label: 'Visita à unidade', when: new Date(2026, 9, 1, 18, 0),
      location: 'Unidade Centro', note: 'Vem depois do trabalho.', taskOwner: 'Ana Souza'
    });
  });

  // A leitura do resto do agendamento não pode mudar por causa do aviso.
  it('o aviso de quem ficou com a tarefa não atrapalha a leitura', () => {
    const { interaction } = agendar(VISITA, VISITA_EM);
    expect(interaction.text).toBe('🔔 Visita agendada (Unidade Centro) p/ 01/10/2026, 18:00 · tarefa de Ana Souza. Obs: Vem depois do trabalho.');
    expect(parseAppointment(interaction)).toMatchObject({
      kind: 'visit', when: new Date(2026, 9, 1, 18, 0), location: 'Unidade Centro', note: 'Vem depois do trabalho.'
    });
  });

  it('aula: parseAppointment lê tipo, dia e hora, sem inventar local', () => {
    const { interaction } = agendar(AULA, AULA_EM);
    expect(parseAppointment(interaction)).toMatchObject({
      kind: 'class', label: 'Aula experimental', when: new Date(2026, 9, 2, 19, 0), location: null, note: null, taskOwner: 'Ana Souza'
    });
  });

  // O dono do lead agenda no próprio lead: a tarefa continua com ele, e o texto
  // não diz de quem ela é.
  it('o dono do lead agendando não ganha aviso de tarefa', () => {
    const { interaction } = agendar(VISITA, VISITA_EM, BRUNO);
    expect(parseAppointment(interaction).taskOwner).toBeNull();
  });

  it('entra no filtro Agendamentos, com a coluna Agenda ou Aula, e leva a origem', () => {
    const visita = agendar(VISITA, VISITA_EM).interaction;
    const aula = agendar(AULA, AULA_EM).interaction;
    expect(classifyInteraction(visita)).toBe('appointment');
    expect(timelineTypeLabel({ ...visita, _kind: 'appointment' })).toBe('Agenda');
    expect(timelineTypeLabel({ ...aula, _kind: 'appointment' })).toBe('Aula');
    expect(visita).toMatchObject({ type: 'note', via: ZAP_VIA, zapChannelName: 'Recepção' });
  });
});

describe('o agendamento da ponte na Meta Diária', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 9, 1, 10, 0)); });
  afterEach(() => { vi.useRealTimers(); });

  const hoje = () => new Date(2026, 9, 1);

  it('acende o "Já interagido hoje"', () => {
    const { interaction, lead: agendado } = agendar(VISITA, VISITA_EM);
    expect(hasActiveInteractionToday(agendado, [interaction], hoje())).toBe(true);
  });

  it('o ponto de volume vai para quem agendou, não para o dono do lead', () => {
    const { interaction, lead: agendado } = agendar(VISITA, VISITA_EM);
    expect(interaction.volumeKind).toBe('visita');
    expect(computeDailyVolume([agendado], [interaction], ANA.id, ANA.authUid).agendamentos).toBe(1);
    expect(computeDailyVolume([agendado], [interaction], BRUNO.id, BRUNO.authUid).agendamentos).toBe(0);
  });

  // Regra do dono (05/10/2026): a Ana é consultora e não é dona do lead, então
  // a visita que ela agendou é tarefa dela. O Bruno, dono do lead, sai dos
  // Atrasados (o próximo contato virou a visita) e não vê a visita.
  it('no dia, a visita vira tarefa de quem agendou, e o dono do lead sai dos Atrasados', () => {
    const antes = computeDailyGoalSlots([lead()], new Map(), BRUNO.id);
    expect(antes.map((l) => l.categorySlugs)).toEqual([['atrasado']]);
    const { interaction, lead: agendado } = agendar(VISITA, VISITA_EM);
    expect(agendado).toMatchObject({ consultantId: 'u-bruno', appointmentOwnerId: 'u-ana', appointmentOwnerName: 'Ana Souza' });
    const daAna = computeDailyGoalSlots([agendado], buildInteractionsByLead([interaction]), ANA.id);
    expect(daAna.map((l) => l.categorySlugs)).toEqual([['visita_hoje']]);
    expect(daAna[0].hasOtherActivityToday).toBe(true);
    expect(computeDailyGoalSlots([agendado], buildInteractionsByLead([interaction]), BRUNO.id)).toEqual([]);
  });

  it('no dia da aula, ela vira tarefa de Aulas exp. de quem agendou', () => {
    vi.setSystemTime(new Date(2026, 9, 2, 10, 0));
    const { interaction, lead: agendado } = agendar(AULA, AULA_EM);
    const slots = computeDailyGoalSlots([agendado], buildInteractionsByLead([interaction]), ANA.id);
    expect(slots.map((l) => l.categorySlugs)).toEqual([['aula_hoje']]);
    expect(computeDailyGoalSlots([agendado], buildInteractionsByLead([interaction]), BRUNO.id)).toEqual([]);
  });

  it('quando o dono do lead agenda, a tarefa continua com ele, sem aviso no texto', () => {
    const { interaction, lead: agendado } = agendar(VISITA, VISITA_EM, BRUNO);
    expect(agendado.appointmentOwnerId).toBeNull();
    expect(interaction.text).not.toContain('tarefa de');
    const doBruno = computeDailyGoalSlots([agendado], buildInteractionsByLead([interaction]), BRUNO.id);
    expect(doBruno.map((l) => l.categorySlugs)).toEqual([['visita_hoje']]);
    expect(computeDailyGoalSlots([agendado], buildInteractionsByLead([interaction]), ANA.id)).toEqual([]);
  });
});
