// Os números do card do Início (spec 2026-11-29-inicio, "O card principal"):
// a mesma conta das outras telas. Num mês fechado, os alunos ativos batem com o
// Operacional e os novos clientes e o faturamento batem com o Gerencial. A
// série tem 6 meses, o mais antigo primeiro, e o mês em andamento vai até agora.
import { describe, it, expect } from 'vitest';
import { normalizeContracts } from '../operacional/base.js';
import { metricsOf as operacional } from '../operacional/metrics.js';
import { metricsOf as gerencial } from '../gerencial/metrics.js';
import { SALE_TYPES } from '../gerencial/scope.js';
import { alunosAtivos, faturamento, janelasDosMeses, novosClientes, turmaDoProfessor } from '../inicio/numeros.js';

const D = (y, m, d, h = 10) => new Date(y, m - 1, d, h);
// 20/11/2026, no meio do mês.
const AGORA = D(2026, 11, 20, 15);
const c = (id, over) => ({ id, status: 'ativo', durationMonths: 12, value: 1200, planId: 'p1', ...over });
const contratos = normalizeContracts([
  // Ana: matrícula nova em setembro e em outubro, e um retorno em outubro.
  c('k1', { leadId: 'l1', consultantId: 'ana', createdAt: D(2026, 9, 3), startsAt: D(2026, 9, 3), endsAt: D(2027, 9, 3) }),
  c('k2', { leadId: 'l2', consultantId: 'ana', createdAt: D(2026, 10, 5), startsAt: D(2026, 10, 5), endsAt: D(2027, 10, 5), value: 2000 }),
  c('k3', { leadId: 'l3', consultantId: 'ana', createdAt: D(2026, 3, 1), startsAt: D(2026, 3, 1), endsAt: D(2026, 7, 1) }),
  c('k4', { leadId: 'l3', consultantId: 'ana', createdAt: D(2026, 10, 12), startsAt: D(2026, 10, 12), endsAt: D(2027, 10, 12), value: 900 }),
  // Bruno: matrícula em outubro e em novembro (até o dia 20), e uma em outubro depois do dia 20.
  c('k5', { leadId: 'l5', consultantId: 'bruno', createdAt: D(2026, 10, 8), startsAt: D(2026, 10, 8), endsAt: D(2027, 10, 8) }),
  c('k6', { leadId: 'l6', consultantId: 'bruno', createdAt: D(2026, 11, 2), startsAt: D(2026, 11, 2), endsAt: D(2027, 11, 2), value: 3000 }),
  c('k7', { leadId: 'l7', consultantId: 'bruno', createdAt: D(2026, 10, 25), startsAt: D(2026, 10, 25), endsAt: D(2027, 10, 25) }),
  // Importado: gente na base, mas não venda.
  c('k8', { leadId: 'l8', consultantId: 'ana', createdAt: D(2026, 1, 1), startsAt: D(2026, 1, 1), endsAt: D(2027, 1, 1), importBatchId: 'lote', value: 0 }),
  // Cancelou em outubro.
  c('k9', { leadId: 'l9', consultantId: 'bruno', createdAt: D(2026, 6, 1), startsAt: D(2026, 6, 1), endsAt: D(2027, 6, 1), status: 'cancelado', cancelledAt: D(2026, 10, 15) }),
]);
const serieDe = (n, key) => n.serie.find((s) => s.key === key).valor;

describe('as janelas dos meses', () => {
  it('seis meses, o mais antigo primeiro, e o corrente até agora', () => {
    const j = janelasDosMeses(AGORA);
    expect(j.map((w) => w.key)).toEqual(['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
    expect(j[5].end).toEqual(AGORA);
    expect(j[4].end).toEqual(new Date(2026, 10, 1));
  });
});

describe('os números batem com os painéis num mês fechado', () => {
  it('alunos ativos: o mesmo número do Operacional', () => {
    const op = operacional({ contracts: contratos, now: AGORA, users: [], config: {} }, { monthKey: '2026-10' });
    const n = alunosAtivos(contratos, AGORA);
    expect(serieDe(n, '2026-10')).toBe(op.base.active);
    expect(n.serie).toHaveLength(6);
  });

  it('novos clientes e faturamento: os mesmos números do Gerencial', () => {
    const g = gerencial({ contracts: contratos, now: AGORA, graceDays: 15, leadsById: new Map() }, { monthKey: '2026-10' });
    const nova = g.sold.mix.find((x) => x.type === SALE_TYPES.NOVA)?.count || 0;
    expect(nova).toBe(3);
    expect(serieDe(novosClientes(contratos, AGORA), '2026-10')).toBe(nova);
    expect(serieDe(faturamento(contratos, AGORA), '2026-10')).toBe(g.sold.sold);
  });
});

describe('os números do mês em andamento', () => {
  it('alunos ativos da academia, com a variação contra o início do mês', () => {
    const n = alunosAtivos(contratos, AGORA);
    // Vigentes em 20/11: k1, k2, k4, k5, k6, k7 e o importado k8.
    expect(n.valor).toBe(7);
    // No início de novembro eram 6 (o k6 ainda não existia).
    expect(n.variacao).toBe(1);
  });

  it('os clientes ativos do consultor, pelo contrato vigente mais recente', () => {
    expect(alunosAtivos(contratos, AGORA, { userId: 'ana' }).valor).toBe(4);
    expect(alunosAtivos(contratos, AGORA, { userId: 'bruno' }).valor).toBe(3);
  });

  it('novos clientes com os retornos ao lado, e a variação contra o mesmo ponto do mês anterior', () => {
    expect(novosClientes(contratos, AGORA, { userId: 'ana' }).valor).toBe(0);
    const out = novosClientes(contratos, D(2026, 10, 31, 12));
    // Outubro: k2, k5 e k7 novos, e o k4 retorno.
    expect(out.valor).toBe(3);
    expect(out.retornos).toBe(1);
    const nov = novosClientes(contratos, AGORA, { userId: 'bruno' });
    expect(nov.valor).toBe(1);
    // Contra outubro até o dia 20: só o k5 (o k7 é de 25/10).
    expect(nov.variacao).toBe(0);
    expect(nov.mesAnterior).toBe('2026-10');
  });

  it('o faturamento do mês, com a variação em reais', () => {
    const f = faturamento(contratos, AGORA);
    expect(f.valor).toBe(3000);
    // Outubro até o dia 20: k2 (2.000), k4 (900) e k5 (1.200).
    expect(f.variacao).toBe(3000 - 4100);
  });
});

describe('a turma do professor', () => {
  it('os clientes da carteira dele com contrato da modalidade vigente', () => {
    const planos = [{ id: 'p1', name: 'Pilates', modalityIds: ['pil'] }, { id: 'p2', name: 'Funcional', modalityIds: ['fun'] }];
    const professor = { id: 'prof1', modalidadeIds: ['pil'] };
    const leads = [
      { id: 'l1', professorId: 'prof1' },
      { id: 'l2', professorId: 'prof1' },
      { id: 'l5', professorId: 'prof1' },
      { id: 'l6', professorId: 'outro' },
    ];
    const t = turmaDoProfessor({ leads, contratos, planos, professor, agora: AGORA });
    expect(t.valor).toBe(3);
    expect(t.variacao).toBe(0);
    expect(t.serie).toHaveLength(6);
    // Em setembro, só o k1.
    expect(serieDe(t, '2026-09')).toBe(1);
  });
});
