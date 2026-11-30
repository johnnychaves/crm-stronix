// src/lib/__tests__/comissoesCalcular.test.js
// A conta da comissão do mês (spec 2026-11-29-comissoes, seção 2): os filtros
// por tipo de venda, contrato e pessoa, a soma das regras, o "Gera comissão"
// desligado, a venda que não conta (cancelada, importada, de outro mês ou depois
// de agora), o recebimento proporcional, a meta batida pela divisão e o total.
// Com os níveis de meta (spec 2026-11-29-niveis-de-meta, seção 4): a regra por
// nível, "só o mais alto" e "soma", e a linha com o nível.
import { describe, expect, it } from 'vitest';
import { normalizeContracts } from '../operacional/base.js';
import { calcularComissoes, comissaoDaPessoa } from '../comissoes/calcular.js';
import { regraLida } from '../comissoes/regras.js';
import { medirMetas } from '../metas/medir.js';

const D = (y, m, d, h = 10) => new Date(y, m - 1, d, h);
const AGORA = D(2026, 11, 20, 15);
const VENDA = { quando: 'venda', canceladaDepois: 'descontar', migrado: true };
const RECEBIMENTO = { ...VENDA, quando: 'recebimento' };
const regra = (id, x) => regraLida(id, { tipo: 'venda', nome: id, ...x });

// Ana vende uma matrícula nova de Start (R$ 1.200) e uma renovação de Flex
// (R$ 600); Bruno vende um retorno de Start (a pessoa l3 já teve contrato).
const CONTRATOS = normalizeContracts([
  { id: 'k1', leadId: 'l1', leadName: 'Lucas', consultantId: 'ana', planId: 'start', planName: 'Clube+ Start', value: 1200, status: 'ativo', createdAt: D(2026, 11, 3), startsAt: D(2026, 11, 3), endsAt: D(2027, 11, 3) },
  { id: 'k0', leadId: 'l2', consultantId: 'ana', planId: 'flex', value: 600, status: 'ativo', createdAt: D(2025, 11, 3), startsAt: D(2025, 11, 3), endsAt: D(2026, 11, 3) },
  { id: 'k2', leadId: 'l2', leadName: 'Bruna', consultantId: 'ana', planId: 'flex', planName: 'Flex', value: 600, status: 'ativo', renewedFromId: 'k0', createdAt: D(2026, 11, 5), startsAt: D(2026, 11, 5), endsAt: D(2027, 11, 5) },
  { id: 'kv', leadId: 'l3', consultantId: 'bruno', planId: 'start', value: 1200, status: 'vencido', createdAt: D(2025, 1, 10), startsAt: D(2025, 1, 10), endsAt: D(2026, 1, 10) },
  { id: 'k3', leadId: 'l3', leadName: 'Paulo', consultantId: 'bruno', planId: 'start', planName: 'Clube+ Start', value: 1200, status: 'ativo', createdAt: D(2026, 11, 8), startsAt: D(2026, 11, 8), endsAt: D(2027, 11, 8) },
]);
const conta = (regras, x = {}) => calcularComissoes({ regras, config: VENDA, contratos: CONTRATOS, mes: '2026-11', agora: AGORA, ...x });

describe('na venda', () => {
  it('cada regra filtra o tipo de venda, o contrato e a pessoa', () => {
    const r = conta([
      regra('nova', { percentual: 5, tiposVenda: ['nova'] }),
      regra('renov', { fixoCentavos: 3000, tiposVenda: ['renovacao'] }),
      regra('retorno', { fixoCentavos: 1000, tiposVenda: ['retorno'] }),
    ]);
    const ana = comissaoDaPessoa(r, 'ana');
    expect(ana.vendas.map((v) => [v.contratoId, v.tipoVenda, v.valor])).toEqual([['k2', 'renovacao', 3000], ['k1', 'nova', 6000]]);
    expect(ana.porVenda).toBe(9000);
    expect(comissaoDaPessoa(r, 'bruno').vendas.map((v) => [v.contratoId, v.tipoVenda, v.valor])).toEqual([['k3', 'retorno', 1000]]);
    const start = conta([regra('start', { fixoCentavos: 3000, contratos: ['start'] })]);
    expect(comissaoDaPessoa(start, 'ana').vendas.map((v) => v.contratoId)).toEqual(['k1']);
    const soBruno = conta([regra('b', { percentual: 1, pessoas: ['bruno'] })]);
    expect(soBruno.pessoas.map((p) => p.userId)).toEqual(['bruno']);
  });

  it('as regras que pegam a mesma venda somam, cada uma arredondada', () => {
    const r = conta([regra('nova', { percentual: 5, tiposVenda: ['nova'] }), regra('start', { fixoCentavos: 3000, contratos: ['start'] })]);
    const linha = comissaoDaPessoa(r, 'ana').vendas.find((v) => v.contratoId === 'k1');
    expect(linha.regras.map((x) => [x.id, x.valor])).toEqual([['nova', 6000], ['start', 3000]]);
    expect(linha.valor).toBe(9000);
    expect(linha).toMatchObject({ cliente: 'Lucas', plano: 'Clube+ Start', base: 120000 });
    const quebrado = conta([regra('p', { percentual: 2.5, contratos: ['flex'] })]);
    expect(comissaoDaPessoa(quebrado, 'ana').vendas[0].valor).toBe(1500);
  });

  it('não entram: gera comissão desligado, cancelada, importada, sem consultor, de outro mês e depois de agora', () => {
    const extra = normalizeContracts([
      { id: 'x1', leadId: 'm1', consultantId: 'ana', planId: 'start', value: 1000, status: 'ativo', comissaoRegra: { geraComissao: false, percentualMeta: 100 }, createdAt: D(2026, 11, 4), startsAt: D(2026, 11, 4) },
      { id: 'x2', leadId: 'm2', consultantId: 'ana', planId: 'start', value: 1000, status: 'cancelado', cancelledAt: D(2026, 11, 10), createdAt: D(2026, 11, 4), startsAt: D(2026, 11, 4) },
      { id: 'x3', leadId: 'm3', consultantId: 'ana', planId: 'start', value: 1000, status: 'ativo', importBatchId: 'b1', createdAt: D(2026, 11, 4), startsAt: D(2026, 11, 4) },
      { id: 'x4', leadId: 'm4', planId: 'start', value: 1000, status: 'ativo', createdAt: D(2026, 11, 4), startsAt: D(2026, 11, 4) },
      { id: 'x5', leadId: 'm5', consultantId: 'ana', planId: 'start', value: 1000, status: 'ativo', createdAt: D(2026, 10, 30), startsAt: D(2026, 10, 30) },
      { id: 'x6', leadId: 'm6', consultantId: 'ana', planId: 'start', value: 1000, status: 'ativo', createdAt: D(2026, 11, 25), startsAt: D(2026, 11, 25) },
    ]);
    const r = calcularComissoes({ regras: [regra('toda', { fixoCentavos: 100 })], config: VENDA, contratos: extra, mes: '2026-11', agora: AGORA });
    expect(r.pessoas).toEqual([]);
  });

  it('a venda sem regra que se aplique não vira linha, e o mês futuro não tem nada', () => {
    expect(conta([regra('upg', { percentual: 5, tiposVenda: ['upgrade'] })]).pessoas).toEqual([]);
    expect(conta([regra('toda', { percentual: 5 })], { mes: '2026-12' }).pessoas).toEqual([]);
  });

  it('o mês fechado conta o mês inteiro', () => {
    const r = conta([regra('toda', { fixoCentavos: 100 })], { agora: D(2026, 12, 2) });
    expect(r.pessoas.map((p) => [p.userId, p.vendas.length])).toEqual([['ana', 2], ['bruno', 1]]);
  });
});

describe('no recebimento', () => {
  const titulos = [
    { id: 't1', contratoId: 'k1', rotulo: 'Entrada', status: 'pago', recebimento: { valorCentavos: 30000, data: '2026-11-03' } },
    { id: 't2', contratoId: 'k1', rotulo: 'Parcela 1 de 3', status: 'pago', recebimento: { valorCentavos: 30000, data: '2026-11-21' } },
    { id: 't3', contratoId: 'k1', status: 'pago', recebimento: { valorCentavos: 30000, data: '2026-10-28' } },
    { id: 't4', contratoId: 'k1', status: 'aberto', recebimento: null },
  ];

  it('cada título pago no mês, até hoje, paga proporcional ao que entrou', () => {
    const r = conta([regra('start', { fixoCentavos: 4000, percentual: 5, contratos: ['start'] })], { config: RECEBIMENTO, titulos });
    const ana = comissaoDaPessoa(r, 'ana');
    // R$ 300 de R$ 1.200: um quarto do fixo (R$ 10) e 5% do recebido (R$ 15).
    expect(ana.vendas.map((v) => [v.chave, v.parcela, v.base, v.valor])).toEqual([['titulo:t1', 'Entrada', 30000, 2500]]);
    expect(ana.porVenda).toBe(2500);
  });

  it('o contrato cancelado não tira o recebido, e o gera comissão desligado não entra', () => {
    const cancelado = normalizeContracts([
      { id: 'c1', leadId: 'n1', consultantId: 'ana', planId: 'start', value: 1000, status: 'cancelado', cancelledAt: D(2026, 11, 10), createdAt: D(2026, 11, 2), startsAt: D(2026, 11, 2) },
      { id: 'c2', leadId: 'n2', consultantId: 'ana', planId: 'start', value: 1000, status: 'ativo', comissaoRegra: { geraComissao: false }, createdAt: D(2026, 11, 2), startsAt: D(2026, 11, 2) },
    ]);
    const pagos = [
      { id: 'u1', contratoId: 'c1', status: 'pago', recebimento: { valorCentavos: 50000, data: '2026-11-02' } },
      { id: 'u2', contratoId: 'c2', status: 'pago', recebimento: { valorCentavos: 50000, data: '2026-11-02' } },
    ];
    const r = calcularComissoes({ regras: [regra('toda', { percentual: 10 })], config: RECEBIMENTO, contratos: cancelado, titulos: pagos, mes: '2026-11', agora: AGORA });
    expect(comissaoDaPessoa(r, 'ana').vendas.map((v) => [v.contratoId, v.valor])).toEqual([['c1', 5000]]);
  });
});

describe('por meta batida', () => {
  const medidas = [
    { id: 'm1', tipo: 'faturamento', pessoas: [{ userId: 'ana', alvo: 100000, feito: 120000 }, { userId: 'bruno', alvo: 100000, feito: 90000 }] },
    { id: 'm2', tipo: 'alunos', pessoas: [] },
    { id: 'm3', tipo: 'vendas_contrato', planoId: 'start', pessoas: [{ userId: 'bruno', alvo: 1, feito: 1 }] },
  ];
  const meta = (id, x) => regraLida(id, { tipo: 'meta', nome: id, ...x });

  it('paga quem bateu a parte dele, com o fixo ou o percentual do que fez', () => {
    const r = conta([
      meta('fat', { metaTipo: 'faturamento', fixoCentavos: 35000 }),
      meta('fatpct', { metaTipo: 'faturamento', percentual: 1 }),
      meta('start', { metaTipo: 'vendas_contrato', metaPlanoId: 'start', fixoCentavos: 5000 }),
      meta('flex', { metaTipo: 'vendas_contrato', metaPlanoId: 'flex', fixoCentavos: 5000 }),
    ], { medidas });
    const ana = comissaoDaPessoa(r, 'ana');
    expect(ana.metas.map((l) => [l.regraId, l.valor])).toEqual([['fat', 35000], ['fatpct', 1200]]);
    expect(ana.porMeta).toBe(36200);
    expect(comissaoDaPessoa(r, 'bruno').metas.map((l) => [l.regraId, l.valor])).toEqual([['start', 5000]]);
  });

  it('a meta sem divisão e a meta que não existe no mês não pagam', () => {
    const r = conta([meta('alunos', { metaTipo: 'alunos', fixoCentavos: 10000 }), meta('rec', { metaTipo: 'receita', fixoCentavos: 10000 })], { medidas });
    expect(r.pessoas).toEqual([]);
  });
});

describe('por nível da meta', () => {
  const NIVEIS = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }, { id: 'hiper', nome: 'Hipermeta' }];
  // Faturamento de novembro: Ana fez R$ 1.800 (k1 e k2) e Bruno, R$ 1.200 (k3).
  const medidas = medirMetas({
    metas: [{
      id: 'mf', tipo: 'faturamento', alvo: 200000, divisao: [{ userId: 'ana', alvo: 100000 }, { userId: 'bruno', alvo: 100000 }],
      niveis: { super: { alvo: 260000, divisao: [{ userId: 'ana', alvo: 150000 }] }, hiper: { alvo: 320000, divisao: [{ userId: 'ana', alvo: 175000 }] } },
    }],
    mes: '2026-11', agora: AGORA, contratos: CONTRATOS, titulos: [], niveis: NIVEIS,
  });
  const meta = (id, x) => regraLida(id, { tipo: 'meta', nome: id, metaTipo: 'faturamento', ...x });
  // A regra antiga, sem nível, é a da Meta.
  const regras = [meta('rmeta', { fixoCentavos: 20000 }), meta('rsuper', { fixoCentavos: 30000, metaNivelId: 'super' }), meta('rsuper2', { fixoCentavos: 5000, metaNivelId: 'super' })];
  const ALTO = { ...VENDA, niveisMeta: 'alto' };
  const SOMA = { ...VENDA, niveisMeta: 'soma' };

  it('só o mais alto: de cada meta, pagam as regras do nível mais alto que a pessoa bateu, e as do mesmo nível somam', () => {
    // Ana bateu a Hipermeta, mas não há regra dela: paga a Supermeta.
    const r = conta(regras, { medidas, config: ALTO });
    const ana = comissaoDaPessoa(r, 'ana');
    expect(ana.metas.map((l) => [l.regraId, l.valor])).toEqual([['rsuper', 30000], ['rsuper2', 5000]]);
    expect(ana.metas[0]).toMatchObject({ metaNome: 'Faturamento', nivelId: 'super', nivelNome: 'Supermeta', alvo: 150000, feito: 180000 });
    // Bruno não tem parte na Supermeta: fica com a Meta.
    expect(comissaoDaPessoa(r, 'bruno').metas.map((l) => [l.regraId, l.nivelNome, l.valor])).toEqual([['rmeta', 'Meta', 20000]]);
    // A configuração sem a escolha é "só o mais alto".
    expect(comissaoDaPessoa(conta(regras, { medidas }), 'ana').porMeta).toBe(35000);
    // Com a regra da Hipermeta, só ela paga.
    const comHiper = conta([...regras, meta('rhiper', { fixoCentavos: 50000, metaNivelId: 'hiper' })], { medidas, config: ALTO });
    expect(comissaoDaPessoa(comHiper, 'ana').metas.map((l) => l.regraId)).toEqual(['rhiper']);
  });

  it('soma: pagam todas as regras dos níveis que a pessoa bateu', () => {
    const r = conta(regras, { medidas, config: SOMA });
    expect(comissaoDaPessoa(r, 'ana').metas.map((l) => [l.regraId, l.nivelId])).toEqual([['rmeta', 'meta'], ['rsuper', 'super'], ['rsuper2', 'super']]);
    expect(comissaoDaPessoa(r, 'ana').porMeta).toBe(55000);
    expect(comissaoDaPessoa(r, 'bruno').porMeta).toBe(20000);
  });

  it('o nome da meta de vendas de um contrato vem dos planos', () => {
    const m = medirMetas({ metas: [{ id: 'mv', tipo: 'vendas_contrato', planoId: 'start', alvo: 1, divisao: [{ userId: 'bruno', alvo: 1 }] }], mes: '2026-11', agora: AGORA, contratos: CONTRATOS, titulos: [], niveis: NIVEIS });
    const r = conta([meta('v', { metaTipo: 'vendas_contrato', metaPlanoId: 'start', fixoCentavos: 1000 })], { medidas: m, planos: [{ id: 'start', name: 'Clube+ Start' }] });
    expect(comissaoDaPessoa(r, 'bruno').metas[0]).toMatchObject({ metaNome: 'Vendas Clube+ Start', nivelNome: 'Meta' });
  });
});

describe('o total', () => {
  it('soma por venda e por meta, e ordena da maior comissão para a menor', () => {
    const medidas = [{ id: 'm1', tipo: 'faturamento', pessoas: [{ userId: 'bruno', alvo: 1, feito: 1 }] }];
    const r = conta([regra('toda', { fixoCentavos: 1000 }), regraLida('meta', { tipo: 'meta', nome: 'meta', metaTipo: 'faturamento', fixoCentavos: 50000 })], { medidas });
    expect(r.pessoas.map((p) => [p.userId, p.porVenda, p.porMeta, p.total])).toEqual([['bruno', 1000, 50000, 51000], ['ana', 2000, 0, 2000]]);
    expect(comissaoDaPessoa(r, 'carla')).toEqual({ userId: 'carla', vendas: [], metas: [], descontos: [], porVenda: 0, porMeta: 0, descontoTotal: 0, total: 0 });
  });
});

describe('o desconto da venda cancelada depois do fechamento', () => {
  // Vendida em outubro e cancelada em novembro; outubro fechou com a linha dela
  // congelada em R$ 60 para a Ana.
  const cancelada = normalizeContracts([
    { id: 'kc', leadId: 'lc', leadName: 'Rafael Lima', consultantId: 'ana', planId: 'start', planName: 'Clube+ Start', value: 1200, status: 'cancelado', cancelledAt: D(2026, 11, 10), createdAt: D(2026, 10, 15), startsAt: D(2026, 10, 15), endsAt: D(2027, 10, 15) },
  ]);
  const outubro = (status = 'fechado') => [{ mes: '2026-10', userId: 'ana', status, vendas: [{ chave: 'contrato:kc', valor: 6000 }] }];
  const nov = (x = {}) => calcularComissoes({ regras: [regra('toda', { percentual: 1 })], config: VENDA, contratos: cancelada, anteriores: outubro(), mes: '2026-11', agora: AGORA, ...x });

  it('desconta no mês do cancelamento o valor congelado, de quem recebeu, mesmo com a regra de hoje diferente', () => {
    const ana = comissaoDaPessoa(nov(), 'ana');
    expect(ana.descontos).toEqual([{
      chave: 'desconto:kc', userId: 'ana', contratoId: 'kc', leadId: 'lc', cliente: 'Rafael Lima', plano: 'Clube+ Start',
      mesDaVenda: '2026-10', quando: D(2026, 11, 10).toISOString(), valor: 6000,
    }]);
    expect(ana).toMatchObject({ porVenda: 0, descontoTotal: 6000, total: -6000 });
  });

  it('com "Manter", no recebimento, sem o mês fechado ou com ele reaberto, não há desconto', () => {
    expect(nov({ config: { ...VENDA, canceladaDepois: 'manter' } }).pessoas).toEqual([]);
    expect(nov({ config: RECEBIMENTO }).pessoas).toEqual([]);
    expect(nov({ anteriores: [] }).pessoas).toEqual([]);
    expect(nov({ anteriores: outubro('reaberto') }).pessoas).toEqual([]);
  });

  it('o cancelamento de outro mês não desconta aqui', () => {
    expect(nov({ mes: '2026-12', agora: D(2026, 12, 20) }).pessoas).toEqual([]);
  });

  it('os meses fechados que a conta precisa ler', async () => {
    const { mesesDosDescontos } = await import('../comissoes/calcular.js');
    expect(mesesDosDescontos({ config: VENDA, contratos: cancelada, mes: '2026-11', agora: AGORA })).toEqual(['2026-10']);
    expect(mesesDosDescontos({ config: RECEBIMENTO, contratos: cancelada, mes: '2026-11', agora: AGORA })).toEqual([]);
    expect(mesesDosDescontos({ config: VENDA, contratos: cancelada, mes: '2026-10', agora: AGORA })).toEqual([]);
  });

  it('o mês fechado congelado não muda: a linha do desconto vem do documento, não da conta de hoje', () => {
    // A venda cancelada sai da conta de outubro feita hoje, mas o desconto usa o congelado.
    expect(calcularComissoes({ regras: [regra('toda', { percentual: 1 })], config: VENDA, contratos: cancelada, mes: '2026-10', agora: AGORA }).pessoas).toEqual([]);
    expect(comissaoDaPessoa(nov(), 'ana').descontoTotal).toBe(6000);
  });
});
