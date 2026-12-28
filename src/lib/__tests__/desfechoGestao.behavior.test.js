// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../firebase.js', () => ({ db: {}, auth: {}, storage: {} }));
vi.mock('../contractsWrites.js', () => ({ commitContractPatch: vi.fn(async () => {}) }));
vi.mock('../agenda/aulasGravadas.js', async (o) => ({ ...(await o()), aulasDoAluno: vi.fn(async () => []) }));

import { commitContractPatch } from '../contractsWrites.js';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { ContractOutcomeModal } from '../../modals/ContractOutcomeModal.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const D = (a, m, d) => new Date(a, m - 1, d);
const toast = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
const gestor = { id: 'g1', name: 'Ana', authUid: 'uid-g', role: 'admin', tenantModules: ['faltosos'] };
const start = { id: 'k1', leadId: 'l1', planName: 'Start', value: 1200, durationMonths: 12, status: 'ativo', startsAt: D(2026, 3, 1), endsAt: D(2027, 3, 1) };
const renovacao = { ...start, id: 'k2', planName: 'Flow', value: 1788, renewedFromId: 'k1', startsAt: D(2027, 3, 2), endsAt: D(2028, 3, 2) };
const lead = { id: 'l1', name: 'Marina Prado', currentContractId: 'k1', currentPlanName: 'Start', currentContractStatus: 'ativo', currentContractStartsAt: start.startsAt, currentContractEndsAt: start.endsAt };
const parcela = (id, valorCentavos) => ({ id, contratoId: 'k1', status: 'aberto', valorCentavos, vencimento: '2027-01-10' });

let root = null;
const montar = async (props = {}) => {
  const box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(GeneralConfigContext.Provider, { value: { contratos: [start, renovacao], planos: [], financeiro: {} } },
        h(ContractOutcomeModal, { lead, appUser: gestor, db: {}, contract: start, action: 'cancelar', titulos: [], onClose: () => {}, onDone: () => {}, ...props }))));
  });
};
const texto = () => document.body.textContent;
const botao = (rotulo) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === rotulo);
const clicar = async (rotulo) => {
  expect(botao(rotulo), `botão "${rotulo}"`).toBeTruthy();
  await act(async () => { botao(rotulo).click(); });
};
const digitar = async (id, valor) => {
  const campo = document.getElementById(id);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(campo, valor);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const principal = () => commitContractPatch.mock.calls[0][0];

describe('cancelar e reativar na Gestão', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 12) }); });
  afterAll(() => { vi.useRealTimers(); });
  afterEach(async () => { await act(async () => { root?.unmount(); }); document.body.innerHTML = ''; root = null; vi.clearAllMocks(); });

  it('nenhum motivo vem marcado, e o Outro pede a frase', async () => {
    await montar();
    expect(botao('Cancelar contrato').getAttribute('aria-disabled')).toBe('true');
    expect(texto()).toContain('Escolha o motivo.');
    await clicar('Outro');
    expect(texto()).toContain('Qual foi o motivo?');
    expect(botao('Cancelar contrato').getAttribute('aria-disabled')).toBe('true');
    await digitar('contract-cancel-note', 'Foi morar no exterior');
    await clicar('Cancelar contrato');
    expect(principal().registro.motivo).toBe('Outro · Foi morar no exterior');
  });

  it('a chave decide se as parcelas em aberto saem junto', async () => {
    await montar({ titulos: [parcela('t1', 10000), parcela('t2', 15000)] });
    expect(texto()).toContain('Cancelar as 2 parcelas em aberto');
    expect(texto()).toMatch(/R\$\s250,00 deixam de ser cobrados/);
    await act(async () => { document.querySelector('[role="switch"]').click(); });
    expect(texto()).toMatch(/R\$\s250,00 continuam em aberto/);
    await clicar('Preço');
    await clicar('Cancelar contrato');
    expect(principal().titulosCancelados).toEqual([]);
  });

  it('oferece avisar a coordenação só a quem ainda dá para conversar', async () => {
    const onConversar = vi.fn();
    await montar({ onConversar });
    await clicar('Ainda dá para conversar? Avisar a coordenação');
    expect(onConversar).toHaveBeenCalledTimes(1);
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar();
    expect(texto()).not.toContain('Avisar a coordenação');
  });

  it('a renovação que não começou é desfeita, com o que continua valendo à vista', async () => {
    await montar({ contract: renovacao, lead: { ...lead, currentContractId: 'k2', currentPlanName: 'Flow' } });
    expect(texto()).toContain('Começaria em02/03/2027');
    expect(texto()).toContain('volta ao contrato em uso (Start');
    await clicar('Preço');
    await clicar('Cancelar a renovação');
    expect(principal().registro.acao).toBe('cancelarRenovacao');
    expect(principal().linkedContractId).toBeNull();
  });

  it('reativar mostra os dias parados e o fim novo, e recusa o dia que não chegou', async () => {
    await montar({ action: 'reativar', contract: { ...start, status: 'trancado', pausedAt: D(2026, 12, 18) } });
    expect(texto()).toContain('Ficou parado10 dias');
    expect(texto()).toContain('11/03/2027');
    await digitar('contract-outcome-date', '2027-01-05');
    expect(botao('Reativar').getAttribute('aria-disabled')).toBe('true');
    expect(texto()).toContain('use Mudar a volta');
    await digitar('contract-outcome-date', '2026-12-28');
    await clicar('Reativar');
    expect(principal().contractPatch).toMatchObject({ status: 'ativo', pausedDaysTotal: 10 });
  });
});
