// @vitest-environment jsdom
// O menu e o topo no visual novo da STRONIX Gestão (Johnny, 27/12/2026): a
// casca troca só o desenho. O item aceso, o balão "Novo" e o endereço de cada
// item valem nos dois produtos, e o Stronilead continua com o menu dele. Na
// Gestão, o grupo fechado também sai do Tab.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { SCREENS } from '../routes.js';
import { CascaDaGestao, colunaDoMenu, telaComVisualNovo } from '../../components/layout/cascaDaGestao.js';
import { SidebarGroup, SidebarItem, SidebarSubItem } from '../../components/layout/Sidebar.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz, caixa;
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });
function monta(gestao, ...filhos) {
  caixa = document.body.appendChild(document.createElement('div'));
  raiz = createRoot(caixa);
  act(() => raiz.render(h(MemoryRouter, null, h(CascaDaGestao.Provider, { value: gestao }, ...filhos))));
}
const icon = h('svg');

describe.each([['STRONIX Gestão', true], ['Stronilead', false]])('o menu: %s', (_, gestao) => {
  it('o item aceso é um link com aria-current e o número dele', () => {
    monta(gestao, h(SidebarItem, { key: 1, icon, label: 'Clientes', active: true, badge: 23, href: '/acad/clientes' }), h(SidebarItem, { key: 2, icon, label: 'Pipeline', href: '/acad/pipeline' }));
    const [clientes, pipeline] = caixa.querySelectorAll('a');
    expect(clientes.getAttribute('href')).toBe('/acad/clientes');
    expect(clientes.getAttribute('aria-current')).toBe('page');
    expect(clientes.textContent).toBe('Clientes23');
    expect(pipeline.hasAttribute('aria-current')).toBe(false);
  });

  it('o balão "Novo" é irmão do link, nunca filho', () => {
    monta(gestao, h(SidebarItem, { key: 1, icon, label: 'Clube', href: '/acad/clube', novo: h('button', { type: 'button', id: 'novo' }, 'Novo') }));
    expect(caixa.querySelector('#novo').closest('a')).toBeNull();
  });
});

describe('a casca', () => {
  it('o grupo fechado tira os submenus do Tab', () => {
    const onToggle = vi.fn();
    const grupo = (open) => h(SidebarGroup, { key: 1, icon, label: 'Financeiro', open, onToggle }, h(SidebarSubItem, { label: 'Contas a receber', badge: 14, badgeTexto: 'clientes em atraso', href: '/acad/financeiro' }));
    monta(true, grupo(false));
    const botao = caixa.querySelector('button');
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    expect(caixa.querySelector('a').closest('[inert]')).not.toBeNull();
    act(() => botao.click());
    expect(onToggle).toHaveBeenCalledTimes(1);
    act(() => raiz.render(h(MemoryRouter, null, h(CascaDaGestao.Provider, { value: true }, grupo(true)))));
    expect(caixa.querySelector('button').getAttribute('aria-expanded')).toBe('true');
    expect(caixa.querySelector('a').closest('[inert]')).toBeNull();
    expect(caixa.querySelector('a').textContent).toContain('clientes em atraso');
  });

  it('só a Gestão tem o desenho novo', () => {
    const item = h(SidebarItem, { key: 1, icon, label: 'Clientes', active: true, href: '/acad/clientes' });
    monta(false, item);
    expect(caixa.querySelector('a').className).toContain('bg-brand-600');
    act(() => raiz.render(h(MemoryRouter, null, h(CascaDaGestao.Provider, { value: true }, item))));
    expect(caixa.querySelector('a').className).not.toContain('brand');
  });

  it('a gaveta fechada do celular sai do Tab, e no computador a coluna fica sempre à vista', () => {
    monta(true);
    expect(colunaDoMenu(false).split(' ')).toEqual(expect.arrayContaining(['invisible', 'lg:visible']));
    expect(colunaDoMenu(true).split(' ')).not.toContain('invisible');
  });

  it('as telas prontas trazem o próprio título, e as outras seguem com o do topo', () => {
    monta(true);
    for (const tela of ['kanban', 'clientes']) {
      expect(telaComVisualNovo(tela), tela).toBe(true);
      expect(SCREENS[tela], tela).toBeTruthy();
    }
    expect(telaComVisualNovo('financeiro')).toBe(false);
  });
});
