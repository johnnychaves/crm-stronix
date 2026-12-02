// src/lib/__tests__/correcao.test.js
import { describe, expect, it } from 'vitest';
import { parcelasDaCorrecao, fraseDaCorrecao, mudaAlgo } from '../financeiro/correcao.js';

const t = (id, valorCentavos, extra = {}) => ({ id, contratoId: 'k1', status: 'aberto', valorCentavos, ordem: Number(id.slice(1)), vencimento: `2026-12-0${id.slice(1)}`, rotulo: `${id.slice(1)} de 3`, ...extra });
const conta = (titulos, antigo, novo) => parcelasDaCorrecao({ titulos, contratoId: 'k1', totalAntigoCentavos: antigo, totalNovoCentavos: novo });

describe('parcelasDaCorrecao', () => {
  it('sem mudar o total, nada muda', () => {
    expect(mudaAlgo(conta([t('t1', 10000)], 30000, 30000))).toBe(false);
  });

  it('contrato sem parcela nenhuma não muda e não avisa', () => {
    const r = conta([], 30000, 20000);
    expect(mudaAlgo(r)).toBe(false);
    expect(r.pagoAMaisCentavos).toBe(0);
  });

  it('divide a diferença nas em aberto, com o resto na primeira, e pula a paga e a de outro contrato', () => {
    const titulos = [t('t1', 10000, { status: 'pago' }), t('t2', 10000), t('t3', 10000), { ...t('t4', 5000), contratoId: 'outro' }];
    const r = conta(titulos, 30000, 30001);
    // Em aberto: 20000 + 1 = 20001 em duas parcelas; a t3 não muda e não é gravada.
    expect(r.atualizar.map((x) => [x.id, x.de, x.para])).toEqual([['t2', 10000, 10001]]);
    expect(r.cancelar).toEqual([]);
    expect(r.criar).toBe(null);
  });

  it('usa a diferença, e não total menos pago: o desconto da renegociação fica', () => {
    // Contrato de R$ 300 renegociado para R$ 200 em aberto. Corrigir para R$ 330: em aberto vira R$ 230.
    expect(conta([t('t1', 10000), t('t2', 10000)], 30000, 33000).atualizar.map((x) => x.para)).toEqual([11500, 11500]);
  });

  it('inclui o restante de um recebimento parcial', () => {
    const r = conta([t('t1', 4000, { rotulo: 'Restante', restanteDe: 't0' }), t('t2', 10000)], 30000, 31000);
    expect(r.atualizar.reduce((s, x) => s + x.para, 0)).toBe(15000);
  });

  it('leva a lista de correções de antes para a gravação', () => {
    const antiga = { de: 9000, para: 10000, porId: 'x', porNome: 'X', em: '2026-11-01T10:00:00.000Z' };
    expect(conta([t('t1', 10000, { correcoesValor: [antiga] })], 10000, 11000).atualizar[0].correcoesValor).toEqual([antiga]);
  });

  it('sem parcela em aberto e o total subindo, cria a diferença depois da maior ordem', () => {
    expect(conta([t('t1', 30000, { status: 'pago' })], 30000, 38910).criar).toEqual({ valorCentavos: 8910, ordem: 2 });
  });

  it('sem parcela em aberto e o total caindo, só avisa o pago a mais', () => {
    const r = conta([t('t1', 30000, { status: 'pago' })], 30000, 25000);
    expect(mudaAlgo(r)).toBe(false);
    expect(r.pagoAMaisCentavos).toBe(5000);
  });

  it('o total cai mais que o aberto: cancela as em aberto e diz o pago a mais', () => {
    const r = conta([t('t1', 10000, { status: 'pago' }), t('t2', 10000)], 20000, 8000);
    expect(r.cancelar.map((x) => x.id)).toEqual(['t2']);
    expect(r.pagoAMaisCentavos).toBe(2000);
  });

  it('o total cai exatamente o aberto: cancela sem pago a mais', () => {
    const r = conta([t('t2', 10000)], 20000, 10000);
    expect(r.cancelar.map((x) => x.id)).toEqual(['t2']);
    expect(r.pagoAMaisCentavos).toBe(0);
  });

  it('novo total em aberto menor que o número de parcelas: a primeira fica com tudo e as outras são canceladas', () => {
    // 3 parcelas de R$ 100 em aberto, o total cai R$ 299,98: sobram 2 centavos, que não dividem em 3.
    const r = conta([t('t1', 10000), t('t2', 10000), t('t3', 10000)], 30000, 2);
    expect(r.atualizar.map((x) => [x.id, x.de, x.para])).toEqual([['t1', 10000, 2]]);
    expect(r.cancelar.map((x) => x.id)).toEqual(['t2', 't3']);
    expect(r.pagoAMaisCentavos).toBe(0);
    expect(r.criar).toBe(null);
    expect(fraseDaCorrecao(r)).toBe('A parcela em aberto passou para R$ 0,02. As outras 2 parcelas em aberto foram canceladas.');
  });

  it('a primeira fica na gravação mesmo sem mudar de valor, e a frase diz a outra cancelada', () => {
    const r = conta([t('t1', 1), t('t2', 10000)], 10001, 1);
    expect(r.atualizar.map((x) => [x.id, x.para])).toEqual([['t1', 1]]);
    expect(r.cancelar.map((x) => x.id)).toEqual(['t2']);
    expect(fraseDaCorrecao(r)).toBe('A parcela em aberto passou para R$ 0,01. A outra parcela em aberto foi cancelada.');
  });

  it('ignora a cancelada', () => {
    expect(conta([t('t2', 10000, { status: 'cancelado' }), t('t3', 10000)], 20000, 21000).atualizar.map((x) => [x.id, x.para])).toEqual([['t3', 11000]]);
  });
});

describe('fraseDaCorrecao', () => {
  it('diz o que mudou nas parcelas', () => {
    expect(fraseDaCorrecao(conta([t('t1', 10000), t('t2', 10000)], 20000, 22000))).toBe('As 2 parcelas em aberto passaram a somar R$ 220,00.');
    expect(fraseDaCorrecao(conta([t('t1', 10000)], 10000, 11000))).toBe('A parcela em aberto passou para R$ 110,00.');
    expect(fraseDaCorrecao(conta([t('t1', 10000, { status: 'pago' })], 10000, 18910), { vencimento: '2026-12-10' })).toBe('Nova parcela de R$ 89,10 para 10/12/2026.');
    expect(fraseDaCorrecao(conta([t('t2', 10000)], 20000, 5000))).toBe('As parcelas em aberto foram canceladas. O cliente pagou R$ 50,00 a mais que o novo total.');
    expect(fraseDaCorrecao(conta([], 1, 1))).toBe('');
  });
});
