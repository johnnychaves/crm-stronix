// @vitest-environment jsdom
// Transferir contrato e Dar dias (Registro geral, fase 2) no
// ContractOutcomeModal de verdade, em jsdom: a escolha de quem recebe (relida
// na hora), todos os dias ou só uma parte, as parcelas, a taxa, a parcela
// vencida que barra, e o Dar dias. As gravações são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const D = (y, m, d, hh = 0) => new Date(y, m - 1, d, hh);
const pedro = { id: 'l2', name: 'Pedro Alves', status: 'Agendado', consultantId: 'c2', consultantAuthUid: 'u2' };

vi.mock('../contractsWrites.js', () => ({ commitContractPatch: vi.fn(async () => {}) }));
vi.mock('../transferenciaWrites.js', () => ({ gravarTransferencia: vi.fn(async () => ({ contratoId: 'kn', parcelasCanceladas: [], origemPatch: {} })) }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  doc: vi.fn((_db, ...p) => ({ path: p.join('/') })),
  getDoc: vi.fn(async () => ({ id: 'l2', exists: () => true, data: () => { const { id: _id, ...resto } = pedro; return resto; } })),
}));
vi.mock('../../components/profile/ReferrerPicker.jsx', async () => {
  const { createElement } = await import('react');
  return { ReferrerPicker: ({ onSelect }) => createElement('button', { type: 'button', onClick: () => onSelect(pedro) }, 'Escolher Pedro') };
});
const { commitContractPatch } = await import('../contractsWrites.js');
const { gravarTransferencia } = await import('../transferenciaWrites.js');
const { ContractOutcomeModal } = await import('../../modals/ContractOutcomeModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const gestor = { id: 'g1', name: 'Johnny', authUid: 'auth-9', role: 'admin' };
const contrato = (extra) => ({
  id: 'k1', leadId: 'l1', planId: 'p1', planName: 'Musculação Anual', value: 2278.8, durationMonths: 12, status: 'ativo',
  startsAt: D(2026, 4, 26), endsAt: D(2027, 4, 26), createdAt: D(2026, 4, 25), ...extra,
});
const lead = { id: 'l1', name: 'Mariana Couto', currentContractId: 'k1', currentPlanName: 'Musculação Anual', currentContractStatus: 'ativo' };
const titulo = (id, vencimento) => ({ id, leadId: 'l1', contratoId: 'k1', rotulo: `Parcela ${id}`, ordem: 3, status: 'aberto', vencimento, valorCentavos: 18990 });

let root = null;
async function montar({ action = 'transferir', contract = contrato(), titulos = [] } = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(D(2026, 12, 4, 15));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { contratos: [contract] } },
      h(ContractOutcomeModal, { lead, appUser: gestor, db: {}, contract, action, titulos, onClose: () => {}, onDone: () => {} }))));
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
const radio = (rotulo) => [...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent.trim() === rotulo);
const clicar = async (el) => { await act(async () => { el.click(); }); };
const digitar = async (input, valor) => {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
  await act(async () => { set.call(input, valor); input.dispatchEvent(new Event('input', { bubbles: true })); });
};

describe('Transferir contrato', () => {
  it('escolhe quem recebe, mostra o contrato novo e grava com o motivo', async () => {
    await montar({ titulos: [titulo('a', '2026-12-10')] });
    expect(texto()).toContain('Mariana Couto · Musculação Anual · restam 143 dias, até 26/04/2027');
    expect(botao('Transferir 143 dias').disabled).toBe(true);
    await clicar(botao('Escolher Pedro'));
    expect(texto()).toContain('Contrato de Pedro');
    expect(texto()).toContain('04/12/2026 a 26/04/2027, 143 dias');
    expect(texto()).toContain('1 parcela em aberto');
    expect(texto()).toContain('O contrato de Mariana termina hoje, 04/12/2026, como Transferido.');
    expect(botao('Transferir 143 dias').disabled).toBe(true);
    await digitar(document.getElementById('tr-motivo'), 'Mudou de cidade.');
    await clicar(radio('Passam para Pedro'));
    expect(texto()).toContain('A parcela em aberto passa para Pedro, com as mesmas datas.');
    await clicar(botao('Transferir 143 dias'));
    const args = gravarTransferencia.mock.calls[0][0];
    expect(args).toMatchObject({ modo: 'todos', parcelas: 'passam', motivo: 'Mudou de cidade.' });
    expect(args.destinoLead).toMatchObject({ id: 'l2', name: 'Pedro Alves' });
    expect(args.plano).toMatchObject({ problema: null, dias: 143 });
    expect(toast.success).toHaveBeenCalledWith('Contrato transferido para Pedro.');
  });

  it('só uma parte: diz com quanto cada um fica', async () => {
    await montar();
    await clicar(botao('Escolher Pedro'));
    await clicar(radio('Só uma parte'));
    await digitar(document.getElementById('tr-dias'), '60');
    expect(texto()).toContain('Mariana fica com 83 dias, até 25/02/2027');
    expect(texto()).toContain('04/12/2026 a 02/02/2027, 60 dias');
    await digitar(document.getElementById('tr-motivo'), 'Dividiu com o irmão.');
    await clicar(botao('Transferir 60 dias'));
    expect(gravarTransferencia.mock.calls[0][0]).toMatchObject({ modo: 'parte', plano: { dias: 60 } });
  });

  it('a taxa vira cobrança de quem paga', async () => {
    await montar();
    await clicar(botao('Escolher Pedro'));
    await clicar(document.getElementById('tr-taxa'));
    await digitar(document.querySelector('[aria-label="Valor da taxa"]'), '5000');
    await clicar(botao('Pedro'));
    expect(texto()).toMatch(/A taxa de R\$\s50,00 vira uma cobrança avulsa de Pedro\./);
    await digitar(document.getElementById('tr-motivo'), 'x');
    await clicar(botao('Transferir 143 dias'));
    expect(gravarTransferencia.mock.calls[0][0].taxa).toEqual({ ligada: true, centavos: 5000, quem: 'destino' });
  });

  it('parcela vencida barra e oferece receber', async () => {
    await montar({ titulos: [titulo('v', '2026-11-10')] });
    expect(texto()).toContain('Mariana tem parcela vencida. Para transferir, o contrato precisa estar em dia.');
    expect(texto()).toContain('venceu em 10/11/2026');
    expect(botao('Receber parcela')).toBeTruthy();
    expect(botao('Transferir').disabled).toBe(true);
  });
});

describe('Dar dias', () => {
  it('escolhe os dias e o motivo, e grava com o registro', async () => {
    await montar({ action: 'darDias' });
    expect(texto()).toContain('O término vai de 26/04/2027 para 11/05/2027.');
    expect(botao('Dar 15 dias').disabled).toBe(true);
    await clicar(botao('30 dias'));
    await clicar(botao('Cortesia'));
    expect(texto()).toContain('O término vai de 26/04/2027 para 26/05/2027. As parcelas não mudam.');
    await clicar(botao('Dar 30 dias'));
    const args = commitContractPatch.mock.calls[0][0];
    expect(args.contractPatch).toMatchObject({ endsAt: D(2027, 5, 26), diasAjustados: 30 });
    expect(args.registro).toMatchObject({ acao: 'darDias', motivo: 'Cortesia' });
  });

  it('aceita outro número de dias', async () => {
    await montar({ action: 'darDias' });
    await digitar(document.querySelector('[aria-label="Outro número de dias"]'), '45');
    await clicar(botao('Compensação'));
    await clicar(botao('Dar 45 dias'));
    expect(commitContractPatch.mock.calls[0][0].contractPatch.diasAjustados).toBe(45);
  });
});
