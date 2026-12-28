// @vitest-environment jsdom
// O dinheiro da gaveta de lançamento tem de ser o do ContractModal: para os mesmos
// cenários, o total que o ContractModal mostra no recibo e a frase do motivo que o
// rodapé dele pede são os que `valoresDoLancamento` e `faltaParaContinuar` devolvem.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { fmtBRL } from '../format.js';
import { faltaParaContinuar, valoresDoLancamento } from '../lancarContrato.js';

vi.mock('../contractsWrites.js', () => ({ commitMatricula: vi.fn(async () => ({ titulos: [] })) }));
const { ContractModal } = await import('../../modals/ContractModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const appUser = { id: 'ana', name: 'Ana Souza', authUid: 'uid-ana', role: 'consultant', tenantModules: ['faltosos'] };
const catalogo = [{ id: 'ad-musc', name: 'Musculação', modalidadeId: 'm-musc', valorMensal: 9.9, ativo: true }];
const flow = { id: 'flow', name: 'Flow', value: 2760, durationMonths: 12, active: true, order: 1, modalityIds: ['m-pil'], adicionaisAceitos: ['ad-musc'] };
const lead = { id: 'l1', name: 'Rafael', status: 'Negociação', consultantId: 'ana', consultantName: 'Ana Souza', consultantAuthUid: 'uid-ana' };

// `modo`: o tipo de desconto; `desconto`: o texto como o ContractModal o recebe; `adicional`: o valor por mês, ou null.
const CENARIOS = [
  ['sem desconto, sem adicional', null, '', null],
  ['10% no plano', 'percent', '10', null],
  ['R$ 276 no plano', 'reais', '276', null],
  // Na gaveta o valor final é o total, com o adicional: 2.000,00 do plano mais 118,80.
  ['valor final do plano com adicional', 'final', '2000', '9,90', '2.118,80'],
  ['adicional na tabela', null, '', '9,90'],
  ['adicional fora da tabela', null, '', '8'],
  ['10% com adicional fora da tabela', 'percent', '10', '5'],
];
const ROTULO = { percent: '%', reais: 'R$', final: null };

let root = null;
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const botaoComTexto = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
const clicar = async (el) => { await act(async () => { el.click(); }); };
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (el, v) => { await act(async () => { setValor.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }); };

async function doModal(modo, desconto, adicional) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 10, 10, 20));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { planos: [flow], contratos: [], adicionais: catalogo } },
      h(ContractModal, { appUser, db: {}, onClose: () => {}, onDone: () => {}, lead, mode: 'matricula' }))));
  });
  if (adicional != null) {
    await clicar([...document.body.querySelectorAll('button')].find((b) => b.textContent.includes('Incluir Musculação')));
    await digitar(document.body.querySelector('input[aria-label="Valor por mês, Musculação"]'), adicional);
  }
  if (modo) {
    await clicar(modo === 'final' ? [...document.body.querySelectorAll('button')].find((b) => b.getAttribute('aria-pressed') !== null && b.textContent.startsWith('Valor final')) : botaoComTexto(ROTULO[modo]));
    await digitar(document.body.querySelector('input[aria-label^="Valor"]:not([aria-label^="Valor por mês"])') || document.body.querySelector('input[aria-label="Valor do desconto"]'), desconto);
  }
  return {
    recibo: document.body.querySelector('aside[aria-label="Recibo"]').textContent.replace(/\s/g, ' '),
    rodape: document.body.querySelector('[data-slot="contract-footer"]').textContent,
  };
}

describe('valoresDoLancamento espelha o dinheiro do ContractModal', () => {
  it.each(CENARIOS)('%s', async (_nome, modo, desconto, adicional, naGaveta = desconto) => {
    const { recibo, rodape } = await doModal(modo, desconto, adicional);
    const est = {
      descontoLigado: Boolean(modo), descontoModo: modo, descontoValor: naGaveta, motivo: null,
      adicionais: adicional == null ? {} : { 'ad-musc': adicional },
    };
    const v = valoresDoLancamento({ plano: flow, catalogo, est });
    expect(recibo).toContain(fmtBRL(v.total));
    const falta = faltaParaContinuar({ passo: 'valor', estado: { plano: flow, descontoLigado: est.descontoLigado, descontoValor: desconto, adicionalInvalido: v.adicionalInvalido, pedeMotivo: v.pedeMotivo, motivoDe: v.motivoDe, motivo: null } });
    if (v.pedeMotivo) expect(rodape).toContain(falta);
    else expect(rodape).not.toContain('motivo');
  });
});
