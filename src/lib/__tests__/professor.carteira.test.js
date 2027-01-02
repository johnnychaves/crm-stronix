import { describe, it, expect } from 'vitest';
import { normalizeContracts } from '../operacional/base.js';
import { carteiraAt, contratosDaModalidade, estadoEm, modalidadesParaProfessor, planosDoProfessor } from '../professor/carteira.js';
import { modalidadesDoContrato } from '../planos.js';
import { carteiraDoCiclo } from '../professor/renovacao.js';
const limitesDoCiclo = (ciclo) => ({ inicio: new Date(ciclo - 1, 11, 1), fim: new Date(ciclo, 11, 1) });

const ts = (iso) => ({ toDate: () => new Date(iso) });
const PROF = { id: 'p1', modalidadeIds: ['func'] };
const PLANOS = [
  { id: 'move', modalityIds: ['func', 'musc'] },
  { id: 'start', modalityIds: ['musc'] },
  { id: 'legado', modalityId: 'func' },
];
const contrato = (id, leadId, planId, over = {}) => ({
  id, leadId, planId, status: 'ativo', value: 2388,
  startsAt: new Date('2027-01-10T12:00:00'), endsAt: new Date('2028-01-10T12:00:00'),
  createdAt: new Date('2027-01-10T12:00:00'), ...over,
});

describe('contratosDaModalidade', () => {
  it('fica com o plano que tem uma modalidade do professor, inclusive o legado de modalidade única', () => {
    const lista = normalizeContracts([
      contrato('c1', 'ana', 'move'), contrato('c2', 'bia', 'start'), contrato('c3', 'caio', 'legado'),
      contrato('c4', 'dani', 'apagado'),
    ]);
    const mapa = contratosDaModalidade(lista, PROF, PLANOS);
    expect([...mapa.keys()].sort()).toEqual(['ana', 'caio']);
  });

  // Conferência dos números de 22/12/2026: 498 dos 867 contratos da STRONIX
  // vieram da planilha sem plano, e os alunos deles não contavam para ninguém.
  it('contrato sem plano conta para o professor do cadastro, e só para ele', () => {
    const contratos = normalizeContracts([contrato('c5', 'edu', null), contrato('c6', 'fabi', '')]);
    const leads = [{ id: 'edu', professorId: 'p1' }, { id: 'fabi', professorId: 'p2' }];
    const da = (professor) => carteiraAt({ leads, contratos, planos: PLANOS, professor, data: new Date('2027-02-15T12:00:00') }).map((x) => x.lead.id);
    expect(da(PROF)).toEqual(['edu']);
    expect(da({ id: 'p2', modalidadeIds: ['musc'] })).toEqual(['fabi']);
    expect(da({ id: 'p3', modalidadeIds: ['func'] })).toEqual([]);
  });

  it('com o catálogo ainda sem chegar, o contrato que tem plano não conta', () => {
    const lista = normalizeContracts([contrato('c1', 'ana', 'move')]);
    expect(contratosDaModalidade(lista, PROF, []).size).toBe(0);
  });
});

describe('planosDoProfessor', () => {
  const MODS = [{ id: 'musc', name: 'Musculação' }, { id: 'func', name: 'Treinamento funcional' }, { id: 'pil', name: 'Pilates' }];
  const planos = [
    { id: 'move', modalityIds: ['func', 'musc'] },
    { id: 'start', modalityIds: ['musc'] },
    { id: 'exp', modalityIds: ['musc', 'pil', 'func'] },
  ];
  it('plano com a musculação e mais uma fica só com a outra; o de três e o só de musculação não mudam', () => {
    const r = planosDoProfessor(planos, MODS);
    expect(r.map((p) => p.modalityIds)).toEqual([['func'], ['musc'], ['musc', 'pil', 'func']]);
  });
  it('o aluno do Move com professor de musculação não entra na carteira dele', () => {
    const contratos = normalizeContracts([contrato('c1', 'l1', 'move')]);
    const leads = [{ id: 'l1', professorId: 'pm' }];
    const pm = { id: 'pm', modalidadeIds: ['musc'] };
    expect(carteiraAt({ leads, contratos, planos, professor: pm, data: new Date('2027-03-10T12:00:00') })).toHaveLength(1);
    expect(carteiraAt({ leads, contratos, planos: planosDoProfessor(planos, MODS), professor: pm, data: new Date('2027-03-10T12:00:00') })).toEqual([]);
  });
});

describe('estadoEm', () => {
  it('vigente vence trancado, e sem contrato no instante é null', () => {
    const [velho, novo] = normalizeContracts([
      contrato('velho', 'ana', 'move', { status: 'trancado', pausedAt: new Date('2027-02-01T12:00:00') }),
      contrato('novo', 'ana', 'move', { startsAt: new Date('2027-01-05T12:00:00') }),
    ]);
    expect(estadoEm([velho], new Date('2027-03-01T12:00:00'))).toBe('trancado');
    expect(estadoEm([velho, novo], new Date('2027-03-01T12:00:00'))).toBe('vigente');
    expect(estadoEm([novo], new Date('2026-12-01T12:00:00'))).toBeNull();
    expect(estadoEm(undefined, new Date())).toBeNull();
  });
});

describe('carteiraAt', () => {
  const contratos = normalizeContracts([
    contrato('c-ana', 'ana', 'move'),
    contrato('c-bia', 'bia', 'move'),
    contrato('c-caio', 'caio', 'start'),
    contrato('c-dani', 'dani', 'move', { status: 'trancado', pausedAt: new Date('2027-02-01T12:00:00') }),
    contrato('c-edu', 'edu', 'move', { endsAt: new Date('2027-02-10T12:00:00') }),
  ]);
  const leads = [
    { id: 'ana', professorId: 'p1' },
    // Trocou de p2 para p1 em 01/03/2027.
    { id: 'bia', professorId: 'p1', professorHistory: [{ professorId: 'p2', since: null }, { professorId: 'p1', since: ts('2027-03-01T12:00:00') }] },
    { id: 'caio', professorId: 'p1' },
    { id: 'dani', professorId: 'p1' },
    { id: 'edu', professorId: 'p1' },
  ];
  const ids = (data) => carteiraAt({ leads, contratos, planos: PLANOS, professor: PROF, data }).map((x) => `${x.lead.id}:${x.estado}`);

  it('lê o professor da data pelo histórico, deixa de fora outra modalidade e contrato vencido, e marca o trancado', () => {
    expect(ids(new Date('2027-02-15T12:00:00'))).toEqual(['ana:vigente', 'dani:trancado']);
    expect(ids(new Date('2027-03-15T12:00:00'))).toEqual(['ana:vigente', 'bia:vigente', 'dani:trancado']);
  });
});

describe('carteiraDoCiclo', () => {
  const ASOF = new Date('2027-06-15T12:00:00');
  const base = { planId: 'move', status: 'ativo', value: 2388 };
  const raw = [
    // ana venceu em março e renovou
    { id: 'a1', leadId: 'ana', ...base, startsAt: new Date('2026-03-10T12:00:00'), endsAt: new Date('2027-03-10T12:00:00'), createdAt: new Date('2026-03-10T12:00:00') },
    { id: 'a2', leadId: 'ana', ...base, renewedFromId: 'a1', startsAt: new Date('2027-03-10T12:00:00'), endsAt: new Date('2028-03-10T12:00:00'), createdAt: new Date('2027-03-01T12:00:00') },
    // bia venceu em abril sem renovar
    { id: 'b1', leadId: 'bia', ...base, startsAt: new Date('2026-04-10T12:00:00'), endsAt: new Date('2027-04-10T12:00:00'), createdAt: new Date('2026-04-10T12:00:00') },
    // caio vence em setembro
    { id: 'c1', leadId: 'caio', ...base, startsAt: new Date('2026-09-10T12:00:00'), endsAt: new Date('2027-09-10T12:00:00'), createdAt: new Date('2026-09-10T12:00:00') },
  ];
  const leads = [
    { id: 'ana', professorId: 'p1', name: 'Ana', cpfDigits: '52998224725' },
    { id: 'bia', professorId: 'p1', name: 'Bia' },
    { id: 'caio', professorId: 'p1', name: 'Caio', cpfDigits: '11144477735' },
  ];
  const linhas = carteiraDoCiclo({ leads, contratos: normalizeContracts(raw), planos: PLANOS, professor: PROF, periodo: limitesDoCiclo(2027), asOf: ASOF });

  it('uma linha por aluno, com a situação: a vencer primeiro, depois os que venceram', () => {
    expect(linhas.map((l) => [l.lead.id, l.situacao])).toEqual([['caio', 'vencer'], ['ana', 'renovou'], ['bia', 'nao']]);
  });

  it('diz o vencimento, o contrato e se falta CPF', () => {
    const bia = linhas.find((l) => l.lead.id === 'bia');
    expect(bia.vence).toEqual(new Date('2027-04-10T12:00:00'));
    expect(bia.contrato.id).toBe('b1');
    expect(bia.semCpf).toBe(true);
    expect(linhas.find((l) => l.lead.id === 'ana').semCpf).toBe(false);
    expect(linhas.find((l) => l.lead.id === 'caio')).toMatchObject({ estado: 'vigente', vence: new Date('2027-09-10T12:00:00') });
  });
});

describe('modalidadesParaProfessor', () => {
  const musc = new Set(['musc']);
  it('duas modalidades com a musculação ficam só com a outra', () => {
    expect(modalidadesParaProfessor(['func', 'musc'], musc)).toEqual(['func']);
    expect(modalidadesParaProfessor(['musc', 'pil'], musc)).toEqual(['pil']);
  });
  it('as outras combinações não mudam', () => {
    expect(modalidadesParaProfessor(['func', 'pil'], musc)).toEqual(['func', 'pil']);
    expect(modalidadesParaProfessor(['musc', 'pil', 'func'], musc)).toEqual(['musc', 'pil', 'func']);
    expect(modalidadesParaProfessor(['musc'], musc)).toEqual(['musc']);
    expect(modalidadesParaProfessor([], musc)).toEqual([]);
    expect(modalidadesParaProfessor(['func', 'musc'], [])).toEqual(['func', 'musc']);
  });
});

describe('modalidadesDoContrato', () => {
  it('junta as do plano com as dos adicionais, sem repetir', () => {
    const plano = { modalityIds: ['pil'] };
    expect(modalidadesDoContrato({ adicionais: [{ modalidadeId: 'musc' }, { modalidadeId: 'pil' }, { modalidadeId: 'musc' }] }, plano)).toEqual(['pil', 'musc']);
  });
  it('sem adicional, ou com lista inválida, fica com as do plano', () => {
    const plano = { modalityIds: ['pil'] };
    expect(modalidadesDoContrato({}, plano)).toEqual(['pil']);
    expect(modalidadesDoContrato({ adicionais: 'x' }, plano)).toEqual(['pil']);
    expect(modalidadesDoContrato({ adicionais: [null, {}, { modalidadeId: 7 }] }, plano)).toEqual(['pil']);
    expect(modalidadesDoContrato(null, plano)).toEqual(['pil']);
  });
});

describe('o adicional na carteira do professor', () => {
  const MODS = [{ id: 'musc', name: 'Musculação' }, { id: 'func', name: 'Funcional' }, { id: 'pil', name: 'Pilates' }];
  const planosCat = [
    { id: 'flow', modalityIds: ['pil', 'musc'] },
    { id: 'move', modalityIds: ['func', 'musc'] },
    { id: 'start', modalityIds: ['musc'] },
    { id: 'exp', modalityIds: ['musc', 'pil', 'func'] },
    { id: 'pilates', modalityIds: ['pil'] },
  ];
  const planos = planosDoProfessor(planosCat, MODS);
  const adMusc = [{ id: 'a1', nome: 'Musculação', modalidadeId: 'musc', total: 118.8 }];
  const adPil = [{ id: 'a2', nome: 'Pilates', modalidadeId: 'pil', total: 118.8 }];
  const data = new Date('2027-03-10T12:00:00');
  const conta = (planId, adicionais, prof) => {
    const contratos = normalizeContracts([contrato('c', 'l1', planId, adicionais ? { adicionais } : {})]);
    return carteiraAt({ leads: [{ id: 'l1', professorId: prof.id }], contratos, planos, professor: prof, data }).length;
  };
  const pPil = { id: 'pp', modalidadeIds: ['pil'] };
  const pMusc = { id: 'pm', modalidadeIds: ['musc'] };
  const pFunc = { id: 'pf', modalidadeIds: ['func'] };

  it('Flow com adicional de musculação conta só para o professor de pilates', () => {
    expect(conta('flow', adMusc, pPil)).toBe(1);
    expect(conta('flow', adMusc, pMusc)).toBe(0);
  });
  it('plano de pilates puro com adicional de musculação conta só para o pilates', () => {
    expect(conta('pilates', adMusc, pPil)).toBe(1);
    expect(conta('pilates', adMusc, pMusc)).toBe(0);
  });
  it('Move com adicional de musculação conta só para o funcional', () => {
    expect(conta('move', adMusc, pFunc)).toBe(1);
    expect(conta('move', adMusc, pMusc)).toBe(0);
  });
  it('plano de musculação com adicional de pilates conta só para o pilates (limite conhecido)', () => {
    expect(conta('start', adPil, pPil)).toBe(1);
    expect(conta('start', adPil, pMusc)).toBe(0);
  });
  it('o Experience com adicional não muda', () => {
    expect(conta('exp', adMusc, pMusc)).toBe(1);
    expect(conta('exp', adMusc, pPil)).toBe(1);
    expect(conta('exp', adMusc, pFunc)).toBe(1);
  });
  it('sem adicional é igual a hoje', () => {
    expect(conta('flow', null, pPil)).toBe(1);
    expect(conta('flow', null, pMusc)).toBe(0);
    expect(conta('start', null, pMusc)).toBe(1);
  });
  it('copiar o array de planos depois do planosDoProfessor não perde o adicional', () => {
    const contratos = normalizeContracts([contrato('c', 'l1', 'flow', { adicionais: adMusc })]);
    const leads = [{ id: 'l1', professorId: 'pm' }];
    const copias = [planos.filter(() => true), [...planos], planos.slice()];
    copias.forEach((pl) => {
      expect(carteiraAt({ leads, contratos, planos: pl, professor: pMusc, data })).toEqual([]);
      expect(carteiraAt({ leads: [{ id: 'l1', professorId: 'pp' }], contratos, planos: pl, professor: pPil, data })).toHaveLength(1);
    });
  });
  it('a carteira do ciclo do professor de pilates inclui o aluno do Flow com adicional', () => {
    const contratos = normalizeContracts([contrato('c', 'l1', 'flow', { adicionais: adMusc })]);
    const r = carteiraDoCiclo({ leads: [{ id: 'l1', professorId: 'pp' }], contratos, planos, professor: pPil, periodo: limitesDoCiclo(2027), asOf: data });
    expect(r.map((x) => x.lead?.id ?? x.id)).toContain('l1');
  });
});
