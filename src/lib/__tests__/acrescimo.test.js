// src/lib/__tests__/acrescimo.test.js
// A multa e os juros da parcela vencida (spec 2026-12-01-financeiro-c, Parte 1):
// a conta por título, a soma das marcadas e a distribuição do dinheiro, com o
// acréscimo pago primeiro e por inteiro.
import { describe, it, expect } from 'vitest';
import {
  acrescimoDe, acrescimosDosTitulos, distribuirComAcrescimo, rotuloDaMulta, rotuloDosJuros, NAO_COBRE, FICA_COM_ACRESCIMO,
} from '../financeiro/acrescimo.js';

const CFG = { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 };

describe('acrescimoDe', () => {
  it('o caso do mockup: R$ 130,80, 11 dias, 2% e 1% ao mês', () => {
    expect(acrescimoDe({ valorCentavos: 13080, vencimento: '2026-11-20', hoje: '2026-12-01', config: CFG }))
      .toEqual({ dias: 11, multaCentavos: 262, jurosCentavos: 48 });
  });

  it('não venceu: nada', () => {
    expect(acrescimoDe({ valorCentavos: 13080, vencimento: '2026-12-01', hoje: '2026-12-01', config: CFG }))
      .toEqual({ dias: 0, multaCentavos: 0, jurosCentavos: 0 });
  });

  it('dentro da tolerância não cobra; passou, conta desde o vencimento', () => {
    expect(acrescimoDe({ valorCentavos: 13080, vencimento: '2026-11-20', hoje: '2026-12-01', config: { ...CFG, toleranciaDias: 11 } }))
      .toEqual({ dias: 11, multaCentavos: 0, jurosCentavos: 0 });
    expect(acrescimoDe({ valorCentavos: 13080, vencimento: '2026-11-20', hoje: '2026-12-01', config: { ...CFG, toleranciaDias: 10 } }))
      .toEqual({ dias: 11, multaCentavos: 262, jurosCentavos: 48 });
  });

  it('configuração vazia: nada', () => {
    expect(acrescimoDe({ valorCentavos: 13080, vencimento: '2026-11-20', hoje: '2026-12-01', config: null }))
      .toEqual({ dias: 11, multaCentavos: 0, jurosCentavos: 0 });
  });

  it('juros simples: sem juros sobre juros, por dia', () => {
    expect(acrescimoDe({ valorCentavos: 10000, vencimento: '2026-01-01', hoje: '2026-03-02', config: { jurosMesPercent: 1 } }).jurosCentavos).toBe(200);
  });

  it('o meio centavo arredonda para cima, sem perder o centavo do ponto flutuante', () => {
    // 370000 × 1,15% × 45 / 30 = 6382,5 exatos; em ponto flutuante dava 6382.
    expect(acrescimoDe({ valorCentavos: 370000, vencimento: '2026-01-01', hoje: '2026-02-15', config: { jurosMesPercent: 1.15 } }))
      .toMatchObject({ dias: 45, jurosCentavos: 6383 });
    // Multa: 12345 × 2,5% = 308,625, fica 309.
    expect(acrescimoDe({ valorCentavos: 12345, vencimento: '2026-01-01', hoje: '2026-01-02', config: { multaPercent: 2.5 } }).multaCentavos).toBe(309);
  });
});

describe('acrescimosDosTitulos', () => {
  const t1 = { id: 't1', valorCentavos: 13080, vencimento: '2026-11-20' };
  const t2 = { id: 't2', valorCentavos: 13080, vencimento: '2026-12-10' };
  const t3 = { id: 't3', valorCentavos: 10000, vencimento: '2026-10-22' };

  it('soma as marcadas e guarda o de cada uma', () => {
    const a = acrescimosDosTitulos([t1, t2], { hoje: '2026-12-01', config: CFG });
    expect(a.porId.t1).toEqual({ dias: 11, multaCentavos: 262, jurosCentavos: 48 });
    expect(a.porId.t2).toEqual({ dias: 0, multaCentavos: 0, jurosCentavos: 0 });
    expect(a).toMatchObject({ multaCentavos: 262, jurosCentavos: 48, totalCentavos: 310, diasJuros: 11 });
  });

  it('com juros em mais de uma parcela, não diz os dias', () => {
    expect(acrescimosDosTitulos([t1, t3], { hoje: '2026-12-01', config: CFG }).diasJuros).toBe(null);
  });

  it('os rótulos do bloco', () => {
    expect(rotuloDaMulta(CFG)).toBe('Multa (2%)');
    expect(rotuloDosJuros(CFG, { diasJuros: 11 })).toBe('Juros (1% ao mês, 11 dias)');
    expect(rotuloDosJuros(CFG, { diasJuros: 1 })).toBe('Juros (1% ao mês, 1 dia)');
    expect(rotuloDosJuros({ jurosMesPercent: 1.5 }, { diasJuros: null })).toBe('Juros (1,5% ao mês)');
  });
});

describe('distribuirComAcrescimo', () => {
  const t1 = { id: 't1', valorCentavos: 13080 };
  const porId = { t1: { dias: 11, multaCentavos: 262, jurosCentavos: 48 } };

  it('o acréscimo sai primeiro, e o resto paga a parcela', () => {
    expect(distribuirComAcrescimo([t1], 13390, porId)).toEqual({
      linhas: [{ id: 't1', valorCentavos: 13080, pagoCentavos: 13080, ficaCentavos: 0, dias: 11, multaCentavos: 262, jurosCentavos: 48 }],
      restanteCentavos: 0,
      acrescimoCentavos: 310,
    });
  });

  it('pagar até o acréscimo é recusado', () => {
    expect(distribuirComAcrescimo([t1], 300, porId).problema).toBe(NAO_COBRE);
    expect(distribuirComAcrescimo([t1], 310, porId).problema).toBe(NAO_COBRE);
  });

  it('o parcial deixa o restante sem acréscimo', () => {
    const d = distribuirComAcrescimo([t1], 10310, porId);
    expect(d.linhas[0]).toMatchObject({ pagoCentavos: 10000, ficaCentavos: 3080, multaCentavos: 262, jurosCentavos: 48 });
    expect(d.restanteCentavos).toBe(3080);
  });

  it('parcela com acréscimo que não recebe nada é recusada', () => {
    const t0 = { id: 't0', valorCentavos: 10000 };
    expect(distribuirComAcrescimo([t0, t1], 5310, porId).problema).toBe(FICA_COM_ACRESCIMO);
  });

  it('sem acréscimo, é a distribuição de sempre', () => {
    const d = distribuirComAcrescimo([t1], 13080, {});
    expect(d.linhas[0]).toMatchObject({ pagoCentavos: 13080, multaCentavos: 0, jurosCentavos: 0 });
    expect(distribuirComAcrescimo([t1], 20000, {}).problema).toBe('O valor recebido passa do total dos títulos marcados.');
  });
});
