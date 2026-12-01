// @vitest-environment jsdom
// As três janelas do Financeiro da academia (spec
// 2026-12-01-financeiro-contas-a-receber, "As janelas"), em jsdom: o rodapé
// diz o que falta, a gravação recebe o que foi digitado, a recusa aparece em
// role="alert" sem fechar a janela. As gravações e a busca de cliente são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

vi.mock('../financeiro/titulosWrites.js', () => ({
  trocarVencimento: vi.fn(async () => {}),
  renegociar: vi.fn(async () => ({ renegociacaoId: 'r1', ids: ['n1'] })),
  lancarCobranca: vi.fn(async ({ contratoId, descricao, rotulo, valorCentavos, vencimento }) => ({
    id: 'novo',
    titulo: { id: 'novo', leadId: 'l1', contratoId: contratoId ?? null, rotulo: contratoId ? rotulo : 'Avulsa', descricao, ordem: 1, valorCentavos, vencimento, status: 'aberto' },
  })),
  receberTitulos: vi.fn(async () => {}),
}));
vi.mock('../../components/profile/ReferrerPicker.jsx', () => ({
  ReferrerPicker: ({ onSelect }) => h('button', { type: 'button', onClick: () => onSelect({ id: 'l9', name: 'Paula Teixeira' }) }, 'Escolher Paula'),
}));

const writes = await import('../financeiro/titulosWrites.js');
const { TrocarVencimentoModal } = await import('../../modals/TrocarVencimentoModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

// 29/11/2026 às 15h de Brasília.
const AGORA = new Date(Date.UTC(2026, 10, 29, 18, 0));
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Carla Menezes' };
const appUser = { id: 'c1', name: 'Bia', role: 'consultant' };
const contrato = { id: 'k1', leadId: 'l1', planName: 'Clube+ Flow', status: 'ativo' };

let root = null;
async function montar(el) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(ToastContext.Provider, { value: toast }, el)); });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

const dialogo = () => document.body.querySelector('[role="dialog"]');
const botao = (texto) => [...dialogo().querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const status = () => dialogo().querySelector('[role="status"]').textContent;
const alerta = () => dialogo().querySelector('[role="alert"]')?.textContent || '';
const campo = (rotulo) => {
  const l = [...dialogo().querySelectorAll('label')].find((x) => x.textContent.trim().startsWith(rotulo));
  return l ? document.getElementById(l.htmlFor) : null;
};
const clicar = async (el) => { await act(async () => { el.click(); }); };
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
async function escrever(el, valor) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, 'value').set;
  await act(async () => {
    set.call(el, valor);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
}

describe('Trocar vencimento', () => {
  const titulo = { id: 't3', contratoId: 'k1', rotulo: '3 de 10', valorCentavos: 27390, vencimento: '2026-11-10', status: 'aberto' };
  const abrir = (extra = {}) => montar(h(TrocarVencimentoModal, { db: {}, lead, appUser, titulo, contrato, agora: AGORA, onClose: vi.fn(), onDone: vi.fn(), ...extra }));

  it('mostra o vencimento de hoje, pede a data e o motivo, e grava', async () => {
    const onDone = vi.fn();
    await abrir({ onDone });
    expect(dialogo().textContent).toContain('Clube+ Flow · Parcela 3 de 10, R$ 273,90');
    expect(dialogo().textContent).toContain('10/11/2026');
    expect(status()).toBe('Escolha o novo vencimento.');
    expect(botao('Trocar').disabled).toBe(true);
    await escrever(campo('Passa a vencer em'), '2026-11-28');
    expect(status()).toBe('O novo vencimento é hoje ou depois.');
    await escrever(campo('Passa a vencer em'), '2026-12-10');
    expect(status()).toBe('Escreva o motivo.');
    await escrever(campo('Motivo'), 'Cliente recebe o salário dia 10');
    expect(status()).toBe('');
    await clicar(botao('Trocar'));
    expect(writes.trocarVencimento.mock.calls[0][0]).toMatchObject({ titulo: { id: 't3' }, para: '2026-12-10', motivo: 'Cliente recebe o salário dia 10' });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a recusa do título que mudou aparece em alerta e a janela fica aberta', async () => {
    writes.trocarVencimento.mockRejectedValueOnce(Object.assign(new Error('Essa parcela mudou. Feche e abra de novo.'), { code: 'nao-aberto' }));
    const onDone = vi.fn();
    await abrir({ onDone });
    await escrever(campo('Passa a vencer em'), '2026-12-10');
    await escrever(campo('Motivo'), 'x');
    await clicar(botao('Trocar'));
    await esperar();
    expect(alerta()).toBe('Essa parcela mudou. Feche e abra de novo.');
    expect(dialogo()).not.toBeNull();
    expect(onDone).not.toHaveBeenCalled();
    expect(botao('Trocar').disabled).toBe(false);
  });
});
