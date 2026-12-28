// @vitest-environment jsdom
// O que não é tela no visual novo da Gestão: os avisos rápidos e os avisos de erro. O
// Stronilead continua com o desenho dele.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement as h, act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { AppErrorBoundary, ModalErrorBoundary } from '../../components/ErrorBoundary.jsx';
import { CascaDaGestao } from '../../components/layout/cascaDaGestao.js';
import { ToastProvider, useToast } from '../../contexts/ToastContext.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root = null;
async function montar(arvore) {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c, { onCaughtError: () => {} });
  await act(async () => { root.render(arvore); });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); document.body.innerHTML = ''; vi.useRealTimers(); });

function Avisa({ gestao }) {
  const toast = useToast();
  useEffect(() => { toast.vestirGestao(gestao); toast.error('Não deu para salvar.'); }, [toast, gestao]);
  return null;
}
function Quebra() { throw new Error('quebrou'); }

describe('avisos rápidos', () => {
  it.each([[true, 1], [false, 0]])('na Gestão (%s) usam o tema dela', async (gestao, quantos) => {
    await montar(h(ToastProvider, null, h(Avisa, { gestao })));
    const aviso = document.querySelector('[role=status]');
    expect(aviso.textContent).toContain('Não deu para salvar.');
    expect(document.querySelectorAll('.gestao').length).toBe(quantos);
    expect(aviso.getAttribute('data-assunto')).toBe(gestao ? 'grave' : null);
    await act(async () => { document.querySelector('[aria-label=Fechar]').click(); });
    expect(document.querySelector('[role=status]')).toBeNull();
  });
});

describe('avisos de erro', () => {
  it.each([[true], [false]])('a tela e a janela que travaram levam o tema só na Gestão (%s)', async (gestao) => {
    await montar(h(CascaDaGestao.Provider, { value: gestao }, h(AppErrorBoundary, null, h(Quebra)), h(ModalErrorBoundary, null, h(Quebra))));
    const tela = [...document.querySelectorAll('h2')].find((e) => e.textContent === 'Essa tela travou');
    expect(Boolean(tela.closest('.gestao'))).toBe(gestao);
    const janela = document.querySelector('[role=dialog]');
    expect(janela.textContent).toContain('Essa janela travou');
    expect(janela.classList.contains('gestao')).toBe(gestao);
  });
});
