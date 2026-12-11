// As contas do Agendar dentro da gaveta do horário (AgendarNoHorario): o que
// falta para confirmar e o agendamento que a pessoa já tem e que este troca
// (code review de 11/12/2026).
import { describe, it, expect } from 'vitest';
import { agendamentoQueTroca, faltaParaAgendar, opcoesDeQuantidade, quantidadeInicial } from '../agenda/agendarNoHorario.js';

const quinta = (hh) => new Date(2026, 11, 10, hh, 0);
const agora = new Date(2026, 11, 8, 10, 0);
const base = { visita: false, carregando: false, semLead: false, escolha: null, fp: null, profs: ['p1'], porAulas: false };

describe('faltaParaAgendar', () => {
  it('o horário que saiu da grade não culpa a pessoa', () => {
    expect(faltaParaAgendar({ ...base, semHorario: true })).toBe('Esse horário saiu da grade. Escolha outro.');
  });
  it('o horário que encheu ou começou depois da escolha diz por quê', () => {
    expect(faltaParaAgendar({ ...base, fechado: 'cheio' })).toBe('Esse horário encheu. Escolha outro.');
    expect(faltaParaAgendar({ ...base, fechado: 'comecou' })).toBe('Esse horário já começou. Escolha outro.');
  });
  it('com tudo escolhido, nada falta', () => {
    expect(faltaParaAgendar(base)).toBeNull();
  });
});

describe('agendamentoQueTroca', () => {
  const lead = (over) => ({ id: 'l1', appointmentType: 'aula_experimental', appointmentScheduledFor: quinta(15), ...over });
  it('a aula marcada em outro horário muda para este', () => {
    expect(agendamentoQueTroca(lead(), { visita: false, inicio: quinta(16), nome: 'Ana', agora }).texto)
      .toBe('Ana já tem aula experimental marcada para quinta 10/12 às 15:00. Agendar aqui muda a aula experimental para este horário.');
  });
  it('a visita trocada por aula é cancelada', () => {
    expect(agendamentoQueTroca(lead({ appointmentType: 'visita' }), { visita: false, inicio: quinta(16), nome: 'Ana', agora }).texto)
      .toBe('Ana já tem visita marcada para quinta 10/12 às 15:00. Agendar aqui cancela a visita.');
  });
  it('sem agendamento, com desfecho marcado ou no mesmo horário, não avisa', () => {
    expect(agendamentoQueTroca({ id: 'l1' }, { visita: false, inicio: quinta(16), nome: 'Ana', agora })).toBeNull();
    expect(agendamentoQueTroca(lead({ appointmentOutcome: 'attended' }), { visita: false, inicio: quinta(16), nome: 'Ana', agora })).toBeNull();
    expect(agendamentoQueTroca(lead(), { visita: false, inicio: quinta(15), nome: 'Ana', agora })).toBeNull();
  });
});

// Code review de 11/12/2026: sem o Stronix 2.0, a gaveta gravava a aula sem a
// quantidade, e o lead ficava sem o passe livre e sem o Visitante.
describe('quantidade de aulas sem o Stronix 2.0', () => {
  it('vem marcada com a do lead, quando ainda está na lista da academia', () => {
    expect(quantidadeInicial({ trialClassesPlanned: 7 }, [1, 7, 15])).toBe(7);
  });
  it('a do lead que saiu da lista fica marcada e volta à lista', () => {
    expect(quantidadeInicial({ trialClassesPlanned: 3 }, [1, 7])).toBe(3);
    expect(opcoesDeQuantidade([1, 7], { trialClassesPlanned: 3 })).toEqual([1, 3, 7]);
  });
  it('sem a do lead, a primeira opção', () => {
    expect(quantidadeInicial(null, [2, 7])).toBe(2);
    expect(quantidadeInicial({ trialClassesPlanned: 0 }, [2, 7])).toBe(2);
  });
  it('sem opção cadastrada, vale 1', () => {
    expect(opcoesDeQuantidade([])).toEqual([1]);
    expect(opcoesDeQuantidade(undefined)).toEqual([1]);
    expect(quantidadeInicial({}, [])).toBe(1);
  });
});
