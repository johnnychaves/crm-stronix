// Abre o menu "Mais ações" da janela Recebimento e escolhe um item, em jsdom.
// O Radix abre o menu pelo teclado, e o passo entra depois que ele fecha.
import { act } from 'react';

export const gatilhoDoMenu = () => document.body.querySelector('[aria-label="Mais ações do recebimento"]');

export async function abrirMenu() {
  const gatilho = gatilhoDoMenu();
  await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  return [...document.body.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent.trim());
}

export async function escolherNoMenu(texto) {
  await abrirMenu();
  const item = [...document.body.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.trim() === texto);
  await act(async () => { item.click(); });
  await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
}
