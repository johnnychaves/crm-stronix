// @vitest-environment jsdom
// O Agendar com horários de aula experimental e de visita (proposta de
// 10/12/2026, PR 1). Com o Stronix 2.0 e horário cadastrado para a modalidade
// (ou a unidade), "Dia e horário" mostra só a lista, o ocupado e o passado
// ficam fechados, e a aula pede um ou mais professores.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { ScheduleWizard } from '../../components/profile/ScheduleWizard.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Sexta, 16/10/2026.
const HORARIOS_AULA = [
  { id: 'he_09', diaSemana: 5, inicio: '09:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] },
  { id: 'he_14', diaSemana: 5, inicio: '14:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] },
  { id: 'he_15', diaSemana: 5, inicio: '15:00', duracaoMin: 60, vagas: 2, modalidadeIds: ['m1'] },
];
const CONFIG = {
  modalities: [{ id: 'm1', name: 'Pilates' }, { id: 'm2', name: 'Funcional' }],
  trialClassOptions: [1],
  units: [{ id: 'u1', name: 'Centro' }],
  professores: [{ id: 'p1', nome: 'Leonardo', modalidadeIds: ['m1'] }, { id: 'p2', nome: 'Bia', modalidadeIds: ['m1'] }],
  metaWeekdays: [1, 2, 3, 4, 5],
  horariosExperimental: HORARIOS_AULA,
  horariosVisita: [{ id: 'hv_10', diaSemana: 5, inicio: '16:00', duracaoMin: 30, vagas: 1, unidadeId: 'u1' }],
};
// A aula das 14h já tem alguém.
const REGISTROS = [{ id: 'r1', type: 'aula', status: 'agendada', modality: 'Pilates', scheduledFor: new Date(2026, 9, 16, 14, 0), leadName: 'Lucas Melo' }];

let root = null;
async function montar(props = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const onConfirm = vi.fn();
  await act(async () => {
    root.render(h(GeneralConfigContext.Provider, { value: CONFIG },
      h(ScheduleWizard, { onConfirm, onCancel: vi.fn(), usersList: [], initialTypeId: 'aula', leadFirstName: 'Rafaela',
        freepassOn: true, freepassChoice: null, horariosOn: true, registrosDosHorarios: REGISTROS, ...props })));
  });
  return onConfirm;
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 16, 10, 0));
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const botao = (prefixo) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(prefixo)) || null;
const horario = (hhmm) => [...document.body.querySelectorAll('button[aria-label]')].find((b) => b.getAttribute('aria-label').startsWith(`${hhmm},`)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const passos = () => [...document.body.querySelectorAll('ol[aria-label="Passos do agendamento"] > li')].map((li) => li.textContent.replace(/^\d+/, ''));

describe('aula com horários', () => {
  it('troca Professor e Dia e horário por Dia e horário e Professores', async () => {
    await montar();
    await clicar(botao('Pilates'));
    expect(passos()).toEqual(['TipoAula experimental', 'ModalidadePilates', 'Dia e horário', 'Professores']);
  });

  it('o passado e o ocupado ficam fechados; o livre escolhe', async () => {
    const onConfirm = await montar();
    await clicar(botao('Pilates'));
    expect(horario('09:00').getAttribute('aria-disabled')).toBe('true');
    expect(horario('09:00').getAttribute('aria-label')).toContain('Já passou');
    expect(horario('14:00').getAttribute('aria-disabled')).toBe('true');
    expect(horario('14:00').getAttribute('aria-label')).toContain('Lucas M.');
    await clicar(horario('14:00'));
    expect(passos()[2]).toBe('Dia e horário');
    expect(horario('15:00').getAttribute('aria-disabled')).toBeNull();
    await clicar(horario('15:00'));
    expect(passos()[2]).toBe('Dia e horário16/10 · 15:00');
    // Dois professores: o passo continua aberto entre um e outro.
    await clicar(botao('Leonardo'));
    await clicar(botao('Bia'));
    expect(document.body.textContent).toContain('Fica com Leonardo e Bia.');
    await clicar(botao('Confirmar agendamento'));
    const dados = onConfirm.mock.calls[0][0];
    expect(dados.date).toEqual(new Date(2026, 9, 16, 15, 0));
    expect(dados.professorId).toBe('p1');
    expect(dados.professorIds).toEqual(['p1', 'p2']);
    expect(dados.soloTraining).toBe(false);
    expect(dados.horario).toMatchObject({ id: 'he_15', vagas: 2, tipo: 'aula' });
  });

  it('"Treina sozinho" não junta com professor', async () => {
    const onConfirm = await montar();
    await clicar(botao('Pilates'));
    await clicar(horario('15:00'));
    await clicar(botao('Leonardo'));
    await clicar(botao('Treina sozinho'));
    expect(document.body.querySelector('[role="checkbox"][aria-checked="true"]').textContent).toContain('Treina sozinho');
    await clicar(botao('Confirmar agendamento'));
    expect(onConfirm.mock.calls[0][0]).toMatchObject({ soloTraining: true, professorIds: [] });
  });

  it('o próprio agendamento do lead não ocupa o horário (remarcar)', async () => {
    await montar({ ignorarIds: ['r1'] });
    await clicar(botao('Pilates'));
    expect(horario('14:00').getAttribute('aria-disabled')).toBeNull();
  });

  it('modalidade sem horário segue o caminho de sempre', async () => {
    await montar();
    await clicar(botao('Funcional'));
    expect(passos()).toEqual(['TipoAula experimental', 'ModalidadeFuncional', 'Professor', 'Dia e horário']);
  });

  it('enquanto lê os ocupados, o passo espera', async () => {
    await montar({ registrosDosHorarios: null });
    await clicar(botao('Pilates'));
    expect(document.body.textContent).toContain('Lendo os horários');
  });

  // Code review de 11/12/2026: sem o módulo, a aula com horário ficava sem a
  // quantidade, e o lead sem o passe livre (trialClassesPlanned) e o Visitante.
  // Professores segue o último passo, para aceitar mais de um professor.
  it('sem o módulo e com horário, a aula pede a quantidade antes do horário', async () => {
    const onConfirm = await montar({ freepassOn: false });
    await clicar(botao('Pilates'));
    expect(passos()).toEqual(['TipoAula experimental', 'ModalidadePilates', 'Quantas aulas', 'Dia e horário', 'Professores']);
    await clicar(botao('1 aula'));
    await clicar(horario('15:00'));
    await clicar(botao('Leonardo'));
    await clicar(botao('Bia'));
    expect(document.body.textContent).toContain('Fica com Leonardo e Bia.');
    await clicar(botao('Confirmar agendamento'));
    expect(onConfirm.mock.calls[0][0]).toMatchObject({ quantidade: 1, professorIds: ['p1', 'p2'], horario: { id: 'he_15' } });
  });

  it('sem o módulo, nada muda', async () => {
    await montar({ horariosOn: false, freepassOn: false });
    await clicar(botao('Pilates'));
    expect(passos()).toEqual(['TipoAula experimental', 'ModalidadePilates', 'Professor', 'Quantas aulas', 'Dia e horário']);
  });
});

describe('visita com horários', () => {
  it('unidade e depois só os horários de visita dela', async () => {
    const onConfirm = await montar({ initialTypeId: 'visita' });
    await clicar(botao('Centro'));
    expect(passos()).toEqual(['TipoVisita', 'UnidadeCentro', 'Dia e horário']);
    await clicar(horario('16:00'));
    await clicar(botao('Confirmar agendamento'));
    expect(onConfirm.mock.calls[0][0]).toMatchObject({ date: new Date(2026, 9, 16, 16, 0), horario: { id: 'hv_10', tipo: 'visita' } });
  });
});

describe('encaixe pela Agenda diária (PR 2)', () => {
  it('"Fora da lista?" leva o tipo e a modalidade para a Agenda', async () => {
    const onEncaixar = vi.fn();
    await montar({ onEncaixar });
    await clicar(botao('Pilates'));
    await clicar(botao('Encaixar pela Agenda diária'));
    expect(onEncaixar).toHaveBeenCalledWith({ tipo: 'aula', modalidade: 'Pilates', unidade: null });
  });

  it('sem quem possa abrir a Agenda, o link não aparece', async () => {
    await montar();
    await clicar(botao('Pilates'));
    expect(botao('Encaixar pela Agenda diária')).toBeNull();
  });

  it('a volta da Agenda abre no encaixe e confirma no instante dele, com os horários aceitos', async () => {
    const onConfirm = await montar({
      initialModalidade: 'Pilates',
      initialEncaixe: { at: new Date(2026, 9, 16, 14, 30), aceitos: ['he_14'], unidade: null },
    });
    // O passo Dia e horário nasce feito, e o assistente abre em Professores.
    expect(passos()[2]).toBe('Dia e horárioEncaixe 16/10 · 14:30');
    expect(document.body.textContent).toContain('Quem vai acompanhar a aula?');
    await clicar(botao('Leonardo'));
    await clicar(botao('Confirmar agendamento'));
    const dados = onConfirm.mock.calls[0][0];
    expect(dados.date).toEqual(new Date(2026, 9, 16, 14, 30));
    expect(dados.encaixe).toEqual({ tipo: 'aula', aceitos: ['he_14'] });
    expect(dados.professorIds).toEqual(['p1']);
  });

  it('o "Marcar pessoa" da Agenda abre no horário da lista e confirma como horário, sem encaixe', async () => {
    const onConfirm = await montar({
      initialModalidade: 'Pilates',
      initialEncaixe: { at: new Date(2026, 9, 16, 15, 0), aceitos: [], unidade: null, horarioId: 'he_15' },
    });
    expect(passos()[2]).toBe('Dia e horário16/10 · 15:00');
    expect(document.body.textContent).toContain('Quem vai acompanhar a aula?');
    await clicar(botao('Leonardo'));
    await clicar(botao('Confirmar agendamento'));
    const dados = onConfirm.mock.calls[0][0];
    expect(dados.date).toEqual(new Date(2026, 9, 16, 15, 0));
    expect(dados.encaixe).toBeNull();
    expect(dados.horario.id).toBe('he_15');
  });

  it('a visita do "Marcar pessoa" nasce na unidade e no horário', async () => {
    const onConfirm = await montar({
      initialTypeId: 'visita',
      initialEncaixe: { at: new Date(2026, 9, 16, 16, 0), aceitos: [], unidade: 'Centro', horarioId: 'hv_10' },
    });
    await clicar(botao('Confirmar agendamento'));
    const dados = onConfirm.mock.calls[0][0];
    expect(dados.unidade).toBe('Centro');
    expect(dados.horario.id).toBe('hv_10');
    expect(dados.encaixe).toBeNull();
  });

  it('o encaixe que passou da hora enquanto a ficha esperava não confirma', async () => {
    const onConfirm = await montar({
      initialModalidade: 'Pilates',
      initialEncaixe: { at: new Date(2026, 9, 16, 9, 30), aceitos: [], unidade: null },
    });
    await clicar(botao('Leonardo'));
    await clicar(botao('Confirmar agendamento'));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
