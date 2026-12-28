// A marca da STRONIX no lugar da do Stronilead (Johnny, 28/12/2026).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ICONE_DA_STRONIX, NOME_DA_STRONIX, PAGINAS_POR_LINK, ehAStronix, enderecoDaStronix, htmlDaStronix, nomeDaMarca, vestirAba } from '../marca.js';
import { isReservedTenantSlug } from '../tenantSlug.js';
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

  it('nas páginas por link, a academia é a do segundo pedaço', () => {
    for (const pagina of PAGINAS_POR_LINK) {
      expect(isReservedTenantSlug(pagina), pagina).toBe(true);
      expect(enderecoDaStronix({ pathname: `/${pagina}/stronix-academia/abc`, host: STRONILEAD }), pagina).toBe(true);
      expect(enderecoDaStronix({ pathname: `/${pagina}/power-club/abc`, host: GESTAO }), pagina).toBe(false);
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

// Bug de 28/12/2026: quem abria o link de indicação da STRONIX via "STRONILEAD" e o ícone dele
// na aba, porque só o app logado trocava os dois.
describe('a aba nas páginas por link', () => {
  afterEach(() => vi.unstubAllGlobals());
  const index = readFileSync('index.html', 'utf8');
  const abrir = (pathname, academia) => {
    vi.stubGlobal('window', { location: { pathname, host: STRONILEAD } });
    const icone = { href: '/favicon.svg', setAttribute(k, v) { this[k] = v; } };
    const doc = { title: 'STRONILEAD', querySelector: () => icone };
    vestirAba(doc, academia);
    return [doc.title, icone.href];
  };

  it('a da STRONIX abre com o nome e o símbolo dela', () => {
    expect(abrir('/i/stronix-academia')).toEqual([NOME_DA_STRONIX, ICONE_DA_STRONIX]);
    expect(abrir('/', 'stronix-crm-app')).toEqual([NOME_DA_STRONIX, ICONE_DA_STRONIX]);
  });

  it('a das outras academias não muda', () => {
    expect(abrir('/i/power-club')).toEqual(['STRONILEAD', '/favicon.svg']);
    expect(abrir('/', 'power-club')).toEqual(['STRONILEAD', '/favicon.svg']);
  });

  it('o HTML que o WhatsApp lê não fala do Stronilead', () => {
    const html = htmlDaStronix(index);
    expect(html).toContain(`<title>${NOME_DA_STRONIX}</title>`);
    expect(html).toContain(`href="${ICONE_DA_STRONIX}"`);
    expect(html).not.toMatch(/stronilead|favicon\.svg/i);
  });

  it('a Vercel entrega esse HTML só nos endereços da STRONIX', () => {
    const regras = JSON.parse(readFileSync('vercel.json', 'utf8')).rewrites
      .map(({ source, destination }) => ({ re: new RegExp(`^${source.replace('/:resto*', '(?:/.*)?')}$`), destination }));
    const destino = (caminho) => regras.find(({ re }) => re.test(caminho))?.destination;
    for (const academia of ['stronix-academia', 'stronix-crm-app']) {
      for (const caminho of [`/${academia}`, `/${academia}/agenda`, ...PAGINAS_POR_LINK.flatMap((p) => [`/${p}/${academia}`, `/${p}/${academia}/abc`])]) {
        expect(destino(caminho), caminho).toBe('/stronix.html');
      }
    }
    for (const caminho of ['/', '/i/power-club', '/power-club/agenda', '/stronix-academia-2', '/recuperar-senha']) expect(destino(caminho), caminho).toBe('/index.html');
    expect(destino('/api/zap')).toBeUndefined();
  });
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
