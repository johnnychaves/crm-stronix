// @vitest-environment jsdom
// O Receber de um título (spec 2026-11-29-financeiro-do-cliente, seção 3), em
// jsdom: o valor recebido vem com o da parcela, o parcial avisa o restante e
// grava com o vencimento dele, o valor maior e a data futura são recusados, o
// cartão de crédito pede as vezes até o limite do contrato e sem forma o
// rodapé pede a forma. O receberTitulo é um dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

vi.mock('../financeiro/titulosWrites.js', () => ({ receberTitulo: vi.fn(async () => {}) }));
const { receberTitulo } = await import('../financeiro/titulosWrites.js');
const { ReceberTituloModal } = await import('../../modals/ReceberTituloModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// 29/11/2026 às 15h de Brasília.
const AGORA = new Date(Date.UTC(2026, 10, 29, 18, 0));
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza' };
const titulo = { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: 'Entrada', ordem: 0, valorCentavos: 24900, vencimento: '2026-09-05', status: 'aberto' };

let root = null;
const onDone = vi.fn();
async function montar(contrato = { planName: 'Clube+ Flow', parcelasRegra: 10 }) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(ReceberTituloModal, { db: {}, lead, appUser: { id: 'c1', name: 'Bia' }, titulo, contrato, agora: AGORA, onClose: () => {}, onDone })));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

const corpo = () => document.body.textContent;
const botao = (inicio) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(inicio)) || null;
const campo = (rotulo) => {
  const label = [...document.body.querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo);
  return document.getElementById(label.htmlFor);
};
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (input, texto) => {
  await act(async () => { setValor.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const forma = async (nome) => {
  const r = [...document.body.querySelectorAll('[role="radio"]')].find((x) => x.textContent.trim() === nome);
  await act(async () => { r.click(); });
};
const status = () => document.body.querySelector('[role="status"]').textContent;

describe('Receber parcela', () => {
  it('abre com o valor da parcela, o contexto e a data de hoje, e sem forma o rodapé pede a forma', async () => {
    await montar();
    expect(corpo()).toContain('Receber parcela');
    expect(corpo()).toContain('Clube+ Flow · Entrada, vence 05/09/2026');
    expect(campo('Valor recebido').value).toBe('249,00');
    expect(campo('Data do recebimento').value).toBe('2026-11-29');
    expect(campo('Data do recebimento').max).toBe('2026-11-29');
    expect(status()).toBe('Escolha a forma de pagamento.');
    expect(botao('Receber R$').disabled).toBe(true);
  });

  it('recebe o valor inteiro no Pix', async () => {
    await montar();
    await forma('Pix');
    expect(status()).toBe('');
    await act(async () => { botao('Receber R$ 249,00').click(); });
    expect(receberTitulo).toHaveBeenCalledTimes(1);
    expect(receberTitulo.mock.calls[0][0].recebimento).toEqual({ valorCentavos: 24900, forma: 'Pix', vezesCartao: null, data: '2026-11-29', vencimentoRestante: null });
    expect(onDone).toHaveBeenCalled();
  });

  it('recebendo menos, avisa o restante, deixa trocar o vencimento e grava com ele', async () => {
    await montar();
    await digitar(campo('Valor recebido'), '150');
    expect(corpo()).toContain('Faltam R$ 99,00. Será gerado um novo título de R$ 99,00 com o restante, vencendo em 05/09/2026.');
    await act(async () => { botao('Trocar').click(); });
    await digitar(campo('Vencimento do restante'), '2026-12-05');
    expect(corpo()).toContain('vencendo em 05/12/2026');
    await forma('Dinheiro');
    await act(async () => { botao('Receber R$ 150,00').click(); });
    expect(receberTitulo.mock.calls[0][0].recebimento).toEqual({ valorCentavos: 15000, forma: 'Dinheiro', vezesCartao: null, data: '2026-11-29', vencimentoRestante: '2026-12-05' });
  });

  it('o valor maior que a parcela é recusado', async () => {
    await montar();
    await forma('Pix');
    await digitar(campo('Valor recebido'), '300');
    expect(status()).toBe('O valor recebido passa do valor da parcela.');
    expect(botao('Receber R$').disabled).toBe(true);
  });

  it('a data futura é recusada', async () => {
    await montar();
    await forma('Pix');
    await digitar(campo('Data do recebimento'), '2026-11-30');
    expect(status()).toBe('A data do recebimento não pode ser futura.');
  });

  it('no cartão de crédito, pede as vezes até o limite do contrato, e 12 sem regra', async () => {
    await montar();
    await forma('Cartão de crédito');
    const vezes = campo('Em quantas vezes no cartão');
    expect([...vezes.options].map((o) => o.value)).toHaveLength(10);
    expect(corpo()).toContain('Este contrato parcela no cartão em até 10x.');
    await act(async () => { vezes.value = '3'; vezes.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => { botao('Receber R$').click(); });
    expect(receberTitulo.mock.calls[0][0].recebimento).toMatchObject({ forma: 'Cartão de crédito', vezesCartao: 3 });
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar({ planName: 'Antigo' });
    await forma('Cartão de crédito');
    expect([...campo('Em quantas vezes no cartão').options]).toHaveLength(12);
  });

  it('a parcela que já não está em aberto mostra a recusa no rodapé', async () => {
    receberTitulo.mockRejectedValueOnce(Object.assign(new Error('Essa parcela não está mais em aberto.'), { code: 'nao-aberto' }));
    await montar();
    await forma('Pix');
    await act(async () => { botao('Receber R$').click(); });
    expect(status()).toBe('Essa parcela não está mais em aberto.');
    expect(onDone).not.toHaveBeenCalled();
  });
});
