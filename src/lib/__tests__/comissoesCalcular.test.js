// src/lib/__tests__/comissoesCalcular.test.js
// A conta da comissão do mês (spec 2026-11-29-comissoes, seção 2): os filtros
// por tipo de venda, contrato e pessoa, a soma das regras, o "Gera comissão"
// desligado, a venda que não conta (cancelada, importada, de outro mês ou depois
// de agora), o recebimento proporcional, a meta batida pela divisão e o total.
// Com os níveis de meta (spec 2026-11-29-niveis-de-meta, seção 4): a regra por
// nível, "só o mais alto" e "soma", e a linha com o nível. Com o prêmio da
// equipe (spec 2026-11-29-premio-da-equipe): quando paga, como divide, quem
// entra, os níveis e junto com as outras regras.
import { describe, expect, it } from 'vitest';
import { normalizeContracts } from '../operacional/base.js';
import { baseDoPremio, calcularComissoes, comissaoDaPessoa, dividirPremio, mesesDosDescontos, premioDaRegra, premiosDaMeta } from '../comissoes/calcular.js';
import { regraLida } from '../comissoes/regras.js';
import { medirMetas } from '../metas/medir.js';
import { linhasDoExtrato, pessoaFechada, pessoaParaGravar } from '../comissoes/fechamento.js';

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

  it('o título avulso (sem contrato) não vira linha', () => {
    const comAvulsa = [...titulos, { id: 't9', contratoId: null, rotulo: 'Avulsa', status: 'pago', recebimento: { valorCentavos: 6900, data: '2026-11-04' } }];
    const r = conta([regra('toda', { percentual: 10 })], { config: RECEBIMENTO, titulos: comAvulsa });
    expect(r.pessoas.flatMap((p) => p.vendas.map((v) => v.chave))).not.toContain('titulo:t9');
  });

  it('o título importado da Next Fit não vira linha: foi comissionado lá', () => {
    const comImportado = [...titulos, { id: 't8', contratoId: 'k1', rotulo: 'Next Fit, venc. 11/2026', origem: 'nextfit', status: 'pago', recebimento: { valorCentavos: 30000, data: '2026-11-05' } }];
    const r = conta([regra('toda', { percentual: 10 })], { config: RECEBIMENTO, titulos: comImportado });
    expect(r.pessoas.flatMap((p) => p.vendas.map((v) => v.chave))).not.toContain('titulo:t8');
  });

  it('a cobrança lançada à mão num contrato (uma reavaliação) não vira linha', () => {
    const comCobranca = [...titulos, { id: 't7', contratoId: 'k1', rotulo: 'Reavaliação', origem: 'cobranca', status: 'pago', recebimento: { valorCentavos: 6900, data: '2026-11-06' } }];
    const r = conta([regra('toda', { percentual: 10 })], { config: RECEBIMENTO, titulos: comCobranca });
    expect(r.pessoas.flatMap((p) => p.vendas.map((v) => v.chave))).not.toContain('titulo:t7');
  });

  it('o fixo das parcelas pagas fecha no fixo da regra: 3005 em 10 parcelas soma 3005, não 3010', () => {
    const dez = normalizeContracts([{ id: 'kd', leadId: 'ld', consultantId: 'ana', planId: 'start', value: 1000, status: 'ativo', createdAt: D(2026, 11, 1), startsAt: D(2026, 11, 1), endsAt: D(2027, 11, 1) }]);
    // Em ordem trocada, para a conta seguir a data do recebimento e o id.
    const pagas = Array.from({ length: 10 }, (_, i) => ({ id: `p${String(i).padStart(2, '0')}`, contratoId: 'kd', status: 'pago', recebimento: { valorCentavos: 10000, data: `2026-11-${String(10 - i).padStart(2, '0')}` } }));
    const r = calcularComissoes({ regras: [regra('fixo', { fixoCentavos: 3005 })], config: RECEBIMENTO, contratos: dez, titulos: pagas, mes: '2026-11', agora: AGORA });
    const ana = comissaoDaPessoa(r, 'ana');
    expect(ana.vendas).toHaveLength(10);
    expect(ana.porVenda).toBe(3005);
    // Cada parcela leva 300 ou 301, pelo acumulado arredondado.
    expect(ana.vendas.every((v) => v.valor === 300 || v.valor === 301)).toBe(true);
  });

  it('cada título pago no mês, até hoje, paga proporcional ao que entrou', () => {
    const r = conta([regra('start', { fixoCentavos: 4000, percentual: 5, contratos: ['start'] })], { config: RECEBIMENTO, titulos });
    const ana = comissaoDaPessoa(r, 'ana');
    // R$ 300 de R$ 1.200: um quarto do fixo (R$ 10) e 5% do recebido (R$ 15).
    expect(ana.vendas.map((v) => [v.chave, v.parcela, v.base, v.valor])).toEqual([['titulo:t1', 'Entrada', 30000, 2500]]);
    expect(ana.porVenda).toBe(2500);
  });

  it('a multa e os juros não entram na comissão: a base é só a parcela (Financeiro C)', () => {
    const comAcrescimo = titulos.map((t) => (t.id === 't1' ? { ...t, recebimento: { ...t.recebimento, multaCentavos: 600, jurosCentavos: 90 } } : t));
    const r = conta([regra('start', { fixoCentavos: 4000, percentual: 5, contratos: ['start'] })], { config: RECEBIMENTO, titulos: comAcrescimo });
    expect(comissaoDaPessoa(r, 'ana').vendas.map((v) => [v.chave, v.base, v.valor])).toEqual([['titulo:t1', 30000, 2500]]);
  });

  it('a taxa da maquininha não tira nada da base da comissão (Financeiro C, PR 3)', () => {
    const comTaxa = titulos.map((t) => (t.id === 't1' ? { ...t, recebimento: { ...t.recebimento, taxaCentavos: 960 } } : t));
    const r = conta([regra('start', { fixoCentavos: 4000, percentual: 5, contratos: ['start'] })], { config: RECEBIMENTO, titulos: comTaxa });
    expect(comissaoDaPessoa(r, 'ana').vendas.map((v) => [v.chave, v.base, v.valor])).toEqual([['titulo:t1', 30000, 2500]]);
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

describe('a meta individual: "Para quem vale" e a base do percentual', () => {
  const NIVEIS = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }];
  // Faturamento de novembro: Ana fez R$ 1.800 e Bruno, R$ 1.200. Partes na Meta:
  // R$ 1.000 cada; na Supermeta, só a Ana, com R$ 1.500.
  const medir = (divisao = [{ userId: 'ana', alvo: 100000 }, { userId: 'bruno', alvo: 100000 }]) => medirMetas({
    metas: [{ id: 'mf', tipo: 'faturamento', alvo: 200000, divisao, niveis: { super: { alvo: 260000, divisao: [{ userId: 'ana', alvo: 150000 }] } } }],
    mes: '2026-11', agora: AGORA, contratos: CONTRATOS, titulos: [], niveis: NIVEIS,
  });
  const medidas = medir();
  const meta = (id, x) => regraLida(id, { tipo: 'meta', nome: id, metaTipo: 'faturamento', percentual: 1, ...x });
  const porMeta = (r) => ['ana', 'bruno'].map((id) => comissaoDaPessoa(r, id).porMeta);

  it('as três bases, na Meta: tudo o que fez, só o que passou da parte e o valor da parte', () => {
    expect(porMeta(conta([meta('f', { percentualBase: 'feito' })], { medidas }))).toEqual([1800, 1200]);
    expect(porMeta(conta([meta('e', { percentualBase: 'excedente' })], { medidas }))).toEqual([800, 200]);
    expect(porMeta(conta([meta('a', { percentualBase: 'alvo' })], { medidas }))).toEqual([1000, 1000]);
  });

  it('na Supermeta, a base usa a parte da Supermeta, e quem não tem parte nela não recebe', () => {
    expect(porMeta(conta([meta('e', { percentualBase: 'excedente', metaNivelId: 'super' })], { medidas }))).toEqual([300, 0]);
    expect(porMeta(conta([meta('a', { percentualBase: 'alvo', metaNivelId: 'super' })], { medidas }))).toEqual([1500, 0]);
  });

  it('quem não bateu a própria parte não recebe nada, em nenhuma base', () => {
    const m = medir([{ userId: 'ana', alvo: 100000 }, { userId: 'bruno', alvo: 150000 }]);
    for (const base of ['feito', 'excedente', 'alvo']) {
      expect(comissaoDaPessoa(conta([meta(base, { percentualBase: base })], { medidas: m }), 'bruno').metas).toEqual([]);
    }
  });

  it('"só o mais alto" paga a regra do nível mais alto e "soma" paga as duas, cada uma com a própria base', () => {
    const regras = [meta('rmeta', { percentualBase: 'excedente' }), meta('rsuper', { percentualBase: 'alvo', metaNivelId: 'super' })];
    expect(comissaoDaPessoa(conta(regras, { medidas, config: { ...VENDA, niveisMeta: 'alto' } }), 'ana').metas.map((l) => [l.regraId, l.valor])).toEqual([['rsuper', 1500]]);
    expect(comissaoDaPessoa(conta(regras, { medidas, config: { ...VENDA, niveisMeta: 'soma' } }), 'ana').metas.map((l) => [l.regraId, l.valor])).toEqual([['rmeta', 800], ['rsuper', 1500]]);
  });

  it('a regra de antes, sem a base, paga sobre tudo o que a pessoa fez, e a linha guarda a base', () => {
    const antiga = { id: 'old', tipo: 'meta', nome: 'old', metaTipo: 'faturamento', metaPlanoId: null, metaNivelId: null, fixoCentavos: null, percentual: 2, pessoas: [] };
    const ana = comissaoDaPessoa(conta([antiga], { medidas }), 'ana');
    expect(ana.metas[0]).toMatchObject({ valor: 3600, percentual: 2, percentualBase: 'feito' });
    expect(meta('lida', {}).percentualBase).toBe('feito');
    // O valor fixo não tem base.
    expect(comissaoDaPessoa(conta([regraLida('fx', { tipo: 'meta', nome: 'fx', metaTipo: 'faturamento', fixoCentavos: 5000 })], { medidas }), 'ana').metas[0]).toMatchObject({ valor: 5000, percentual: null, percentualBase: null });
  });

  it('"Para quem vale": só recebe quem está na lista, e cada pessoa pode ter o próprio percentual', () => {
    const r = conta([meta('ana1', { pessoas: ['ana'] }), meta('bruno15', { percentual: 1.5, pessoas: ['bruno'] })], { medidas });
    expect(comissaoDaPessoa(r, 'ana').metas.map((l) => [l.regraId, l.valor])).toEqual([['ana1', 1800]]);
    expect(comissaoDaPessoa(r, 'bruno').metas.map((l) => [l.regraId, l.valor])).toEqual([['bruno15', 1800]]);
  });

  it('a regra de outra pessoa num nível mais alto não tira de ninguém a regra do próprio nível', () => {
    // A Ana bate a Supermeta, mas a regra da Supermeta é só do Bruno: ela fica com a da Meta.
    const r = conta([meta('todos', { fixoCentavos: 10000, percentual: null }), meta('super', { fixoCentavos: 50000, percentual: null, metaNivelId: 'super', pessoas: ['bruno'] })], { medidas, config: { ...VENDA, niveisMeta: 'alto' } });
    expect(comissaoDaPessoa(r, 'ana').metas.map((l) => l.regraId)).toEqual(['todos']);
  });
});

describe('o prêmio da equipe em percentual da meta', () => {
  const NIVEIS = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }, { id: 'hiper', nome: 'Hipermeta' }];
  // A academia fez R$ 3.000: Ana R$ 1.800 e Bruno R$ 1.200.
  const medir = (niveis, alvo = 200000) => medirMetas({
    metas: [{ id: 'mf', tipo: 'faturamento', alvo, divisao: [], niveis }], mes: '2026-11', agora: AGORA, contratos: CONTRATOS, titulos: [], niveis: NIVEIS,
  });
  // Meta R$ 2.000, Supermeta R$ 2.500 e Hipermeta R$ 2.900: a academia bate as três.
  const TODAS = medir({ super: { alvo: 250000, divisao: [] }, hiper: { alvo: 290000, divisao: [] } });
  const pct = (id, percentual, nivel, base = 'alvoBase') => regraLida(id, { tipo: 'equipe', nome: id, metaTipo: 'faturamento', metaNivelId: nivel, percentual, percentualBase: base, rateio: 'proporcional' });
  // O caso da STRONIX: 1%, 1,5% e 2% da Meta.
  const STRONIX = [pct('p1', 1, null), pct('p15', 1.5, 'super'), pct('p2', 2, 'hiper')];
  const premioDe = (r) => (comissaoDaPessoa(r, 'ana').premios[0]?.premio ?? 0);

  it('o caso da STRONIX: só o mais alto paga 2% da Meta, e a soma paga os três', () => {
    const alto = conta(STRONIX, { medidas: TODAS, config: { ...VENDA, niveisMeta: 'alto' } });
    expect(comissaoDaPessoa(alto, 'ana').premios.map((l) => [l.regraId, l.premio, l.valor])).toEqual([['p2', 4000, 2400]]);
    expect(comissaoDaPessoa(alto, 'bruno').porPremio).toBe(1600);
    const soma = conta(STRONIX, { medidas: TODAS, config: { ...VENDA, niveisMeta: 'soma' } });
    expect(comissaoDaPessoa(soma, 'ana').premios.map((l) => [l.regraId, l.premio])).toEqual([['p1', 2000], ['p15', 3000], ['p2', 4000]]);
    // A academia que só bate a Supermeta recebe 1,5% da Meta.
    const ateSuper = medir({ super: { alvo: 250000, divisao: [] }, hiper: { alvo: 350000, divisao: [] } });
    expect(premioDe(conta(STRONIX, { medidas: ateSuper }))).toBe(3000);
  });

  it('a base do próprio nível usa o alvo do nível da regra', () => {
    expect(premioDe(conta([pct('ps', 1.5, 'super', 'alvo')], { medidas: TODAS }))).toBe(3750);
    expect(premioDe(conta([pct('pm', 1, null, 'alvo')], { medidas: TODAS }))).toBe(2000);
    expect(premioDaRegra(pct('ph', 2, 'hiper', 'alvo'), TODAS[0])).toBe(5800);
  });

  it('arredonda para baixo no centavo', () => {
    // 1,5% de R$ 1.999,99 é R$ 29,99985.
    expect(premioDaRegra(pct('p', 1.5, null), medir({}, 199999)[0])).toBe(2999);
    // 0,07% de R$ 2.000,00 é R$ 1,40, sem erro de ponto flutuante.
    expect(premioDaRegra(pct('p', 0.07, null), medir({}, 200000)[0])).toBe(140);
  });

  it('não paga no mês sem a meta, nem no mês em que a meta não usa o nível da regra', () => {
    expect(conta(STRONIX, { medidas: [] }).pessoas).toEqual([]);
    const soMeta = medir({});
    expect(comissaoDaPessoa(conta([pct('ps', 1.5, 'super')], { medidas: soMeta }), 'ana').premios).toEqual([]);
    expect(premioDaRegra(pct('ps', 1.5, 'super', 'alvo'), soMeta[0])).toBe(0);
  });

  it('o percentual só vale em meta em dinheiro, como na regra por meta batida', () => {
    const alunos = medirMetas({
      metas: [{ id: 'ma', tipo: 'alunos', alvo: 1, divisao: [], niveis: {} }], mes: '2026-11', agora: AGORA, contratos: CONTRATOS, titulos: [], niveis: NIVEIS,
    });
    const r = { ...pct('pa', 1.5, null), metaTipo: 'alunos' };
    expect(premioDaRegra(r, alunos[0])).toBe(0);
    expect(baseDoPremio(r, alunos[0])).toBeNull();
    expect(conta([r], { medidas: alunos }).pessoas).toEqual([]);
  });

  it('a linha guarda a forma e o valor do mês, e o fechamento congela os dois', () => {
    const ana = comissaoDaPessoa(conta([pct('p15', 1.5, 'super')], { medidas: TODAS }), 'ana');
    expect(ana.premios[0]).toMatchObject({ premio: 3000, percentual: 1.5, percentualBase: 'alvoBase', baseNome: 'Meta', baseAlvo: 200000, nivelNome: 'Supermeta' });
    const gravada = pessoaParaGravar({ mes: '2026-11', pessoa: ana, nome: 'Ana Souza', authUid: 'u-ana' });
    expect(gravada.premios[0]).toMatchObject({ premio: 3000, percentual: 1.5, baseNome: 'Meta' });
    expect(linhasDoExtrato(pessoaFechada('ana', gravada), () => '')[0].detalhe).toBe('Prêmio da equipe · Faturamento · Supermeta · 1,5% da Meta');
  });

  it('o painel da meta mostra o prêmio do mês de cada nível', () => {
    const p = premiosDaMeta({ regras: STRONIX, config: VENDA, medida: TODAS[0] });
    expect(p.niveis.map((n) => [n.nome, n.premio, n.paga])).toEqual([['Meta', 2000, false], ['Supermeta', 3000, false], ['Hipermeta', 4000, true]]);
  });
});

describe('o prêmio da equipe', () => {
  const NIVEIS = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }];
  // Faturamento de novembro: Ana fez R$ 1.800 (k1 e k2) e Bruno, R$ 1.200 (k3). A academia, R$ 3.000.
  const medir = (meta) => medirMetas({ metas: [meta], mes: '2026-11', agora: AGORA, contratos: CONTRATOS, titulos: [], niveis: NIVEIS });
  const META = { id: 'mf', tipo: 'faturamento', alvo: 250000, divisao: [], niveis: { super: { alvo: 400000, divisao: [] } } };
  const premio = (id, x) => regraLida(id, { tipo: 'equipe', nome: id, metaTipo: 'faturamento', fixoCentavos: 100000, rateio: 'proporcional', ...x });
  const nomes = { ana: 'Ana Souza', bruno: 'Bruno Lima' };

  it('paga quando a academia bate, mesmo com a meta sem divisão, proporcional ao que cada um fez', () => {
    const r = conta([premio('p')], { medidas: medir(META), nomes });
    // R$ 1.000 em 1.800 / 3.000 e 1.200 / 3.000.
    expect(comissaoDaPessoa(r, 'ana').premios.map((l) => [l.valor, l.nivelNome, l.feito, l.feitoEquipe])).toEqual([[60000, 'Meta', 180000, 300000]]);
    expect(comissaoDaPessoa(r, 'bruno').porPremio).toBe(40000);
    expect(comissaoDaPessoa(r, 'ana')).toMatchObject({ porPremio: 60000, total: 60000 });
    expect(comissaoDaPessoa(r, 'ana').premios[0]).toMatchObject({ chave: 'premio:p:ana', metaNome: 'Faturamento', premio: 100000, rateio: 'proporcional' });
  });

  it('não paga sem bater, sem a meta no mês ou sem o nível na meta', () => {
    expect(conta([premio('p')], { medidas: medir({ ...META, alvo: 400000 }) }).pessoas).toEqual([]);
    expect(conta([premio('p', { metaTipo: 'receita' })], { medidas: medir(META) }).pessoas).toEqual([]);
    expect(conta([premio('p', { metaNivelId: 'hiper' })], { medidas: medir(META) }).pessoas).toEqual([]);
  });

  it('igual entre quem fez, e quem está fora de "Para quem vale" deixa a parte para os outros', () => {
    const igual = conta([premio('p', { rateio: 'igual' })], { medidas: medir(META), nomes });
    expect([comissaoDaPessoa(igual, 'ana').porPremio, comissaoDaPessoa(igual, 'bruno').porPremio]).toEqual([50000, 50000]);
    const soBruno = conta([premio('p', { pessoas: ['bruno'] })], { medidas: medir(META), nomes });
    expect(comissaoDaPessoa(soBruno, 'bruno').porPremio).toBe(100000);
    expect(comissaoDaPessoa(soBruno, 'ana').porPremio).toBe(0);
    // O que a Ana fez conta para a academia bater, mesmo fora da divisão.
    expect(comissaoDaPessoa(conta([premio('p', { pessoas: ['bruno'] })], { medidas: medir({ ...META, alvo: 300000 }) }), 'bruno').porPremio).toBe(100000);
  });

  it('o centavo que sobra vai para quem fez mais e, no empate, pelo nome; quem fez zero não recebe', () => {
    const feitos = [{ userId: 'c', feito: 100, nome: 'Carla' }, { userId: 'b', feito: 100, nome: 'Bruno' }, { userId: 'a', feito: 200, nome: 'Ana' }, { userId: 'z', feito: 0, nome: 'Zé' }];
    // R$ 10,01 proporcional: 500, 250, 250 e sobra 1 para a Ana.
    expect(dividirPremio(1001, feitos, 'proporcional').map((p) => [p.userId, p.valor])).toEqual([['a', 501], ['b', 250], ['c', 250]]);
    // R$ 0,11 igual: 3 cada, e sobram 2 para a Ana e o Bruno.
    expect(dividirPremio(11, feitos, 'igual').map((p) => [p.userId, p.valor])).toEqual([['a', 4], ['b', 4], ['c', 3]]);
    expect(dividirPremio(100, [{ userId: 'z', feito: 0 }], 'igual')).toEqual([]);
    // O prêmio sai inteiro, também com números grandes.
    const grandes = dividirPremio(99999999, [{ userId: 'a', feito: 987654321 }, { userId: 'b', feito: 123456789 }], 'proporcional');
    expect(grandes.reduce((s, p) => s + p.valor, 0)).toBe(99999999);
  });

  it('só o mais alto ou soma entre as regras de prêmio da mesma meta, e as do mesmo nível somam', () => {
    const medidas = medir({ ...META, alvo: 200000, niveis: { super: { alvo: 300000, divisao: [] } } });
    const regras = [premio('pm', { fixoCentavos: 10000 }), premio('ps', { fixoCentavos: 20000, metaNivelId: 'super' }), premio('ps2', { fixoCentavos: 5000, metaNivelId: 'super' })];
    const alto = conta(regras, { medidas, config: { ...VENDA, niveisMeta: 'alto' }, nomes });
    expect(comissaoDaPessoa(alto, 'ana').premios.map((l) => l.regraId)).toEqual(['ps', 'ps2']);
    expect(alto.pessoas.reduce((s, p) => s + p.porPremio, 0)).toBe(25000);
    const soma = conta(regras, { medidas, config: { ...VENDA, niveisMeta: 'soma' }, nomes });
    expect(soma.pessoas.reduce((s, p) => s + p.porPremio, 0)).toBe(35000);
  });

  it('paga junto com a regra individual por meta batida', () => {
    const medidas = medir({ ...META, divisao: [{ userId: 'ana', alvo: 100000 }] });
    const r = conta([premio('p'), regraLida('m', { tipo: 'meta', nome: 'm', metaTipo: 'faturamento', fixoCentavos: 5000 })], { medidas, nomes });
    expect(comissaoDaPessoa(r, 'ana')).toMatchObject({ porMeta: 5000, porPremio: 60000, total: 65000 });
  });

  it('o painel da meta: os prêmios por nível e a divisão de agora', () => {
    const medida = medir({ ...META, alvo: 200000, niveis: { super: { alvo: 400000, divisao: [] } } })[0];
    const regras = [premio('pm', { fixoCentavos: 10000 }), premio('ps', { fixoCentavos: 30000, metaNivelId: 'super' })];
    const p = premiosDaMeta({ regras, config: VENDA, medida, nomes });
    expect(p.niveis.map((n) => [n.nome, n.premio, n.batido, n.paga, n.falta])).toEqual([['Meta', 10000, true, true, 0], ['Supermeta', 30000, false, false, 100000]]);
    expect(p.divisao).toMatchObject({ total: 10000, niveis: ['Meta'] });
    expect(p.divisao.pessoas.map((x) => [x.userId, x.valor])).toEqual([['ana', 6000], ['bruno', 4000]]);
    expect(premiosDaMeta({ regras: [], config: VENDA, medida, nomes })).toBeNull();
  });
});

describe('a base da meta individual no fechamento', () => {
  it('o fechamento congela o percentual e a base na linha, e o extrato diz a base', () => {
    const medidas = medirMetas({ metas: [{ id: 'mf', tipo: 'faturamento', alvo: 200000, divisao: [{ userId: 'ana', alvo: 100000 }] }], mes: '2026-11', agora: AGORA, contratos: CONTRATOS, titulos: [] });
    const individual = regraLida('mi', { tipo: 'meta', nome: 'Meta individual', metaTipo: 'faturamento', percentual: 1, percentualBase: 'excedente' });
    const ana = comissaoDaPessoa(conta([individual], { medidas }), 'ana');
    const gravada = pessoaParaGravar({ mes: '2026-11', pessoa: ana, nome: 'Ana Souza', authUid: 'u-ana' });
    expect(gravada.metas[0]).toMatchObject({ valor: 800, percentual: 1, percentualBase: 'excedente' });
    const lida = pessoaFechada('ana', gravada);
    expect(linhasDoExtrato(lida, () => '')[0]).toMatchObject({ origem: 'Meta individual', regras: 'Meta individual · 1% do que passou da meta', valor: 800 });
  });
});

describe('o prêmio no fechamento', () => {
  it('congela as linhas e a soma do prêmio, e o fechamento antigo é lido com prêmio zero', () => {
    const medidas = medirMetas({ metas: [{ id: 'mf', tipo: 'faturamento', alvo: 100000, divisao: [] }], mes: '2026-11', agora: AGORA, contratos: CONTRATOS, titulos: [] });
    const r = conta([regraLida('pe', { tipo: 'equipe', nome: 'Prêmio', metaTipo: 'faturamento', fixoCentavos: 30000, rateio: 'igual' })], { medidas });
    const gravado = pessoaParaGravar({ mes: '2026-11', pessoa: comissaoDaPessoa(r, 'ana'), nome: 'Ana Souza', authUid: 'uid-ana' });
    expect(gravado).toMatchObject({ porPremio: 15000, total: 15000 });
    expect(gravado.premios).toEqual([expect.objectContaining({ chave: 'premio:pe:ana', valor: 15000, nivelNome: 'Meta' })]);
    expect(pessoaFechada('ana', gravado)).toMatchObject({ porPremio: 15000, premios: [expect.objectContaining({ valor: 15000 })] });
    const { premios, porPremio, ...antigo } = gravado;
    expect([premios.length, porPremio]).toEqual([1, 15000]);
    expect(pessoaFechada('ana', antigo)).toMatchObject({ premios: [], porPremio: 0 });
  });
});

describe('o total', () => {
  it('soma por venda e por meta, e ordena da maior comissão para a menor', () => {
    const medidas = [{ id: 'm1', tipo: 'faturamento', pessoas: [{ userId: 'bruno', alvo: 1, feito: 1 }] }];
    const r = conta([regra('toda', { fixoCentavos: 1000 }), regraLida('meta', { tipo: 'meta', nome: 'meta', metaTipo: 'faturamento', fixoCentavos: 50000 })], { medidas });
    expect(r.pessoas.map((p) => [p.userId, p.porVenda, p.porMeta, p.total])).toEqual([['bruno', 1000, 50000, 51000], ['ana', 2000, 0, 2000]]);
    expect(comissaoDaPessoa(r, 'carla')).toEqual({ userId: 'carla', vendas: [], metas: [], premios: [], descontos: [], porVenda: 0, porMeta: 0, porPremio: 0, descontoTotal: 0, total: 0 });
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

  it('os meses fechados que a conta precisa ler', () => {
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

describe('o desconto do recebimento desfeito depois do fechamento (no recebimento)', () => {
  // A parcela t9 do k1 foi recebida em 15/10, outubro fechou com a linha dela
  // congelada em R$ 12 para a Ana; em 10/11 o recebimento foi desfeito e a
  // parcela recebida de novo em 12/11.
  const estorno = { motivo: 'Pix devolvido', porId: 'g1', porNome: 'Gestor', em: D(2026, 11, 10).toISOString(), recebimento: { valorCentavos: 24000, data: '2026-10-15' } };
  const t9 = { id: 't9', leadId: 'l1', contratoId: 'k1', rotulo: 'Parcela 2', valorCentavos: 24000, status: 'pago', recebimento: { valorCentavos: 24000, data: '2026-11-12' }, estornos: [estorno], estornadoMeses: ['2026-11'] };
  const outubro = (status = 'fechado') => [{ mes: '2026-10', userId: 'ana', status, vendas: [{ chave: 'titulo:t9', valor: 1200 }] }];
  const nov = (x = {}) => calcularComissoes({ regras: [regra('toda', { percentual: 5 })], config: RECEBIMENTO, contratos: CONTRATOS, titulos: [t9], estornados: [t9], anteriores: outubro(), mes: '2026-11', agora: AGORA, ...x });

  it('desconta no mês do Desfazer o valor congelado, e o novo recebimento paga de novo só uma vez', () => {
    const ana = comissaoDaPessoa(nov(), 'ana');
    expect(ana.vendas.map((v) => [v.chave, v.valor])).toEqual([['titulo:t9', 1200]]);
    expect(ana.descontos).toEqual([{
      chave: 'estorno:t9:2026-10', tipo: 'estorno', userId: 'ana', contratoId: 'k1', tituloId: 't9', leadId: 'l1', cliente: 'Lucas', plano: 'Clube+ Start',
      parcela: 'Parcela 2', mesDaVenda: '2026-10', quando: D(2026, 11, 10).toISOString(), valor: 1200,
    }]);
    // Outubro pagou 12, novembro paga 12 e desconta 12: no fim, um pagamento só.
    expect(ana).toMatchObject({ porVenda: 1200, descontoTotal: 1200, total: 0 });
  });

  it('sem o mês fechado, reaberto, sem a linha congelada ou com o recebimento do próprio mês, não há desconto', () => {
    expect(comissaoDaPessoa(nov({ anteriores: [] }), 'ana').descontos).toEqual([]);
    expect(comissaoDaPessoa(nov({ anteriores: outubro('reaberto') }), 'ana').descontos).toEqual([]);
    expect(comissaoDaPessoa(nov({ anteriores: [{ mes: '2026-10', userId: 'ana', status: 'fechado', vendas: [] }] }), 'ana').descontos).toEqual([]);
    const doMes = { ...t9, estornos: [{ ...estorno, recebimento: { valorCentavos: 24000, data: '2026-11-02' } }] };
    expect(comissaoDaPessoa(nov({ estornados: [doMes] }), 'ana').descontos).toEqual([]);
  });

  it('o Desfazer de outro mês, ou depois de agora, não desconta aqui; na venda também não', () => {
    expect(calcularComissoes({ regras: [regra('toda', { percentual: 5 })], config: RECEBIMENTO, contratos: CONTRATOS, estornados: [t9], anteriores: outubro(), mes: '2026-12', agora: D(2026, 12, 20) }).pessoas).toEqual([]);
    const futuro = { ...t9, estornos: [{ ...estorno, em: D(2026, 11, 25).toISOString() }] };
    expect(comissaoDaPessoa(nov({ estornados: [futuro] }), 'ana').descontos).toEqual([]);
    expect(comissaoDaPessoa(nov({ config: VENDA }), 'ana').descontos).toEqual([]);
  });

  it('dois Desfazer da mesma parcela no mês descontam uma vez só', () => {
    const duas = { ...t9, estornos: [estorno, { ...estorno, em: D(2026, 11, 11).toISOString() }] };
    expect(comissaoDaPessoa(nov({ estornados: [duas] }), 'ana').descontoTotal).toBe(1200);
  });

  // Bug do code review de 26/12/2026: corrigir a forma de um recebimento já
  // comissionado (Desfazer e receber de novo com a mesma data) tirava a comissão
  // de quem vendeu, e o mês fechado nunca a pagava de volta.
  it('o recebimento corrigido, com data no mesmo mês fechado, não desconta', () => {
    const corrigida = { ...t9, recebimento: { valorCentavos: 24000, data: '2026-10-15' } };
    expect(comissaoDaPessoa(nov({ titulos: [], estornados: [corrigida] }), 'ana').descontos).toEqual([]);
  });

  it('o Desfazer de antes do fechamento não desconta, e o de depois desconta', () => {
    const aberta = { ...t9, status: 'aberto', recebimento: null };
    const fechadoEm = (d) => outubro().map((p) => ({ ...p, fechadoEm: d }));
    const conta10 = (d, t = aberta) => comissaoDaPessoa(nov({ titulos: [], estornados: [t], anteriores: fechadoEm(d) }), 'ana').descontoTotal;
    expect(conta10(D(2026, 11, 11))).toBe(0);
    expect(conta10(D(2026, 11, 5))).toBe(1200);
    // Um antes e outro depois: vale o de depois.
    const duas = { ...aberta, estornos: [estorno, { ...estorno, em: D(2026, 11, 15).toISOString() }] };
    expect(conta10(D(2026, 11, 12), duas)).toBe(1200);
  });

  it('os meses fechados que a conta precisa ler vêm dos recebimentos desfeitos', () => {
    expect(mesesDosDescontos({ config: RECEBIMENTO, contratos: CONTRATOS, estornados: [t9], mes: '2026-11', agora: AGORA })).toEqual(['2026-10']);
    expect(mesesDosDescontos({ config: RECEBIMENTO, contratos: CONTRATOS, mes: '2026-11', agora: AGORA })).toEqual([]);
    expect(mesesDosDescontos({ config: VENDA, contratos: CONTRATOS, estornados: [t9], mes: '2026-11', agora: AGORA })).toEqual([]);
  });

  it('o extrato diz que o recebimento foi desfeito', () => {
    const ana = comissaoDaPessoa(nov(), 'ana');
    const linha = linhasDoExtrato(ana, (t) => t).find((l) => l.id === 'estorno:t9:2026-10');
    expect(linha).toMatchObject({ origem: 'Lucas', detalhe: 'Recebimento desfeito, recebido em outubro de 2026', regras: 'Desconto', valor: -1200 });
  });
});

// Bug do code review de 26/12/2026: reabrir outubro depois de novembro já ter
// fechado com o desconto tirava a venda de outubro e deixava o desconto em
// novembro. A pessoa perdia a mesma comissão duas vezes.
describe('o mês reaberto cuja venda já foi descontada num mês seguinte', () => {
  const cancelada = normalizeContracts([
    { id: 'kc', leadId: 'lc', leadName: 'Rafael', consultantId: 'ana', planId: 'start', planName: 'Clube+ Start', value: 1200, status: 'cancelado', cancelledAt: D(2026, 11, 10), createdAt: D(2026, 10, 15), startsAt: D(2026, 10, 15), endsAt: D(2027, 10, 15) },
  ]);
  const desconto = { chave: 'desconto:kc', userId: 'ana', contratoId: 'kc', leadId: 'lc', cliente: 'Rafael', plano: 'Clube+ Start', mesDaVenda: '2026-10', quando: D(2026, 11, 10).toISOString(), valor: 6000 };
  const novembro = (status = 'fechado', descontos = [desconto]) => [{ mes: '2026-11', userId: 'ana', status, vendas: [], descontos }];
  const out = (x = {}) => comissaoDaPessoa(calcularComissoes({ regras: [regra('toda', { percentual: 5 })], config: VENDA, contratos: cancelada, posteriores: novembro(), mes: '2026-10', agora: D(2026, 12, 20), ...x }), 'ana');

  it('mantém a venda no mês dela, com o valor que foi descontado', () => {
    expect(out().vendas).toMatchObject([{ chave: 'contrato:kc', cliente: 'Rafael', valor: 6000, regras: [{ nome: 'Já descontada em novembro de 2026' }] }]);
    expect(out().total).toBe(6000);
  });

  it('com o mês seguinte também reaberto, ou o desconto de outro mês, a venda cancelada sai', () => {
    expect(out({ posteriores: novembro('reaberto') }).vendas).toEqual([]);
    expect(out({ posteriores: novembro('fechado', [{ ...desconto, mesDaVenda: '2026-09' }]) }).vendas).toEqual([]);
  });

  it('no recebimento vale o mesmo, e a parcela que ainda conta não entra duas vezes', () => {
    const estorno = { ...desconto, chave: 'estorno:t9:2026-10', tipo: 'estorno', contratoId: 'k1', tituloId: 't9', valor: 1200 };
    const posteriores = novembro('fechado', [estorno]);
    const base = { config: RECEBIMENTO, contratos: CONTRATOS, posteriores };
    expect(out(base).vendas.map((v) => [v.chave, v.valor])).toEqual([['titulo:t9', 1200]]);
    const paga = { id: 't9', contratoId: 'k1', status: 'pago', recebimento: { valorCentavos: 24000, data: '2026-10-15' } };
    expect(out({ ...base, titulos: [paga] }).vendas).toHaveLength(1);
  });

  it('os meses a ler são os fechados entre ele e o mês atual', async () => {
    const { mesesFechadosDepois } = await import('../comissoes/calcular.js');
    expect(mesesFechadosDepois('2026-10', D(2027, 1, 5))).toEqual(['2026-11', '2026-12']);
    expect(mesesFechadosDepois('2026-11', D(2026, 12, 20))).toEqual([]);
  });
});

// Bug do code review de 26/12/2026: a escolha de agora valia para toda venda,
// então trocar pagava duas vezes ou deixava de pagar. As vendas do teste: k1 em
// 03/11 e k2 em 05/11 (Ana), k3 em 08/11 (Bruno). A troca é em 05/11.
describe('a troca de "Quando a venda conta" no meio do mês', () => {
  const REGRAS = [regra('toda', { percentual: 5 })];
  const paga = (id, contratoId, valorCentavos, data) => ({ id, leadId: 'x', contratoId, rotulo: id, valorCentavos, status: 'pago', recebimento: { valorCentavos, data } });
  const TITULOS = [paga('p1', 'k1', 12000, '2026-11-03'), paga('p2', 'k2', 6000, '2026-11-06'), paga('p3', 'k3', 12000, '2026-11-09')];
  const chaves = (r) => r.pessoas.flatMap((p) => p.vendas.map((v) => v.chave)).sort();
  const PARA_RECEBIMENTO = { ...RECEBIMENTO, quandoAntes: [{ quando: 'venda', ate: '2026-11-05' }] };
  const PARA_VENDA = { ...VENDA, quandoAntes: [{ quando: 'recebimento', ate: '2026-11-05' }] };

  it('da venda para o recebimento: a venda antiga paga inteira uma vez, e só as novas pagam por parcela', () => {
    const r = conta(REGRAS, { config: PARA_RECEBIMENTO, titulos: TITULOS });
    expect(chaves(r)).toEqual(['contrato:k1', 'titulo:p2', 'titulo:p3']);
    expect(comissaoDaPessoa(r, 'ana').porVenda).toBe(6000 + 300);
  });

  it('no mês seguinte, a parcela da venda antiga não paga de novo', () => {
    const r = conta(REGRAS, { config: PARA_RECEBIMENTO, mes: '2026-12', agora: D(2026, 12, 20), titulos: [paga('p4', 'k1', 12000, '2026-12-03'), paga('p5', 'k3', 12000, '2026-12-08')] });
    expect(chaves(r)).toEqual(['titulo:p5']);
  });

  it('do recebimento para a venda: as parcelas da venda antiga continuam pagando, sem perder nenhuma', () => {
    const r = conta(REGRAS, { config: PARA_VENDA, titulos: TITULOS });
    expect(chaves(r)).toEqual(['contrato:k2', 'contrato:k3', 'titulo:p1']);
    const dez = conta(REGRAS, { config: PARA_VENDA, mes: '2026-12', agora: D(2026, 12, 20), titulos: [paga('p4', 'k1', 12000, '2026-12-03'), paga('p5', 'k3', 12000, '2026-12-08')] });
    expect(chaves(dez)).toEqual(['titulo:p4']);
  });

  it('o mesmo mês desconta a venda cancelada de um modo e o recebimento desfeito do outro', () => {
    const contratos = CONTRATOS.map((c) => (c.id === 'k1' ? { ...c, ...normalizeContracts([{ id: 'k1', leadId: 'l1', leadName: 'Lucas', consultantId: 'ana', planId: 'start', value: 1200, status: 'cancelado', cancelledAt: D(2026, 12, 10), createdAt: D(2026, 11, 3), startsAt: D(2026, 11, 3), endsAt: D(2027, 11, 3) }])[0] } : c));
    const desfeita = { ...paga('p2', 'k2', 6000, '2026-11-06'), status: 'aberto', recebimento: null, estornos: [{ em: D(2026, 12, 12).toISOString(), motivo: 'x', recebimento: { valorCentavos: 6000, data: '2026-11-06' } }], estornadoMeses: ['2026-12'] };
    const x = { config: PARA_RECEBIMENTO, contratos, estornados: [desfeita], mes: '2026-12', agora: D(2026, 12, 20) };
    expect(mesesDosDescontos(x)).toEqual(['2026-11']);
    const anteriores = [{ mes: '2026-11', userId: 'ana', status: 'fechado', vendas: [{ chave: 'contrato:k1', valor: 6000 }, { chave: 'titulo:p2', valor: 300 }] }];
    const ana = comissaoDaPessoa(calcularComissoes({ regras: REGRAS, titulos: [], anteriores, ...x }), 'ana');
    expect(ana.descontos.map((d) => d.valor).sort((a, b) => a - b)).toEqual([300, 6000]);
    expect(ana.descontoTotal).toBe(6300);
  });
});
