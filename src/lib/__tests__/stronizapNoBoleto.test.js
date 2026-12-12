import { describe, it, expect } from 'vitest';
import { comStronizap, linhaDoStronizap, somarDias, stronizapNoBoleto, ultimoDiaNoBoleto } from '../stronizapNoBoleto.js';

// O Stronizap da Loja no mesmo boleto do Stronilead (Johnny, 11/12/2026,
// "Entra sozinho" no fim do teste).
const BLOCO = { cobranca: 'boleto', valorCentavos: 19700, testeAte: '2026-12-18', canceladoAte: null, linhaCobrada: 0 };
const academia = (extra = {}, bloco = {}) => ({ billingCycle: 'monthly', stronizap: { ...BLOCO, ...bloco }, ...extra });

describe('stronizapNoBoleto', () => {
  it('só a conta da Loja paga no boleto', () => {
    expect(stronizapNoBoleto({})).toBeNull();
    expect(stronizapNoBoleto({ stronizap: { cobranca: 'outra' } })).toBeNull();
    expect(stronizapNoBoleto(academia())).toEqual({ valorCentavos: 19700, testeAte: '2026-12-18', canceladoAte: null, linhaCobrada: 0 });
  });

  it('campos fora do formato viram vazio', () => {
    expect(stronizapNoBoleto({ stronizap: { cobranca: 'boleto', valorCentavos: -1, testeAte: '18/12', linhaCobrada: '197' } }))
      .toEqual({ valorCentavos: 0, testeAte: null, canceladoAte: null, linhaCobrada: null });
  });
});

describe('linhaDoStronizap', () => {
  it('no teste não cobra; no dia seguinte ao último dia, entra sozinho', () => {
    expect(linhaDoStronizap(academia(), '2026-12-18')).toBe(0);
    expect(linhaDoStronizap(academia(), '2026-12-19')).toBe(19700);
  });

  it('cancelado, no ciclo anual ou sem o bloco: nada', () => {
    expect(linhaDoStronizap(academia({}, { canceladoAte: '2027-01-09' }), '2026-12-28')).toBe(0);
    expect(linhaDoStronizap(academia({ billingCycle: 'annual' }), '2026-12-28')).toBe(0);
    expect(linhaDoStronizap({}, '2026-12-28')).toBe(0);
  });

  it('soma em reais sem erro de centavo', () => {
    expect(comStronizap(147.9, academia(), '2026-12-28')).toBe(344.9);
    expect(comStronizap(147.9, academia(), '2026-12-10')).toBe(147.9);
  });
});

describe('ultimoDiaNoBoleto', () => {
  it('no teste: o último dia do teste', () => {
    expect(ultimoDiaNoBoleto(academia(), '2026-12-15', '2027-01-10')).toEqual({ ultimoDia: '2026-12-18', noTeste: true, saiDe: null });
  });

  it('depois do teste: a véspera da próxima mensalidade, que já sai sem a linha', () => {
    expect(ultimoDiaNoBoleto(academia(), '2026-12-28', '2027-01-10')).toEqual({ ultimoDia: '2027-01-09', noTeste: false, saiDe: '2027-01-10' });
  });

  it('sem próxima mensalidade conhecida: hoje', () => {
    expect(ultimoDiaNoBoleto(academia(), '2026-12-28', null)).toEqual({ ultimoDia: '2026-12-28', noTeste: false, saiDe: null });
    expect(ultimoDiaNoBoleto(academia(), '2026-12-28', '2026-12-20')).toEqual({ ultimoDia: '2026-12-28', noTeste: false, saiDe: null });
  });

  it('somarDias atravessa mês e ano', () => {
    expect(somarDias('2027-01-01', -1)).toBe('2026-12-31');
    expect(somarDias('2026-02-28', 1)).toBe('2026-03-01');
  });
});
