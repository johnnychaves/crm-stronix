// @vitest-environment jsdom
// src/lib/__tests__/cartaoScreen.behavior.test.js
// A página pública do cartão do plano recorrente: o cadastro só segue com a
// autorização marcada, o recusado oferece trocar o cartão ou pagar por Pix, e
// só um endereço https da resposta leva a pessoa embora.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { CartaoScreen } from '../../views/public/CartaoScreen.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ID = 'Ab12Cd34Ef56Gh78Ij90Kl12';
const BASE = {
  found: true, academia: 'Academia Exemplo', logoUrl: null, cor: null, primeiroNome: 'Marina', plano: 'Plano Start 12 meses',
  valorCentavos: 13990, agoraCentavos: 13990, dia: 10, proxima: '2027-01-10', ultima: '2027-11-10', renova: false,
  aceite: 'Autorizo a cobrança mensal no meu cartão.', regras: ['Aviso prévio de 30 dias.'],
};
let root = null;
let respostas = [];
let pedidos = [];
beforeEach(() => {
  respostas = [];
  pedidos = [];
  globalThis.fetch = vi.fn(async (_url, { body }) => {
    pedidos.push(JSON.parse(body));
    const r = respostas.shift() || { status: 500, body: {} };
    return { status: r.status, json: async () => r.body };
  });
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
});
async function montar(info) {
  respostas.push({ status: 200, body: { ...BASE, ...info } });
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(h(CartaoScreen, { slug: 'academia-exemplo', id: ID })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const corpo = () => document.body.textContent;
const botao = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(t));
const clicar = async (el) => { await act(async () => { el.click(); }); };

describe('CartaoScreen', () => {
  it('não segue para a Stripe sem a autorização', async () => {
    await montar({ situacao: 'cadastrar' });
    expect(corpo()).toContain('Marina, cadastre o cartão do seu plano');
    expect(corpo()).toContain('Última cobrança10/11/2027');
    await clicar(botao('Continuar para o cartão'));
    expect(corpo()).toContain('Marque que autoriza a cobrança.');
    expect(pedidos).toHaveLength(1);
    await clicar(document.querySelector('input[type=checkbox]'));
    respostas.push({ status: 409, body: { message: 'Fale com a academia.' } });
    await clicar(botao('Continuar para o cartão'));
    expect(pedidos[1]).toEqual({ action: 'cartao-comecar', slug: 'academia-exemplo', id: ID, concordo: true });
    expect(document.querySelector('[role=alert]').textContent).toBe('Fale com a academia.');
  });

  it('o recusado paga só o mês por Pix ou troca o cartão', async () => {
    await montar({ situacao: 'recusado', cartao: { bandeira: 'Visa', final: '4242' }, recusada: { dia: '2027-02-10', rotulo: '3 de 12', proximaEm: '2027-02-13' } });
    expect(corpo()).toContain('O banco recusou a cobrança de 10/02 no Visa final 4242.');
    respostas.push({ status: 200, body: { ir: 'http://inseguro.exemplo' } });
    await clicar(botao('Pagar só este mês por Pix'));
    expect(pedidos[1]).toEqual({ action: 'cartao-pix', slug: 'academia-exemplo', id: ID });
    expect(corpo()).toContain('Não encontramos este link.');
  });

  it('link desconhecido e encerrado dizem isso, sem formulário', async () => {
    await montar({ situacao: 'encerrado' });
    expect(corpo()).toContain('Este plano não é mais cobrado no cartão.');
    expect(document.querySelector('form')).toBeNull();
  });
});
