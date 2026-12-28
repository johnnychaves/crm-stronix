// A marca da STRONIX no lugar da do Stronilead (Johnny, 28/12/2026).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ICONE_DA_STRONIX, ehAStronix, enderecoDaStronix, nomeDaMarca } from '../marca.js';
import { MODULES } from '../modules.js';
import { documentTitle } from '../routes.js';
import { AuthLayout } from '../../views/auth/AuthLayout.jsx';

const GESTAO = 'gestaostronix.com.br';
const STRONILEAD = 'stronilead.com.br';

describe('de quem é a marca', () => {
  it('a academia da STRONIX vale pelo id e pelo apelido, e nenhuma outra', () => {
    expect(ehAStronix('stronix-crm-app')).toBe(true);
    expect(ehAStronix('stronix-academia')).toBe(true);
    for (const outra of ['power-club', 'stronix', '', null, undefined]) expect(ehAStronix(outra), String(outra)).toBe(false);
  });

  it('a academia do endereço manda, em qualquer dos dois domínios', () => {
    for (const host of [GESTAO, STRONILEAD, 'localhost:5173']) {
      expect(enderecoDaStronix({ pathname: '/stronix-academia/inicio', host }), host).toBe(true);
      expect(enderecoDaStronix({ pathname: '/power-club', host }), host).toBe(false);
    }
  });

  it('sem academia no endereço, vale o domínio', () => {
    for (const pathname of ['/', '/recuperar-senha', '']) {
      expect(enderecoDaStronix({ pathname, host: GESTAO }), pathname).toBe(true);
      expect(enderecoDaStronix({ pathname, host: STRONILEAD }), pathname).toBe(false);
    }
  });
});

it('o título da aba leva STRONIX ACADEMIA uma vez só, e o Stronilead não muda', () => {
  const titulo = (stronix, modulos) => documentTitle({ screen: 'dailyGoal', tenantName: 'Academia X', urgent: 2, marca: nomeDaMarca({ stronix, modulos }) });
  expect(titulo(true, [MODULES.FALTOSOS])).toBe('(2) Meta diária · STRONIX ACADEMIA');
  expect(titulo(false, [MODULES.FALTOSOS])).toBe('(2) Meta diária · Academia X · STRONIX Gestão');
  expect(titulo(false, [])).toBe('(2) Meta diária · Academia X · STRONILEAD');
});

it('o ícone da aba existe', () => {
  expect(existsSync(`public${ICONE_DA_STRONIX}`)).toBe(true);
});

describe('a entrada', () => {
  afterEach(() => vi.unstubAllGlobals());
  const entrada = (props) => renderToStaticMarkup(h(AuthLayout, props, 'formulário'));

  it('no endereço da STRONIX, só o logo e o nome dela', () => {
    const html = entrada({ academia: 'stronix-academia' });
    expect(html).toContain('aria-label="STRONIX ACADEMIA"');
    expect(html).toContain('STRONIX ACADEMIA © 2026');
    expect(html).not.toMatch(/stronilead|>STRONI</i);
  });

  it('nas outras academias continua o Stronilead', () => {
    vi.stubGlobal('window', { location: { pathname: '/', host: STRONILEAD } });
    for (const academia of ['power-club', undefined]) {
      const html = entrada({ academia });
      expect(html).toContain('STRONILEAD © 2026');
      expect(html).not.toContain('STRONIX');
    }
  });
});
