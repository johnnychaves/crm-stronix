// src/lib/__tests__/equipeDesligamento.test.js
import { describe, it, expect } from 'vitest';
import { substitutosPossiveis, problemaDosSubstitutos, modalidadeDoAluno, substitutoDe } from '../equipe/desligamento.js';

const MODS = [{ id: 'm-musc', name: 'Musculação' }, { id: 'm-func', name: 'Funcional' }, { id: 'm-pil', name: 'Pilates' }];
const PLANOS = [
  { id: 'start', modalityIds: ['m-musc'] },
  { id: 'move', modalityIds: ['m-musc', 'm-func'] }, // o Move leva musculação junto e conta como funcional
];
const fernanda = { id: 'p-fe', modalidadeIds: ['m-musc', 'm-func'] };
const professores = [
  fernanda,
  { id: 'p-di', nome: 'Diego', modalidadeIds: ['m-musc'] },
  { id: 'p-ti', nome: 'Tiago', modalidadeIds: ['m-func'] },
  { id: 'p-velho', nome: 'Rui', modalidadeIds: ['m-func'], ativo: false },
];

describe('substitutos', () => {
  it('por modalidade, só ativos que dão a modalidade e não são quem sai', () => {
    expect(substitutosPossiveis(fernanda, professores).map((s) => [s.modalidadeId, s.opcoes.map((p) => p.id)]))
      .toEqual([['m-musc', ['p-di']], ['m-func', ['p-ti']]]);
  });
  it('confere a escolha', () => {
    expect(problemaDosSubstitutos({ professor: fernanda, substitutos: { 'm-musc': 'p-di' }, professores })).toBe('Escolha quem fica com os alunos de cada modalidade.');
    expect(problemaDosSubstitutos({ professor: fernanda, substitutos: { 'm-musc': 'p-di', 'm-func': 'p-velho' }, professores })).toBe('O professor escolhido não está ativo ou não dá essa modalidade.');
    expect(problemaDosSubstitutos({ professor: fernanda, substitutos: { 'm-musc': 'p-di', 'm-func': 'p-fe' }, professores })).toBe('O professor escolhido não está ativo ou não dá essa modalidade.');
    expect(problemaDosSubstitutos({ professor: fernanda, substitutos: { 'm-musc': 'p-di', 'm-func': 'p-ti' }, professores })).toBeNull();
    expect(problemaDosSubstitutos({ professor: { id: 'x', modalidadeIds: [] }, substitutos: {}, professores }))
      .toBe('Este professor não tem modalidade no cadastro. Escolha as modalidades na ficha antes de desligar.');
  });
  it('substitutos que não vêm como objeto não quebram', () => {
    expect(problemaDosSubstitutos({ professor: fernanda, substitutos: 'p-di', professores })).toBe('Escolha quem fica com os alunos de cada modalidade.');
  });
});

describe('modalidade do aluno', () => {
  it('professor de uma modalidade: sempre ela', () => {
    expect(modalidadeDoAluno({ professor: { modalidadeIds: ['m-pil'] }, contrato: null, planos: PLANOS, modalidades: MODS })).toBe('m-pil');
  });
  it('duas modalidades: a do plano do contrato, com o Move contando como funcional', () => {
    const ctx = { professor: fernanda, planos: PLANOS, modalidades: MODS };
    expect(modalidadeDoAluno({ ...ctx, contrato: { planId: 'start' } })).toBe('m-musc');
    expect(modalidadeDoAluno({ ...ctx, contrato: { planId: 'move' } })).toBe('m-func');
    expect(modalidadeDoAluno({ ...ctx, contrato: null })).toBe('m-musc');
    expect(modalidadeDoAluno({ ...ctx, contrato: { planId: 'apagado' } })).toBe('m-musc');
  });
  it('o substituto do aluno', () => {
    expect(substitutoDe({ professor: fernanda, planos: PLANOS, modalidades: MODS, contrato: { planId: 'move' }, substitutos: { 'm-musc': 'p-di', 'm-func': 'p-ti' } })).toBe('p-ti');
  });
});
