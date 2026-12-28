import { describe, it, expect } from 'vitest';
import { ladoALado } from '../agenda/linhaDoTempo.js';

const b = (id, dia, ini, fim) => ({ id, dia, ini, fim });
const lugares = (lista) => Object.fromEntries(ladoALado(lista).map((x) => [x.id, [x.coluna, x.colunas]]));

describe('ladoALado', () => {
  it('quem não se cruza ocupa o dia inteiro', () => {
    expect(lugares([b('a', 1, 540, 600), b('b', 1, 600, 660), b('c', 2, 540, 600)])).toEqual({ a: [0, 1], b: [0, 1], c: [0, 1] });
  });
  it('quem se cruza divide a largura, e a coluna que vagou volta a servir', () => {
    // a cruza b; c cruza b, mas começa quando a acabou.
    expect(lugares([b('a', 1, 540, 600), b('b', 1, 570, 630), b('c', 1, 600, 660)])).toEqual({ a: [0, 2], b: [1, 2], c: [0, 2] });
  });
  it('devolve um lugar para cada bloco', () => {
    const lista = Array.from({ length: 12 }, (_, i) => b(`x${i}`, (i % 3) + 1, 480 + i * 20, 540 + i * 20));
    expect(ladoALado(lista)).toHaveLength(12);
  });
});
