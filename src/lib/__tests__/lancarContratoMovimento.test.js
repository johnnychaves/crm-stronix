// @vitest-environment jsdom
// O movimento da gaveta de lançamento: o total CONTA até o valor novo (só quando o valor
// muda, e não com movimento reduzido), e toda animação que a gaveta usa está no bloco de
// movimento reduzido do index.css.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { useContagemAte } from '../../hooks/useContagemAte.js';
import { ResumoRodape } from '../../components/lancar/ResumoRodape.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let fila = [];
let agora = 0;
const quadro = async (ms) => {
  agora += ms;
  const atual = fila;
  fila = [];
  await act(async () => { atual.forEach((cb) => cb(agora)); });
};
function prepara({ reduzido }) {
  fila = [];
  agora = 0;
  window.matchMedia = () => ({ matches: reduzido });
  window.requestAnimationFrame = (cb) => { fila.push(cb); return fila.length; };
  window.cancelAnimationFrame = () => {};
  vi.spyOn(performance, 'now').mockImplementation(() => agora);
}

let root = null;
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function Mostra({ valor }) {
  return h('b', { 'data-v': '' }, String(useContagemAte(valor)));
}
async function renderiza(el) {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => { root.render(el); });
  return () => c.querySelector('[data-v]').textContent;
}

describe('useContagemAte', () => {
  it('não conta na montagem, conta até o valor novo quando ele muda e para nele', async () => {
    prepara({ reduzido: false });
    const lido = await renderiza(h(Mostra, { valor: 100 }));
    expect(lido()).toBe('100');
    expect(fila).toHaveLength(0);
    await act(async () => { root.render(h(Mostra, { valor: 200 })); });
    expect(lido()).toBe('100');
    await quadro(100);
    const meio = Number(lido());
    expect(meio).toBeGreaterThan(100);
    expect(meio).toBeLessThan(200);
    await quadro(2000);
    expect(lido()).toBe('200');
  });

  it('um quadro com o relógio antes do começo não passa do valor de partida', async () => {
    prepara({ reduzido: false });
    const lido = await renderiza(h(Mostra, { valor: 100 }));
    await act(async () => { root.render(h(Mostra, { valor: 200 })); });
    const atual = fila;
    fila = [];
    await act(async () => { atual.forEach((cb) => cb(agora - 50)); });
    expect(Number(lido())).toBeGreaterThanOrEqual(100);
  });

  it('o mesmo valor de novo não anima', async () => {
    prepara({ reduzido: false });
    await renderiza(h(Mostra, { valor: 100 }));
    await act(async () => { root.render(h(Mostra, { valor: 100 })); });
    await act(async () => { root.render(h(Mostra, { valor: 100 })); });
    expect(fila).toHaveLength(0);
  });

  it('com movimento reduzido vai direto ao valor, sem quadro nenhum', async () => {
    prepara({ reduzido: true });
    const lido = await renderiza(h(Mostra, { valor: 100 }));
    await act(async () => { root.render(h(Mostra, { valor: 200 })); });
    expect(lido()).toBe('200');
    expect(fila).toHaveLength(0);
  });
});

describe('o total do rodapé', () => {
  it('mostra o número que conta escondido do leitor de tela e o valor final em sr-only', async () => {
    prepara({ reduzido: false });
    await renderiza(h(ResumoRodape, { total: 0, porMes: 0, semPlano: true, texto: 'x' }));
    await act(async () => { root.render(h(ResumoRodape, { total: 2484, porMes: 207, texto: 'x' })); });
    const total = document.body.querySelector('[data-slot="lancar-total"]');
    expect(total.querySelector('[aria-hidden="true"]').textContent).toBe('R$ 0,00');
    expect(total.querySelector('.sr-only').textContent).toBe('R$ 2.484,00');
    await quadro(2000);
    expect(total.querySelector('[aria-hidden="true"]').textContent).toBe('R$ 2.484,00');
  });
});

describe('as animações da gaveta estão no bloco de movimento reduzido', () => {
  const css = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const guarda = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  const ANIMACOES = ['step-reveal', 'pop', 'sum-in', 'check-pop', 'recebe-entra'];
  const raiz = `${path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')}/`;
  const arquivos = [
    `${raiz}modals/LancarContratoGaveta.jsx`,
    ...readdirSync(`${raiz}components/lancar`).filter((f) => f.endsWith('.jsx')).map((f) => `${raiz}components/lancar/${f}`),
  ];
  const usadas = new Set();
  for (const a of arquivos) {
    const fonte = readFileSync(a, 'utf8');
    for (const c of ANIMACOES) if (new RegExp(`[\\s'"\`]${c}[\\s'"\`]`).test(fonte)) usadas.add(c);
  }

  it.each(ANIMACOES)('%s está na guarda', (c) => {
    expect(guarda).toContain(`.${c}`);
  });
  it('a gaveta usa o passo que abre, o cartão do plano, o visto, a linha feita e a lista de títulos', () => {
    expect([...usadas].sort()).toEqual(['check-pop', 'pop', 'recebe-entra', 'step-reveal', 'sum-in']);
  });
});
