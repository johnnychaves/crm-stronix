import { describe, it, expect } from 'vitest';
import { conflitoDeProfessor, corDaModalidade, estiloDaModalidade, faixaDoQuadro } from '../agenda/quadro.js';

describe('corDaModalidade', () => {
  it('as três da STRONIX pelo nome, sem acento nem caixa', () => {
    expect(corDaModalidade('Pilates').cor).toBe('#14B8A6');
    expect(corDaModalidade('Centro de treinamento funcional').texto).toBe('#BE123C');
    expect(corDaModalidade(' MUSCULAÇÃO ').cor).toBe('#8B5CF6');
  });
  it('as outras pegam a reserva pela ordem', () => {
    expect(corDaModalidade('Natação', 0)).not.toEqual(corDaModalidade('Natação', 1));
    expect(corDaModalidade('Natação', 3)).toEqual(corDaModalidade('Natação', 0));
    expect(corDaModalidade(null).cor).toMatch(/^#/);
  });
});

describe('estiloDaModalidade', () => {
  it('o texto do escuro é o tom 300 de cada cor, e sem modalidade é o slate-300', () => {
    const mods = [{ id: 'a', name: 'Pilates' }, { id: 'b', name: 'Funcional' }, { id: 'c', name: 'Musculação' }];
    expect(['a', 'b', 'c'].map((id) => estiloDaModalidade(id, mods)['--mtd'])).toEqual(['#5EEAD4', '#FDA4AF', '#C4B5FD']);
    expect(estiloDaModalidade('x', mods)['--mtd']).toBe('#CBD5E1');
    expect(corDaModalidade('Natação', 2).escuro).toBe('#CBD5E1');
  });
});

describe('faixaDoQuadro', () => {
  it('das 6h às 22h, e mais largo se alguma aula sair disso', () => {
    expect(faixaDoQuadro([])).toEqual({ de: 6, ate: 22 });
    expect(faixaDoQuadro([{ inicio: '05:30', duracaoMin: 50 }, { inicio: '22:00', duracaoMin: 60 }])).toEqual({ de: 5, ate: 23 });
  });
});

describe('conflitoDeProfessor', () => {
  const outra = { id: 'g2', name: 'Funcional', professorId: 'p1', ativo: true, horarios: [{ diaSemana: 1, inicio: '06:30', duracaoMin: 50 }] };
  it('acha a aula do mesmo professor que se cruza no mesmo dia', () => {
    const r = conflitoDeProfessor({ id: 'g1', professorId: 'p1', horarios: [{ diaSemana: 1, inicio: '06:00', duracaoMin: 50 }] }, [outra]);
    expect(r.grade.id).toBe('g2');
  });
  it('não acusa outro dia, aula que termina antes, grade inativa nem a própria grade', () => {
    const d = { id: 'g1', professorId: 'p1', horarios: [{ diaSemana: 1, inicio: '05:30', duracaoMin: 60 }, { diaSemana: 2, inicio: '06:30', duracaoMin: 50 }] };
    expect(conflitoDeProfessor(d, [outra])).toBeNull();
    expect(conflitoDeProfessor({ ...d, horarios: [{ diaSemana: 1, inicio: '06:30', duracaoMin: 50 }] }, [{ ...outra, ativo: false }, { ...outra, id: 'g1' }])).toBeNull();
  });
});
