// @vitest-environment jsdom
// Encerrar o freepass: a janela diz o que muda e quantas aulas continuam marcadas.
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EncerrarFreepassModal } from '../../modals/EncerrarFreepassModal.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const freepass = { id: 'f1', typeName: 'Freepass Pilates', modalidadeName: 'Pilates' };
const amanha = new Date(Date.now() + 86400000);
const ontem = new Date(Date.now() - 86400000);
const aulas = [
  { id: 'a1', freepassId: 'f1', status: 'agendada', scheduledFor: amanha },
  { id: 'a2', freepassId: 'f1', status: 'agendada', scheduledFor: ontem },
  { id: 'a3', freepassId: 'f1', status: 'cancelada', scheduledFor: amanha },
  { id: 'a4', freepassId: 'outro', status: 'agendada', scheduledFor: amanha },
];
let root;
const montar = async (props) => {
  const el = document.body.appendChild(document.createElement('div'));
  root = createRoot(el);
  await act(async () => { root.render(h(EncerrarFreepassModal, { nome: 'Ana Lima', freepass, onConfirmar: vi.fn(), onFechar: vi.fn(), ...props })); });
};
const botao = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ''; });

describe('Encerrar o freepass', () => {
  it('avisa só das aulas deste freepass que ainda vão acontecer', async () => {
    await montar({ aulas });
    expect(document.body.textContent).toContain('Uma aula continua marcada');
  });

  it('sem aula marcada não avisa, e o botão encerra', async () => {
    const onConfirmar = vi.fn();
    await montar({ onConfirmar });
    expect(document.body.textContent).not.toContain('continua marcada');
    await act(async () => { botao('Encerrar hoje').click(); });
    expect(onConfirmar).toHaveBeenCalledTimes(1);
  });

  it('gravando, o segundo clique não encerra de novo', async () => {
    const onConfirmar = vi.fn();
    await montar({ onConfirmar, salvando: true });
    await act(async () => { botao('Encerrar hoje').click(); });
    expect(onConfirmar).not.toHaveBeenCalled();
  });
});
