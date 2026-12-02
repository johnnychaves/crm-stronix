// @vitest-environment jsdom
// src/lib/__tests__/receberTaxa.behavior.test.js
// A taxa da maquininha no Receber (spec 2026-12-01-financeiro-c, Parte 3): uma
// linha discreta quando a forma tem taxa, que não muda o valor cobrado do aluno.
// O receberTitulos é um dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../financeiro/titulosWrites.js', () => ({ receberTitulos: vi.fn(async () => ({})), desfazerRecebimento: vi.fn(async () => {}) }));
vi.mock('../financeiro/comprovantesWrites.js', () => ({ buscarComprovanteDoTitulo: vi.fn(async () => null), gerarComprovante: vi.fn(async () => null) }));
const { receberTitulos } = await import('../financeiro/titulosWrites.js');
const { ReceberTitulosModal } = await import('../../modals/ReceberTitulosModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// 30/11/2026; a parcela vence em 10/12, sem multa nem juros.
const AGORA = new Date(Date.UTC(2026, 10, 30, 18, 0));
const CFG = { multaPercent: null, jurosMesPercent: null, toleranciaDias: 0, taxas: { Pix: 1, Dinheiro: 0, credito: { 1: 3.2, 2: 4.1 } }, pronta: true, erro: false };
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza' };
const T4 = { leadId: 'l1', contratoId: 'k1', valorCentavos: 27390, status: 'aberto', id: 't4', rotulo: '4 de 10', ordem: 4, vencimento: '2026-12-10' };

let root = null;
async function montar(financeiro = CFG) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  const modal = h(ReceberTitulosModal, { db: {}, lead, appUser: { id: 'c1', name: 'Bia' }, titulo: T4, titulos: [T4], contrato: { planName: 'Clube+ Flow', parcelasRegra: 12 }, agora: AGORA, onClose: vi.fn(), onDone: vi.fn() });
  await act(async () => { root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { financeiro } }, modal))); });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });

const campo = (rotulo) => {
  const label = [...document.body.querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo);
  return label ? document.getElementById(label.htmlFor) : null;
};
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const forma = async (nome) => clicar([...document.body.querySelectorAll('[role="radio"]')].find((x) => x.textContent.trim() === nome));
const escolher = async (select, valor) => {
  const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  await act(async () => { set.call(select, valor); select.dispatchEvent(new Event('change', { bubbles: true })); });
};
const taxa = () => document.body.querySelector('[data-slot="taxa"]');

describe('Receber: taxa da maquininha', () => {
  it('sem forma escolhida, não mostra a taxa', async () => {
    await montar();
    expect(taxa()).toBe(null);
  });

  it('com Pix a 1%, mostra a taxa e não muda o valor cobrado', async () => {
    await montar();
    await forma('Pix ou depósito');
    expect(taxa().textContent).toBe('Taxa da maquininha: R$ 2,74 (1%)');
    expect(campo('Valor a receber').value).toBe('273,90');
    await clicar(botao('Receber agora'));
    expect(receberTitulos.mock.calls[0][0].recebimento.valorCentavos).toBe(27390);
  });

  it('no crédito, segue as vezes, com a vez anterior de reserva', async () => {
    await montar();
    await forma('Cartão de crédito');
    expect(taxa().textContent).toBe('Taxa da maquininha: R$ 8,76 (3,2%)');
    await escolher(campo('Nº de cobranças'), '3');
    expect(taxa().textContent).toBe('Taxa da maquininha: R$ 11,23 (4,1%)');
  });

  it('forma com taxa zero não mostra a linha', async () => {
    await montar();
    await forma('Dinheiro');
    expect(taxa()).toBe(null);
  });

  it('sem configuração, não mostra a linha', async () => {
    await montar(null);
    await forma('Pix ou depósito');
    expect(taxa()).toBe(null);
  });
});
