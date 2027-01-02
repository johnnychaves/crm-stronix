// O que a tela Receber mostra (receberTela.js): as parcelas da lista, o destino
// de cada uma quando o valor não paga tudo e os nomes das formas.
import { describe, it, expect } from 'vitest';
import { destinoDaParcela, FORMAS_PRINCIPAIS, nomeDaForma, OUTRAS_FORMAS, parcelasVisiveis, somaDias } from '../financeiro/receberTela.js';
import { FORMAS } from '../financeiro/titulos.js';

const brl = (c) => `R$ ${c / 100}`;
const lista = Array.from({ length: 8 }, (_, i) => ({ id: `t${i + 1}` }));
const ids = (l) => l.map((t) => t.id);

describe('a tela Receber', () => {
  it('oferece as mesmas formas que a gravação aceita', () => {
    expect([...FORMAS_PRINCIPAIS.map((f) => f.valor), ...OUTRAS_FORMAS].sort()).toEqual([...FORMAS].sort());
    expect(nomeDaForma('Pix')).toBe('Pix ou depósito');
    expect(nomeDaForma('Boleto')).toBe('Boleto');
  });

  it('mostra as cinco primeiras, as que abriram marcadas e, no pedido, todas', () => {
    expect(ids(parcelasVisiveis(lista))).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(ids(parcelasVisiveis(lista, ['t7', 't2']))).toEqual(['t1', 't2', 't3', 't4', 't5', 't7']);
    expect(parcelasVisiveis(lista, [], true)).toHaveLength(8);
  });

  it('diz o destino só da parcela que não foi paga por inteiro', () => {
    expect(destinoDaParcela({ pagoCentavos: 1000, ficaCentavos: 0 }, brl)).toBe('');
    expect(destinoDaParcela({ pagoCentavos: 400, ficaCentavos: 600 }, brl)).toBe('paga R$ 4');
    expect(destinoDaParcela({ pagoCentavos: 0, ficaCentavos: 1000 }, brl)).toBe('fica em aberto');
    expect(destinoDaParcela(undefined, brl)).toBe('');
  });

  it('soma dias na virada do mês e do ano', () => {
    expect(somaDias('2027-01-01', -1)).toBe('2026-12-31');
  });
});
