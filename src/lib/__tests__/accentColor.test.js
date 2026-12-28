// A cor de destaque por academia: validação, texto legível sobre ela e a versão
// clareada para usar sobre o fundo escuro.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_ACCENT, normalizeAccent, contrastRatio, readableOn, accentOnDark, accentVars, coresClaras, coresDaCena,
} from '../accentColor.js';

describe('normalizeAccent', () => {
  it.each([
    ['#ea5636', '#EA5636'],
    ['EA5636', '#EA5636'],
    ['  #2b59ff  ', '#2B59FF'],
  ])('aceita %j e devolve %s', (entrada, saida) => {
    expect(normalizeAccent(entrada)).toBe(saida);
  });

  it.each([[''], ['   '], ['#FFF'], ['#12345'], ['#1234567'], ['vermelho'], ['#GGGGGG'], [null], [undefined], [{}]])(
    'recusa %j',
    (entrada) => { expect(normalizeAccent(entrada)).toBeNull(); },
  );
});

describe('o texto sobre a cor', () => {
  it('o laranja da STRONIX e o azul padrão levam texto branco', () => {
    expect(readableOn('#EA5636')).toBe('#FFFFFF');
    expect(readableOn(DEFAULT_ACCENT)).toBe('#FFFFFF');
  });

  it('uma cor clara leva texto escuro, e nenhuma combinação fica abaixo de 3:1', () => {
    for (const cor of ['#F0BC4A', '#FFFFFF', '#FFEB3B', '#7CFC00', '#178F7A', '#E5113D', '#000000']) {
      expect(contrastRatio(cor, readableOn(cor)), cor).toBeGreaterThanOrEqual(3);
    }
    expect(readableOn('#F0BC4A')).toBe('#0E0E0D');
  });
});

describe('a cor sobre o fundo escuro', () => {
  it('uma cor escura é clareada até 4,5:1 e uma que já passa fica como está', () => {
    for (const cor of ['#1B2A6B', '#000000', '#2B59FF', '#4B0082']) {
      expect(contrastRatio(accentOnDark(cor), '#0E0E0D'), cor).toBeGreaterThanOrEqual(4.5);
    }
    expect(accentOnDark('#EA5636')).toBe('#EA5636');
  });
});

describe('accentVars', () => {
  it('sem cor válida, usa o azul do Stronilead', () => {
    expect(accentVars(null)['--ur-acc']).toBe(DEFAULT_ACCENT);
    expect(accentVars('lixo')['--ur-acc']).toBe(DEFAULT_ACCENT);
  });

  it('com cor, devolve a cor, o texto sobre ela e a versão para fundo escuro', () => {
    expect(accentVars('ea5636')).toEqual({ '--ur-acc': '#EA5636', '--ur-acc-ink': '#FFFFFF', '--ur-acc-t': '#EA5636' });
  });
});

describe('coresDaCena', () => {
  it('a cor aparece no preto, e o desenho e o texto em cima dela são legíveis', () => {
    for (const valor of ['#FF542C', '#EA5636', '#2B59FF', '#F0BC4A', '#1B2A6B', '#000000', '#FFFFFF', '#808080', null]) {
      const { cor, sobre, texto } = coresDaCena(valor);
      expect(contrastRatio(cor, '#000000'), cor).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(cor, sobre), cor).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(cor, texto), cor).toBeGreaterThanOrEqual(4.3);
    }
  });

  it('a cor que já aparece no preto não muda', () => {
    expect(coresDaCena('#FF542C')).toEqual({ cor: '#FF542C', sobre: '#FFFFFF', texto: '#0E0E0D' });
    expect(coresDaCena(null).cor).toBe(DEFAULT_ACCENT);
  });
});

// A api/ lê este arquivo direto: ele não pode importar nada.
describe('accentColor.js não importa nada', () => {
  it('nenhuma linha de import', () => {
    const fonte = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../accentColor.js'), 'utf8');
    expect(fonte).not.toMatch(/^\s*import\s/m);
  });
});

describe('o botão das páginas claras por link', () => {
  it.each([['#EA5636'], ['#2B59FF'], ['#0B1B3A'], ['#FFD400'], ['#7FD796'], ['#808080'], [null]])('%s: o texto se lê no botão e no link, no claro e no escuro', (cor) => {
    const v = coresClaras(cor);
    expect(contrastRatio(v['--ur-bot'], v['--ur-bot-ink'])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(v['--ur-bot-e'], v['--ur-bot-ink-e'])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(v['--ur-bot-e'], '#000000')).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(v['--ur-link'], '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(v['--ur-link-e'], '#1C1C1E')).toBeGreaterThanOrEqual(4.5);
  });

  it('sem cor cadastrada, vale o laranja da STRONIX Gestão', () => {
    expect(coresClaras('')['--ur-bot']).toBe('#CF480F');
  });
});
