// @vitest-environment jsdom
// `inicioDoLancamento` (gaveta de lançamento) é um espelho da conta do Início do
// ContractModal. Este teste monta o ContractModal de verdade, para cada cenário, e
// compara a faixa de vigência dele (texto e tom) com a saída da função: se as duas
// contas se separarem, o teste quebra.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { inicioDoLancamento } from '../lancarInicio.js';

vi.mock('../contractsWrites.js', () => ({ commitMatricula: vi.fn(async () => {}) }));
const { ContractModal } = await import('../../modals/ContractModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d, hh = 0, mi = 0) => new Date(y, m - 1, d, hh, mi);
const AGORA = D(2026, 10, 16, 10, 20);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const appUser = { id: 'u1', name: 'Bruno', authUid: 'auth-1' };
const planos = [
  { id: 'p1', name: 'Musculação Trimestral', value: 510, durationMonths: 3, active: true, order: 1 },
  { id: 'p3', name: 'Pilates Trimestral', value: 990, durationMonths: 3, active: true, order: 3 },
];

const inicio = D(2026, 9, 12);
const fim = D(2026, 12, 12);
const atual = { id: 'c1abcdef', leadId: 'l2', planId: 'p3', planName: 'Pilates Trimestral', value: 897, durationMonths: 3, status: 'ativo', startsAt: inicio, endsAt: fim, createdAt: inicio };
const leadDe = (c) => ({
  id: 'l2', name: 'Camila Rezende', lifecycleStage: 'cliente', currentContractId: c.id, currentPlanName: c.planName,
  currentContractValue: c.value, currentContractStartsAt: c.startsAt, currentContractEndsAt: c.endsAt, currentContractStatus: c.status,
});
const renov = (c = atual, contratos = [c]) => ({ lead: leadDe(c), mode: 'renovacao', currentContract: c, renewedFromId: c.id, contratos, plan: planos[1] });
const matr = { lead: { id: 'l1', name: 'Rafael', status: 'Negociação' }, mode: 'matricula', contratos: [], plan: planos[0] };

// `modo`/`data`: o que a pessoa escolheu no Início (null = o padrão de cada tela).
const CENARIOS = [
  ['matrícula, hoje (padrão)', matr, null, null],
  ['matrícula, outra data futura', matr, 'outra', '2026-11-20'],
  ['matrícula retroativa', matr, 'outra', '2026-10-10'],
  ['renovação emendada (padrão)', renov(), null, null],
  ['renovação, hoje (sobreposta)', renov(), 'hoje', null],
  ['renovação, outra data com lacuna', renov(), 'outra', '2026-12-20'],
  ['renovação a menos de dois dias do início do renovado', renov(), 'outra', '2026-09-13'],
  ['renovação sem currentContract nem renewedFromId (Kanban e Meta)', { lead: leadDe(atual), mode: 'renovacao', contratos: [atual], plan: planos[1] }, null, null],
  ['contrato trancado', renov({ ...atual, status: 'trancado' }), null, null],
  ['contrato cancelado', renov({ ...atual, status: 'cancelado' }), null, null],
  ['contrato que ainda não começou', renov({ ...atual, startsAt: D(2026, 11, 1), endsAt: D(2027, 2, 1) }), null, null],
  ['contrato que já tem renovação de pé', renov(atual, [atual, { id: 'c2xyz', leadId: 'l2', renewedFromId: 'c1abcdef', planName: 'Pilates Semestral', status: 'ativo', startsAt: D(2026, 12, 13), endsAt: D(2027, 6, 13) }]), null, null],
];

let root = null;
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

async function faixaDoModal({ lead, mode, currentContract, renewedFromId, contratos }, modo, data) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(GeneralConfigContext.Provider, { value: { planos, contratos } },
        h(ContractModal, { lead, mode, currentContract, renewedFromId, appUser, db: {}, onClose: () => {}, onDone: () => {} }))));
  });
  if (modo) {
    const rotulo = modo === 'hoje' ? 'Hoje' : 'Outra data';
    await act(async () => { [...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.startsWith(rotulo)).click(); });
  }
  if (data) {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      const campo = document.body.querySelector('input[type="date"]');
      set.call(campo, data);
      campo.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  const faixa = document.body.querySelector('[data-slot="start-status"]');
  return { text: faixa.textContent, tone: faixa.dataset.tone };
}

describe('inicioDoLancamento espelha a conta do Início do ContractModal', () => {
  it.each(CENARIOS)('%s', async (_nome, cenario, modo, data) => {
    const { plan, ...props } = cenario;
    const doModal = await faixaDoModal(props, modo, data);
    const daFuncao = inicioDoLancamento({
      lead: props.lead, mode: props.mode, currentContract: props.currentContract, renewedFromId: props.renewedFromId,
      contratos: props.contratos, plan, modo, dataCustom: data, appUser, agora: new Date(),
    });
    expect({ text: daFuncao.startStatus.text, tone: daFuncao.startStatus.tone }).toEqual(doModal);
  });
});
