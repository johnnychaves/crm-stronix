// @vitest-environment jsdom
// O LancarContrato decide entre a gaveta e o ContractModal de hoje pelo módulo Stronix 2.0,
// com as mesmas props. A ficha, o Pipeline e a Meta Diária só importam este componente.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../contractsWrites.js', () => ({ commitMatricula: vi.fn(async () => ({ titulos: [] })) }));
const { LancarContrato } = await import('../../modals/LancarContrato.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const planos = [{ id: 'p1', name: 'Plano', value: 600, durationMonths: 3, active: true, order: 1 }];
let root = null;
async function montar(tenantModules, mode = 'matricula') {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { planos, contratos: [], adicionais: [], modalities: [] } },
      h(LancarContrato, { appUser: { id: 'u', name: 'U', authUid: 'a', tenantModules }, db: {}, lead: { id: 'l', name: 'Rafael' }, mode, usersList: [], onClose: () => {}, onDone: () => {} }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
});

describe('LancarContrato', () => {
  it('com o módulo Stronix 2.0, abre a janela em passos', async () => {
    await montar(['faltosos']);
    expect(document.body.querySelector('[role="dialog"]').textContent).toContain('Qual é o plano?');
    expect(document.body.querySelector('input[aria-label="Buscar plano"]')).not.toBeNull();
  });

  it('sem o módulo, abre o ContractModal de hoje', async () => {
    await montar([]);
    expect(document.body.querySelector('[role="dialog"]').textContent).toContain('Matricular cliente');
    expect(document.body.querySelector('input[aria-label="Buscar plano"]')).toBeNull();
  });

  it('na renovação, abre o modal de hoje sem o módulo e a janela em passos com ele', async () => {
    await montar(undefined, 'renovacao');
    expect(document.body.querySelector('[role="dialog"]').textContent).toContain('Renovar contrato');
    await act(async () => { root.unmount(); });
    root = null;
    document.body.innerHTML = '';
    await montar(['faltosos'], 'renovacao');
    expect(document.body.querySelector('[role="dialog"]').textContent).toContain('Renovar');
    expect(document.body.querySelector('input[aria-label="Buscar plano"]')).not.toBeNull();
  });
});
