import { describe, expect, it } from 'vitest';
import {
  POSICAO_MAX, POSICAO_MIN, limitarPosicao, posicaoDoPonteiro, posicaoDoTeclado, textoDaPosicao,
} from '../antesDepois.js';

describe('comparador sem e com o Stronizap', () => {
  it('a posição fica entre os limites, e valor inválido vai ao meio', () => {
    expect(limitarPosicao(-20)).toBe(POSICAO_MIN);
    expect(limitarPosicao(140)).toBe(POSICAO_MAX);
    expect(limitarPosicao(37)).toBe(37);
    expect(limitarPosicao(NaN)).toBe(50);
  });

  it('o ponteiro vira porcentagem da caixa', () => {
    expect(posicaoDoPonteiro(300, 100, 800)).toBe(25);
    expect(posicaoDoPonteiro(50, 100, 800)).toBe(POSICAO_MIN);
    expect(posicaoDoPonteiro(2000, 100, 800)).toBe(POSICAO_MAX);
    expect(posicaoDoPonteiro(300, 100, 0)).toBe(50);
  });

  it('as setas andam 5, Page anda 25, Home e End vão às pontas', () => {
    expect(posicaoDoTeclado(50, 'ArrowLeft')).toBe(45);
    expect(posicaoDoTeclado(50, 'ArrowRight')).toBe(55);
    expect(posicaoDoTeclado(50, 'ArrowUp')).toBe(55);
    expect(posicaoDoTeclado(50, 'PageDown')).toBe(25);
    expect(posicaoDoTeclado(94, 'ArrowRight')).toBe(POSICAO_MAX);
    expect(posicaoDoTeclado(30, 'Home')).toBe(POSICAO_MIN);
    expect(posicaoDoTeclado(30, 'End')).toBe(POSICAO_MAX);
    expect(posicaoDoTeclado(30, 'Enter')).toBeNull();
  });

  it('o texto diz quanto de cada lado aparece', () => {
    expect(textoDaPosicao(50)).toBe('50% sem o Stronizap, 50% com o Stronizap');
    expect(textoDaPosicao(POSICAO_MIN)).toBe('Mostrando só com o Stronizap');
    expect(textoDaPosicao(POSICAO_MAX)).toBe('Mostrando só sem o Stronizap');
  });
});
