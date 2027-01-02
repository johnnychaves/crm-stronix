// As contas puras do Contas a pagar (src/lib/contasPagar/contas.js).
import { describe, expect, it } from 'vitest';
import {
  camposDaConta, contaVazia, diasComContas, falaDoDia, filtrarContas, numerosDasContas, pagamentoDoValor, parcelasDaConta,
  pedemAtencao, problemaDaConta, problemaDoPagamento, proximasDoGrupo, rascunhoDaConta, resumoDaConta, semanasDoMes,
  situacaoDaConta, textoDaDiferenca,
} from '../contasPagar/contas.js';

const HOJE = '2026-12-26';
const conta = (id, vencimento, valorCentavos, o) => ({ id, descricao: id, categoriaId: 'outros', vencimento, valorCentavos, status: 'aberto', ...o });
const paga = (valorCentavos) => ({ status: 'pago', pagamento: { valorCentavos, data: HOJE } });
const cheio = (o) => ({ ...contaVazia({ vencimento: '2027-01-31' }), descricao: 'Esteira', categoriaId: 'equipamentos', valor: '1.000,00', ...o });
const nbsp = (s) => s.replace(/ /g, ' ');

const contas = [
  conta('luz', '2026-12-20', 10000),
  conta('agua', HOJE, 5000),
  conta('aluguel', '2027-01-01', 800000),
  conta('contador', '2027-01-02', 60000),
  conta('internet', '2026-12-20', 12000, paga(12500)),
  conta('erro', '2026-12-20', 99999, { status: 'cancelado' }),
];

describe('situação, filtros e números', () => {
  it('a atrasada sai do vencimento, e só da conta em aberto', () => {
    expect(contas.map((c) => situacaoDaConta(c, HOJE))).toEqual(['atrasada', 'hoje', 'avencer', 'avencer', 'paga', 'cancelada']);
  });
  it('sem filtro, some só a cancelada', () => {
    const ids = (f) => filtrarContas(contas, { hoje: HOJE, ...f }).map((c) => c.id);
    expect(ids({})).toEqual(['luz', 'agua', 'aluguel', 'contador', 'internet']);
    expect(ids({ sit: 'atrasadas' })).toEqual(['luz']);
    expect(ids({ sit: 'pagas' })).toEqual(['internet']);
    expect(ids({ sit: 'canceladas' })).toEqual(['erro']);
    expect(ids({ cat: 'pessoal' })).toEqual([]);
  });
  it('os 7 dias contam hoje, e o pago é o que saiu', () => {
    const abertas = contas.filter((c) => c.status === 'aberto');
    const n = numerosDasContas({ abertas, pagas: contas.filter((c) => c.status === 'pago'), hoje: HOJE });
    expect(n).toEqual({ proximas: { n: 2, centavos: 805000 }, atrasadas: { n: 1, centavos: 10000 }, pagas: { n: 1, centavos: 12500 } });
    expect(pedemAtencao(abertas, HOJE)).toBe(2);
  });
  it('sem a leitura é null, nunca zero', () => {
    expect(numerosDasContas({ abertas: null, pagas: null, hoje: HOJE })).toEqual({ proximas: null, atrasadas: null, pagas: null });
    expect(pedemAtencao(null, HOJE)).toBe(0);
  });
});

describe('o calendário', () => {
  it('as semanas vão de segunda a domingo', () => {
    const s = semanasDoMes('2026-12');
    expect(s[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(s.at(-1)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null, null]);
    expect(semanasDoMes('2027-02')).toHaveLength(4);
  });
  it('o dia soma o que falta e, com tudo pago, o que saiu', () => {
    const d = diasComContas(filtrarContas(contas, { hoje: HOJE }), HOJE);
    expect(d.get('2026-12-20')).toMatchObject({ situacao: 'atrasada', centavos: 10000, abertas: 1 });
    expect(nbsp(falaDoDia(d.get('2026-12-20'), HOJE))).toBe('2 contas, R$ 100,00 para pagar, atrasado');
    const so = diasComContas([contas[4]], HOJE).get('2026-12-20');
    expect(so).toMatchObject({ situacao: 'paga', centavos: 12500, abertas: 0 });
  });
});

describe('lançar', () => {
  it('diz o que falta na ordem da gaveta', () => {
    const campo = (o) => problemaDaConta(cheio(o))?.campo ?? null;
    expect(campo({ descricao: ' ' })).toBe('descricao');
    expect(campo({ categoriaId: '' })).toBe('categoria');
    expect(campo({ valor: '0' })).toBe('valor');
    expect(campo({ valor: '1.000.000,01' })).toBe('valor');
    expect(campo({ vencimento: '2026-02-30' })).toBe('vencimento');
    expect(campo({ repete: 'parcelas', vezes: '1' })).toBe('vezes');
    expect(campo({ repete: 'parcelas', vezes: '61' })).toBe('vezes');
    expect(campo({ repete: 'parcelas', vezes: '60' })).toBe(null);
  });
  it('divide sem perder centavo e respeita o fim do mês', () => {
    const p = parcelasDaConta(cheio({ repete: 'parcelas', vezes: '3' }));
    expect(p.map((x) => x.valorCentavos)).toEqual([33334, 33333, 33333]);
    expect(p.map((x) => x.vencimento)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(nbsp(resumoDaConta(cheio({ repete: 'parcelas', vezes: '3' })))).toBe('3 contas, a primeira de R$ 333,34 e as outras de R$ 333,33, de 31/01/2027 a 31/03/2027');
  });
  it('abrir para editar e gravar sem mexer não muda nada', () => {
    const campos = camposDaConta(cheio({ fornecedorNome: ' Loja  X ', competencia: '2026-12', pix: 'a@b.com' }));
    expect(campos).toMatchObject({ fornecedorNome: 'Loja X', competencia: '2026-12', codigoBarras: null, valorCentavos: 100000 });
    expect(camposDaConta(rascunhoDaConta({ ...campos, id: 'x' }))).toEqual(campos);
  });
  it('as próximas do grupo são as em aberto que vencem depois', () => {
    const g = [1, 2, 3, 4].map((n) => conta(`p${n}`, `2027-0${n}-10`, 100, { grupoId: 'g', ...(n === 3 ? paga(100) : {}) }));
    expect(proximasDoGrupo(g, g[0]).map((c) => c.id)).toEqual(['p2', 'p4']);
    expect(proximasDoGrupo(g, conta('solta', '2027-01-01', 1))).toEqual([]);
  });
});

describe('pagar', () => {
  it('a diferença vira juros ou desconto', () => {
    expect(pagamentoDoValor(10000, 10350)).toEqual({ valorCentavos: 10350, jurosCentavos: 350, descontoCentavos: 0 });
    expect(pagamentoDoValor(10000, 9500)).toEqual({ valorCentavos: 9500, jurosCentavos: 0, descontoCentavos: 500 });
    expect(textoDaDiferenca(10000, 10000)).toBe('');
    expect(nbsp(textoDaDiferenca(10000, 9500))).toContain('R$ 5,00 de desconto');
  });
  it('não paga sem forma, sem valor nem com dia futuro', () => {
    const p = (o) => problemaDoPagamento({ contas: [contas[0]], pagoCentavos: 10000, forma: 'Pix', data: HOJE, hoje: HOJE, ...o });
    expect(p()).toBe('');
    expect(p({ forma: '' })).toContain('como');
    expect(p({ pagoCentavos: 0 })).toContain('valor');
    expect(p({ data: '2026-12-27' })).toContain('depois de hoje');
    expect(p({ contas: [] })).toContain('pelo menos');
  });
});
