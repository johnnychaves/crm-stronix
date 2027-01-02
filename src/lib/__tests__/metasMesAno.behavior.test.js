// @vitest-environment jsdom
// O balão de mês e ano das Metas da academia (pedido do Johnny, 29/11/2026), em
// jsdom: o nome do mês abre o balão com o ano e os 12 meses, o mês aberto fica
// marcado, o mês com metas ganha o ponto (a leitura só roda com o balão
// aberto), as setas trocam o ano até dezembro do ano seguinte, e escolher um
// mês troca o endereço, fecha o balão e devolve o foco ao botão.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const m = vi.hoisted(() => ({ chamadas: [], comMetas: { 2026: ['2026-11', '2026-12'], 2027: ['2027-01'] } }));
vi.mock('../metas/metasWrites.js', () => ({ salvarMeta: vi.fn(async () => {}), copiarMesAnterior: vi.fn(async () => {}) }));
vi.mock('../../hooks/useMetasDoMes.js', () => ({ useMetasDoMes: ({ mes, active }) => ({ mes, metas: active ? [] : null, erro: false }) }));
vi.mock('../../hooks/useNiveisDaAcademia.js', () => ({ useNiveisDaAcademia: () => ({ niveis: [{ id: 'meta', nome: 'Meta' }], carregado: true, erro: false }) }));
vi.mock('../../hooks/useComissoes.js', () => ({ useComissoes: () => ({ config: null, regras: [], erro: false }) }));
vi.mock('../../hooks/useTitulosDoFit.js', () => ({ useTitulosDoFit: ({ active }) => (active ? [] : null) }));
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: () => [] }));
vi.mock('../../hooks/useMesesComMetas.js', () => ({
  useMesesComMetas: ({ ano, active }) => {
    m.chamadas.push({ ano, active });
    return active ? new Set(m.comMetas[ano] || []) : null;
  },
}));
const { MetasSection } = await import('../../views/settings/metas/MetasSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// O Popover do Radix mede o balão com o ResizeObserver, que o jsdom não tem.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const AGORA = new Date(2026, 10, 29, 10, 0);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
function Onde() {
  return h('output', { 'data-onde': '' }, useLocation().search);
}

let root = null;
async function montar() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/acad/configuracoes/metas'] },
      h(ToastContext.Provider, { value: toast },
        h(MetasSection, { db: {}, appUser: { id: 'g1', name: 'Johnny', role: 'admin' }, planos: [], usersList: [], agora: AGORA }),
        h(Onde))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  m.chamadas = [];
});

const gatilho = () => document.body.querySelector('button[aria-label^="Escolher o mês"]');
const mesDoBalao = (nome) => [...document.body.querySelectorAll('ul[aria-label^="Meses de"] button')].find((b) => b.getAttribute('aria-label').startsWith(nome));
const clicar = async (el) => { expect(el).toBeTruthy(); await act(async () => { el.click(); }); };
const endereco = () => document.body.querySelector('[data-onde]').textContent;

describe('o balão de mês e ano das Metas', () => {
  it('abre com o ano do mês aberto, o mês marcado e o ponto nos meses com metas', async () => {
    await montar();
    expect(m.chamadas.every((c) => !c.active)).toBe(true);
    await clicar(gatilho());
    expect(document.body.querySelector('ul[aria-label="Meses de 2026"]')).toBeTruthy();
    expect(document.body.querySelectorAll('ul[aria-label="Meses de 2026"] button')).toHaveLength(12);
    expect(mesDoBalao('Novembro de 2026').getAttribute('aria-pressed')).toBe('true');
    expect(mesDoBalao('Novembro de 2026').getAttribute('aria-label')).toBe('Novembro de 2026, com metas');
    expect(mesDoBalao('Outubro de 2026').getAttribute('aria-label')).toBe('Outubro de 2026');
    expect(m.chamadas.at(-1)).toEqual({ ano: 2026, active: true });
    // A janela começa em novembro de 2025: o mês antes dele fica desligado.
    await clicar(document.body.querySelector('button[aria-label="Ano anterior"]'));
    expect(mesDoBalao('Outubro de 2025').disabled).toBe(true);
    expect(mesDoBalao('Novembro de 2025').disabled).toBe(false);
    expect(document.body.querySelector('button[aria-label="Ano anterior"]').disabled).toBe(true);
  });

  it('troca de ano até dezembro do ano seguinte, escolhe o mês e devolve o foco ao botão', async () => {
    await montar();
    await clicar(gatilho());
    await clicar(document.body.querySelector('button[aria-label="Ano seguinte"]'));
    expect(document.body.querySelector('ul[aria-label="Meses de 2027"]')).toBeTruthy();
    expect(mesDoBalao('Janeiro de 2027').getAttribute('aria-label')).toBe('Janeiro de 2027, com metas');
    expect(document.body.querySelector('button[aria-label="Ano seguinte"]').disabled).toBe(true);
    await clicar(mesDoBalao('Dezembro de 2027'));
    expect(endereco()).toBe('?mes=2027-12');
    expect(document.body.querySelector('ul[aria-label^="Meses de"]')).toBe(null);
    expect(document.activeElement).toBe(gatilho());
    expect(gatilho().textContent).toBe('Dezembro de 2027');
    // A seta da direita para no último mês da janela.
    expect(document.body.querySelector('button[aria-label="Mês seguinte"]').disabled).toBe(true);
  });
});
