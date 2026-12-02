// src/lib/__tests__/medir.test.js
// A medida das Metas da academia (spec 2026-11-29-comissao-no-contrato-e-metas,
// "Os tipos de meta" e "O acompanhamento"): cada tipo no mês, o percentual da
// meta de cada contrato, a venda que nunca valeu e a importada, a divisão por
// pessoa, o ritmo e o mês fechado.
import process from 'node:process';
import { describe, it, expect } from 'vitest';
import { normalizeContracts } from '../operacional/base.js';
import { faltaTexto, janelaDoMes, medirMetas, metasDaPessoa, nivelTexto, pilulaDaMeta, vigentesMaisRecentesAt } from '../metas/medir.js';
import { situacaoDosNiveis } from '../metas/niveis.js';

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
const medir = (metas, mes = '2026-11', agora = AGORA, niveis) => medirMetas({ metas, mes, agora, contratos, titulos, niveis });
const um = (meta, mes, agora) => medir([meta], mes, agora)[0];

describe('a janela do mês', () => {
  it('em andamento, fechado e futuro', () => {
    expect(janelaDoMes('2026-11', AGORA)).toMatchObject({ corrente: true, fechado: false, diasDoMes: 30, diaDeHoje: 20 });
    expect(janelaDoMes('2026-10', AGORA)).toMatchObject({ corrente: false, fechado: true, diasDoMes: 31, diaDeHoje: 31 });
    expect(janelaDoMes('2026-12', AGORA)).toMatchObject({ corrente: false, fechado: false, futuro: true, diaDeHoje: 0 });
  });

  it('o hoje dos recebimentos é o dia de Brasília, também com o servidor em UTC', () => {
    const tz = process.env.TZ;
    process.env.TZ = 'UTC';
    try {
      // 21/11 01:00 em UTC é 20/11 22:00 em Brasília.
      expect(janelaDoMes('2026-11', new Date(Date.UTC(2026, 10, 21, 1))).hojeIso).toBe('2026-11-20');
    } finally {
      if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
    }
  });
});

describe('os tipos de meta', () => {
  it('faturamento: o valor vezes o percentual da meta, sem a importada nem a que nunca valeu, por quem vendeu', () => {
    const m = um({ id: 'f', tipo: 'faturamento', alvo: 1000000, divisao: [{ userId: 'ana', alvo: 500000 }, { userId: 'bruno', alvo: 500000 }] });
    // k1: 120000 * 50% = 60000; k2: 298800 * 100%.
    expect(m.feito).toBe(60000 + 298800);
    expect(m.pessoas).toMatchObject([{ userId: 'bruno', alvo: 500000, feito: 298800 }, { userId: 'ana', alvo: 500000, feito: 60000 }]);
    expect(m.pct).toBeCloseTo(0.3588);
    expect(m.batida).toBe(false);
    // O que cada pessoa fez, também fora da divisão (o prêmio da equipe divide por ele).
    expect(m.feitoPorPessoa).toEqual({ ana: 60000, bruno: 298800 });
    expect(um({ id: 'f', tipo: 'faturamento', alvo: 1, divisao: [] }).feitoPorPessoa).toEqual({ ana: 60000, bruno: 298800 });
  });

  it('receita: os títulos pagos do mês, pelo vendedor do contrato do título', () => {
    const m = um({ id: 'r', tipo: 'receita', alvo: 100000, divisao: [{ userId: 'ana', alvo: 50000 }] });
    expect(m.feito).toBe(80000);
    expect(m.pessoas).toMatchObject([{ userId: 'ana', alvo: 50000, feito: 60000 }]);
    expect(m.batida).toBe(false);
    expect(um({ id: 'r', tipo: 'receita', alvo: 13000, divisao: [] }, '2026-10').feito).toBe(13000);
  });

  it('receita: o título avulso pago entra no total da academia e em nenhuma pessoa', () => {
    const comAvulsa = [...titulos, { id: 't9', contratoId: null, status: 'pago', valorCentavos: 6900, recebimento: { valorCentavos: 6900, data: '2026-11-15' } }];
    const [m] = medirMetas({ metas: [{ id: 'r', tipo: 'receita', alvo: 100000, divisao: [{ userId: 'ana', alvo: 50000 }] }], mes: '2026-11', agora: AGORA, contratos, titulos: comAvulsa });
    expect(m.feito).toBe(86900);
    expect(m.feitoPorPessoa).toEqual({ ana: 60000, bruno: 20000 });
    expect(m.pessoas).toMatchObject([{ userId: 'ana', feito: 60000 }]);
  });

  it('receita: soma a multa e os juros recebidos (Financeiro C)', () => {
    const comAcrescimo = [...titulos, { id: 't8', contratoId: 'k1', status: 'pago', valorCentavos: 10000, recebimento: { valorCentavos: 10000, multaCentavos: 200, jurosCentavos: 50, data: '2026-11-15' } }];
    const [m] = medirMetas({ metas: [{ id: 'r', tipo: 'receita', alvo: 100000, divisao: [] }], mes: '2026-11', agora: AGORA, contratos, titulos: comAcrescimo });
    expect(m.feito).toBe(80000 + 10250);
    expect(m.feitoPorPessoa.ana).toBe(60000 + 10250);
  });

  it('receita: a taxa da maquininha não sai do total (Financeiro C, PR 3)', () => {
    const comTaxa = [...titulos, { id: 't9', contratoId: 'k1', status: 'pago', valorCentavos: 10000, recebimento: { valorCentavos: 10000, multaCentavos: 0, jurosCentavos: 0, taxaCentavos: 320, data: '2026-11-15' } }];
    const [m] = medirMetas({ metas: [{ id: 'r', tipo: 'receita', alvo: 100000, divisao: [] }], mes: '2026-11', agora: AGORA, contratos, titulos: comTaxa });
    expect(m.feito).toBe(80000 + 10000);
    expect(m.feitoPorPessoa.ana).toBe(60000 + 10000);
  });

  it('alunos ativos: os vigentes no instante, sem o trancado e sem a que nunca valeu', () => {
    // Em novembro: l1, l2, l3 (importado conta como aluno), l5. O l6 está trancado e o l4 nunca valeu.
    const m = um({ id: 'a', tipo: 'alunos', alvo: 4, divisao: [{ userId: 'ana', alvo: 2 }] });
    expect(m.feito).toBe(4);
    expect(m.batida).toBe(true);
    expect(m.pessoas[0]).toMatchObject({ userId: 'ana', alvo: 2, feito: 3 });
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
    expect(daAna[0].parte).toMatchObject({ userId: 'ana', alvo: 500000, feito: 60000 });
    expect(metasDaPessoa(medidas, 'bruno')).toEqual([]);
  });
});

describe('os níveis', () => {
  const NIVEIS = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }, { id: 'hiper', nome: 'Hipermeta' }];
  // Novembro: Ana fez 60.000 (k1 a 50%) e Bruno, 298.800 (k2). Total 358.800.
  const fat = (niveis, divisao = []) => ({ id: 'f', tipo: 'faturamento', alvo: 300000, divisao, niveis });

  it('o nível mais alto batido, o próximo e quanto falta, na meta', () => {
    const m = medir([fat({ super: { alvo: 350000, divisao: [] }, hiper: { alvo: 400000, divisao: [] } })], '2026-11', AGORA, NIVEIS)[0];
    expect(m.nivelBatido).toMatchObject({ id: 'super', nome: 'Supermeta' });
    expect(m.proximo).toMatchObject({ id: 'hiper', alvo: 400000 });
    expect(m.falta).toBe(400000 - 358800);
    expect(m.pctProximo).toBeCloseTo(358800 / 400000);
    expect(m.trilha.map((n) => n.batido)).toEqual([true, true, false]);
    // A Meta continua sendo o que a comissão lê.
    expect(m.batida).toBe(true);
    expect(m.pct).toBeCloseTo(358800 / 300000);
  });

  it('o nível em branco fica de fora, e todos batidos levam o anel ao último', () => {
    const m = medir([fat({ super: { alvo: 0, divisao: [] }, hiper: { alvo: 350000, divisao: [] } })], '2026-11', AGORA, NIVEIS)[0];
    expect(m.trilha.map((n) => n.id)).toEqual(['meta', 'hiper']);
    expect(m.nivelBatido.id).toBe('hiper');
    expect(m.proximo).toBe(null);
    expect(m.todosBatidos).toBe(true);
    expect(m.pctProximo).toBeCloseTo(358800 / 350000);
  });

  it('por pessoa: os níveis da própria parte, e sem parte num nível ela não o bate', () => {
    const m = medir([fat(
      { super: { alvo: 360000, divisao: [{ userId: 'bruno', alvo: 250000 }] } },
      [{ userId: 'ana', alvo: 50000 }, { userId: 'bruno', alvo: 200000 }],
    )], '2026-11', AGORA, NIVEIS)[0];
    const ana = m.pessoas.find((p) => p.userId === 'ana');
    const bruno = m.pessoas.find((p) => p.userId === 'bruno');
    expect(bruno).toMatchObject({ alvo: 200000, feito: 298800, nivelBatido: { id: 'super' }, proximo: null });
    // A Ana bateu a Meta dela e não tem parte na Supermeta.
    expect(ana).toMatchObject({ alvo: 50000, feito: 60000, nivelBatido: { id: 'meta' }, proximo: null });
    expect(ana.trilha.map((n) => n.id)).toEqual(['meta']);
    // Quem bateu mais níveis vem primeiro.
    expect(m.pessoas.map((p) => p.userId)).toEqual(['bruno', 'ana']);
  });

  it('quem só tem parte acima da Meta entra na lista, com o alvo da Meta em zero', () => {
    const m = medir([fat({ super: { alvo: 400000, divisao: [{ userId: 'carla', alvo: 10000 }] } }, [{ userId: 'ana', alvo: 50000 }])], '2026-11', AGORA, NIVEIS)[0];
    expect(m.pessoas.find((p) => p.userId === 'carla')).toMatchObject({ alvo: 0, feito: 0, nivelBatido: null, proximo: { id: 'super', alvo: 10000 } });
  });

  it('a meta antiga, sem níveis, mede como hoje', () => {
    const antiga = { id: 'f', tipo: 'faturamento', alvo: 1000000, divisao: [{ userId: 'ana', alvo: 500000 }] };
    const semLista = medir([antiga])[0];
    const comLista = medir([antiga], '2026-11', AGORA, NIVEIS)[0];
    for (const m of [semLista, comLista]) {
      expect(m).toMatchObject({ feito: 358800, batida: false, nivelBatido: null, proximo: { id: 'meta', alvo: 1000000 }, falta: 1000000 - 358800 });
      expect(m.trilha).toHaveLength(1);
      expect(m.pessoas).toMatchObject([{ userId: 'ana', alvo: 500000, feito: 60000 }]);
    }
  });
});

describe('os textos do acompanhamento', () => {
  const j = janelaDoMes('2026-11', AGORA);
  const META = [{ id: 'meta', nome: 'Meta', alvo: 600 }];
  const medida = (tipo, niveis, feito, extra = {}) => ({ tipo, feito, ...situacaoDosNiveis(niveis, feito), ...extra });

  it('o que falta, em cada jeito de meta', () => {
    expect(faltaTexto(medida('alunos', META, 576))).toBe('Faltam 24 alunos para a Meta');
    expect(faltaTexto(medida('vendas_contrato', [{ id: 'meta', nome: 'Meta', alvo: 2 }], 1))).toBe('Falta 1 venda para a Meta');
    expect(faltaTexto(medida('faturamento', [{ id: 'meta', nome: 'Meta', alvo: 100000 }], 40000))).toMatch(/^Faltam R\$\s?600,00 para a Meta$/);
    expect(faltaTexto(medida('alunos', META, 610))).toBe('Meta batida');
  });

  it('com mais de um nível: o batido e o que falta para o próximo', () => {
    const niveis = [{ id: 'meta', nome: 'Meta', alvo: 4500000 }, { id: 's', nome: 'Supermeta', alvo: 5200000 }, { id: 'h', nome: 'Hipermeta', alvo: 6000000 }];
    expect(nivelTexto(situacaoDosNiveis(niveis, 4530000), 'faturamento')).toMatch(/^Meta batida · faltam R\$\s?6\.700,00 para a Supermeta$/);
    expect(nivelTexto(situacaoDosNiveis(niveis, 6000000), 'faturamento')).toBe('Hipermeta batida');
    expect(nivelTexto(situacaoDosNiveis(niveis, 4410000), 'faturamento')).toMatch(/^Faltam R\$\s?900,00 para a Meta$/);
    expect(nivelTexto(situacaoDosNiveis([], 10), 'faturamento')).toBe('');
  });

  it('a pílula: batida, no ritmo, abaixo do ritmo, alunos, mês fechado e mês futuro', () => {
    const v = (alvo) => [{ id: 'meta', nome: 'Meta', alvo }];
    expect(pilulaDaMeta(medida('faturamento', v(10), 12, { batida: true, pct: 1.2 }), j)).toEqual({ tom: 'ok', texto: 'Meta batida' });
    expect(pilulaDaMeta(medida('vendas_contrato', v(20), 14, { pct: 0.7, ritmo: { projecao: 21, chega: true } }), j))
      .toEqual({ tom: 'ok', texto: 'No ritmo de bater: 21 vendas' });
    expect(pilulaDaMeta(medida('vendas_contrato', v(20), 11, { pct: 0.55, ritmo: { projecao: 17, chega: false } }), j))
      .toEqual({ tom: 'baixo', texto: 'No ritmo, fecha em 17 vendas' });
    expect(pilulaDaMeta(medida('alunos', v(600), 576, { pct: 0.96, ritmo: null }), j)).toEqual({ tom: 'ok', texto: 'Faltam 24 alunos para a Meta' });
    expect(pilulaDaMeta(medida('alunos', v(600), 400, { pct: 0.67, ritmo: null }), j)).toEqual({ tom: 'baixo', texto: 'Faltam 200 alunos para a Meta' });
    expect(pilulaDaMeta(medida('faturamento', v(100), 87, { pct: 0.87, ritmo: null }), janelaDoMes('2026-10', AGORA)))
      .toEqual({ tom: 'baixo', texto: 'Fechou em 87% da meta' });
    expect(pilulaDaMeta(medida('faturamento', v(100), 0, { pct: 0, ritmo: null }), janelaDoMes('2026-12', AGORA)))
      .toEqual({ tom: 'neutro', texto: 'O mês ainda não começou' });
    const niveis = [{ id: 'meta', nome: 'Meta', alvo: 100 }, { id: 's', nome: 'Supermeta', alvo: 120 }];
    expect(pilulaDaMeta(medida('vendas_contrato', niveis, 110, { batida: true, pct: 1.1 }), j)).toEqual({ tom: 'ok', texto: 'Meta batida · faltam 10 vendas para a Supermeta' });
  });
});

describe('o aluno com dois contratos vigentes', () => {
  it('fica com quem vendeu o que termina depois: o paralelo curto não tira o aluno', () => {
    const contratos = normalizeContracts([
      { id: 'start', leadId: 'p', consultantId: 'ana', status: 'ativo', startsAt: D(2026, 1, 5), endsAt: D(2027, 1, 5), createdAt: D(2026, 1, 5) },
      { id: 'pilates', leadId: 'p', consultantId: 'bruno', status: 'ativo', startsAt: D(2026, 9, 1), endsAt: D(2027, 1, 1), createdAt: D(2026, 9, 1) },
    ]);
    expect(vigentesMaisRecentesAt(contratos, D(2026, 11, 15)).map((c) => c.consultantId)).toEqual(['ana']);
  });

  it('a troca para um plano que vai além continua com quem vendeu o novo', () => {
    const contratos = normalizeContracts([
      { id: 'start', leadId: 'p', consultantId: 'ana', status: 'ativo', startsAt: D(2026, 1, 5), endsAt: D(2027, 1, 5), createdAt: D(2026, 1, 5) },
      { id: 'flow', leadId: 'p', consultantId: 'bruno', status: 'ativo', startsAt: D(2026, 11, 1), endsAt: D(2027, 11, 1), createdAt: D(2026, 11, 1) },
    ]);
    expect(vigentesMaisRecentesAt(contratos, D(2026, 11, 15)).map((c) => c.consultantId)).toEqual(['bruno']);
  });
});
