import { describe, it, expect } from 'vitest';
import { somarDias } from '../faltosos/dias.js';
import { abrirSemana, contarSemana, disputaDaPessoa, placar, timeDoAluno, treinosPorSemana, turnoDaHora } from '../comunidade/times.js';

const SEG = '2027-01-11';
const HOJE = '2027-01-14'; // quinta
// `n` treinos por semana no mesmo horário, nas `semanas` antes desta.
const costume = (hora, n, semanas = 8) => Object.fromEntries(Array.from({ length: semanas }, (_, i) => somarDias(SEG, -7 * (i + 1)))
  .flatMap((s) => Array.from({ length: n }, (_, d) => [somarDias(s, d), hora])));
const turma = (prefixo, quantos, hora, n) => Array.from({ length: quantos }, (_, i) => ({ id: `${prefixo}${i}`, horas: costume(hora, n) }));
const academia = () => [...turma('m', 10, '07:00', 3), ...turma('t', 5, '15:00', 3), ...turma('n', 4, '19:30', 3)];

describe('o time de cada um', () => {
  it('o turno muda ao meio-dia e às 18h', () => {
    expect(['00:10', '11:59', '12:00', '17:59', '18:00', '23:40'].map(turnoDaHora)).toEqual(['manha', 'manha', 'tarde', 'tarde', 'noite', 'noite']);
    expect([null, '', '25:00', '7h'].map(turnoDaHora)).toEqual([null, null, null, null]);
  });
  it('é o turno em que mais treina e, no empate, o do treino mais novo', () => {
    expect(timeDoAluno({ '2027-01-04': '07:00', '2027-01-05': '19:00', '2027-01-06': '19:00' })).toBe('noite');
    expect(timeDoAluno({ '2027-01-06': '07:00', '2027-01-05': '19:00' })).toBe('manha');
    expect(timeDoAluno({ '2027-01-05': null })).toBeNull();
    expect(timeDoAluno({})).toBeNull();
  });
});

describe('a abertura da semana', () => {
  it('conta a semana normal de cada time e põe cada um no seu', () => {
    const a = abrirSemana({ pessoas: academia(), seg: SEG });
    expect(a.normal).toEqual({ manha: 30, tarde: 15, noite: 12 });
    expect(a.timeDe).toMatchObject({ m0: 'manha', t0: 'tarde', n0: 'noite' });
  });
  it('o treino desta semana não muda o time nem a média', () => {
    const pessoas = academia();
    pessoas[0].horas[SEG] = '20:00';
    expect(abrirSemana({ pessoas, seg: SEG })).toEqual(abrirSemana({ pessoas: academia(), seg: SEG }));
  });
  it('a semana com a academia fechada fica fora da média', () => {
    const fechada = somarDias(SEG, -7);
    const pessoas = academia().map((p) => ({ ...p, horas: Object.fromEntries(Object.entries(p.horas).filter(([d]) => d < fechada)) }));
    expect(abrirSemana({ pessoas, seg: SEG })).toMatchObject({ normal: { manha: 30, tarde: 15, noite: 12 }, venceu: null });
  });
  it('ganhou a semana passada quem mais passou da própria média, e não quem tem mais gente', () => {
    const pessoas = academia();
    pessoas.filter((p) => p.id[0] === 'n').forEach((p) => { p.horas[somarDias(SEG, -4)] = '19:30'; });
    expect(abrirSemana({ pessoas, seg: SEG }).venceu).toBe('noite');
    expect(abrirSemana({ pessoas: academia(), seg: SEG }).venceu).toBeNull(); // todos iguais à média
  });
  it('sem histórico, ninguém disputa', () => {
    const a = abrirSemana({ pessoas: [{ id: 'a', horas: { [SEG]: '07:00' } }], seg: SEG });
    expect(placar({ manha: 1, tarde: 0, noite: 0 }, a.normal)).toEqual([]);
  });
});

describe('a semana de agora', () => {
  const pessoas = () => {
    const l = academia();
    l[0].horas = { ...l[0].horas, [SEG]: '07:00', '2027-01-12': '07:00', '2027-01-13': '07:00' };
    l.at(-1).horas = { ...l.at(-1).horas, [SEG]: '19:00' };
    l.push({ id: 'novo', horas: { '2027-01-12': '19:10' } });
    return l;
  };
  it('soma por time, e quem começou agora entra no turno do primeiro treino', () => {
    const { timeDe } = abrirSemana({ pessoas: pessoas(), seg: SEG });
    const s = contarSemana({ pessoas: pessoas(), timeDe, hoje: HOJE });
    expect(s.feitos).toEqual({ manha: 3, tarde: 0, noite: 2 });
    expect(s.novos).toEqual({ novo: 'noite' });
  });
  it('cada um soma até 5 na semana', () => {
    const todos = { id: 'x', horas: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [somarDias(SEG, i), '07:00'])) };
    expect(contarSemana({ pessoas: [todos], timeDe: { x: 'manha' }, hoje: somarDias(SEG, 6) }).feitos.manha).toBe(5);
  });
  it('o treino da própria pessoa entra na hora, sem contar duas vezes', () => {
    const l = pessoas();
    const abertura = abrirSemana({ pessoas: l, seg: SEG });
    const semana = contarSemana({ pessoas: l, timeDe: abertura.timeDe, hoje: HOJE });
    const ver = (horas) => disputaDaPessoa({ abertura, semana, leadId: 'm0', horas, hoje: HOJE });
    const minhas = l[0].horas;
    expect(ver(minhas).placar[0].feitos).toBe(3);
    expect(ver({ ...minhas, [HOJE]: '20:00' })).toMatchObject({ meu: 'manha', ate: '2027-01-17', placar: [{ id: 'manha', feitos: 4, normal: 30 }, { id: 'tarde' }, { id: 'noite', feitos: 2 }] });
  });
  it('quem nunca treinou vê a disputa sem time; o primeiro treino já dá um', () => {
    const l = pessoas();
    const abertura = abrirSemana({ pessoas: l, seg: SEG });
    const semana = contarSemana({ pessoas: l, timeDe: abertura.timeDe, hoje: HOJE });
    expect(disputaDaPessoa({ abertura, semana, leadId: 'z', horas: {}, hoje: HOJE }).meu).toBeNull();
    expect(disputaDaPessoa({ abertura, semana, leadId: 'z', horas: { [HOJE]: '15:00' }, hoje: HOJE })).toMatchObject({ meu: 'tarde', placar: [{}, { feitos: 1 }, {}] });
  });
  it('time pequeno demais não disputa, e com um só não há disputa', () => {
    expect(placar({ manha: 3, tarde: 1, noite: 1 }, { manha: 30, tarde: 4, noite: 12 }).map((t) => t.id)).toEqual(['manha', 'noite']);
    expect(placar({ manha: 3, tarde: 1, noite: 1 }, { manha: 30, tarde: 4, noite: 2 })).toEqual([]);
  });
});

it('os treinos por semana da dupla contam todos os dias, um por dia', () => {
  expect(treinosPorSemana(['2027-01-04', '2027-01-10', '2027-01-11', '2027-01-14', '2027-01-20'], { hoje: HOJE, semanas: 3 }))
    .toEqual({ '2027-01-11': 2, '2027-01-04': 2, '2026-12-28': 0 });
});
