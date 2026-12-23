import { describe, expect, it } from 'vitest';
import { numerosDasPaginas } from '../paginas.js';

describe('numerosDasPaginas', () => {
  it('até sete páginas, mostra todas', () => {
    expect(numerosDasPaginas(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('com mais, mostra as pontas e as vizinhas da aberta', () => {
    expect(numerosDasPaginas(1, 15)).toEqual([1, 2, 3, 4, 5, null, 15]);
    expect(numerosDasPaginas(4, 15)).toEqual([1, 2, 3, 4, 5, null, 15]);
    expect(numerosDasPaginas(8, 15)).toEqual([1, null, 7, 8, 9, null, 15]);
    expect(numerosDasPaginas(12, 15)).toEqual([1, null, 11, 12, 13, 14, 15]);
    expect(numerosDasPaginas(15, 15)).toEqual([1, null, 11, 12, 13, 14, 15]);
  });
});
