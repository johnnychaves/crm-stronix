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
    pedidos.push({ url, acao: corpo.action, auth: opcoes.headers.Authorization, corpo });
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
    expect(janela.textContent).toContain('nada é cobrado');
    expect(janela.textContent).toContain('no mesmo boleto');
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

describe('cancelar pela Loja', () => {
  const ATIVA = { situacao: 'ativa', ponteLigada: true, assinante: true, acessoAte: null };
  const situacao = (extra = {}, conta = ATIVA) => [200, { aberta: true, podeAtivar: true, podeCancelar: true, conectado: true, oferta: OFERTA, conta, ...extra }];

  it('o gestor vê a prévia, escolhe o motivo e cancela; a tela passa a dizer até quando vai o acesso', async () => {
    respostas = {
      'loja-situacao': situacao(),
      'loja-cancelamento': [200, { assinante: true, previa: { tipo: 'fim_do_periodo', ultimoDia: '2027-01-15' } }],
      'loja-cancelar': [200, { resultado: { tipo: 'fim_do_periodo', ultimoDia: '2027-01-15' }, conta: { ...ATIVA, acessoAte: '2027-01-15' } }],
    };
    await montar('stronizap');
    await clicar(botao('Cancelar a assinatura'));
    expect(texto()).toContain('continua funcionando até 15/01');
    const confirmar = [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.includes('Cancelar a assinatura'));
    expect(confirmar.getAttribute('aria-disabled')).toBe('true');
    await clicar(confirmar);
    expect(pedidos.some((p) => p.acao === 'loja-cancelar')).toBe(false);

    await clicar(document.querySelector('[role="dialog"] [role="radio"][value="preco"]'));
    await clicar(confirmar);
    expect(pedidos.find((p) => p.acao === 'loja-cancelar').corpo).toMatchObject({ motivo: 'preco', detalhes: '' });
    expect(toast.success).toHaveBeenCalledWith('Assinatura cancelada. O Stronizap funciona até 15/01.');
    expect(texto()).toContain('A assinatura foi cancelada e o Stronizap funciona até 15/01.');
    expect(botao('Desfazer o cancelamento')).toBeTruthy();
  });

  it('o consultor e a academia no teste não veem o Cancelar', async () => {
    respostas = { 'loja-situacao': situacao({ podeCancelar: false, podeAtivar: false }) };
    await montar('stronizap');
    expect(botao('Cancelar a assinatura')).toBeUndefined();
    await act(async () => { root.unmount(); });
    respostas = { 'loja-situacao': situacao({}, { situacao: 'teste', ponteLigada: true, assinante: false, testeAte: '2026-12-18T16:00:00.000Z' }) };
    await montar('stronizap');
    expect(botao('Cancelar a assinatura')).toBeUndefined();
  });

  it('desfazer o cancelamento volta ao Ativo', async () => {
    respostas = {
      'loja-situacao': situacao({}, { ...ATIVA, acessoAte: '2027-01-15' }),
      'loja-desfazer-cancelamento': [200, { conta: ATIVA }],
    };
    await montar();
    expect(texto()).toContain('Cancelado · acesso até 15/01');
    await clicar(botao('Desfazer o cancelamento'));
    expect(toast.success).toHaveBeenCalledWith('Pronto. O Stronizap continua.');
    expect(texto()).toContain('Ativo');
    expect(texto()).not.toContain('Cancelado');
  });
});

describe('Stronizap no boleto do Stronilead', () => {
  const TESTE = { situacao: 'teste', ponteLigada: true, assinante: false, testeAte: '2026-12-18T16:00:00.000Z', cobranca: 'stronilead' };
  const situacao = (conta, extra = {}) => [200, { aberta: true, podeAtivar: true, podeCancelar: true, conectado: true, oferta: OFERTA, conta, ...extra }];

  it('a página diz que entra sozinho no boleto, e o gestor cancela ainda no teste sem cobrar nada', async () => {
    respostas = {
      'loja-situacao': situacao(TESTE),
      'loja-cancelamento': [200, { assinante: false, cobranca: 'stronilead', previa: { tipo: 'boleto', ultimoDia: '2026-12-18', noTeste: true, saiDe: null } }],
      'loja-cancelar': [200, { resultado: { tipo: 'boleto', ultimoDia: '2026-12-18', noTeste: true, saiDe: null }, conta: { ...TESTE, acessoAte: '2026-12-18' } }],
    };
    await montar('stronizap');
    expect(texto()).toContain('entra sozinho na mensalidade do Stronilead');
    expect(texto()).toContain('no mesmo boleto do Stronilead');
    await clicar(botao('Cancelar o Stronizap'));
    expect(texto()).toContain('O teste termina em 18/12 e nada é cobrado.');
    expect(texto()).not.toContain('No teste não há assinatura');
    await clicar(document.querySelector('[role="dialog"] [role="radio"][value="uso_baixo"]'));
    await clicar([...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.includes('Cancelar o Stronizap')));
    expect(toast.success).toHaveBeenCalledWith('Teste cancelado. Nada será cobrado, e o Stronizap funciona até 18/12.');
    expect(texto()).toContain('O teste foi cancelado. O Stronizap funciona até 18/12 e nada é cobrado.');
    expect(botao('Desfazer o cancelamento')).toBeTruthy();
  });

  it('depois do teste: a prévia diz de qual boleto ele sai', async () => {
    respostas = {
      'loja-situacao': situacao({ ...TESTE, situacao: 'ativa', testeAte: null }),
      'loja-cancelamento': [200, { assinante: false, cobranca: 'stronilead', previa: { tipo: 'boleto', ultimoDia: '2027-01-09', noTeste: false, saiDe: '2027-01-10' } }],
    };
    await montar('stronizap');
    expect(texto()).toContain('Cobrado na mensalidade do Stronilead, no mesmo boleto.');
    await clicar(botao('Cancelar o Stronizap'));
    expect(texto()).toContain('até 09/01 e sai da mensalidade do Stronilead a partir do boleto de 10/01');
  });

  it('pausado pelo boleto atrasado do Stronilead, e o cancelado que terminou pode voltar', async () => {
    const pausada = { ...TESTE, situacao: 'bloqueada', testeAte: null };
    respostas = { 'loja-situacao': situacao({ ...pausada, bloqueio: 'PAYMENT_OVERDUE' }) };
    await montar('stronizap');
    expect(texto()).toContain('A mensalidade do Stronilead está em aberto.');
    expect(botao('Desfazer o cancelamento')).toBeUndefined();
    await act(async () => { root.unmount(); });
    respostas = { 'loja-situacao': situacao({ ...pausada, bloqueio: 'SUBSCRIPTION_ENDED' }) };
    await montar('stronizap');
    expect(texto()).toContain('desfaça o cancelamento aqui');
    expect(botao('Desfazer o cancelamento')).toBeTruthy();
  });
});

