// @vitest-environment jsdom
// O "Quer cancelar" da ficha: o item do menu, o motivo obrigatório e a recusa
// do servidor na própria janela.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

vi.mock('../cancelamentoApi.js', () => ({ marcarQuerCancelar: vi.fn(async () => ({ ok: true })) }));
const { marcarQuerCancelar } = await import('../cancelamentoApi.js');
const { QuerCancelarModal } = await import('../../modals/QuerCancelarModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const toast = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
let root;
const onClose = vi.fn();
async function abrir() {
  const el = document.body.appendChild(document.createElement('div'));
  root = createRoot(el);
  await act(async () => root.render(h(ToastContext.Provider, { value: toast }, h(QuerCancelarModal, { lead: { id: 'l1', name: 'Bia Lima' }, onClose }))));
}
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const clicar = (texto) => act(async () => { botao(texto).click(); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; vi.clearAllMocks(); });

describe('Quer cancelar', () => {
  it('só avisa a coordenação com o motivo escolhido', async () => {
    await abrir();
    await clicar('Avisar a coordenação');
    expect(marcarQuerCancelar).not.toHaveBeenCalled();
    await clicar('Falta de tempo');
    await clicar('Avisar a coordenação');
    expect(marcarQuerCancelar).toHaveBeenCalledWith({ leadId: 'l1', motivo: 'tempo', observacao: '' });
    expect(onClose).toHaveBeenCalledOnce();
  });
  it('a recusa fica na janela', async () => {
    marcarQuerCancelar.mockRejectedValueOnce(new Error('Já tem uma conversa aberta com esse aluno.'));
    await abrir();
    await clicar('Financeiro');
    await clicar('Avisar a coordenação');
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Já tem uma conversa aberta com esse aluno.');
  });
});
