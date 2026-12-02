// A aba Vendas da tela Financeiro (spec 2026-12-02-financeiro-vendas).
import { describe, it, expect } from 'vitest';
import { janelaVendas, PERIODOS_VENDAS } from '../financeiro/vendas.js';

describe('janelaVendas', () => {
  const HOJE = '2026-12-03'; // quinta-feira

  it('lista os atalhos da aba', () => {
    expect(PERIODOS_VENDAS).toEqual(['hoje', 'semana', 'mes', 'mes-passado']);
  });

  it('sem nada, é esta semana: de segunda até hoje', () => {
    expect(janelaVendas({}, HOJE)).toEqual({ tipo: 'semana', de: '2026-11-30', ate: '2026-12-03', rotulo: 'Esta semana' });
  });

  it('na segunda, a semana é só o dia; no domingo, vai de segunda a domingo', () => {
    expect(janelaVendas({}, '2026-11-30')).toMatchObject({ de: '2026-11-30', ate: '2026-11-30' });
    expect(janelaVendas({}, '2026-12-06')).toMatchObject({ de: '2026-11-30', ate: '2026-12-06' });
  });

  it('hoje, este mês e mês passado', () => {
    expect(janelaVendas({ periodo: 'hoje' }, HOJE)).toEqual({ tipo: 'hoje', de: HOJE, ate: HOJE, rotulo: 'Hoje' });
    expect(janelaVendas({ periodo: 'mes' }, HOJE)).toEqual({ tipo: 'mes', de: '2026-12-01', ate: HOJE, rotulo: 'Este mês' });
    expect(janelaVendas({ periodo: 'mes-passado' }, HOJE)).toEqual({ tipo: 'mes-passado', de: '2026-11-01', ate: '2026-11-30', rotulo: 'Mês passado' });
    expect(janelaVendas({ periodo: 'mes-passado' }, '2027-01-15')).toMatchObject({ de: '2026-12-01', ate: '2026-12-31' });
    expect(janelaVendas({ periodo: 'mes-passado' }, '2027-03-10')).toMatchObject({ de: '2027-02-01', ate: '2027-02-28' });
  });

  it('o intervalo que vale ganha do atalho e nunca passa de hoje', () => {
    expect(janelaVendas({ periodo: 'hoje', de: '2026-11-01', ate: '2026-11-15' }, HOJE))
      .toEqual({ tipo: 'intervalo', de: '2026-11-01', ate: '2026-11-15', rotulo: '01/11 a 15/11' });
    expect(janelaVendas({ de: '2026-11-20', ate: '2026-12-20' }, HOJE)).toMatchObject({ tipo: 'intervalo', de: '2026-11-20', ate: HOJE, rotulo: '20/11 a 03/12' });
  });

  it('o intervalo que começa depois de hoje, o torto e o atalho desconhecido caem no padrão', () => {
    expect(janelaVendas({ de: '2026-12-10', ate: '2026-12-20' }, HOJE)).toMatchObject({ tipo: 'semana' });
    expect(janelaVendas({ de: '2026-12-10', ate: '2026-12-01' }, HOJE)).toMatchObject({ tipo: 'semana' });
    expect(janelaVendas({ periodo: 'ontem' }, HOJE)).toMatchObject({ tipo: 'semana' });
  });
});
