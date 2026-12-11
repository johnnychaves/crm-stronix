// @vitest-environment jsdom
// Horários de aula experimental e de visita, entrega 3 (10/12/2026): o
// Remarcar da Meta escolhe da lista e manda o horário para a gravação da vaga;
// o "Marcar as aulas" do freepass por aulas escolhe o horário da lista do dia;
// e a aula com vários professores aparece na Agenda de hoje de cada um.
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { createElement as h, act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { normalizarHorariosExp, TIPOS_DE_HORARIO } from '../agenda/horariosExp.js';
import { aulasForConfirm, aulasProblem, resolveAulaRows } from '../aulasPlan.js';
import { outrosProfessoresDoRegistro, professoresDoRegistro, registroDoProfessor } from '../aulas.js';

const leitura = vi.hoisted(() => ({ registros: [], erro: null }));
vi.mock('../../hooks/useRegistrosDosHorarios.js', () => ({
  useRegistrosDosHorarios: ({ enabled }) => (enabled ? { registros: leitura.registros, erro: leitura.erro } : { registros: null, erro: null }),
}));
vi.mock('../../lib/freepassMetaWrites.js', async (importOriginal) => ({
  ...(await importOriginal()),
  readMetaFreepassData: async () => ({ freepasses: [], records: [] }),
}));

const { RescheduleModal } = await import('../../modals/RescheduleModal.jsx');
const { AulasPlanner } = await import('../../components/profile/AulasPlanner.jsx');
const { AgendaDoProfessor } = await import('../../components/dailygoal/professor/AgendaDoProfessor.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Sexta, 16/10/2026, 14:00. Sábado é o dia 6 da semana.
const AGORA = new Date(2026, 9, 16, 14, 0);
const units = [{ id: 'u1', name: 'Centro' }];
const modalities = [{ id: 'm1', name: 'Pilates' }];
const horariosVisita = normalizarHorariosExp([
  { id: 'hv_aaaaaaaa', diaSemana: 6, inicio: '10:00', duracaoMin: 60, vagas: 1, unidadeId: 'u1' },
  { id: 'hv_bbbbbbbb', diaSemana: 6, inicio: '11:00', duracaoMin: 60, vagas: 1, unidadeId: 'u1' },
], TIPOS_DE_HORARIO.VISITA);
const horariosExperimental = normalizarHorariosExp([
  { id: 'he_aaaaaaaa', diaSemana: 6, inicio: '09:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] },
  { id: 'he_bbbbbbbb', diaSemana: 6, inicio: '10:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] },
]);
const config = { modalities, units, horariosVisita, horariosExperimental, trialClassOptions: [1], professores: [], freepassTypes: [] };
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };

let root = null;
async function render(el) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(MemoryRouter, null, h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: config }, el))));
  });
}
const botao = (rotulo) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === rotulo || b.getAttribute('aria-label') === rotulo);

afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  leitura.registros = [];
  leitura.erro = null;
  vi.clearAllMocks();
});

describe('Remarcar da Meta com horários', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(AGORA); });
  afterAll(() => { vi.useRealTimers(); });

  const lead = { id: 'l1', name: 'Mateus Brandão', appointmentType: 'visita', appointmentUnit: 'Centro' };

  it('a visita da unidade com horários escolhe da lista, e o horário vai para a gravação', async () => {
    // A visita de outra pessoa ocupa as 11:00; a do próprio lead não conta.
    leitura.registros = [
      { id: 'r1', type: 'visita', unit: 'Centro', status: 'agendada', leadId: 'l2', leadName: 'Ana Souza', scheduledFor: new Date(2026, 9, 17, 11, 0) },
      { id: 'r2', type: 'visita', unit: 'Centro', status: 'agendada', leadId: 'l1', leadName: 'Mateus Brandão', scheduledFor: new Date(2026, 9, 17, 10, 0) },
    ];
    const onConfirm = vi.fn(async () => {});
    await render(h(RescheduleModal, { lead, categorySlug: 'visita_hoje', currentDate: new Date(2026, 9, 16, 16, 30), currentType: 'visita', onConfirm, onClose: vi.fn(), db: {}, freepassOn: true }));
    // Sem o campo de hora livre: só a lista.
    expect(document.querySelector('input[type="time"]')).toBeNull();
    expect(document.querySelector('[data-slot="horarios"]')).not.toBeNull();
    expect(document.body.textContent).toContain('Fora da lista, encaixe pela Agenda diária.');
    expect(botao('Remarcar').getAttribute('aria-disabled')).toBe('true');
    expect(botao('11:00, Ocupado · Ana S.').getAttribute('aria-disabled')).toBe('true');
    await act(async () => { botao('10:00, Livre').click(); });
    expect(botao('Remarcar').getAttribute('aria-disabled')).toBeNull();
    await act(async () => { botao('Remarcar').click(); });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    const args = onConfirm.mock.calls[0];
    expect(args[0]).toEqual(new Date(2026, 9, 17, 10, 0));
    expect(args[2]).toBe('visita');
    expect(args[8]).toMatchObject({ id: 'hv_aaaaaaaa', inicio: '10:00' });
  });

  it('sem horário para a unidade, fica o campo de dia e hora de sempre e o horário vai null', async () => {
    const onConfirm = vi.fn(async () => {});
    await render(h(RescheduleModal, { lead: { ...lead, appointmentUnit: 'Zona Sul' }, categorySlug: 'visita_hoje', currentDate: new Date(2026, 9, 16, 16, 30), currentType: 'visita', onConfirm, onClose: vi.fn(), db: {}, freepassOn: true }));
    expect(document.querySelector('input[type="time"]')).not.toBeNull();
    await act(async () => { botao('Remarcar').click(); });
    expect(onConfirm.mock.calls[0][8]).toBeNull();
  });

  // Os horários valem para todas as academias (Johnny, 10/12/2026).
  it('sem o Stronix 2.0, a visita também escolhe da lista', async () => {
    const onConfirm = vi.fn(async () => {});
    await render(h(RescheduleModal, { lead, categorySlug: 'visita_hoje', currentDate: new Date(2026, 9, 16, 16, 30), currentType: 'visita', onConfirm, onClose: vi.fn(), db: {} }));
    expect(document.querySelector('[data-slot="horarios"]')).not.toBeNull();
    expect(document.querySelector('input[type="time"]')).toBeNull();
    await act(async () => { botao('10:00, Livre').click(); });
    await act(async () => { botao('Remarcar').click(); });
    expect(onConfirm.mock.calls[0][8]).toMatchObject({ id: 'hv_aaaaaaaa', inicio: '10:00' });
  });

  // Code review de 11/12/2026: sem a quantidade, o Remarcar apagava o passe
  // livre do lead (trialClassesPlanned) e com ele o Visitante. Ela fica, com a
  // do lead já marcada.
  it('sem o Stronix 2.0 e com horário, a aula mantém a quantidade de aulas do lead', async () => {
    const onConfirm = vi.fn(async () => {});
    const aula = { id: 'l1', name: 'Mateus Brandão', appointmentType: 'aula_experimental', appointmentModality: 'Pilates', appointmentSoloTraining: true, trialClassesPlanned: 1 };
    await render(h(RescheduleModal, { lead: aula, categorySlug: 'aula_hoje', currentDate: new Date(2026, 9, 16, 16, 30), currentType: 'aula_experimental', onConfirm, onClose: vi.fn(), db: {} }));
    expect(document.querySelector('[data-slot="horarios"]')).not.toBeNull();
    expect(document.body.textContent).toMatch(/Pilates · .* · 1 aula/);
    await act(async () => { botao('09:00, Livre').click(); });
    await act(async () => { botao('Remarcar').click(); });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0][4]).toBe(1);
    expect(onConfirm.mock.calls[0][8]).toMatchObject({ id: 'he_aaaaaaaa', inicio: '09:00' });
  });

  it('sem o Stronix 2.0 e sem horário para a unidade, fica o campo de dia e hora de sempre', async () => {
    await render(h(RescheduleModal, { lead: { ...lead, appointmentUnit: 'Zona Sul' }, categorySlug: 'visita_hoje', currentDate: new Date(2026, 9, 16, 16, 30), currentType: 'visita', onConfirm: vi.fn(), onClose: vi.fn(), db: {} }));
    expect(document.querySelector('[data-slot="horarios"]')).toBeNull();
    expect(document.querySelector('input[type="time"]')).not.toBeNull();
  });
});

describe('"Marcar as aulas" com horários', () => {
  const sab = new Date(2026, 9, 17);
  const hs = (registros = []) => ({ horarios: horariosExperimental, registros, erro: null, ignorarIds: [], modalities, units });

  it('recusa o horário fora da lista e o ocupado, e leva o id do horário escolhido', () => {
    const fora = resolveAulaRows([{ date: sab, time: '18:00', professor: 'p1' }]);
    expect(aulasProblem(fora, AGORA, { hs: hs() })).toBe('Escolha um horário da lista para a aula 1.');
    const ocupado = [{ id: 'x', type: 'aula', modality: 'Pilates', status: 'agendada', leadName: 'Ana', scheduledFor: new Date(2026, 9, 17, 9, 0) }];
    const as9 = resolveAulaRows([{ date: sab, time: '09:00', professor: 'p1' }]);
    expect(aulasProblem(as9, AGORA, { hs: hs(ocupado) })).toBe('O horário da aula 1 está ocupado. Escolha outro.');
    expect(aulasProblem(as9, AGORA, { hs: hs() })).toBeNull();
    expect(aulasForConfirm(as9, hs())[0]).toMatchObject({ horarioId: 'he_aaaaaaaa', professorId: 'p1' });
    // Sem horários, a aula não leva o campo.
    expect(aulasForConfirm(as9)[0]).not.toHaveProperty('horarioId');
  });

  it('espera a leitura dos ocupados e avisa a falha', () => {
    const as9 = resolveAulaRows([{ date: sab, time: '09:00', professor: 'p1' }]);
    expect(aulasProblem(as9, AGORA, { hs: { ...hs(), registros: null } })).toBe('Lendo os horários ocupados…');
    expect(aulasProblem(as9, AGORA, { hs: { ...hs(), erro: new Error('x') } })).toBe('Não deu para ler os horários ocupados. Feche e abra de novo.');
  });

  it('na tela, o horário vira a lista do dia, com o ocupado fechado', async () => {
    const ocupado = [{ id: 'x', type: 'aula', modality: 'Pilates', status: 'agendada', leadName: 'Ana', scheduledFor: new Date(2026, 9, 17, 10, 0) }];
    function Planner() {
      const [rows, setRows] = useState([{ date: sab, time: '', professor: 'p1' }]);
      return h(AulasPlanner, { rows, onChange: setRows, days: [], professors: [{ id: 'p1', nome: 'Leo' }], firstName: 'Mateus', now: AGORA, hs: hs(ocupado) });
    }
    await render(h(Planner));
    expect(document.querySelector('input[type="time"]')).toBeNull();
    const select = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === '09:00'));
    const opcoes = [...select.options].map((o) => [o.textContent, o.disabled]);
    expect(opcoes).toEqual([['Escolha', true], ['09:00 · 1 vaga', false], ['10:00 · ocupado', true]]);
    expect(document.querySelector('[role="status"]').textContent).toBe('Escolha o horário da aula 1.');
  });
});

describe('aula com vários professores', () => {
  const aula = { professorId: 'p1', professorName: 'Carlos', professorIds: ['p1', 'p2'], professorNames: ['Carlos', 'Bia'] };

  it('é de cada professor da lista, e o de antes (sem lista) continua pelo professorId', () => {
    expect(professoresDoRegistro(aula)).toEqual(['p1', 'p2']);
    expect(registroDoProfessor(aula, 'p2')).toBe(true);
    expect(registroDoProfessor(aula, 'p3')).toBe(false);
    expect(registroDoProfessor({ professorId: 'p1' }, 'p1')).toBe(true);
    expect(registroDoProfessor({ professorId: null }, null)).toBe(false);
    expect(outrosProfessoresDoRegistro(aula, 'p2')).toEqual(['Carlos']);
    expect(outrosProfessoresDoRegistro({ professorId: 'p1', professorName: 'Carlos' }, 'p1')).toEqual([]);
  });

  it('a Agenda de hoje do segundo professor mostra a aula e com quem mais ela é', async () => {
    const now = new Date(2026, 9, 16, 8, 0);
    await render(h(AgendaDoProfessor, {
      now, nomeVisto: 'Bia', gestorVendo: false, idDoProfessor: 'p2',
      aulas: [{ id: 'a1', leadId: 'l1', leadName: 'Mateus Brandão', modality: 'Pilates', status: 'agendada', scheduledFor: new Date(2026, 9, 16, 9, 0), ...aula }],
    }));
    expect(document.body.textContent).toContain('Pilates · com Carlos');
  });
});
