// src/lib/__tests__/titulos.test.js
// A conta do Financeiro do cliente (spec 2026-11-29-financeiro-do-cliente,
// seções 1 e 2): a divisão em centavos, o vencimento no fim do mês, a entrada,
// os rótulos, a soma conferida, os títulos da venda, a situação no dia de
// Brasília e os totais.
import { describe, it, expect } from 'vitest';
import {
  FORMAS, STATUS_TITULO, hojeEmBrasilia, somarMeses, gerarParcelas, comEntrada, rotulosDasParcelas,
  conferirSoma, problemaDasParcelas, titulosDaVenda, situacaoDoTitulo, totaisDoCliente, diasDeAtraso,
} from '../financeiro/titulos.js';

describe('parcelas da venda', () => {
  it('divide em centavos, com o resto na primeira, e vence todo mês no mesmo dia', () => {
    const p = gerarParcelas({ totalCentavos: 298800, vezes: 11, primeiroVencimento: '2026-09-05' });
    expect(p).toHaveLength(11);
    expect(p.reduce((s, x) => s + x.valorCentavos, 0)).toBe(298800);
    expect(p[0].valorCentavos).toBe(27170);
    expect(p.slice(1).every((x) => x.valorCentavos === 27163)).toBe(true);
    expect(p.map((x) => x.vencimento).slice(0, 3)).toEqual(['2026-09-05', '2026-10-05', '2026-11-05']);
    expect(p.map((x) => x.ordem)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('num mês curto vence no último dia, e o dia original volta depois', () => {
    expect(somarMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(somarMeses('2026-01-31', 2)).toBe('2026-03-31');
    expect(somarMeses('2028-01-30', 1)).toBe('2028-02-29');
    expect(somarMeses('2026-12-15', 1)).toBe('2027-01-15');
    expect(gerarParcelas({ totalCentavos: 300, vezes: 3, primeiroVencimento: '2026-01-31' }).map((x) => x.vencimento))
      .toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it('a entrada fica na primeira, e as outras dividem o resto', () => {
    const p = gerarParcelas({ totalCentavos: 298800, vezes: 11, primeiroVencimento: '2026-09-05' });
    const e = comEntrada(p, 298800, 24900);
    expect(e[0].valorCentavos).toBe(24900);
    expect(e.slice(1).every((x) => x.valorCentavos === 27390)).toBe(true);
    expect(e.map((x) => x.vencimento)).toEqual(p.map((x) => x.vencimento));
    const resto = comEntrada(gerarParcelas({ totalCentavos: 1000, vezes: 4, primeiroVencimento: '2026-09-05' }), 1000, 100);
    expect(resto.map((x) => x.valorCentavos)).toEqual([100, 300, 300, 300]);
    const quebrado = comEntrada(gerarParcelas({ totalCentavos: 1001, vezes: 4, primeiroVencimento: '2026-09-05' }), 1001, 100);
    expect(quebrado.map((x) => x.valorCentavos)).toEqual([100, 301, 300, 300]);
  });

  it('os rótulos, com e sem entrada', () => {
    expect(rotulosDasParcelas(3, false)).toEqual(['1 de 3', '2 de 3', '3 de 3']);
    expect(rotulosDasParcelas(3, true)).toEqual(['Entrada', '1 de 2', '2 de 2']);
    expect(rotulosDasParcelas(1, false)).toEqual(['Parcela única']);
  });

  it('confere a soma e diz o primeiro problema', () => {
    const p = gerarParcelas({ totalCentavos: 1000, vezes: 2, primeiroVencimento: '2026-09-05' });
    expect(conferirSoma(p, 1000)).toEqual({ soma: 1000, diferenca: 0, bate: true });
    expect(conferirSoma([{ valorCentavos: 400 }, { valorCentavos: 500 }], 1000)).toEqual({ soma: 900, diferenca: -100, bate: false });
    expect(problemaDasParcelas(p, 1000)).toBeNull();
    expect(problemaDasParcelas([{ valorCentavos: 0, vencimento: '2026-09-05' }, { valorCentavos: 1000, vencimento: '2026-10-05' }], 1000)).toBe('Toda parcela precisa de um valor.');
    expect(problemaDasParcelas([{ valorCentavos: 500, vencimento: '' }, { valorCentavos: 500, vencimento: '2026-10-05' }], 1000)).toBe('Toda parcela precisa de uma data de vencimento.');
    expect(problemaDasParcelas([{ valorCentavos: 400, vencimento: '2026-09-05' }, { valorCentavos: 500, vencimento: '2026-10-05' }], 1000)).toBe('A soma das parcelas não bate com o valor do contrato.');
  });

  it('os títulos da venda: um só sem parcelar, e as parcelas com rótulo', () => {
    expect(titulosDaVenda({ parcelar: false, totalCentavos: 130788, inicio: '2026-12-01' })).toEqual([
      { ordem: 0, rotulo: 'Parcela única', valorCentavos: 130788, vencimento: '2026-12-01' },
    ]);
    const p = comEntrada(gerarParcelas({ totalCentavos: 1000, vezes: 3, primeiroVencimento: '2026-09-05' }), 1000, 200);
    expect(titulosDaVenda({ parcelar: true, parcelas: p, entrada: true, totalCentavos: 1000, inicio: '2026-09-05' })).toEqual([
      { ordem: 0, rotulo: 'Entrada', valorCentavos: 200, vencimento: '2026-09-05' },
      { ordem: 1, rotulo: '1 de 2', valorCentavos: 400, vencimento: '2026-10-05' },
      { ordem: 2, rotulo: '2 de 2', valorCentavos: 400, vencimento: '2026-11-05' },
    ]);
  });
});

describe('situação e totais', () => {
  const hoje = '2026-11-29';

  it('o vencido é o aberto com vencimento antes de hoje', () => {
    expect(situacaoDoTitulo({ status: STATUS_TITULO.ABERTO, vencimento: '2026-11-28' }, hoje)).toBe('vencido');
    expect(situacaoDoTitulo({ status: STATUS_TITULO.ABERTO, vencimento: '2026-11-29' }, hoje)).toBe('aberto');
    expect(situacaoDoTitulo({ status: STATUS_TITULO.PAGO, vencimento: '2026-01-01' }, hoje)).toBe('pago');
    expect(situacaoDoTitulo({ status: STATUS_TITULO.CANCELADO, vencimento: '2026-01-01' }, hoje)).toBe('cancelado');
  });

  it('os dias de atraso contam o calendário, e são zero no que não venceu', () => {
    expect(diasDeAtraso({ status: 'aberto', vencimento: '2026-11-10' }, hoje)).toBe(19);
    expect(diasDeAtraso({ status: 'aberto', vencimento: '2026-11-29' }, hoje)).toBe(0);
    expect(diasDeAtraso({ status: 'pago', vencimento: '2026-11-10' }, hoje)).toBe(0);
  });

  it('o dia de hoje é o de Brasília', () => {
    // 01h UTC do dia 30 ainda é 22h do dia 29 em Brasília.
    expect(hojeEmBrasilia(new Date(Date.UTC(2026, 10, 30, 1, 0)))).toBe('2026-11-29');
    expect(hojeEmBrasilia(new Date(Date.UTC(2026, 10, 30, 4, 0)))).toBe('2026-11-30');
  });

  it('os totais contam o vencido dentro do em aberto, e o cancelado fica fora', () => {
    const t = totaisDoCliente([
      { status: 'pago', valorCentavos: 24900, vencimento: '2026-09-05', recebimento: { valorCentavos: 24900 } },
      { status: 'aberto', valorCentavos: 27390, vencimento: '2026-11-10' },
      { status: 'aberto', valorCentavos: 27390, vencimento: '2026-10-10' },
      { status: 'aberto', valorCentavos: 27390, vencimento: '2026-12-10' },
      { status: 'cancelado', valorCentavos: 5000, vencimento: '2026-09-05' },
    ], hoje);
    expect(t).toEqual({
      aberto: { centavos: 82170, qtd: 3 },
      vencido: { centavos: 54780, qtd: 2, desde: '2026-10-10' },
      pago: { centavos: 24900, qtd: 1 },
    });
  });

  it('as formas de pagamento são as da spec', () => {
    expect(FORMAS).toEqual(['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Transferência']);
  });
});
