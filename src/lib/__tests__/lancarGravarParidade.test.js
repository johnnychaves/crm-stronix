// @vitest-environment jsdom
// O que a gaveta de lançamento manda ao commitMatricula tem de ser o que o ContractModal
// manda, para os mesmos cenários: o mesmo valor do plano, adicionais, títulos, motivo,
// regras do contrato, responsável e contrato anterior. Os dois são montados de verdade, com
// o mesmo commitMatricula falso, e os argumentos se comparam.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../contractsWrites.js', () => ({ commitMatricula: vi.fn(async (a) => ({ titulos: (a.titulos || []).map((t, i) => ({ ...t, id: `t${i}` })) })) }));
vi.mock('../../modals/ReceberTitulosModal.jsx', () => ({ ReceberTitulosModal: () => null }));
const { commitMatricula } = await import('../contractsWrites.js');
const { ContractModal } = await import('../../modals/ContractModal.jsx');
const { LancarContratoGaveta } = await import('../../modals/LancarContratoGaveta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const D = (y, m, d, hh = 0, mi = 0) => new Date(y, m - 1, d, hh, mi);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const appUser = { id: 'ana', name: 'Ana Souza', authUid: 'uid-ana', role: 'consultant', tenantModules: ['faltosos'] };
const catalogo = [{ id: 'ad-musc', name: 'Musculação', modalidadeId: 'm-musc', valorMensal: 9.9, ativo: true }];
const flow = { id: 'flow', name: 'Flow', value: 2760, durationMonths: 12, active: true, order: 1, modalityIds: ['m-pil'], adicionaisAceitos: ['ad-musc'], parcelasCartao: 3 };
const dono = { consultantId: 'ana', consultantName: 'Ana Souza', consultantAuthUid: 'uid-ana' };
const leadNovo = { id: 'l1', name: 'Rafael', status: 'Negociação', ...dono };
const inicio = D(2026, 9, 12);
const fim = D(2027, 3, 12);
const atual = { id: 'c1abcdef', leadId: 'l2', planId: 'flow', planName: 'Flow', value: 2760, durationMonths: 12, status: 'ativo', startsAt: inicio, endsAt: fim, createdAt: inicio };
const atualComAdicional = { ...atual, adicionais: [{ id: 'ad-musc', nome: 'Musculação', modalidadeId: 'm-musc', valorMensalTabela: 9.9, valorMensal: 9.9, meses: 12, total: 118.8, totalTabela: 118.8 }] };
const leadCliente = {
  id: 'l2', name: 'Camila', lifecycleStage: 'cliente', currentContractId: 'c1abcdef', currentPlanName: 'Flow', currentContractValue: 2760,
  currentContractStartsAt: inicio, currentContractEndsAt: fim, currentContractStatus: 'ativo', ...dono,
};

// adicional: o texto que cada tela recebe ('8' no modal, '800' na gaveta, que tem máscara).
const CENARIOS = [
  { nome: 'matrícula à vista, sem desconto', props: { lead: leadNovo, mode: 'matricula' } },
  { nome: 'matrícula com 10% e motivo', props: { lead: leadNovo, mode: 'matricula' }, desconto: { modo: 'percent', modal: '10', gaveta: '10' }, motivo: 'Campanha' },
  { nome: 'matrícula com R$ 276 e adicional na tabela', props: { lead: leadNovo, mode: 'matricula' }, desconto: { modo: 'reais', modal: '276', gaveta: '27600' }, motivo: 'Fidelidade', adicional: { modal: '9,90', gaveta: '990' } },
  { nome: 'matrícula com adicional fora da tabela', props: { lead: leadNovo, mode: 'matricula' }, adicional: { modal: '8', gaveta: '800' }, motivo: 'Outro' },
  { nome: 'matrícula parcelada em 3', props: { lead: leadNovo, mode: 'matricula' }, parcelado: 3 },
  { nome: 'renovação emendada', props: { lead: leadCliente, mode: 'renovacao', currentContract: atual, renewedFromId: 'c1abcdef' }, contratos: [atual] },
  { nome: 'renovação sobreposta (início hoje, encurtando o atual)', props: { lead: leadCliente, mode: 'renovacao', currentContract: atual, renewedFromId: 'c1abcdef' }, contratos: [atual], inicio: 'Hoje' },
  { nome: 'desconto no modo valor final, com adicional', props: { lead: leadNovo, mode: 'matricula' }, desconto: { modo: 'final', modal: '2000', gaveta: '211880' }, motivo: 'Retorno', adicional: { modal: '9,90', gaveta: '990' } },
  { nome: 'renovação pelo caminho do Kanban e da Meta (sem currentContract nem renewedFromId)', props: { lead: leadCliente, mode: 'renovacao' }, contratos: [atual] },
  { nome: 'renovação com adicional pré-marcado do contrato anterior', props: { lead: leadCliente, mode: 'renovacao', currentContract: atualComAdicional, renewedFromId: 'c1abcdef' }, contratos: [atualComAdicional] },
];

let root = null;
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.clearAllMocks();
});

const botao = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
const botaoCom = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes(t));
const clicar = async (el) => { await act(async () => { el.click(); }); };
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (el, v) => { await act(async () => { setValor.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
const rotuloDoModo = (c) => ({ percent: '%', reais: 'R$', final: c.adicional ? 'Valor final do plano' : 'Valor final' })[c.desconto.modo];

async function montar(Componente, c) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(D(2026, 12, 10, 10, 20));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { planos: [flow], contratos: c.contratos || [], adicionais: catalogo, modalities: [] } },
      h(Componente, { appUser, db: {}, usersList: [], onClose: () => {}, onDone: () => {}, ...c.props }))));
  });
}

async function viaModal(c) {
  await montar(ContractModal, c);
  if (c.adicional) {
    await clicar(botaoCom('Incluir Musculação'));
    if (c.adicional.modal !== '9,90') await digitar(document.body.querySelector('input[aria-label="Valor por mês, Musculação"]'), c.adicional.modal);
  }
  if (c.desconto) {
    await clicar([...document.body.querySelectorAll('button[aria-pressed]')].find((b) => b.textContent.trim() === rotuloDoModo(c)));
    await digitar(document.body.querySelector('input[aria-label="Valor do desconto"], input[aria-label^="Valor final"]'), c.desconto.modal);
  }
  if (c.inicio) await clicar([...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.startsWith(c.inicio)));
  if (c.motivo) await clicar(botao(c.motivo));
  if (c.parcelado) await clicar(document.body.querySelector('[role="switch"][aria-label="Parcelar"]'));
  await clicar(botao(c.props.mode === 'renovacao' ? 'Confirmar renovação' : 'Confirmar matrícula'));
  return commitMatricula.mock.calls[0][0];
}

async function viaGaveta(c) {
  await montar(LancarContratoGaveta, c);
  await clicar(document.body.querySelector('[role="combobox"]'));
  await clicar(document.body.querySelector('[role="option"]'));
  if (c.adicional) {
    await clicar(botaoCom('Incluir Musculação'));
    if (c.adicional.gaveta !== '990') await digitar(document.body.querySelector('input[aria-label="Valor por mês, Musculação"]'), c.adicional.gaveta);
  }
  await clicar(botao('Continuar'));
  if (c.inicio) await clicar([...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.startsWith(c.inicio)));
  await clicar(botao('Continuar'));
  if (c.desconto) {
    await clicar(document.body.querySelector('[role="switch"][aria-label="Dar desconto"]'));
    await clicar(botao(c.desconto.modo === 'final' ? 'Valor final' : rotuloDoModo(c))); // aqui o valor final leva o adicional
    await digitar(document.body.querySelector('[data-slot="desconto-campo"] input'), c.desconto.gaveta);
  }
  if (c.motivo) await clicar(botao(c.motivo));
  await clicar(botao('Configurar parcelas'));
  if (c.parcelado) {
    await clicar([...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.startsWith('Parcelado')));
    await clicar(document.body.querySelector('button[aria-label="Mais uma parcela"]'));
  }
  await clicar(botao('Lançar e receber depois'));
  return commitMatricula.mock.calls[0][0];
}

const essencial = (a) => ({
  planId: a.plan.id, value: a.value, startsAt: a.startsAt.getTime(), mode: a.mode, renewedFromId: a.renewedFromId,
  previousContract: a.previousContract ?? null, contractExtra: a.contractExtra, adicionais: a.adicionais, titulos: a.titulos,
  responsavel: a.responsavel, troca: a.troca,
});

describe('a gravação da gaveta é a do ContractModal', () => {
  it.each(CENARIOS)('%s', async (c) => {
    const doModal = await viaModal(c);
    await act(async () => { root.unmount(); });
    root = null;
    document.body.innerHTML = '';
    commitMatricula.mockClear();
    const daGaveta = await viaGaveta(c);
    expect(doModal.titulos.length).toBeGreaterThan(0);
    expect(essencial(daGaveta)).toEqual(essencial(doModal));
  });
});
