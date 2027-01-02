// @vitest-environment jsdom
// O convite que o amigo abre pelo link pessoal do aluno (ConviteDoAmigo.jsx), montado
// pela porta de verdade (ReferralLandingScreen), com o fetch trocado por respostas prontas.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ReferralLandingScreen } from '../../views/public/ReferralLandingScreen.jsx';
import { NETWORK_MESSAGE, TOO_MANY_MESSAGE } from '../universalReferral.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const INFO = {
  found: true, displayName: 'Academia Teste', logoUrl: null, logoDarkUrl: null, accentColor: null,
  referrerFirstName: 'Maria', refInvalido: false, universal: true, modalities: ['Musculação', 'Funcional'],
};
const ENVIADO = { status: 200, corpo: { ok: true, firstName: 'Pedro' } };
let root = null;
let respostas = [];
let chamadas = [];

const espera = () => new Promise((r) => setTimeout(r, 0));

async function abrir({ info = {}, refId = 'aluna-1', primeira } = {}) {
  respostas = [primeira || { status: 200, corpo: { ...INFO, ...info } }];
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(ReferralLandingScreen, { slug: 'academia-teste', refId })); await espera(); });
}

const texto = () => document.body.textContent;
const titulo = () => document.querySelector('h1').textContent;
const campo = (rotulo) => document.querySelector(`input[aria-label="${rotulo}"]`);
const botao = (rotulo) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === rotulo);
const alerta = () => document.querySelector('[role="alert"]')?.textContent;
const envios = () => chamadas.filter((c) => c.action === 'referral-signup');

async function escrever(el, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const clicar = (el) => act(async () => { el.click(); await espera(); });
const preencher = async () => {
  await escrever(campo('Seu nome'), ' Pedro Lima ');
  await escrever(campo('Seu WhatsApp'), '51981244710');
};

beforeEach(() => {
  chamadas = [];
  vi.stubGlobal('fetch', vi.fn(async (_url, opts) => {
    chamadas.push(JSON.parse(opts.body));
    const r = respostas.shift() ?? { status: 500, corpo: {} };
    if (r.rede) throw new TypeError('Failed to fetch');
    return { status: r.status, ok: r.status === 200, json: async () => r.corpo };
  }));
});
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('o convite do amigo', () => {
  it('abre com o nome de quem chamou, e pede só nome e WhatsApp', async () => {
    await abrir();
    expect(titulo()).toBe('Maria chamou você.');
    expect(texto()).toContain('a equipe da Academia Teste combina a sua primeira visita');
    const visiveis = [...document.querySelectorAll('input:not([aria-hidden])')].map((i) => i.getAttribute('aria-label'));
    expect(visiveis).toEqual(['Seu nome', 'Seu WhatsApp']);
    expect(texto()).not.toMatch(/CPF|STRONILEAD/);
  });

  it('sem o nome de quem chamou (a leitura falhou), convida do mesmo jeito', async () => {
    await abrir({ info: { referrerFirstName: null } });
    expect(titulo()).toBe('Você recebeu um convite.');
    expect(campo('Seu nome')).toBeTruthy();
  });

  it('envia com o ref do link, que é o que registra quem indicou', async () => {
    await abrir();
    await preencher();
    await clicar(botao('Funcional'));
    respostas.push(ENVIADO);
    await clicar(botao('Quero conhecer'));
    expect(envios()).toEqual([{
      action: 'referral-signup', slug: 'academia-teste', ref: 'aluna-1', name: 'Pedro Lima',
      whatsapp: '(51) 9 8124-4710', modalidade: 'Funcional', website: '',
    }]);
    expect(titulo()).toBe('Pronto, Pedro.');
    expect(texto()).toContain('vai chamar você no WhatsApp');
    expect(document.activeElement).toBe(document.querySelector('h1'));
  });

  it('incompleto não envia: leva ao campo que falta', async () => {
    await abrir();
    expect(botao('Quero conhecer').getAttribute('aria-disabled')).toBe('true');
    await clicar(botao('Quero conhecer'));
    expect(document.activeElement).toBe(campo('Seu nome'));
    await escrever(campo('Seu nome'), 'Pedro');
    await clicar(botao('Quero conhecer'));
    expect(document.activeElement).toBe(campo('Seu WhatsApp'));
    expect(envios()).toHaveLength(0);
  });

  it('o toque repetido durante o envio manda uma vez só', async () => {
    await abrir();
    await preencher();
    respostas.push(ENVIADO, ENVIADO);
    const b = botao('Quero conhecer');
    await act(async () => { b.click(); });
    await act(async () => { document.querySelector('button[type="submit"]')?.click(); await espera(); });
    expect(envios()).toHaveLength(1);
  });

  it.each([
    ['sem rede', { rede: true }, NETWORK_MESSAGE],
    ['limite', { status: 429, corpo: {} }, TOO_MANY_MESSAGE],
    ['link recusado', { status: 403, corpo: { error: 'Este link de indicação não é mais válido.' } }, 'Este link de indicação não é mais válido.'],
  ])('%s: avisa e guarda o que foi escrito', async (_nome, resposta, mensagem) => {
    await abrir();
    await preencher();
    respostas.push(resposta);
    await clicar(botao('Quero conhecer'));
    expect(alerta()).toBe(mensagem);
    expect(campo('Seu nome').value).toBe(' Pedro Lima ');
    expect(botao('Quero conhecer').getAttribute('aria-disabled')).toBeNull();
  });
});

describe('quando não há convite para mostrar', () => {
  it('o indicador que não vale mais avisa antes de a pessoa preencher', async () => {
    await abrir({ info: { referrerFirstName: null, refInvalido: true } });
    expect(titulo()).toBe('Este convite não vale mais.');
    expect(texto()).toContain('Peça um link novo a quem chamou você.');
    expect(document.querySelector('input')).toBeNull();
  });

  it('a academia que não existe não oferece tentar de novo', async () => {
    await abrir({ primeira: { status: 404, corpo: { error: 'x' } } });
    expect(titulo()).toBe('Não achamos esta academia.');
    expect(botao('Tentar de novo')).toBeUndefined();
  });

  it.each([
    ['sem rede', { rede: true }],
    ['servidor fora', { status: 500, corpo: {} }],
  ])('%s: o Tentar de novo abre o convite', async (_nome, primeira) => {
    await abrir({ primeira });
    expect(titulo()).toBe('Não deu para abrir a página.');
    respostas.push({ status: 200, corpo: INFO });
    await clicar(botao('Tentar de novo'));
    expect(titulo()).toBe('Maria chamou você.');
  });
});
