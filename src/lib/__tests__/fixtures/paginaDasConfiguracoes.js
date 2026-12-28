// Monta uma página das Configurações da Gestão como a casca a monta: com os
// avisos, a configuração da academia, o endereço e o lugar ao lado do título,
// onde a página põe a chave que a liga.
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { CascaDasConfiguracoes } from '../../../components/layout/cascaDaGestao.js';
import { GeneralConfigContext } from '../../../contexts/GeneralConfigContext.jsx';
import { ToastContext } from '../../../contexts/ToastContext.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
export const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };

let root = null;
export async function montar(Pagina, props = {}, config = {}) {
  const lugar = document.body.appendChild(document.createElement('div'));
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, null, h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: config },
      h(CascaDasConfiguracoes.Provider, { value: { lugar } }, h(Pagina, { db: {}, ...props }))))));
  });
}
export async function desmontar() {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  Object.values(toast).forEach((f) => f.mockClear());
}

export const tela = () => document.body.textContent;
export const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
// O controle com esse nome: o bloco que o contém pode ter o mesmo rótulo.
export const rotulado = (nome) => document.querySelector(['button', 'input', 'a'].map((t) => `${t}[aria-label="${nome}"]`).join());
export const clicar = (el) => act(async () => { el.click(); });
export const janela = () => document.querySelector('[role="dialog"][data-state="open"]');
export const naJanela = (texto) => clicar([...janela().querySelectorAll('button')].find((b) => b.textContent.trim() === texto));
export const digitar = (el, texto) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, texto);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
export const sair = (el) => act(async () => { el.focus(); el.blur(); });
