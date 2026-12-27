// @vitest-environment jsdom
// O trilho aberto das Configurações, o do Stronix 2.0 (spec
// 2026-11-28-contratos-e-configuracoes, mockup A), em uso (jsdom), sem
// Firebase. Os grupos são títulos à vista, sem abrir e fechar, a busca filtra
// pelo nome, o item aceso leva aria-current, o número só aparece onde há o que
// fazer e Contratos leva o selo Novo até 28/12/2026. O trilho de antes é o
// settingsRail.behavior.test.js.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { SETTINGS_SECTIONS } from '../routes.js';
import { settingsRailGroups } from '../settingsRail.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const { SettingsRail } = await import('../../views/settings/SettingsRail.jsx');

const hrefOf = (item) => (item.screen ? `/acad/${item.screen}` : `/acad/configuracoes/${SETTINGS_SECTIONS[item.id]}`);
const groups = settingsRailGroups(false, ['faltosos']);

let root = null;
let container = null;
let avisos = [];
async function montar(extra = {}) {
  const el = h(MemoryRouter, { initialEntries: ['/acad/configuracoes/contratos'] },
    h(SettingsRail, { aberto: true, groups, section: 'contratos', summaries: {}, counts: { sources: 1 }, hrefOf, onSection: vi.fn(), ...extra }));
  if (!root) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  }
  await act(async () => { root.render(el); });
}
// Aviso do React ou do Radix é defeito: derruba o teste.
beforeEach(() => {
  avisos = [];
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T12:00:00'));
  vi.spyOn(console, 'error').mockImplementation((...args) => { avisos.push(args.map(String).join(' ')); });
  vi.spyOn(console, 'warn').mockImplementation((...args) => { avisos.push(`aviso: ${args.map(String).join(' ')}`); });
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  container = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  expect(avisos).toEqual([]);
});

const nav = () => container.querySelector('nav');
const links = () => [...nav().querySelectorAll('a')];
const item = (texto) => links().find((a) => a.textContent.includes(texto));
const busca = () => nav().querySelector('input[type="search"]');
// O React guarda o valor do input por trás do setter do DOM: o valor tem de
// passar pelo setter do protótipo para o onChange enxergar a mudança.
const digitar = async (texto) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    set.call(busca(), texto);
    busca().dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('trilho aberto do Stronix 2.0', () => {
  it('os grupos são títulos à vista, sem botão de abrir e fechar', async () => {
    await montar();
    expect(nav().getAttribute('aria-label')).toBe('Seções das Configurações');
    expect(nav().querySelector('[aria-expanded]')).toBeNull();
    expect([...nav().querySelectorAll('h3')].map((t) => t.textContent))
      .toEqual(['Academia', 'Equipe', 'Administrativo', 'CRM', 'Dia a dia', 'Conexões', 'Manutenção da base']);
    expect(item('Visão geral')).toBeUndefined();
    expect(item('Plano & faturas')).toBeUndefined();
    expect(item('Origens').getAttribute('href')).toBe('/acad/configuracoes/origens');
    expect(item('Contratos').getAttribute('href')).toBe('/acad/configuracoes/contratos');
  });

  it('o item aceso leva aria-current, e Contratos mostra o selo Novo', async () => {
    await montar();
    expect(item('Contratos').getAttribute('aria-current')).toBe('page');
    expect(item('Contratos').textContent).toContain('Novo');
    expect(item('Origens').hasAttribute('aria-current')).toBe(false);
    // Os itens que levam o selo agora.
    expect(links().filter((a) => a.textContent.includes('Novo')).map((a) => a.textContent)).toEqual([
      expect.stringContaining('Perfis de acesso'), expect.stringContaining('Contratos'), expect.stringContaining('Modelos de contrato'),
      expect.stringContaining('Cadastro obrigatório'),
    ]);
  });

  it('depois de 28/12/2026 o selo some', async () => {
    vi.setSystemTime(new Date('2026-12-29T09:00:00'));
    await montar();
    expect(item('Contratos').textContent).not.toContain('Novo');
  });

  it('com o que fazer, o número toma o lugar do selo e diz isso ao leitor de tela', async () => {
    await montar({ counts: { sources: 1, contratos: 2 } });
    const numero = (texto) => item(texto).querySelector('em');
    expect(numero('Origens').textContent).toBe('1');
    expect(numero('Origens').getAttribute('aria-label')).toBe('1 pede ação');
    expect(numero('Contratos').getAttribute('aria-label')).toBe('2 pedem ação');
    expect(item('Contratos').textContent).not.toContain('Novo');
    expect(numero('Etiquetas')).toBeNull();
  });

  it('a busca filtra pelo nome, sem acento, e diz quando não acha nada', async () => {
    await montar();
    expect(busca().getAttribute('placeholder')).toBe('Buscar configuração');
    expect(busca().closest('label').textContent).toContain('Buscar configuração');
    await digitar('orig');
    expect(links().map((a) => a.textContent)).toEqual(['Origens1']);
    expect([...nav().querySelectorAll('h3')].map((t) => t.textContent)).toEqual(['CRM']);
    await digitar('conexoes');
    expect(links().map((a) => a.getAttribute('href'))).toEqual(['/acad/configuracoes/stronizap', '/acad/configuracoes/catraca', '/acad/configuracoes/stronix-coach', '/acad/configuracoes/stronix-tv', '/acad/configuracoes/stronix-pay']);
    await digitar('zzz');
    expect(links()).toHaveLength(0);
    expect(nav().textContent).toContain('Nenhuma configuração com esse nome.');
    await digitar('');
    expect(links()).toHaveLength(groups.flatMap((g) => g.items).length);
  });

  it('o clique simples chama onSection com o id da seção nova', async () => {
    const onSection = vi.fn();
    await montar({ onSection });
    await act(async () => { item('Motivos de perda').click(); });
    expect(onSection).toHaveBeenCalledWith('loss');
  });
});
