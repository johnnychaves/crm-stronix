import { describe, it, expect } from 'vitest';
import { chegadaNaAula, conferenciaDaAula, confirmarNoLido, impedeConfirmar } from '../agenda/presenca.js';

const br = (dia, hora) => new Date(`${dia}T${hora}:00-03:00`);
const r = (leadId, extra = {}) => ({ leadId, nome: leadId, status: 'marcada', ...extra });
const aula = (extra = {}) => ({ dia: '2026-12-28', inicio: '18:00', duracaoMin: 60, status: 'aberta', reservas: [r('a')], ...extra });

describe('chegadaNaAula', () => {
  const as18 = { inicio: '18:00', duracaoMin: 50 };
  it.each([
    ['uma hora antes conta', { horas: ['17:00'] }, '17:00'],
    ['antes disso não conta', { horas: ['16:59'] }, null],
    ['vale a última até o início', { horas: ['17:05', '17:55', '18:10'] }, '17:55'],
    ['atrasado conta até o fim', { horas: ['18:50'] }, '18:50'],
    ['depois do fim não conta', { horas: ['18:51'] }, null],
    ['o dia antigo só tem a primeira hora', { hora: '17:30' }, '17:30'],
    ['sem passagem', undefined, null],
  ])('%s', (_n, dia, esperado) => expect(chegadaNaAula(dia, as18)).toBe(esperado));
});

describe('conferenciaDaAula', () => {
  it('acabou sem confirmação: a conferir; antes do fim, nada', () => {
    expect(conferenciaDaAula(aula(), br('2026-12-28', '18:59'))).toBeNull();
    expect(conferenciaDaAula(aula(), br('2026-12-28', '19:00'))).toBe('conferir');
  });
  it('aula vazia, cancelada, de mais de 7 dias ou de antes da confirmação existir não vira pendência', () => {
    const t = br('2026-12-28', '20:00');
    expect(conferenciaDaAula(aula({ reservas: [] }), t)).toBeNull();
    expect(conferenciaDaAula(aula({ status: 'cancelada' }), t)).toBeNull();
    expect(conferenciaDaAula(aula({ dia: '2026-12-22' }), br('2026-12-23', '10:00'))).toBeNull();
    expect(conferenciaDaAula(aula(), br('2027-01-05', '10:00'))).toBeNull();
  });
  it('confirmada, menos quando alguém entrou depois da confirmação', () => {
    const t = br('2026-12-28', '20:00');
    const feita = r('a', { status: 'presente' });
    expect(conferenciaDaAula(aula({ concluidaEm: 'x', reservas: [feita] }), t)).toBe('confirmada');
    expect(conferenciaDaAula(aula({ concluidaEm: 'x', reservas: [feita, r('b')] }), t)).toBe('conferir');
  });
});

describe('impedeConfirmar', () => {
  it('libera do início da aula até 7 dias depois', () => {
    expect(impedeConfirmar(aula(), { agora: br('2026-12-28', '17:59') })).toBe('AULA_NAO_COMECOU');
    expect(impedeConfirmar(aula(), { agora: br('2026-12-28', '18:00') })).toBeNull();
    expect(impedeConfirmar(aula(), { agora: br('2027-01-04', '10:00') })).toBeNull();
    expect(impedeConfirmar(aula(), { agora: br('2027-01-05', '10:00') })).toBe('AULA_ANTIGA');
  });
});

describe('confirmarNoLido', () => {
  const agora = br('2026-12-28', '18:30');
  it('exige uma resposta para cada aluno, e só uma', () => {
    const lido = { reservas: [r('a'), r('b'), r('c', { status: 'cancelada' })] };
    for (const [presentes, faltas] of [[['a'], []], [['a', 'b'], ['b']], [['a', 'b', 'z'], []]]) {
      expect(() => confirmarNoLido(lido, { presentes, faltas, quem: {}, agora })).toThrow(expect.objectContaining({ code: 'LISTA_MUDOU' }));
    }
    expect(() => confirmarNoLido({ reservas: [] }, { presentes: [], faltas: [], quem: {}, agora })).toThrow(expect.objectContaining({ code: 'AULA_VAZIA' }));
  });
});
