import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// A entrada da STRONIX é laranja nos dois temas. Estas contas seguram a leitura
// de cada cor que ela fixa e o símbolo parado para quem pede menos movimento.
const css = readFileSync('src/views/auth/entradaStronix.css', 'utf8');
const bloco = css.match(/\.gestao\.entrada-stronix\s*\{([^}]*)\}/)?.[1] ?? '';
const cor = (nome) => bloco.match(new RegExp(`--${nome}:\\s*(#[0-9a-f]{6}|#fff)\\b`, 'i'))?.[1].replace(/^#fff$/i, '#ffffff');
const luz = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a, b) => {
  const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

describe('a entrada da STRONIX', () => {
  it('usa o laranja da marca, com texto que se lê por cima', () => {
    expect(cor('background')).toBe('#ea5636');
    expect(contraste(cor('foreground'), cor('background'))).toBeGreaterThanOrEqual(4.5);
  });

  it('o aviso vermelho e o verde se leem na caixa branca', () => {
    for (const nome of ['grave', 'tranquilo-texto']) expect(contraste(cor(nome), cor('card'))).toBeGreaterThanOrEqual(4.5);
  });

  it('o símbolo para de flutuar com o movimento reduzido', () => {
    const reduzido = css.split('prefers-reduced-motion: reduce').slice(1).join('');
    expect(reduzido).toMatch(/\.entrada-flutua[^{]*\{[^}]*animation:\s*none/);
  });
});
