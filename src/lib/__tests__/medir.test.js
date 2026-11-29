// src/lib/__tests__/medir.test.js
// A medida das Metas da academia (spec 2026-11-29-comissao-no-contrato-e-metas,
// "Os tipos de meta" e "O acompanhamento"): cada tipo no mês, o percentual da
// meta de cada contrato, a venda que nunca valeu e a importada, a divisão por
// pessoa, o ritmo e o mês fechado.
import { describe, it, expect } from 'vitest';
import { normalizeContracts } from '../operacional/base.js';
import { faltaTexto, janelaDoMes, medirMetas, metasDaPessoa, pilulaDaMeta } from '../metas/medir.js';

const D = (y, m, d, h = 10) => new Date(y, m - 1, d, h);
// 20/11/2026: dia 20 de 30.
const AGORA = D(2026, 11, 20, 15);
const contrato = (over) => ({ status: 'ativo', durationMonths: 12, endsAt: D(2027, 11, 1), ...over });
const contratos = normalizeContracts([
  contrato({ id: 'k1', leadId: 'l1', consultantId: 'ana', planId: 'start', value: 1200, createdAt: D(2026, 11, 2), startsAt: D(2026, 11, 2), comissaoRegra: { geraComissao: true, comissaoPorVendaCentavos: 0, percentualMeta: 50 } }),
  contrato({ id: 'k2', leadId: 'l2', consultantId: 'bruno', planId: 'flow', value: 2988, createdAt: D(2026, 11, 10), startsAt: D(2026, 11, 10) }),
  // Importada: não conta como venda.
  contrato({ id: 'k3', leadId: 'l3', consultantId: 'ana', planId: 'start', value: 900, createdAt: D(2026, 11, 5), startsAt: D(2026, 11, 5), importBatchId: 'lote1' }),
  // Nunca valeu: cancelada no início.
  contrato({ id: 'k4', leadId: 'l4', consultantId: 'bruno', planId: 'start', value: 1000, createdAt: D(2026, 11, 8), startsAt: D(2026, 11, 8), status: 'cancelado', cancelledAt: D(2026, 11, 8) }),
  // Venda de outubro, ainda vigente: conta em alunos, não no faturamento de novembro.
  contrato({ id: 'k5', leadId: 'l5', consultantId: 'ana', planId: 'start', value: 1300, createdAt: D(2026, 10, 15), startsAt: D(2026, 10, 15) }),
  // Trancado: não é ativo.
  contrato({ id: 'k6', leadId: 'l6', consultantId: 'bruno', planId: 'flow', value: 2000, createdAt: D(2026, 9, 1), startsAt: D(2026, 9, 1), status: 'trancado', pausedAt: D(2026, 11, 1) }),
]);
const titulos = [
  { id: 't1', contratoId: 'k1', status: 'pago', valorCentavos: 60000, recebimento: { valorCentavos: 60000, data: '2026-11-02' } },
  { id: 't2', contratoId: 'k2', status: 'pago', valorCentavos: 29880, recebimento: { valorCentavos: 20000, data: '2026-11-12' } },
  { id: 't3', contratoId: 'k2', status: 'aberto', valorCentavos: 29880 },
  { id: 't4', contratoId: 'k5', status: 'pago', valorCentavos: 13000, recebimento: { valorCentavos: 13000, data: '2026-10-30' } },
];
const medir = (metas, mes = '2026-11', agora = AGORA) => medirMetas({ metas, mes, agora, contratos, titulos });
const um = (meta, mes, agora) => medir([meta], mes, agora)[0];

describe('a janela do mês', () => {
  it('em andamento, fechado e futuro', () => {
    expect(janelaDoMes('2026-11', AGORA)).toMatchObject({ corrente: true, fechado: false, diasDoMes: 30, diaDeHoje: 20 });
    expect(janelaDoMes('2026-10', AGORA)).toMatchObject({ corrente: false, fechado: true, diasDoMes: 31, diaDeHoje: 31 });
    expect(janelaDoMes('2026-12', AGORA)).toMatchObject({ corrente: false, fechado: false, futuro: true, diaDeHoje: 0 });
  });
});

describe('os tipos de meta', () => {
  it('faturamento: o valor vezes o percentual da meta, sem a importada nem a que nunca valeu, por quem vendeu', () => {
    const m = um({ id: 'f', tipo: 'faturamento', alvo: 1000000, divisao: [{ userId: 'ana', alvo: 500000 }, { userId: 'bruno', alvo: 500000 }] });
    // k1: 120000 * 50% = 60000; k2: 298800 * 100%.
    expect(m.feito).toBe(60000 + 298800);
    expect(m.pessoas).toEqual([{ userId: 'bruno', alvo: 500000, feito: 298800 }, { userId: 'ana', alvo: 500000, feito: 60000 }]);
    expect(m.pct).toBeCloseTo(0.3588);
    expect(m.batida).toBe(false);
  });

  it('receita: os títulos pagos do mês, pelo vendedor do contrato do título', () => {
    const m = um({ id: 'r', tipo: 'receita', alvo: 100000, divisao: [{ userId: 'ana', alvo: 50000 }] });
    expect(m.feito).toBe(80000);
    expect(m.pessoas).toEqual([{ userId: 'ana', alvo: 50000, feito: 60000 }]);
    expect(m.batida).toBe(false);
    expect(um({ id: 'r', tipo: 'receita', alvo: 13000, divisao: [] }, '2026-10').feito).toBe(13000);
  });

  it('alunos ativos: os vigentes no instante, sem o trancado e sem a que nunca valeu', () => {
    // Em novembro: l1, l2, l3 (importado conta como aluno), l5. O l6 está trancado e o l4 nunca valeu.
    const m = um({ id: 'a', tipo: 'alunos', alvo: 4, divisao: [{ userId: 'ana', alvo: 2 }] });
    expect(m.feito).toBe(4);
    expect(m.batida).toBe(true);
    expect(m.pessoas[0]).toEqual({ userId: 'ana', alvo: 2, feito: 3 });
    expect(m.ritmo).toBe(null);
    // No fim de outubro, só o l5 e o l6 (que ainda não tinha trancado).
    expect(um({ id: 'a', tipo: 'alunos', alvo: 4, divisao: [] }, '2026-10').feito).toBe(2);
    expect(um({ id: 'a', tipo: 'alunos', alvo: 4, divisao: [] }, '2026-12').feito).toBe(0);
  });

  it('vendas de um contrato: só aquele plano', () => {
    expect(um({ id: 'v', tipo: 'vendas_contrato', planoId: 'start', alvo: 5, divisao: [] }).feito).toBe(1);
    expect(um({ id: 'v', tipo: 'vendas_contrato', planoId: 'flow', alvo: 5, divisao: [] }).feito).toBe(1);
  });
});

describe('o ritmo e a curva', () => {
  it('o ritmo projeta o fim do mês em andamento e não existe no fechado', () => {
    const m = um({ id: 'v', tipo: 'vendas_contrato', planoId: 'start', alvo: 3, divisao: [] });
    expect(m.ritmo).toEqual({ projecao: Math.round((1 / 20) * 30), chega: false });
    expect(um({ id: 'v', tipo: 'vendas_contrato', planoId: 'start', alvo: 2, divisao: [] }).ritmo.chega).toBe(true);
    expect(um({ id: 'f', tipo: 'faturamento', alvo: 1, divisao: [] }, '2026-10').ritmo).toBe(null);
    expect(um({ id: 'f', tipo: 'faturamento', alvo: 1, divisao: [] }, '2026-12').ritmo).toBe(null);
  });

  it('o acumulado por dia vai até hoje, só no faturamento e na receita', () => {
    const m = um({ id: 'f', tipo: 'faturamento', alvo: 1000000, divisao: [] });
    expect(m.porDia).toHaveLength(20);
    expect(m.porDia[0]).toBe(0);
    expect(m.porDia[1]).toBe(60000);
    expect(m.porDia[9]).toBe(60000 + 298800);
    expect(m.porDia[19]).toBe(m.feito);
    expect(um({ id: 'r', tipo: 'receita', alvo: 1, divisao: [] }, '2026-10').porDia).toHaveLength(31);
    expect(um({ id: 'v', tipo: 'vendas_contrato', planoId: 'start', alvo: 2, divisao: [] }).porDia).toBe(null);
  });
});

describe('a parte de cada pessoa', () => {
  it('só as metas em que a pessoa está, com a parte dela', () => {
    const medidas = medir([
      { id: 'f', tipo: 'faturamento', alvo: 1000000, divisao: [{ userId: 'ana', alvo: 500000 }] },
      { id: 'r', tipo: 'receita', alvo: 100000, divisao: [] },
    ]);
    const daAna = metasDaPessoa(medidas, 'ana');
    expect(daAna.map((m) => m.id)).toEqual(['f']);
    expect(daAna[0].parte).toEqual({ userId: 'ana', alvo: 500000, feito: 60000 });
    expect(metasDaPessoa(medidas, 'bruno')).toEqual([]);
  });
});

describe('os textos do acompanhamento', () => {
  const j = janelaDoMes('2026-11', AGORA);
  it('o que falta, em cada jeito de meta', () => {
    expect(faltaTexto({ tipo: 'alunos', alvo: 600, feito: 576, batida: false })).toBe('Faltam 24 alunos');
    expect(faltaTexto({ tipo: 'vendas_contrato', alvo: 2, feito: 1, batida: false })).toBe('Falta 1 venda');
    expect(faltaTexto({ tipo: 'faturamento', alvo: 100000, feito: 40000, batida: false })).toMatch(/^Faltam R\$\s?600,00$/);
    expect(faltaTexto({ tipo: 'alunos', alvo: 600, feito: 610, batida: true })).toBe('Batida');
  });

  it('a pílula: batida, no ritmo, abaixo do ritmo, alunos, mês fechado e mês futuro', () => {
    expect(pilulaDaMeta({ tipo: 'faturamento', alvo: 10, feito: 12, batida: true, pct: 1.2 }, j)).toEqual({ tom: 'ok', texto: 'Meta batida' });
    expect(pilulaDaMeta({ tipo: 'vendas_contrato', alvo: 20, feito: 14, batida: false, pct: 0.7, ritmo: { projecao: 21, chega: true } }, j))
      .toEqual({ tom: 'ok', texto: 'No ritmo de bater: 21 vendas' });
    expect(pilulaDaMeta({ tipo: 'vendas_contrato', alvo: 20, feito: 11, batida: false, pct: 0.55, ritmo: { projecao: 17, chega: false } }, j))
      .toEqual({ tom: 'baixo', texto: 'No ritmo, fecha em 17 vendas' });
    expect(pilulaDaMeta({ tipo: 'alunos', alvo: 600, feito: 576, batida: false, pct: 0.96, ritmo: null }, j)).toEqual({ tom: 'ok', texto: 'Faltam 24 alunos' });
    expect(pilulaDaMeta({ tipo: 'alunos', alvo: 600, feito: 400, batida: false, pct: 0.67, ritmo: null }, j)).toEqual({ tom: 'baixo', texto: 'Faltam 200 alunos' });
    expect(pilulaDaMeta({ tipo: 'faturamento', alvo: 100, feito: 87, batida: false, pct: 0.87, ritmo: null }, janelaDoMes('2026-10', AGORA)))
      .toEqual({ tom: 'baixo', texto: 'Fechou em 87% da meta' });
    expect(pilulaDaMeta({ tipo: 'faturamento', alvo: 100, feito: 0, batida: false, pct: 0, ritmo: null }, janelaDoMes('2026-12', AGORA)))
      .toEqual({ tom: 'neutro', texto: 'O mês ainda não começou' });
  });
});
