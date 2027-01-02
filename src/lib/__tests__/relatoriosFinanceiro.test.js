// Recebimentos, Inadimplência e A receber: as contas dos relatórios do Financeiro.
import { describe, it, expect } from 'vitest';
import { normalizeContracts } from '../operacional/base.js';
import { periodFromParams, previousPeriod } from '../period.js';
import { caixaDoDia } from '../financeiro/cobranca.js';
import { porDia } from '../relatorios/leads/porDia.js';
import { diasDosRecebimentos, leadIdsDosTitulos, recebimentosReport } from '../relatorios/financeiro/recebimentos.js';
import { inadimplenciaReport } from '../relatorios/financeiro/inadimplencia.js';
import { aReceberReport } from '../relatorios/financeiro/aReceber.js';

const NOW = new Date(2026, 11, 22, 18, 0);
const D = (y, mes, d, h = 12) => new Date(y, mes - 1, d, h);
const users = [{ id: 'ana', name: 'Ana Souza' }, { id: 'bia', name: 'Bia Lima' }];
const planos = [{ id: 'p1', name: 'Clube' }, { id: 'p2', name: 'Funcional' }];
const contrato = (id, over = {}) => ({
  id: `c-${id}`, leadId: id, leadName: `Pessoa ${id}`, consultantId: 'ana', planId: 'p1', planName: 'Clube', status: 'ativo',
  value: 1200, durationMonths: 12, startsAt: D(2026, 3, 1), endsAt: D(2027, 3, 1), createdAt: D(2026, 3, 1), ...over,
});
const CONTRATOS = [contrato('a'), contrato('b', { consultantId: 'bia', planId: 'p2', planName: 'Funcional' })];
const LEADS = [{ id: 'a', name: 'Alice', professorId: 'f1' }, { id: 'b', name: 'Bruno', professorId: 'f1' }, { id: 'c', name: 'Caio' }];
const ctxDe = (titulos, over = {}) => ({
  now: NOW, users, planos, professores: [{ id: 'f1', name: 'Rafa' }], graceDays: 15,
  contracts: normalizeContracts(CONTRATOS), leadsById: new Map(LEADS.map((l) => [l.id, l])),
  titulos, financeiro: null, ...over,
});
let n = 0;
const titulo = (leadId, vencimento, valorCentavos, over = {}) => ({
  id: `t${(n += 1)}`, leadId, contratoId: `c-${leadId}`, rotulo: 'Parcela 1 de 3', ordem: 1, status: 'aberto', vencimento, valorCentavos, ...over,
});
const pago = (leadId, data, valorCentavos, rec = {}, over = {}) => titulo(leadId, data, valorCentavos, {
  status: 'pago',
  recebimento: { data, valorCentavos, forma: 'Pix', porId: 'ana', porNome: 'Ana Souza', taxaCentavos: 0, ...rec },
  ...over,
});
const linhas = (rows) => rows.map((r) => [r.id, r.count]);

describe('Recebimentos', () => {
  const dezembro = periodFromParams({ monthKey: '2026-12' }, NOW);
  const opts = { period: dezembro, cmp: previousPeriod(dezembro, NOW) };
  const TITULOS = [
    pago('a', '2026-12-01', 20000, { forma: 'Cartão de crédito', vezesCartao: 3, taxaCentavos: 700, multaCentavos: 400, jurosCentavos: 33 }),
    pago('b', '2026-12-22', 30000, { porId: 'bia', porNome: 'Bia Lima' }),
    pago('c', '2026-12-22', 5050, { taxaCentavos: undefined }, { contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta', criadoPorId: 'bia', criadoPorNome: 'Bia Lima' }),
    pago('a', '2026-11-30', 90000),
    pago('a', '2027-01-01', 90000),
    titulo('a', '2026-12-10', 90000),
  ];

  it('soma o mesmo que o Caixa do dia, com multa e juros, e o líquido sem a taxa', () => {
    const r = recebimentosReport(ctxDe(TITULOS), opts);
    const caixa = caixaDoDia(TITULOS.filter((t) => t.recebimento?.data.startsWith('2026-12')));
    expect([r.total, r.recebido, r.liquido, r.semTaxa]).toEqual([3, 55483, 54783, 1]);
    expect([r.recebido, r.liquido, r.semTaxa]).toEqual([caixa.totalCentavos, caixa.liquidoCentavos, caixa.semTaxa]);
    expect(linhas(r.byForma)).toEqual([['Pix', 35050], ['Cartão de crédito', 20433]]);
    expect(linhas(r.byQuem)).toEqual([['bia', 30000], ['ana', 25483]]);
  });

  it('a lista vem do mais novo para o mais velho, e o recorte soma a linha clicada', () => {
    const r = recebimentosReport(ctxDe(TITULOS), { ...opts, recorte: 'consultor:bia' });
    // A avulsa não tem contrato: é de quem lançou, como na tela Financeiro.
    expect(r.rows.map((x) => [x.name, x.parcela, x.plan])).toEqual([['Bruno', 'Parcela 1 de 3', 'Funcional'], ['Caio', 'Camiseta', 'Cobrança avulsa']]);
    expect(r.rows.reduce((s, x) => s + x.recebido, 0)).toBe(r.byOwner.find((x) => x.id === 'bia').count);
    expect(r.cutLabel).toBe('Consultor: Bia Lima');
    expect(r.recebido).toBe(55483);
  });

  it('o gráfico distribui o recebido pelos dias', () => {
    const r = recebimentosReport(ctxDe(TITULOS), opts);
    const dias = porDia(r.rows, dezembro, (x) => x.dia, NOW, (x) => x.recebido);
    expect([dias[0].count, dias.at(-1).count]).toEqual([20433, 35050]);
    expect(dias.reduce((s, d) => s + d.count, 0)).toBe(r.recebido);
  });

  it('não compara com um período de antes de haver parcela no sistema', () => {
    expect(recebimentosReport(ctxDe(TITULOS), opts).delta).toMatchObject({ none: true });
    const janeiro = new Date(2027, 0, 31, 18);
    const p = periodFromParams({ monthKey: '2027-01' }, janeiro);
    const r = recebimentosReport(ctxDe(TITULOS, { now: janeiro }), { period: p, cmp: previousPeriod(p, janeiro) });
    expect(r.delta).toMatchObject({ up: true });
  });

  it('a leitura vai do começo do comparado ao fim do período, e pede só os leads das parcelas', () => {
    expect(diasDosRecebimentos(opts.period, opts.cmp)).toEqual({ de: '2026-11-01', ate: '2026-12-31' });
    expect(leadIdsDosTitulos([{ leadId: 'a' }, { leadId: 'a' }, {}, { leadId: 'b' }])).toEqual(['a', 'b']);
  });

  it('a planilha leva o valor com centavos, e a taxa que falta fica vazia', () => {
    const r = recebimentosReport(ctxDe(TITULOS), opts);
    const cartao = r.exportRows.find((x) => x.vezes === 3);
    expect(cartao).toMatchObject({ dia: '01/12/2026', recebido: '204,33', acrescimo: '4,33', taxa: '7,00', liquido: '197,33' });
    expect(r.exportRows.find((x) => x.nome === 'Caio').taxa).toBe('');
  });
});

describe('Inadimplência', () => {
  const TITULOS = [
    titulo('a', '2026-12-21', 10000), titulo('a', '2026-11-12', 20000),
    titulo('b', '2026-12-15', 30000), titulo('b', '2026-12-14', 5000),
    titulo('c', '2026-10-01', 7000, { contratoId: null, descricao: 'Taxa' }),
    titulo('a', '2026-12-22', 99900), pago('a', '2026-12-01', 99900),
  ];
  const celula = (r, id) => { const c = r.cells.find((x) => x.key === `situacao:${id}`); return [c.value.replace(/\s/g, ' '), c.note]; };

  it('a que vence hoje não está vencida, e cada parcela cai na faixa do atraso dela', () => {
    const r = inadimplenciaReport(ctxDe(TITULOS), {});
    expect([r.total, r.parcelas, r.vencido]).toEqual([3, 5, 72000]);
    expect(['ate-7', '8-a-30', '31-a-60', 'mais-60'].map((id) => celula(r, id))).toEqual([
      ['R$ 400', '2 clientes'], ['R$ 50', '1 cliente'], ['R$ 200', '1 cliente'], ['R$ 70', '1 cliente'],
    ]);
    // Uma linha por cliente, quem está há mais tempo primeiro.
    expect(r.rows.map((x) => [x.name, x.qtd, x.dias, x.vencido])).toEqual([['Caio', 1, 82, 7000], ['Alice', 2, 40, 30000], ['Bruno', 2, 8, 35000]]);
  });

  it('filtrar uma faixa mostra só as parcelas dela, e a lista soma o número clicado', () => {
    const r = inadimplenciaReport(ctxDe(TITULOS), { recorte: 'situacao:ate-7' });
    expect(r.rows.map((x) => [x.name, x.qtd, x.dias, x.vencido])).toEqual([['Bruno', 1, 7, 30000], ['Alice', 1, 1, 10000]]);
    expect([r.total, r.vencido]).toEqual([3, 72000]);
  });

  it('a multa e os juros são os da academia, no dia de hoje', () => {
    const financeiro = { multaPercent: 2, jurosMesPercent: 3, toleranciaDias: 5 };
    const r = inadimplenciaReport(ctxDe([titulo('a', '2026-12-12', 10000), titulo('b', '2026-12-20', 10000)], { financeiro }), {});
    expect(r.rows.map((x) => x.comAcrescimo)).toEqual([10300, 10000]);
    expect(r.comAcrescimo).toBe(20300);
  });

  it('o último contato é o mais novo da equipe, e o filtro da barra tira os outros', () => {
    const leadsById = new Map([['a', { id: 'a', name: 'Alice', lastInteractionAt: D(2026, 12, 20) }]]);
    const r = inadimplenciaReport(ctxDe(TITULOS, { leadsById }), { userIds: ['ana'] });
    expect(r.rows.map((x) => [x.name, x.semFalar])).toEqual([['Alice', 2]]);
    // O lead excluído não some: a linha usa o nome do contrato.
    expect(inadimplenciaReport(ctxDe(TITULOS, { leadsById }), { userIds: ['bia'] }).rows[0]).toMatchObject({ name: 'Pessoa b', semFalar: null });
  });
});

describe('A receber', () => {
  const TITULOS = [
    titulo('a', '2026-12-22', 10000), titulo('a', '2027-01-10', 20000), titulo('b', '2027-03-31', 30000),
    titulo('b', '2027-04-01', 5000), titulo('a', '2027-07-05', 5000), titulo('a', '2026-12-21', 99900), pago('a', '2027-01-10', 99900),
  ];

  it('conta de hoje em diante, com o mês atual, os três seguintes e o resto', () => {
    const r = aReceberReport(ctxDe(TITULOS), {});
    expect([r.total, r.aVencer, r.ultimoMes]).toEqual([5, 70000, 'julho de 2027']);
    expect(r.cells.map((c) => [c.name, c.value.replace(/\s/g, ' '), c.note])).toEqual([
      ['Até 31/12', 'R$ 100', '1 parcela'], ['Janeiro', 'R$ 200', '1 parcela'], ['Fevereiro', 'R$ 0', '0 parcelas'],
      ['Março', 'R$ 300', '1 parcela'], ['Depois', 'R$ 100', '2 parcelas'],
    ]);
    expect(r.byMes.map((m) => m.name)).toEqual(['Dezembro de 2026', 'Janeiro de 2027', 'Março de 2027', 'Abril de 2027', 'Julho de 2027']);
    expect(r.rows.map((x) => x.vencimento)).toEqual(['2026-12-22', '2027-01-10', '2027-03-31', '2027-04-01', '2027-07-05']);
  });

  it('com a Inadimplência, dá tudo o que está em aberto', () => {
    const aberto = TITULOS.filter((t) => t.status === 'aberto').reduce((s, t) => s + t.valorCentavos, 0);
    expect(aReceberReport(ctxDe(TITULOS), {}).aVencer + inadimplenciaReport(ctxDe(TITULOS), {}).vencido).toBe(aberto);
  });

  it('o mês e o "Depois" filtram a lista, com o nome por extenso', () => {
    const jan = aReceberReport(ctxDe(TITULOS), { recorte: 'mes:2027-01' });
    expect([jan.cutLabel, jan.rows.length]).toEqual(['Vence em: Janeiro de 2027', 1]);
    expect(aReceberReport(ctxDe(TITULOS), { recorte: 'situacao:depois' }).rows.map((x) => x.vencimento)).toEqual(['2027-04-01', '2027-07-05']);
  });
});
