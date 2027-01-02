// O saldo de reposição da Agenda (src/lib/agenda/reposicao.js). Plano do PR 3,
// Tarefa 3 e decisões 2 e 11 a 14. Dia e hora de Brasília, com o processo em UTC.

/* global process -- o lint de src/ é o do navegador, e este teste troca o fuso do processo do Node */
import { describe, it, expect, vi, afterAll } from 'vitest';

const fusoDaMaquina = vi.hoisted(() => {
  const antes = process.env.TZ;
  process.env.TZ = 'UTC';
  return antes;
});

import {
  contaNaSemana, creditoNascido, saldoDeReposicao, textoDoSaldo, textoAntesDepois, textoDoCredito,
} from '../agenda/reposicao.js';
import { textoDoPeriodo, nomeDoPeriodo } from '../agenda/periodo.js';
import { chaveDaAula, instanteDaAula } from '../agenda/semana.js';

afterAll(() => {
  if (fusoDaMaquina === undefined) delete process.env.TZ;
  else process.env.TZ = fusoDaMaquina;
});

const br = (dia, hora = '00:00') => instanteDaAula(dia, hora);
// Pilates: segunda, quarta e sexta às 08:00.
const grades = [{ id: 'gp', name: 'Pilates', modalidadeId: 'pil', ativo: true, horarios: [
  { id: 'seg', diaSemana: 1, inicio: '08:00', vagas: 4 },
  { id: 'qua', diaSemana: 3, inicio: '08:00', vagas: 4 },
  { id: 'sex', diaSemana: 5, inicio: '08:00', vagas: 4 },
] }];
const HORARIO = { 1: 'seg', 3: 'qua', 5: 'sex' };
const regra = (aulasSemana = 2, quantidade = 2, periodo = 'mes') => ({ pil: { aulasSemana, reposicoes: { quantidade, periodo } } });
const contrato = (extra = {}) => ({
  id: 'c1', leadId: 'a1', planId: 'flow', status: 'ativo', agendaRegra: regra(),
  startsAt: br('2026-11-01'), endsAt: br('2027-11-01'), ...extra,
});
const planos = [{ id: 'flow', modalityIds: ['pil'], agenda: regra() }];

const r = (origem, status, extra = {}) => ({ leadId: 'a1', nome: 'Ana', contractId: 'c1', origem, status, ...extra });
const noPrazo = (origem = 'checkin', extra = {}) => r(origem, 'cancelada', { canceladaNoPrazo: true, ...extra });
const diaSemana = (dia) => ((new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
const doc = (dia, reservas, extra = {}) => ({
  id: chaveDaAula('gp', dia, '08:00'), gradeId: 'gp', horarioId: HORARIO[diaSemana(dia)], modalidadeId: 'pil',
  dia, inicio: '08:00', vagas: 4, status: 'aberta', reservas, ...extra,
});
const fixo = (horarioId, desde = '2026-11-02') => ({ gradeId: 'gp', horarioId, modalidadeId: 'pil', alunos: [{ leadId: 'a1', nome: 'Ana', desde }] });

const saldo = (extra = {}) => saldoDeReposicao({
  leadId: 'a1', modalidadeId: 'pil', dia: '2026-12-16', contratos: [contrato()], planos, docs: [], grades, fixos: [], ...extra,
});

describe('periodo', () => {
  it('textoDoPeriodo e nomeDoPeriodo', () => {
    expect(textoDoPeriodo('semana', '2026-12-09')).toBe('nesta semana');
    expect(textoDoPeriodo('mes', '2026-12-09')).toBe('em dezembro');
    expect(textoDoPeriodo('contrato', '2026-12-09')).toBe('no contrato');
    expect(nomeDoPeriodo('semana', '2026-12-09')).toBe('da semana');
    expect(nomeDoPeriodo('mes', '2027-01-05')).toBe('de janeiro');
    expect(nomeDoPeriodo('contrato', '2026-12-09')).toBe('do contrato');
  });
});

describe('contaNaSemana e creditoNascido', () => {
  it('conta marcada, presente, faltou e a cancelada fora do prazo', () => {
    expect(['marcada', 'presente', 'faltou'].every((s) => contaNaSemana(r('checkin', s)))).toBe(true);
    expect(contaNaSemana(r('checkin', 'cancelada', { canceladaNoPrazo: false }))).toBe(true);
    expect(contaNaSemana(noPrazo())).toBe(false);
    expect(contaNaSemana(r('checkin', 'cancelada', { canceladaNoPrazo: null }))).toBe(false);
  });

  it('academia, aluno ou nada', () => {
    expect(creditoNascido(r('fixo', 'cancelada', { canceladaNoPrazo: null, creditoDaAcademia: true }))).toBe('academia');
    expect(creditoNascido(noPrazo())).toBe('aluno');
    expect(creditoNascido(noPrazo('reposicao'))).toBeNull();
    expect(creditoNascido(r('checkin', 'cancelada', { canceladaNoPrazo: false }))).toBeNull();
    expect(creditoNascido(r('checkin', 'cancelada', { canceladaNoPrazo: null, canceladaComo: 'trancado' }))).toBeNull();
    expect(creditoNascido(r('checkin', 'marcada'))).toBeNull();
  });
});

describe('saldoDeReposicao (limite 2 por semana, 2 reposições por mês)', () => {
  it('cancelou no prazo a segunda e não marcou outra: 1 crédito', () => {
    const s = saldo({ fixos: [fixo('qua')], docs: [doc('2026-12-07', [noPrazo()])] });
    expect(s).toMatchObject({ total: 1, usadasNoPeriodo: 0, quantidade: 2, proximo: 'aluno', motivo: null });
    expect(textoDoSaldo(s)).toBe('1 crédito · 0 de 2 reposições usadas em dezembro');
    expect(textoDoCredito(s.livres[0])).toBe('Cancelou a aula de 07/12 no prazo');
  });

  it('cancelou no prazo a segunda e marcou a quarta na mesma semana: 0 créditos e 1 perdido', () => {
    const docs = [doc('2026-12-07', [noPrazo()]), doc('2026-12-09', [r('checkin', 'marcada')])];
    const s = saldo({ fixos: [fixo('sex')], docs });
    expect(s.total).toBe(0);
    expect(s.perdidos).toHaveLength(1);
    expect(s).toMatchObject({ proximo: null, motivo: 'sem-credito' });
  });

  it('limite 3, só um fixo, cancelou no prazo e marcou outra: o crédito fica', () => {
    const contratos = [contrato({ agendaRegra: regra(3) })];
    const docs = [doc('2026-12-07', [noPrazo()]), doc('2026-12-09', [r('checkin', 'marcada')])];
    expect(saldo({ contratos, fixos: [fixo('sex')], docs }).total).toBe(1);
  });

  it('cancelou fora do prazo: nenhum crédito', () => {
    const s = saldo({ docs: [doc('2026-12-07', [r('checkin', 'cancelada', { canceladaNoPrazo: false })])] });
    expect(s).toMatchObject({ total: 0, perdidos: [] });
  });

  it('a aula cancelada pela academia dá crédito da academia, e usá-lo não conta nas reposições', () => {
    const academia = doc('2026-12-07', [r('fixo', 'cancelada', { canceladaNoPrazo: null, creditoDaAcademia: true, canceladaComo: 'academia' })], { status: 'cancelada' });
    const s1 = saldo({ docs: [academia] });
    expect(s1).toMatchObject({ total: 1, proximo: 'academia' });
    expect(textoDoCredito(s1.livres[0])).toBe('Aula de 07/12 cancelada pela academia');
    const usou = doc('2026-12-11', [r('reposicao', 'marcada', { creditoUsado: 'academia' })]);
    const s2 = saldo({ docs: [academia, usou] });
    expect(s2).toMatchObject({ total: 0, usadasNoPeriodo: 0 });
  });

  it('com crédito da academia e do aluno, o próximo é o da academia', () => {
    const docs = [
      doc('2026-12-07', [r('fixo', 'cancelada', { canceladaNoPrazo: null, creditoDaAcademia: true })], { status: 'cancelada' }),
      doc('2026-12-09', [noPrazo()]),
    ];
    const s = saldo({ docs });
    expect(s).toMatchObject({ total: 2, proximo: 'academia' });
    expect(textoAntesDepois(s)).toBe('Créditos 2 → 1 · crédito da academia, não conta nas reposições');
  });

  // Quatro créditos do aluno (duas semanas sem aula) e duas reposições gastas em dezembro.
  const quatroEDuas = () => [
    doc('2026-11-30', [noPrazo()]), doc('2026-12-02', [noPrazo()]),
    doc('2026-12-07', [noPrazo()]), doc('2026-12-09', [noPrazo()]),
    doc('2026-12-11', [r('reposicao', 'marcada', { creditoUsado: 'aluno' })]),
    doc('2026-12-14', [r('reposicao', 'presente')]),
  ];

  it('2 créditos e 2 reposições usadas em dezembro: nenhum em dezembro, o do aluno em janeiro', () => {
    const dez = saldo({ docs: quatroEDuas() });
    expect(dez).toMatchObject({ total: 2, usadasNoPeriodo: 2, proximo: null, motivo: 'reposicoes-usadas' });
    expect(textoDoSaldo(dez)).toBe('2 créditos · 2 de 2 reposições usadas em dezembro');
    const jan = saldo({ docs: quatroEDuas(), dia: '2027-01-06' });
    expect(jan).toMatchObject({ total: 2, usadasNoPeriodo: 0, proximo: 'aluno' });
  });

  it('período semana não conta a reposição da semana anterior; período contrato conta', () => {
    const docs = [doc('2026-11-30', [noPrazo()]), doc('2026-12-02', [noPrazo()]), doc('2026-12-04', [r('reposicao', 'marcada')])];
    const semana = saldo({ docs, dia: '2026-12-09', contratos: [contrato({ agendaRegra: regra(2, 1, 'semana') })] });
    expect(semana).toMatchObject({ total: 1, usadasNoPeriodo: 0, proximo: 'aluno' });
    expect(textoDoSaldo(semana)).toBe('1 crédito · 0 de 1 reposição usada nesta semana');
    const doContrato = saldo({ docs, dia: '2026-12-09', contratos: [contrato({ agendaRegra: regra(2, 1, 'contrato') })] });
    expect(doContrato).toMatchObject({ total: 1, usadasNoPeriodo: 1, proximo: null, motivo: 'reposicoes-usadas' });
  });

  it('a reposição cancelada no prazo devolve o crédito e não gera outro', () => {
    const docs = [doc('2026-12-07', [noPrazo()]), doc('2026-12-11', [noPrazo('reposicao', { creditoUsado: 'aluno' })])];
    expect(saldo({ docs })).toMatchObject({ total: 1, usadasNoPeriodo: 0 });
  });

  it('o crédito do contrato anterior não vale na renovação emendada', () => {
    const contratos = [
      contrato({ endsAt: br('2026-12-10') }),
      contrato({ id: 'c2', seamless: true, startsAt: br('2026-12-11'), endsAt: br('2027-12-11') }),
    ];
    const docs = [doc('2026-12-07', [noPrazo()])];
    expect(saldo({ contratos, docs, dia: '2026-12-09' }).total).toBe(1);
    const novo = saldo({ contratos, docs, dia: '2026-12-14' });
    expect(novo.contrato.id).toBe('c2');
    expect(novo.total).toBe(0);
  });

  it('quantidade zero: os créditos do aluno não entram, o da academia entra', () => {
    const contratos = [contrato({ agendaRegra: regra(2, 0) })];
    const s1 = saldo({ contratos, docs: [doc('2026-12-07', [noPrazo()])] });
    expect(s1).toMatchObject({ total: 0, perdidos: [], proximo: null });
    expect(textoDoSaldo(s1)).toBe('O contrato não tem reposição.');
    const academia = doc('2026-12-09', [r('fixo', 'cancelada', { canceladaNoPrazo: null, creditoDaAcademia: true })], { status: 'cancelada' });
    const s2 = saldo({ contratos, docs: [doc('2026-12-07', [noPrazo()]), academia] });
    expect(s2).toMatchObject({ total: 1, proximo: 'academia' });
    expect(textoDoSaldo(s2)).toBe('1 crédito');
  });

  it('o fixo nunca gravado conta na semana', () => {
    // Fixo de quarta, sem documento; a segunda avulsa cancelada no prazo.
    const s = saldo({ fixos: [fixo('qua')], docs: [doc('2026-12-07', [noPrazo()])] });
    expect(s.total).toBe(1);
    // Com dois fixos (quarta e sexta) a semana já tem 2 de 2.
    const cheio = saldo({ fixos: [fixo('qua'), fixo('sex')], docs: [doc('2026-12-07', [noPrazo()])] });
    expect(cheio).toMatchObject({ total: 0 });
    expect(cheio.perdidos).toHaveLength(1);
  });

  it('sem contrato valendo no dia, não há saldo', () => {
    expect(saldo({ contratos: [] })).toBeNull();
  });

  it('textoAntesDepois com crédito do aluno', () => {
    const s = { proximo: 'aluno', total: 2, usadasNoPeriodo: 1, quantidade: 2, periodo: 'mes', dia: '2026-12-09' };
    expect(textoAntesDepois(s)).toBe('Créditos 2 → 1 · Reposições de dezembro 1 de 2 → 2 de 2');
    expect(textoAntesDepois({ ...s, proximo: null })).toBeNull();
  });
});

describe('revisão das Tarefas 1 a 5 do PR 3', () => {
  const limite1 = () => ({ contratos: [contrato({ agendaRegra: regra(1) })], planos: [{ ...planos[0], agenda: regra(1) }] });

  it('a reposição cancelada pela academia devolve o crédito e não gera crédito da academia', () => {
    const docs = [
      doc('2026-11-30', [noPrazo()]), // X
      doc('2026-12-07', [noPrazo()]), // M
      doc('2026-12-09', [r('reposicao', 'cancelada', { canceladaNoPrazo: null, creditoDaAcademia: true, creditoUsado: 'aluno' })], { status: 'cancelada' }),
    ];
    const s = saldo({ ...limite1(), docs });
    expect(s.perdidos).toEqual([]);
    expect(s.livres.map((c) => [c.tipo, c.dia])).toEqual([['aluno', '2026-11-30'], ['aluno', '2026-12-07']]);
  });

  it('o gasto sem crédito anterior não consome o crédito que nasce depois', () => {
    const docs = [
      doc('2026-12-02', [noPrazo()]), // K, perdido pela sexta
      doc('2026-12-04', [r('checkin', 'presente')]),
      doc('2026-12-09', [r('reposicao', 'presente', { creditoUsado: 'aluno' })]),
      doc('2026-12-14', [noPrazo()]), // K2
    ];
    const s = saldo({ ...limite1(), docs });
    expect(s.total).toBe(1);
    expect(s.livres[0].dia).toBe('2026-12-14');
    expect(s.perdidos.map((c) => c.dia)).toEqual(['2026-12-02']);
  });

  it('o fixo do período trancado não conta no teto da semana', () => {
    const contratos = [contrato({ status: 'trancado', pausedAt: br('2026-12-10') })];
    const fixos = [fixo('qua'), fixo('sex')];
    const docs = [
      doc('2026-12-07', [r('checkin', 'presente')]),
      doc('2026-12-09', [noPrazo('fixo')]),
    ];
    const s = saldo({ contratos, fixos, docs, dia: '2026-12-09' });
    expect(s.livres.map((c) => c.dia)).toEqual(['2026-12-09']);
    expect(s.perdidos).toEqual([]);
  });
});

describe('revisão final do PR 3: o crédito que ainda não nasceu', () => {
  // Hoje é segunda, 07/12. A aluna cancela no prazo a quarta da semana que vem (16/12).
  const docs = [doc('2026-12-16', [noPrazo()])];

  it('o saldo de uma aula desta sexta não oferece o crédito da quarta que vem', () => {
    const s = saldo({ docs, dia: '2026-12-11' });
    expect(s).toMatchObject({ total: 0, livres: [], proximo: null, motivo: 'sem-credito' });
    expect(s.futuros.map((c) => c.dia)).toEqual(['2026-12-16']);
  });

  it('o saldo de uma aula de quinta da semana que vem oferece', () => {
    const s = saldo({ docs, dia: '2026-12-17' });
    expect(s).toMatchObject({ total: 1, proximo: 'aluno', futuros: [] });
    expect(s.livres.map((c) => c.dia)).toEqual(['2026-12-16']);
  });

  it('a reposição marcada antes do crédito nascer não o consome, e ele não é oferecido de novo antes da hora', () => {
    const comGasto = [...docs, doc('2026-12-11', [r('reposicao', 'marcada', { creditoUsado: 'aluno' })])];
    expect(saldo({ docs: comGasto, dia: '2026-12-11' })).toMatchObject({ total: 0, proximo: null });
    expect(saldo({ docs: comGasto, dia: '2026-12-17' })).toMatchObject({ total: 1, proximo: 'aluno' });
  });
});

// Johnny, 12/12/2026: a reposição respeita o limite do contrato, com uma exceção:
// o horário fixo cancelado dá um crédito que pode ser usado a qualquer momento.
describe('o crédito do horário fixo', () => {
  it('a do fixo que mudou de lugar na semana também dá, fora do teto da semana', () => {
    const movida = { ...noPrazo('checkin'), doFixo: true };
    expect(creditoNascido(movida)).toBe('fixo');
    expect(creditoNascido({ ...movida, origem: 'reposicao' })).toBeNull();
    expect(saldo({ fixos: [fixo('seg'), fixo('qua')], docs: [doc('2026-12-07', [movida])] })).toMatchObject({ total: 1, proximo: 'fixo' });
  });
  it('nasce do fixo cancelado no prazo, com tipo próprio', () => {
    expect(creditoNascido(noPrazo('fixo'))).toBe('fixo');
    expect(creditoNascido(r('fixo', 'cancelada', { canceladaNoPrazo: false }))).toBeNull();
    const s = saldo({ fixos: [fixo('seg'), fixo('qua')], docs: [doc('2026-12-07', [noPrazo('fixo')])] });
    expect(s).toMatchObject({ total: 1, proximo: 'fixo' });
    expect(textoDoCredito(s.livres[0])).toBe('Cancelou a aula do horário fixo de 07/12 no prazo');
    expect(textoAntesDepois(s)).toBe('Créditos 1 → 0 · crédito do horário fixo, não conta nas reposições');
  });

  it('não some quando a semana enche (sem o fix, era perdido)', () => {
    const docs = [doc('2026-12-07', [noPrazo('fixo')]), doc('2026-12-09', [r('checkin', 'marcada')])];
    const s = saldo({ fixos: [fixo('seg'), fixo('sex')], docs });
    expect(s).toMatchObject({ total: 1, proximo: 'fixo', perdidos: [] });
  });

  it('o fixo cancelado pela academia também não some com a semana cheia', () => {
    const academia = doc('2026-12-07', [r('fixo', 'cancelada', { canceladaNoPrazo: null, creditoDaAcademia: true })], { status: 'cancelada' });
    const s = saldo({ fixos: [fixo('seg'), fixo('qua'), fixo('sex')], docs: [academia] });
    expect(s).toMatchObject({ total: 1, proximo: 'academia', perdidos: [] });
  });

  it('não ocupa o lugar do crédito avulso da mesma semana', () => {
    // Limite 2: o fixo de segunda e a avulsa de quarta canceladas no prazo, sexta marcada.
    const docs = [doc('2026-12-07', [noPrazo('fixo')]), doc('2026-12-09', [noPrazo()]), doc('2026-12-11', [r('checkin', 'marcada')])];
    const s = saldo({ fixos: [fixo('seg')], docs });
    expect(s.livres.map((c) => c.tipo)).toEqual(['fixo', 'aluno']);
  });

  it('usá-lo não conta nas reposições do período, e vale com as reposições do período já usadas', () => {
    const contratos = [contrato({ agendaRegra: regra(2, 1, 'semana') })];
    const docs = [
      doc('2026-11-30', [noPrazo()]), doc('2026-12-02', [noPrazo('fixo')]),
      doc('2026-12-07', [r('reposicao', 'marcada', { creditoUsado: 'aluno' })]),
    ];
    const s = saldo({ contratos, docs, dia: '2026-12-09' });
    expect(s).toMatchObject({ usadasNoPeriodo: 1, quantidade: 1, proximo: 'fixo', total: 1 });
    const usou = [...docs, doc('2026-12-09', [r('reposicao', 'marcada', { creditoUsado: 'fixo' })])];
    expect(saldo({ contratos, docs: usou, dia: '2026-12-11' })).toMatchObject({ usadasNoPeriodo: 1, total: 0, proximo: null });
  });

  it('vale mesmo com o contrato sem reposição', () => {
    const contratos = [contrato({ agendaRegra: regra(2, 0) })];
    const s = saldo({ contratos, docs: [doc('2026-12-07', [noPrazo('fixo')]), doc('2026-12-09', [noPrazo()])] });
    expect(s).toMatchObject({ total: 1, proximo: 'fixo' });
    expect(textoDoSaldo(s)).toBe('1 crédito');
  });
});
