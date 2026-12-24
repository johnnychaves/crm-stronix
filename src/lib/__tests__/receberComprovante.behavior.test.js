// @vitest-environment jsdom
// src/lib/__tests__/receberComprovante.behavior.test.js
// O fim do Receber (Financeiro C, PR 2): o resumo mostra o código do
// comprovante com Enviar, Imprimir e Fechar, e só o Fechar chama o onDone.
// O receberTitulos é um dublê que devolve o comprovante.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

vi.mock('../financeiro/titulosWrites.js', () => ({ receberTitulos: vi.fn() }));
const { receberTitulos } = await import('../financeiro/titulosWrites.js');
const { ReceberTitulosModal } = await import('../../modals/ReceberTitulosModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

// 30/11/2026 às 15h de Brasília. A parcela vence em 05/12: sem acréscimo.
const AGORA = new Date(Date.UTC(2026, 10, 30, 18, 0));
const ID = 'x7k2AbCdEfGhIjKlMnOp';
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza', whatsapp: '51999990001' };
const appUser = { id: 'c1', name: 'Bia', tenantId: 'acad' };
const T4 = { leadId: 'l1', contratoId: 'k1', valorCentavos: 27390, status: 'aberto', id: 't4', rotulo: '4 de 10', ordem: 4, vencimento: '2026-12-05' };
const COMPROVANTE = {
  id: ID, tenantId: 'acad', codigo: 'REC-20261130-X7K2', contratoId: 'k1', plano: 'Clube+ Flow', totalCentavos: 27390,
  itens: [{ tituloId: 't4', rotulo: '4 de 10', valorCentavos: 27390, multaCentavos: 0, jurosCentavos: 0 }],
};

let root = null;
const onDone = vi.fn();
async function montar() {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(ReceberTitulosModal, { db: {}, lead, appUser, titulo: T4, titulos: [T4], contrato: { planName: 'Clube+ Flow', parcelasRegra: 10 }, agora: AGORA, onClose: vi.fn(), onDone })));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const corpo = () => document.body.textContent;
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const receber = async () => {
  await clicar([...document.body.querySelectorAll('[role="radio"]')].find((x) => x.textContent.trim() === 'Pix ou depósito'));
  await clicar(document.body.querySelector('[data-slot="receber"]'));
};
const fechar = () => document.body.querySelector('[data-slot="recibo-fechar"]');
const itemDoMenu = (texto) => [...document.body.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.includes(texto));

describe('Receber: o comprovante no fim', () => {
  it('manda o plano e mostra o código com Enviar, Imprimir e Fechar', async () => {
    receberTitulos.mockResolvedValue({ comprovante: COMPROVANTE });
    await montar();
    await receber();
    expect(receberTitulos.mock.calls[0][0].plano).toBe('Clube+ Flow');
    expect(corpo()).toContain('REC-20261130-X7K2');
    expect(botao('Enviar')).not.toBeNull();
    expect(botao('Imprimir')).not.toBeNull();
    expect(fechar().textContent.trim()).toBe('Fechar');
    expect(onDone).not.toHaveBeenCalled();
    await clicar(fechar());
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('Imprimir abre a página do comprovante em outra aba', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    receberTitulos.mockResolvedValue({ comprovante: COMPROVANTE });
    await montar();
    await receber();
    await clicar(botao('Imprimir'));
    expect(abrir).toHaveBeenCalledWith(`https://stronilead.com.br/c/acad/${ID}`, '_blank', 'noopener,noreferrer');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('Enviar leva a mensagem com o link pelo WhatsApp', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    receberTitulos.mockResolvedValue({ comprovante: COMPROVANTE });
    await montar();
    await receber();
    const gatilho = botao('Enviar');
    await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await clicar(itemDoMenu('WhatsApp'));
    expect(decodeURIComponent(abrir.mock.calls[0][0]))
      .toContain(`Olá, Mariana! Recebemos R$ 273,90 da Parcela 4 de 10 do Clube+ Flow. Seu comprovante: https://stronilead.com.br/c/acad/${ID}`);
  });

  it('sem comprovante na resposta, fica só o Fechar', async () => {
    receberTitulos.mockResolvedValue(undefined);
    await montar();
    await receber();
    expect(document.body.querySelector('[data-slot="recibo-comprovante"]')).toBeNull();
    expect(fechar()).not.toBeNull();
  });
});
