// @vitest-environment jsdom
// O Trancar e o Reativar com a regra do contrato vendido (spec
// 2026-11-28-contratos-e-configuracoes, seção 5), no ContractOutcomeModal de
// verdade, em jsdom: o que resta, o consultor barrado no limite, o gestor que
// passa com motivo (que vai para a linha do tempo), o contrato que não tranca e
// o Reativar que registra quanto passou do limite. O commitContractPatch é um
// dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { contractEventOf } from '../timeline.js';

vi.mock('../contractsWrites.js', () => ({ commitContractPatch: vi.fn(async () => {}) }));
const { commitContractPatch } = await import('../contractsWrites.js');
const { ContractOutcomeModal } = await import('../../modals/ContractOutcomeModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d, hh = 0) => new Date(y, m - 1, d, hh);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const consultor = { id: 'u1', name: 'Bruno', authUid: 'auth-1', role: 'consultant' };
const gestor = { id: 'u9', name: 'Johnny', authUid: 'auth-9', role: 'admin' };
const regra = { permite: true, maxDias: 90, maxVezes: 2 };
const contrato = (extra) => ({
  id: 'k1', leadId: 'l1', planName: 'Clube+ Start', value: 1308, durationMonths: 12, status: 'ativo',
  startsAt: D(2026, 1, 10), endsAt: D(2027, 1, 10), createdAt: D(2026, 1, 9), ...extra,
});
const lead = { id: 'l1', name: 'Ana Lima', currentContractId: 'k1', currentPlanName: 'Clube+ Start', currentContractStatus: 'ativo' };

let root = null;
async function montar({ appUser = consultor, contract, action = 'trancar' }) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(D(2026, 12, 10, 15));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { contratos: [contract] } },
      h(ContractOutcomeModal, { lead, appUser, db: {}, contract, action, onClose: () => {}, onDone: () => {} }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  vi.useRealTimers();
  vi.clearAllMocks();
});

const texto = () => document.body.textContent;
const botao = (rotulo) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === rotulo);
const clicar = async (el) => { await act(async () => { el.click(); }); };
const campoMotivo = () => document.getElementById('contract-limit-reason');
const digitar = async (input, valor) => {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
  await act(async () => { set.call(input, valor); input.dispatchEvent(new Event('input', { bubbles: true })); });
};

describe('Trancar com a regra do contrato', () => {
  it('mostra o que resta de trancamento', async () => {
    await montar({ contract: contrato({ trancamentoRegra: regra, pausedDaysTotal: 30, pauseHistory: [{}] }) });
    expect(texto()).toContain('Restam 60 dias e 1 vez de trancamento.');
    expect(campoMotivo()).toBeNull();
    expect(botao('Confirmar trancamento').disabled).toBe(false);
  });

  it('o consultor fica barrado no limite, sem campo de motivo', async () => {
    await montar({ contract: contrato({ trancamentoRegra: regra, pausedDaysTotal: 20, pauseHistory: [{}, {}] }) });
    expect(texto()).toContain('Este contrato já usou as 2 vezes de trancamento.');
    expect(campoMotivo()).toBeNull();
    expect(botao('Confirmar trancamento').disabled).toBe(true);
    await clicar(botao('Viagem'));
    await clicar(botao('Confirmar trancamento'));
    expect(commitContractPatch).not.toHaveBeenCalled();
  });

  it('o gestor passa do limite com o motivo, que vai para a linha do tempo', async () => {
    await montar({ appUser: gestor, contract: contrato({ trancamentoRegra: regra, pausedDaysTotal: 90, pauseHistory: [{}] }) });
    expect(texto()).toContain('Este contrato já usou os 90 dias de trancamento.');
    expect(campoMotivo()).toBeTruthy();
    expect(botao('Confirmar trancamento').disabled).toBe(true);
    await clicar(botao('Viagem'));
    await digitar(campoMotivo(), 'Cirurgia com atestado');
    expect(botao('Confirmar trancamento').disabled).toBe(false);
    await clicar(botao('Confirmar trancamento'));
    expect(commitContractPatch).toHaveBeenCalledTimes(1);
    const { interactionText, contractPatch } = commitContractPatch.mock.calls[0][0];
    expect(contractPatch.status).toBe('trancado');
    expect(interactionText.endsWith('Acima do limite de trancamento: Cirurgia com atestado.')).toBe(true);
    expect(contractEventOf(interactionText)).toMatchObject({ kind: 'trancamento', planName: 'Clube+ Start' });
  });

  it('o contrato que não tranca é recusado para todos, gestor incluído', async () => {
    await montar({ appUser: gestor, contract: contrato({ trancamentoRegra: { permite: false, maxDias: null, maxVezes: null } }) });
    expect(texto()).toContain('Este contrato não permite trancamento.');
    expect(campoMotivo()).toBeNull();
    expect(botao('Confirmar trancamento').disabled).toBe(true);
  });

  it('sem regra, o trancar é o de antes', async () => {
    await montar({ contract: contrato({ pausedDaysTotal: 400, pauseHistory: [{}, {}, {}] }) });
    expect(texto()).not.toContain('de trancamento.');
    await clicar(botao('Viagem'));
    await clicar(botao('Confirmar trancamento'));
    expect(commitContractPatch).toHaveBeenCalledTimes(1);
    expect(commitContractPatch.mock.calls[0][0].interactionText).not.toContain('limite');
  });
});

describe('Reativar com a regra do contrato', () => {
  it('nunca bloqueia, e registra quanto passou do limite', async () => {
    const trancado = contrato({ status: 'trancado', pausedAt: D(2026, 11, 20), trancamentoRegra: regra, pausedDaysTotal: 80, pauseHistory: [{}] });
    await montar({ contract: trancado, action: 'reativar' });
    expect(texto()).toContain('Passou 10 dias do limite de trancamento.');
    expect(botao('Confirmar reativação').disabled).toBe(false);
    await clicar(botao('Confirmar reativação'));
    const { interactionText } = commitContractPatch.mock.calls[0][0];
    expect(interactionText.endsWith('Passou 10 dias do limite de trancamento.')).toBe(true);
    expect(contractEventOf(interactionText)).toMatchObject({ kind: 'reativacao' });
  });

  it('dentro do limite, o texto é o de antes', async () => {
    const trancado = contrato({ status: 'trancado', pausedAt: D(2026, 11, 30), trancamentoRegra: regra, pausedDaysTotal: 30, pauseHistory: [{}] });
    await montar({ contract: trancado, action: 'reativar' });
    expect(texto()).not.toContain('do limite');
    await clicar(botao('Confirmar reativação'));
    expect(commitContractPatch.mock.calls[0][0].interactionText).not.toContain('limite');
  });
});
