// @vitest-environment jsdom
// src/lib/__tests__/comprovanteAcoes.behavior.test.js
// Os botões do comprovante (Financeiro C, PR 2): o Enviar é o menu do
// Conversar, com o WhatsApp ou o Stronizap e a mensagem pronta com o link,
// nunca enviada sozinha; o Imprimir abre a página pública em outra aba.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { ComprovanteAcoes } from '../../components/financeiro/ComprovanteAcoes.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const ID = 'x7k2AbCdEfGhIjKlMnOp';
const LINK = `https://stronilead.com.br/c/acad/${ID}`;
const COMP = {
  id: ID, tenantId: 'acad', codigo: 'REC-20261201-X7K2', contratoId: 'k1', plano: 'Clube+ Start', totalCentavos: 13390,
  itens: [{ tituloId: 't2', rotulo: '2 de 10', valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 }],
};
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const MARIANA = { id: 'l1', name: 'Mariana Teste', whatsapp: '51999990001' };

let root = null;
async function montar({ lead = MARIANA, appUser = { id: 'c1', tenantId: 'acad' } } = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(h(ToastContext.Provider, { value: toast }, h(ComprovanteAcoes, { lead, appUser, comprovante: COMP }))); });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const abrirEnviar = async () => {
  const gatilho = botao('Enviar');
  await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
};
const itemDoMenu = (texto) => [...document.body.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.includes(texto));

describe('ComprovanteAcoes', () => {
  it('Imprimir abre a página pública em outra aba', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar();
    await clicar(botao('Imprimir'));
    expect(abrir).toHaveBeenCalledWith(LINK, '_blank', 'noopener,noreferrer');
  });

  it('o link usa a academia gravada no comprovante, e não a do appUser', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar({ appUser: { id: 'c1', tenantId: 'outra-academia' } });
    await clicar(botao('Imprimir'));
    expect(abrir).toHaveBeenCalledWith(LINK, '_blank', 'noopener,noreferrer');
  });

  it('Enviar pelo WhatsApp leva a mensagem com o link, e o menu abre acima do diálogo', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar();
    await abrirEnviar();
    expect(document.body.querySelector('[role="menu"]').className).toContain('z-[220]');
    expect(itemDoMenu('Stronizap').getAttribute('aria-disabled')).toBe('true');
    await clicar(itemDoMenu('WhatsApp'));
    const url = abrir.mock.calls[0][0];
    expect(url.startsWith('https://wa.me/5551999990001?text=')).toBe(true);
    expect(decodeURIComponent(url)).toContain(`Olá, Mariana! Recebemos R$ 133,90 da Parcela 2 de 10 do Clube+ Start. Seu comprovante: ${LINK}`);
  });

  it('com o Stronizap conectado, abre o /chamar com a mensagem', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar({ appUser: { id: 'c1', tenantId: 'acad', tenantZap: true } });
    await abrirEnviar();
    await clicar(itemDoMenu('Stronizap'));
    expect(abrir.mock.calls[0][0].startsWith('https://stronizap.com.br/chamar/5551999990001?texto=')).toBe(true);
  });

  it('sem WhatsApp, avisa e não abre nada', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar({ lead: { id: 'l1', name: 'Mariana Teste', whatsapp: '' } });
    await abrirEnviar();
    await clicar(itemDoMenu('WhatsApp'));
    expect(abrir).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith('Mariana Teste está sem WhatsApp cadastrado.');
  });
});
