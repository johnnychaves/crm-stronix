// O "Como fica" da gaveta de regra (spec 2026-11-29-premio-da-equipe, "Exemplo
// na gaveta"): o que falta para o exemplo, a frase da regra por venda e da regra
// por meta, e o que a regra sozinha pagaria no mês aberto.
import { describe, expect, it } from 'vitest';
import { normalizeContracts } from '../operacional/base.js';
import { regraLida } from '../comissoes/regras.js';
import { medirMetas } from '../metas/medir.js';
import { faltaParaExemplo, fraseDoExemplo, premioDoMes, regraNoMes } from '../comissoes/exemplo.js';

const D = (y, m, d, h = 10) => new Date(y, m - 1, d, h);
const AGORA = D(2026, 11, 20, 15);
const VENDA = { quando: 'venda', canceladaDepois: 'descontar', migrado: true };
const RECEBIMENTO = { ...VENDA, quando: 'recebimento' };
const PLANOS = [
  { id: 'velho', name: 'Plano antigo', value: 99, active: false },
  { id: 'sem', name: 'Sem comissão', value: 500, geraComissao: false },
  { id: 'start', name: 'Clube+ Start', value: 1308 },
  { id: 'flow', name: 'Clube+ Flow', value: 2988 },
];
const NIVEIS = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }];
const NOMES = { ana: 'Ana Souza', bruno: 'Bruno Lima' };
const r = (x) => regraLida('rascunho', { nome: 'x', ...x });
const frase = (regra, x = {}) => fraseDoExemplo(regra, { planos: PLANOS, config: VENDA, niveis: NIVEIS, nomes: NOMES, ...x });
const txt = (s) => s.replace(/\s/g, ' ');

const CONTRATOS = normalizeContracts([
  { id: 'k1', leadId: 'l1', consultantId: 'ana', planId: 'start', value: 1200, status: 'ativo', createdAt: D(2026, 11, 3), startsAt: D(2026, 11, 3), endsAt: D(2027, 11, 3) },
  { id: 'k2', leadId: 'l2', consultantId: 'bruno', planId: 'flow', value: 2988, status: 'ativo', createdAt: D(2026, 11, 5), startsAt: D(2026, 11, 5), endsAt: D(2027, 11, 5) },
  // Vendida em outubro e cancelada em novembro: o desconto não é desta regra.
  { id: 'k3', leadId: 'l3', consultantId: 'ana', planId: 'start', value: 1200, status: 'cancelado', cancelledAt: D(2026, 11, 10), createdAt: D(2026, 10, 3), startsAt: D(2026, 10, 3), endsAt: D(2027, 10, 3) },
]);
const noMes = (regra, x = {}) => regraNoMes({ regra, config: VENDA, contratos: CONTRATOS, titulos: [], medidas: [], mes: '2026-11', agora: AGORA, planos: PLANOS, nomes: NOMES, ...x });

describe('o que falta para o exemplo', () => {
  it('pede o valor, a meta e o valor do prêmio', () => {
    expect(faltaParaExemplo(r({ tipo: 'venda' }))).toBe('Informe o valor fixo ou o percentual para ver o exemplo.');
    expect(faltaParaExemplo(r({ tipo: 'venda', percentual: 5 }))).toBeNull();
    expect(faltaParaExemplo(r({ tipo: 'meta', fixoCentavos: 30000 }))).toBe('Escolha a meta para ver o exemplo.');
    expect(faltaParaExemplo(r({ tipo: 'meta', metaTipo: 'vendas_contrato', fixoCentavos: 30000 }))).toBe('Escolha a meta para ver o exemplo.');
    expect(faltaParaExemplo(r({ tipo: 'meta', metaTipo: 'faturamento' }))).toBe('Informe quanto a regra paga para ver o exemplo.');
    // O percentual só vale nas metas em dinheiro.
    expect(faltaParaExemplo(r({ tipo: 'meta', metaTipo: 'alunos', percentual: 2 }))).toBe('Informe quanto a regra paga para ver o exemplo.');
    expect(faltaParaExemplo(r({ tipo: 'meta', metaTipo: 'receita', percentual: 2 }))).toBeNull();
    expect(faltaParaExemplo(r({ tipo: 'equipe', metaTipo: 'faturamento' }))).toBe('Informe o valor do prêmio para ver o exemplo.');
    expect(faltaParaExemplo(r({ tipo: 'equipe', metaTipo: 'faturamento', fixoCentavos: 100000 }))).toBeNull();
  });
});

describe('a frase da regra por venda', () => {
  it('usa o primeiro contrato à venda que gera comissão e passa nos filtros, com a conta da regra', () => {
    expect(txt(frase(r({ tipo: 'venda', percentual: 5, fixoCentavos: 3000 })).texto)).toBe('Uma matrícula nova do Clube+ Start, de R$ 1.308,00, paga R$ 95,40 (5% + R$ 30,00).');
    expect(txt(frase(r({ tipo: 'venda', percentual: 2.5, contratos: ['flow'], tiposVenda: ['renovacao'] })).texto)).toBe('Uma renovação do Clube+ Flow, de R$ 2.988,00, paga R$ 74,70 (2,5%).');
    expect(txt(frase(r({ tipo: 'venda', fixoCentavos: 3000, tiposVenda: ['retorno'] })).texto)).toBe('Um retorno do Clube+ Start, de R$ 1.308,00, paga R$ 30,00.');
  });

  it('no recebimento, diz que paga conforme as parcelas', () => {
    expect(txt(frase(r({ tipo: 'venda', percentual: 5 }), { config: RECEBIMENTO }).texto)).toBe('Uma matrícula nova do Clube+ Start, de R$ 1.308,00, paga R$ 65,40 (5%), conforme as parcelas forem pagas.');
  });

  it('sem contrato à venda que passe nos filtros, diz isso', () => {
    // O plano fora da venda e o que não gera comissão não servem de exemplo.
    expect(frase(r({ tipo: 'venda', fixoCentavos: 3000, contratos: ['velho', 'sem'] })).texto).toBe('Nenhum contrato à venda passa nesses filtros.');
  });
});

describe('a frase da regra por meta', () => {
  it('no valor fixo, diz o nível e a meta', () => {
    expect(txt(frase(r({ tipo: 'meta', metaTipo: 'faturamento', metaNivelId: 'super', fixoCentavos: 30000 })).texto)).toBe('Quem bater a parte dele na Supermeta de faturamento recebe R$ 300,00.');
    expect(txt(frase(r({ tipo: 'meta', metaTipo: 'vendas_contrato', metaPlanoId: 'start', fixoCentavos: 5000 })).texto)).toBe('Quem bater a parte dele na Meta de vendas Clube+ Start recebe R$ 50,00.');
  });

  it('no percentual, dá o exemplo de quem fez mais na divisão do mês, sem artigo antes do nome', () => {
    const medidas = medirMetas({ metas: [{ id: 'm', tipo: 'faturamento', alvo: 300000, divisao: [{ userId: 'ana', alvo: 100000 }, { userId: 'bruno', alvo: 200000 }] }], mes: '2026-11', agora: AGORA, contratos: CONTRATOS });
    const f = frase(r({ tipo: 'meta', metaTipo: 'faturamento', percentual: 2 }), { medidas });
    expect(f.texto).toBe('Quem bater a parte dele na Meta de faturamento recebe 2% do que fez.');
    expect(txt(f.detalhe)).toBe('Bruno Lima, com R$ 2.988,00, receberia R$ 59,76.');
    // Sem a meta no mês, só a frase.
    expect(frase(r({ tipo: 'meta', metaTipo: 'faturamento', percentual: 2 }), { medidas: [] }).detalhe).toBeUndefined();
  });
});

describe('o que a regra sozinha pagaria no mês', () => {
  it('usa a conta do calcularComissoes, do maior para o menor, sem os descontos', () => {
    const m = noMes(r({ tipo: 'venda', percentual: 5 }));
    // Ana: 5% de R$ 1.200; Bruno: 5% de R$ 2.988.
    expect(m).toEqual({ pessoas: [{ userId: 'bruno', valor: 14940 }, { userId: 'ana', valor: 6000 }], total: 20940 });
  });

  it('quem não recebe nada não aparece', () => {
    expect(noMes(r({ tipo: 'venda', fixoCentavos: 3000, contratos: ['flow'] }))).toEqual({ pessoas: [{ userId: 'bruno', valor: 3000 }], total: 3000 });
    expect(noMes(r({ tipo: 'venda', fixoCentavos: 3000, tiposVenda: ['upgrade'] }))).toEqual({ pessoas: [], total: 0 });
  });

  it('o prêmio da equipe só paga com o nível batido no mês', () => {
    const medidas = (alvo) => medirMetas({ metas: [{ id: 'm', tipo: 'faturamento', alvo, divisao: [] }], mes: '2026-11', agora: AGORA, contratos: CONTRATOS });
    const premio = r({ tipo: 'equipe', metaTipo: 'faturamento', fixoCentavos: 100000, rateio: 'igual' });
    expect(noMes(premio, { medidas: medidas(400000) })).toEqual({ pessoas: [{ userId: 'ana', valor: 50000 }, { userId: 'bruno', valor: 50000 }], total: 100000 });
    expect(noMes(premio, { medidas: medidas(500000) })).toEqual({ pessoas: [], total: 0 });
  });
});
describe('a meta individual no exemplo', () => {
  const medir = (divisao) => medirMetas({ metas: [{ id: 'm', tipo: 'faturamento', alvo: 300000, divisao }], mes: '2026-11', agora: AGORA, contratos: CONTRATOS });
  // Ana fez R$ 1.200 e Bruno, R$ 2.988.
  const medidas = medir([{ userId: 'ana', alvo: 100000 }, { userId: 'bruno', alvo: 200000 }]);
  const individual = (x) => r({ tipo: 'meta', metaTipo: 'faturamento', percentual: 1, ...x });

  it('a frase diz a base, e o exemplo usa a parte da pessoa', () => {
    const e = frase(individual({ percentualBase: 'excedente' }), { medidas });
    expect(e.texto).toBe('Quem bater a parte dele na Meta de faturamento recebe 1% do que passou da meta.');
    expect(txt(e.detalhe)).toBe('Bruno Lima, com R$ 2.988,00 e parte de R$ 2.000,00, receberia R$ 9,88.');
    const a = frase(individual({ percentualBase: 'alvo' }), { medidas });
    expect(a.texto).toBe('Quem bater a parte dele na Meta de faturamento recebe 1% do valor da meta.');
    expect(txt(a.detalhe)).toBe('Bruno Lima, com parte de R$ 2.000,00, receberia R$ 20,00.');
  });

  it('o exemplo e a simulação do mês consideram só as pessoas da lista', () => {
    const daAna = individual({ percentual: 2, pessoas: ['ana'] });
    expect(txt(frase(daAna, { medidas }).detalhe)).toBe('Ana Souza, com R$ 1.200,00, receberia R$ 24,00.');
    expect(noMes(daAna, { medidas })).toEqual({ pessoas: [{ userId: 'ana', valor: 2400 }], total: 2400 });
  });

  it('"só o que passou da meta" diz quando a pessoa ainda não passou', () => {
    const m = medir([{ userId: 'ana', alvo: 150000 }]);
    expect(txt(frase(individual({ percentualBase: 'excedente', pessoas: ['ana'] }), { medidas: m }).detalhe)).toBe('Ana Souza, com R$ 1.200,00 e parte de R$ 1.500,00, ainda não passou da meta.');
  });
});

describe('o prêmio em percentual da meta no exemplo', () => {
  const medidas = medirMetas({ metas: [{ id: 'm', tipo: 'faturamento', alvo: 4500000, divisao: [], niveis: { super: { alvo: 5200000, divisao: [] } } }], mes: '2026-11', agora: AGORA, contratos: CONTRATOS, niveis: NIVEIS });
  const premio = (x) => r({ tipo: 'equipe', metaTipo: 'faturamento', metaNivelId: 'super', percentual: 1.5, ...x });
  const doMes = (regra, x = {}) => premioDoMes(regra, { medidas, niveis: NIVEIS, mesTexto: 'novembro de 2026', ...x });

  it('calcula o prêmio do mês aberto pela base', () => {
    expect(faltaParaExemplo(premio({}))).toBeNull();
    const m = doMes(premio({}));
    expect(m.premio).toBe(67500);
    expect(txt(m.texto)).toBe('1,5% da Meta de novembro de 2026 (R$ 45.000,00): prêmio de R$ 675,00.');
    expect(txt(doMes(premio({ percentualBase: 'alvo' })).texto)).toBe('1,5% da Supermeta de novembro de 2026 (R$ 52.000,00): prêmio de R$ 780,00.');
  });

  it('sem a meta no mês, ou sem o nível, diz quando o prêmio sai', () => {
    expect(doMes(premio({}), { medidas: [] })).toEqual({ premio: null, texto: 'O prêmio sai quando a meta de novembro de 2026 for montada.' });
    const semSuper = medirMetas({ metas: [{ id: 'm', tipo: 'faturamento', alvo: 4500000, divisao: [] }], mes: '2026-11', agora: AGORA, contratos: CONTRATOS, niveis: NIVEIS });
    expect(doMes(premio({ percentualBase: 'alvo' }), { medidas: semSuper })).toEqual({ premio: null, texto: 'A meta de novembro de 2026 não usa a Supermeta: o prêmio sai quando ela tiver esse nível.' });
    expect(doMes(premio({}), { medidas: null }).premio).toBeNull();
  });
});
