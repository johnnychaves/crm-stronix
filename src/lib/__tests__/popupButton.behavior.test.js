// @vitest-environment jsdom
// O botão dos pop-ups (PopupButton): desligado é aria-disabled, e não
// disabled, para o botão continuar no Tab e o foco não cair no body quando ele
// trava durante a gravação. O clique desligado não chama o onClick.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { PopupButton } from '../../components/dailygoal/popup/PopupShell.jsx';
import { desligado } from './fixtures/desligado.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root = null;
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
});

describe('PopupButton', () => {
  it('desligado fica no Tab, não chama o onClick e não tira o foco', async () => {
    const onClick = vi.fn();
    root = createRoot(document.body.appendChild(document.createElement('div')));
    const render = (disabled) => act(async () => { root.render(h(PopupButton, { onClick, disabled }, 'Salvar')); });
    await render(false);
    const b = document.body.querySelector('button');
    expect(desligado(b)).toBe(false);
    b.focus();
    await render(true);
    expect(desligado(b)).toBe(true);
    expect(document.activeElement).toBe(b);
    await act(async () => { b.click(); });
    expect(onClick).not.toHaveBeenCalled();
    await render(false);
    await act(async () => { b.click(); });
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
