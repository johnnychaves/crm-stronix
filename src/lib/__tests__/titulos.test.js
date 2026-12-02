// src/lib/__tests__/titulos.test.js
// A conta do Financeiro do cliente (spec 2026-11-29-financeiro-do-cliente,
// seções 1 e 2): a divisão em centavos, o vencimento no fim do mês, a entrada,
// os rótulos, a soma conferida, os títulos da venda, a situação no dia de
// Brasília e os totais.
import { describe, it, expect } from 'vitest';
import {
  FORMAS, STATUS_TITULO, hojeEmBrasilia, somarMeses, gerarParcelas, comEntrada, rotulosDasParcelas,
  conferirSoma, problemaDasParcelas, titulosDaVenda, situacaoDoTitulo, totaisDoCliente, diasDeAtraso,
  limiteDoCartao, planoDoRecebimento, textoDoRecebimento, textoDoEstorno, restanteDe, totalRecebidoCentavos,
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

describe('recebimento', () => {
  const titulo = { id: 't1', rotulo: 'Entrada', valorCentavos: 24900, vencimento: '2026-09-05', status: 'aberto' };
  const base = { titulo, recebidoCentavos: 24900, forma: 'Pix', vezesCartao: 1, data: '2026-11-29', hoje: '2026-11-29', vencimentoRestante: '2026-09-05', limiteCartao: 12 };

  it('o limite do cartão é o do contrato, e 12 sem regra', () => {
    expect(limiteDoCartao({ parcelasRegra: 10 })).toBe(10);
    expect(limiteDoCartao({ parcelasRegra: 1 })).toBe(1);
    expect(limiteDoCartao({})).toBe(12);
    expect(limiteDoCartao(null)).toBe(12);
    expect(limiteDoCartao({ parcelasRegra: 30 })).toBe(12);
  });

  it('recebe o valor inteiro sem restante, e o cartão só fora do crédito fica sem vezes', () => {
    expect(planoDoRecebimento(base)).toEqual({ problema: null, restanteCentavos: 0, vezesCartao: null });
    expect(planoDoRecebimento({ ...base, forma: 'Cartão de crédito', vezesCartao: 3 }).vezesCartao).toBe(3);
  });

  it('recebendo menos, sobra o restante, que aparece mesmo antes de escolher a forma', () => {
    expect(planoDoRecebimento({ ...base, recebidoCentavos: 15000 })).toEqual({ problema: null, restanteCentavos: 9900, vezesCartao: null });
    expect(planoDoRecebimento({ ...base, recebidoCentavos: 15000, forma: null })).toEqual({ problema: 'Escolha a forma de pagamento.', restanteCentavos: 9900, vezesCartao: null });
    expect(planoDoRecebimento({ ...base, recebidoCentavos: 30000 }).restanteCentavos).toBe(0);
  });

  it('os problemas, na ordem', () => {
    const p = (extra) => planoDoRecebimento({ ...base, ...extra }).problema;
    expect(p({ recebidoCentavos: null })).toBe('Informe o valor recebido.');
    expect(p({ recebidoCentavos: 0 })).toBe('Informe o valor recebido.');
    expect(p({ recebidoCentavos: 24901 })).toBe('O valor recebido passa do valor da parcela.');
    expect(p({ forma: null })).toBe('Escolha a forma de pagamento.');
    expect(p({ forma: 'Cheque' })).toBe('Escolha a forma de pagamento.');
    expect(p({ forma: 'Cartão de crédito', vezesCartao: 13 })).toBe('Escolha em quantas vezes no cartão.');
    expect(p({ forma: 'Cartão de crédito', vezesCartao: 0 })).toBe('Escolha em quantas vezes no cartão.');
    expect(p({ data: '' })).toBe('Informe a data do recebimento.');
    expect(p({ data: '2026-11-30' })).toBe('A data do recebimento não pode ser futura.');
    expect(p({ recebidoCentavos: 15000, vencimentoRestante: '' })).toBe('Informe o vencimento do restante.');
    expect(p({ recebidoCentavos: 24900, vencimentoRestante: '' })).toBe(null);
  });

  it('o texto da linha do tempo de cada forma', () => {
    const t = (extra) => textoDoRecebimento({ rotulo: '2 de 10', valorCentavos: 27390, forma: 'Pix', vezesCartao: null, restanteCentavos: 0, vencimentoRestante: null, ...extra });
    expect(t()).toBe('Parcela 2 de 10 recebida: R$ 273,90 no Pix.');
    expect(t({ rotulo: 'Entrada', valorCentavos: 24900, forma: 'Cartão de crédito', vezesCartao: 3 })).toBe('Entrada recebida: R$ 249,00 no cartão de crédito em 3x.');
    expect(t({ rotulo: 'Entrada', valorCentavos: 24900, forma: 'Cartão de crédito', vezesCartao: 1 })).toBe('Entrada recebida: R$ 249,00 no cartão de crédito.');
    expect(t({ rotulo: 'Parcela única', valorCentavos: 19900, forma: 'Dinheiro' })).toBe('Parcela única recebida: R$ 199,00 em dinheiro.');
    expect(t({ rotulo: 'Restante', valorCentavos: 9900, forma: 'Transferência' })).toBe('Restante recebido: R$ 99,00 por transferência.');
    expect(t({ forma: 'Cartão de débito' })).toBe('Parcela 2 de 10 recebida: R$ 273,90 no cartão de débito.');
    expect(t({ forma: 'Boleto' })).toBe('Parcela 2 de 10 recebida: R$ 273,90 no boleto.');
    expect(t({ forma: 'Cartão de crédito', vezesCartao: 3, bandeira: 'Visa' })).toBe('Parcela 2 de 10 recebida: R$ 273,90 no cartão de crédito Visa, 3x.');
    expect(t({ forma: 'Cartão de crédito', vezesCartao: 1, bandeira: 'Visa' })).toBe('Parcela 2 de 10 recebida: R$ 273,90 no cartão de crédito Visa.');
    expect(t({ forma: 'Cartão de débito', vezesCartao: 1, bandeira: 'Elo' })).toBe('Parcela 2 de 10 recebida: R$ 273,90 no cartão de débito Elo.');
    expect(t({ rotulo: 'Entrada', valorCentavos: 15000, restanteCentavos: 9900, vencimentoRestante: '2026-09-05' }))
      .toBe('Entrada recebida: R$ 150,00 no Pix. Ficou um restante de R$ 99,00, vencendo em 05/09/2026.');
  });

  it('o texto do recebimento desfeito', () => {
    expect(textoDoEstorno({ rotulo: 'Entrada', valorCentavos: 24900, motivo: 'lançado no aluno errado' }))
      .toBe('Recebimento desfeito: Entrada, R$ 249,00. Motivo: lançado no aluno errado.');
    expect(textoDoEstorno({ rotulo: '2 de 10', valorCentavos: 27390, motivo: 'Pix devolvido.' }))
      .toBe('Recebimento desfeito: parcela 2 de 10, R$ 273,90. Motivo: Pix devolvido.');
  });

  it('o restante de um título pago, pelo restanteId', () => {
    const r = { id: 't9', restanteDe: 't1' };
    expect(restanteDe({ recebimento: { restanteId: 't9' } }, [r])).toBe(r);
    expect(restanteDe({ recebimento: { restanteId: null } }, [r])).toBe(null);
    expect(restanteDe({}, [r])).toBe(null);
  });
});

describe('o total recebido com o acréscimo (Financeiro C)', () => {
  it('soma a parcela, a multa e os juros; o recebimento antigo é só a parcela', () => {
    expect(totalRecebidoCentavos({ valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 })).toBe(13390);
    expect(totalRecebidoCentavos({ valorCentavos: 13080 })).toBe(13080);
    expect(totalRecebidoCentavos(null)).toBe(0);
  });

  it('a taxa da maquininha não entra no total recebido (PR 3)', () => {
    expect(totalRecebidoCentavos({ valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48, taxaCentavos: 428 })).toBe(13390);
  });

  it('o pago do cliente soma o acréscimo', () => {
    const t = totaisDoCliente([{ status: 'pago', valorCentavos: 13080, recebimento: { valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 } }], '2026-12-01');
    expect(t.pago.centavos).toBe(13390);
  });

  it('a linha do tempo diz a multa e os juros, ou a dispensa', () => {
    const base = { rotulo: '2 de 10', valorCentavos: 13080, forma: 'Pix' };
    expect(textoDoRecebimento(base)).toBe('Parcela 2 de 10 recebida: R$ 130,80 no Pix.');
    expect(textoDoRecebimento({ ...base, acrescimoCentavos: 310 })).toBe('Parcela 2 de 10 recebida: R$ 130,80 no Pix, com multa e juros de R$ 3,10.');
    expect(textoDoRecebimento({ ...base, dispensa: 'Atraso foi do banco.' })).toBe('Parcela 2 de 10 recebida: R$ 130,80 no Pix. Multa e juros dispensados: Atraso foi do banco.');
    expect(textoDoRecebimento({ ...base, acrescimoCentavos: 310, restanteCentavos: 5000, vencimentoRestante: '2026-12-20' }))
      .toBe('Parcela 2 de 10 recebida: R$ 130,80 no Pix, com multa e juros de R$ 3,10. Ficou um restante de R$ 50,00, vencendo em 20/12/2026.');
  });
});
