// @vitest-environment jsdom
// O passo "Responsável pela venda" da gaveta de lançamento: só o gestor o tem, com a regra
// do ContractModal (vendaResponsavel.js): o dono do lead marcado, a lista de quem vende e
// está ativo, a troca pede o motivo, e o responsável e a troca chegam ao commitMatricula. O
// consultor vê só o aviso de que a venda vai para o dono do lead, dentro do passo Valor.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../contractsWrites.js', () => ({ commitMatricula: vi.fn(async () => ({ titulos: [] })) }));
const { commitMatricula } = await import('../contractsWrites.js');
const { LancarContratoGaveta } = await import('../../modals/LancarContratoGaveta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const gestor = { id: 'gus', name: 'Gustavo Alves', authUid: 'uid-gus', role: 'admin', tenantModules: ['faltosos'] };
const carla = { id: 'carla', name: 'Carla Dias', authUid: 'uid-carla', role: 'consultant', tenantModules: ['faltosos'] };
const ana = { id: 'ana', name: 'Ana Souza', authUid: 'uid-ana', role: 'consultant', active: true };
const bia = { id: 'bia', name: 'Bia Lima', authUid: 'uid-bia', role: 'consultant', active: true };
const prof = { id: 'pro', name: 'Paulo Prof', authUid: 'uid-pro', role: 'professor', active: true };
const usersList = [ana, bia, prof, { id: 'off', name: 'Desligada', role: 'consultant', active: false }];
const planos = [{ id: 'flow', name: 'Flow', value: 1200, durationMonths: 6, active: true, order: 1, modalityIds: ['m-pil'] }];
const lead = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação', consultantId: 'ana', consultantName: 'Ana Souza', consultantAuthUid: 'uid-ana' };

let root = null;
async function montar(appUser) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 10, 10, 20));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { planos, contratos: [], adicionais: [], modalities: [] } },
      h(LancarContratoGaveta, { appUser, db: {}, lead, mode: 'matricula', usersList, onClose: () => {}, onDone: () => {} }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.clearAllMocks();
});

const campo = () => document.body.querySelector('[role="combobox"]');
const botao = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === t) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (el, v) => { await act(async () => { setValor.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
const trocarSelect = async (el, v) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('change', { bubbles: true })); }); };
const statusDoRodape = () => document.body.querySelector('[data-slot="lancar-status"]').textContent;
const select = () => document.body.querySelector('select[aria-label="Responsável pela venda"]');
const titulos = () => [...document.body.querySelectorAll('[data-passo]')].map((p) => p.getAttribute('data-passo'));
const irAoResponsavel = async () => {
  await clicar(campo());
  await clicar(document.body.querySelector('[role="option"]'));
  await clicar(botao('Continuar'));
  await clicar(botao('Continuar'));
  await clicar(botao('Configurar parcelas'));
};

describe('o passo Responsável pela venda', () => {
  it('o gestor o tem, entre o Valor e as Parcelas; o consultor não', async () => {
    await montar(gestor);
    expect(titulos()).toEqual(['Plano', 'Início', 'Valor e desconto', 'Responsável pela venda', 'Parcelas']);
    await act(async () => { root.unmount(); });
    root = null;
    document.body.innerHTML = '';
    await montar(carla);
    expect(titulos()).toEqual(['Plano', 'Início', 'Valor e desconto', 'Parcelas']);
  });

  it('mostra o dono do lead marcado e quem vende e está ativo, e o aviso de que a venda vai para ele', async () => {
    await montar(gestor);
    await irAoResponsavel();
    expect(select().value).toBe('ana');
    expect([...select().options].map((o) => o.textContent)).toEqual(['Ana Souza', 'Bia Lima']);
    expect(document.body.textContent).toContain('Esta venda vai para a meta de Ana Souza, responsável pelo lead.');
    expect(botao('Continuar').disabled).toBe(false);
  });

  it('trocar pede o motivo, mostra o aviso âmbar, e voltar ao dono apaga a troca', async () => {
    await montar(gestor);
    await irAoResponsavel();
    await trocarSelect(select(), 'bia');
    expect(document.body.textContent).toContain('Você está trocando o responsável pela venda: ela sai da meta de Ana Souza e vai para Bia Lima.');
    expect(botao('Continuar').disabled).toBe(true);
    expect(statusDoRodape()).toBe('Escreva o motivo da troca do responsável.');
    await digitar(document.body.querySelector('input[maxlength="200"]'), 'Ana de férias');
    expect(botao('Continuar').disabled).toBe(false);
    await trocarSelect(select(), 'ana');
    expect(document.body.querySelector('input[maxlength="200"]')).toBeNull();
    expect(botao('Continuar').disabled).toBe(false);
  });

  it('o responsável e a troca chegam ao commitMatricula', async () => {
    await montar(gestor);
    await irAoResponsavel();
    await trocarSelect(select(), 'bia');
    await digitar(document.body.querySelector('input[maxlength="200"]'), 'Ana de férias');
    await clicar(botao('Continuar'));
    await clicar(botao('Lançar e receber depois'));
    const a = commitMatricula.mock.calls[0][0];
    expect(a.responsavel).toEqual({ id: 'bia', name: 'Bia Lima', authUid: 'uid-bia' });
    expect(a.troca).toEqual({ deId: 'ana', deNome: 'Ana Souza', motivo: 'Ana de férias', porId: 'gus', porNome: 'Gustavo Alves' });
  });

  it('sem troca, grava o dono do lead e nenhuma troca', async () => {
    await montar(gestor);
    await irAoResponsavel();
    await clicar(botao('Continuar'));
    await clicar(botao('Lançar e receber depois'));
    const a = commitMatricula.mock.calls[0][0];
    expect(a.responsavel).toMatchObject({ id: 'ana', name: 'Ana Souza' });
    expect(a.troca).toBeNull();
  });

  it('o consultor vê só o aviso, dentro do passo Valor, quando a venda é do lead de outra pessoa', async () => {
    await montar(carla);
    await clicar(campo());
    await clicar(document.body.querySelector('[role="option"]'));
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    expect(document.body.querySelector('[data-passo="Valor e desconto"]').textContent).toContain('Esta venda vai para a meta de Ana Souza, responsável pelo lead.');
    expect(select()).toBeNull();
  });

  it('o consultor dono do lead não vê aviso nenhum', async () => {
    await montar({ ...ana, tenantModules: ['faltosos'] });
    await clicar(campo());
    await clicar(document.body.querySelector('[role="option"]'));
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    expect(document.body.textContent).not.toContain('Esta venda vai para a meta');
  });
});
