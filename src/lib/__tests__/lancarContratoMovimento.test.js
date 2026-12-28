// @vitest-environment jsdom
// O movimento da janela Lançar contrato: o total CONTA até o valor novo (só quando o valor
// muda, e não com movimento reduzido), e a troca de passo respeita o movimento reduzido.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { useContagemAte } from '../../hooks/useContagemAte.js';
import { TotalQueConta } from '../../components/lancar/lancarPassos.jsx';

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

describe('o total do resumo', () => {
  it('mostra o número que conta escondido do leitor de tela e o valor final em sr-only', async () => {
    prepara({ reduzido: false });
    await renderiza(h(TotalQueConta, { total: 0 }));
    await act(async () => { root.render(h(TotalQueConta, { total: 2484 })); });
    const total = document.body.querySelector('[data-slot="resumo-total"]');
    expect(total.querySelector('[aria-hidden="true"]').textContent).toBe('R$ 0,00');
    expect(total.querySelector('.sr-only').textContent).toBe('R$ 2.484,00');
    await quadro(2000);
    expect(total.querySelector('[aria-hidden="true"]').textContent).toBe('R$ 2.484,00');
  });
});

describe('a troca de passo', () => {
  it('só usa animação que o bloco de movimento reduzido desliga', () => {
    const aqui = path.dirname(fileURLToPath(import.meta.url));
    const ler = (p) => readFileSync(path.resolve(aqui, p), 'utf8');
    const css = ler('../../index.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const guarda = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(guarda).toContain('[class*="animate-in"]');
    const fontes = ['../../modals/LancarContratoGaveta.jsx', ...readdirSync(path.resolve(aqui, '../../components/lancar')).filter((f) => f.endsWith('.jsx')).map((f) => `../../components/lancar/${f}`)].map(ler).join('\n');
    expect([...new Set(fontes.match(/\banimate-[\w-]+/g))]).toEqual(['animate-in']);
  });
});

describe('as colunas no celular', () => {
  const aqui = path.dirname(fileURLToPath(import.meta.url));
  const ler = (p) => readFileSync(path.resolve(aqui, p), 'utf8');
  it('a janela em passos só ganha a coluna do resumo com largura para ela', () => {
    expect(ler('../../modals/LancarContratoGaveta.jsx')).toContain('md:grid-cols-[minmax(0,1fr)_280px]');
  });
  it('o ContractModal, do Stronilead, mantém os três cartões de início lado a lado', () => {
    expect(ler('../../modals/ContractModal.jsx')).toContain("'grid gap-2.5', startOptions.length === 3 ? 'grid-cols-3' : 'grid-cols-2'");
  });
});
