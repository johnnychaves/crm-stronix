// @vitest-environment jsdom
// O responsável pela venda no ContractModal de verdade (spec
// 2026-11-29-responsavel-pela-venda), em jsdom: o consultor que vende o lead de
// outra pessoa vê o aviso e não vê o campo; o gestor vê o campo com o dono do
// lead, e trocar mostra o aviso âmbar, pede o motivo e trava o Confirmar até
// haver motivo; a gravação recebe o responsável e a troca; sem o módulo, nada.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../contractsWrites.js', () => ({ commitMatricula: vi.fn(async () => ({ titulos: [] })) }));
const { commitMatricula } = await import('../contractsWrites.js');
const { ContractModal } = await import('../../modals/ContractModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d, hh = 0, mi = 0) => new Date(y, m - 1, d, hh, mi);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const MOD = ['faltosos'];
const bruno = { id: 'bruno', name: 'Bruno Lima', authUid: 'uid-bruno', role: 'consultant', tenantModules: MOD };
const ana = { id: 'ana', name: 'Ana Souza', authUid: 'uid-ana', role: 'consultant', tenantModules: MOD };
const gestor = { id: 'g1', name: 'Johnny', authUid: 'uid-g1', role: 'admin', tenantModules: MOD };
const usersList = [ana, bruno, gestor];
const planos = [{ id: 'p2', name: 'Flex', value: 199, durationMonths: 1, active: true, order: 1 }];
const lead = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação', consultantId: 'ana', consultantName: 'Ana Souza', consultantAuthUid: 'uid-ana' };

let root = null;
async function montar(appUser) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(D(2026, 12, 10, 10, 20));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { planos, contratos: [] } },
      h(ContractModal, { appUser, db: {}, onClose: () => {}, onDone: () => {}, lead, mode: 'matricula', usersList }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.clearAllMocks();
});

const aviso = () => document.body.querySelector('[data-slot="contract-responsavel"]');
const campo = () => document.body.querySelector('select[aria-label="Responsável pela venda"]');
const motivo = () => [...document.body.querySelectorAll('label')].find((l) => l.textContent.startsWith('Motivo da troca'))?.querySelector('input');
const rodape = () => document.body.querySelector('[data-slot="contract-footer"]');
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const plano = (nome) => [...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.includes(nome));
const clicar = async (el) => { await act(async () => { el.click(); }); };
const escolher = async (sel, v) => { await act(async () => { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); }); };
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (input, texto) => { await act(async () => { setValor.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); }); };

describe('o responsável pela venda no modal', () => {
  it('o consultor que vende o lead de outra pessoa vê o aviso e não vê o campo', async () => {
    await montar(bruno);
    expect(aviso().textContent).toBe('Esta venda vai para a meta de Ana Souza, responsável pelo lead.');
    expect(campo()).toBe(null);
  });

  it('o dono do lead não vê aviso', async () => {
    await montar(ana);
    expect(aviso()).toBe(null);
    expect(campo()).toBe(null);
  });

  it('o gestor troca o responsável: aviso âmbar, motivo obrigatório e a gravação com a troca', async () => {
    await montar(gestor);
    expect(campo().value).toBe('ana');
    expect(aviso().textContent).toBe('Esta venda vai para a meta de Ana Souza, responsável pelo lead.');
    await clicar(plano('Flex'));
    await escolher(campo(), 'bruno');
    expect(aviso().textContent).toBe('Você está trocando o responsável pela venda: ela sai da meta de Ana Souza e vai para Bruno Lima.');
    expect(rodape().textContent).toContain('Escreva o motivo da troca do responsável.');
    expect(botao('Confirmar matrícula').disabled).toBe(true);
    await digitar(motivo(), 'Fechou na recepção');
    expect(rodape().textContent).not.toContain('Escreva o motivo da troca do responsável.');
    expect(botao('Confirmar matrícula').disabled).toBe(false);
    await clicar(botao('Confirmar matrícula'));
    expect(commitMatricula).toHaveBeenCalledTimes(1);
    const args = commitMatricula.mock.calls[0][0];
    expect(args.responsavel).toEqual({ id: 'bruno', name: 'Bruno Lima', authUid: 'uid-bruno' });
    expect(args.troca).toEqual({ deId: 'ana', deNome: 'Ana Souza', motivo: 'Fechou na recepção', porId: 'g1', porNome: 'Johnny' });
  });

  it('sem o módulo, nada aparece e a venda grava como antes', async () => {
    await montar({ ...gestor, tenantModules: [] });
    expect(aviso()).toBe(null);
    expect(campo()).toBe(null);
    await clicar(plano('Flex'));
    await clicar(botao('Confirmar matrícula'));
    const args = commitMatricula.mock.calls[0][0];
    expect(args.responsavel).toBe(null);
    expect(args.troca).toBe(null);
  });
});
