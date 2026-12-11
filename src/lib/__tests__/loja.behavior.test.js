// @vitest-environment jsdom
// A Loja do Stronilead na tela: a vitrine, a página do Stronizap e o botão em
// cada situação (testar, pedir ao gestor, abrir). O servidor é um dublê do
// fetch do /api/zap, e o login, do firebase.js.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';

vi.mock('../firebase.js', () => ({ auth: { currentUser: { getIdToken: async () => 'token-de-teste' } } }));
const { LojaView } = await import('../../views/loja/LojaView.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const ACAD = 'academia-stronix-teste';
const OFERTA = { plano: { nome: 'Essencial', precoMensalCentavos: 19700 }, diasDeTeste: 7 };

let pedidos = [];
let respostas = {};
beforeEach(() => {
  pedidos = [];
  vi.stubGlobal('fetch', async (url, opcoes) => {
    const corpo = JSON.parse(opcoes.body);
    pedidos.push({ url, acao: corpo.action, auth: opcoes.headers.Authorization });
    const [status, dados] = respostas[corpo.action] || [500, {}];
    return { ok: status < 300, status, json: async () => dados };
  });
});

let root = null;
async function montar(sub = null) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, null, h(ToastContext.Provider, { value: toast }, h(LojaView, { tenantId: ACAD, sub }))));
  });
  await act(async () => {});
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const botao = (texto) => [...document.querySelectorAll('button, a')].find((b) => b.textContent.trim().startsWith(texto));
const clicar = async (el) => { await act(async () => { el.click(); }); await act(async () => {}); };
const texto = () => document.body.textContent;

describe('a vitrine', () => {
  it('mostra o Stronizap com 7 dias grátis e o preço, sem cartão "Em breve"', async () => {
    respostas = { 'loja-situacao': [200, { aberta: true, podeAtivar: true, conectado: false, oferta: OFERTA, conta: { situacao: 'nenhuma' } }] };
    await montar();
    expect(pedidos[0]).toMatchObject({ url: '/api/zap', acao: 'loja-situacao', auth: 'Bearer token-de-teste' });
    expect(texto()).toContain('7 dias grátis');
    expect(texto()).toContain('R$ 197 por mês');
    expect(texto()).not.toContain('Em breve');
    expect(texto()).not.toContain('Coach');
    expect(botao('Conhecer o Stronizap').getAttribute('href')).toBe(`/${ACAD}/loja/stronizap`);
  });

  it('a academia que já tem o Stronizap vê o selo e o "Abrir o Stronizap"', async () => {
    respostas = { 'loja-situacao': [200, { aberta: true, podeAtivar: false, conectado: true, oferta: OFERTA, conta: { situacao: 'ativa', ponteLigada: true } }] };
    await montar();
    expect(texto()).toContain('Ativo');
    expect(botao('Abrir o Stronizap')).toBeTruthy();
  });
});

describe('a página do Stronizap', () => {
  it('o consultor não ativa: o botão fica desligado e diz quem ativa', async () => {
    respostas = { 'loja-situacao': [200, { aberta: true, podeAtivar: false, conectado: false, oferta: OFERTA, conta: { situacao: 'nenhuma' } }] };
    await montar('stronizap');
    const b = botao('Testar 7 dias grátis');
    expect(b.getAttribute('aria-disabled')).toBe('true');
    await clicar(b);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(texto()).toContain('Quem ativa o teste é o gestor da academia.');
  });

  it('o gestor ativa o teste: a janela explica, cria a conta e oferece abrir', async () => {
    respostas = {
      'loja-situacao': [200, { aberta: true, podeAtivar: true, conectado: false, oferta: OFERTA, conta: { situacao: 'nenhuma' } }],
      'loja-testar': [201, { conta: { situacao: 'teste', testeAte: '2026-12-18T16:00:00.000Z', ponteLigada: true } }],
    };
    await montar('stronizap');
    await clicar(botao('Testar 7 dias grátis'));
    const janela = document.querySelector('[role="dialog"]');
    expect(janela.textContent).toContain('o plano Essencial custa R$ 197 por mês');
    expect(janela.textContent).toContain('Nada é cobrado');
    await clicar(botao('Ativar o teste'));
    expect(pedidos.map((p) => p.acao)).toContain('loja-testar');
    expect(document.querySelector('[role="dialog"]').textContent).toContain('Pronto. O Stronizap da sua academia está criado.');
  });

  it('a recusa do servidor aparece na janela', async () => {
    respostas = {
      'loja-situacao': [200, { aberta: true, podeAtivar: true, conectado: false, oferta: OFERTA, conta: { situacao: 'nenhuma' } }],
      'loja-testar': [409, { error: 'email_em_uso', message: 'Este e-mail já é usado por outra conta do Stronizap.' }],
    };
    await montar('stronizap');
    await clicar(botao('Testar 7 dias grátis'));
    await clicar(botao('Ativar o teste'));
    expect(document.querySelector('[role="alert"]').textContent).toBe('Este e-mail já é usado por outra conta do Stronizap.');
  });

  it('abrir: a aba nova abre no clique e vai para o link de uma vez só', async () => {
    respostas = {
      'loja-situacao': [200, { aberta: true, podeAtivar: false, conectado: true, oferta: OFERTA, conta: { situacao: 'teste', ponteLigada: true } }],
      'loja-abrir': [200, { url: 'https://app.stronizap.com.br/entrar#t=abc' }],
    };
    const aba = { closed: false, document: { title: '', body: { textContent: '' } }, location: { replace: vi.fn() }, opener: 'x', close: vi.fn() };
    vi.stubGlobal('open', vi.fn(() => aba));
    await montar('stronizap');
    await clicar(botao('Abrir o Stronizap'));
    expect(window.open).toHaveBeenCalledWith('', '_blank');
    expect(aba.opener).toBeNull();
    expect(aba.location.replace).toHaveBeenCalledWith('https://app.stronizap.com.br/entrar#t=abc');
  });

  it('a Loja ainda fechada (ponte sem configurar): avisa, sem botão de testar', async () => {
    respostas = { 'loja-situacao': [200, { aberta: false, podeAtivar: true, conectado: false }] };
    await montar('stronizap');
    expect(botao('Testar')).toBeUndefined();
    expect(texto()).toContain('A Loja ainda não abriu.');
  });
});
