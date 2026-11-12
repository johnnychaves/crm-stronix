// @vitest-environment jsdom
// O passo a passo do link universal de indicação (src/views/public/
// UniversalReferralFlow.jsx), com o fetch trocado por respostas prontas.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement as h, act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { UniversalReferralFlow } from '../../views/public/UniversalReferralFlow.jsx';
import {
  NOT_FOUND_MESSAGE, TOO_MANY_MESSAGE, PASS_EXPIRED_MESSAGE, NETWORK_MESSAGE, FAILED_MESSAGE,
} from '../universalReferral.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const AQUI = dirname(fileURLToPath(import.meta.url));

const INFO = { displayName: 'Academia Teste', logoUrl: null, modalities: ['Musculação', 'Funcional'] };
let root = null;
let respostas = [];
let chamadas = [];

function fetchFalso() {
  const fn = vi.fn(async (_url, opts) => {
    chamadas.push(JSON.parse(opts.body));
    const r = respostas.shift() ?? { status: 500, corpo: {} };
    return { status: r.status, json: async () => r.corpo };
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

async function montar(info = INFO, { estrito = false } = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const tela = h(UniversalReferralFlow, { slug: 'academia-teste', info });
  await act(async () => { root.render(estrito ? h(StrictMode, null, tela) : tela); });
}

const texto = () => document.body.textContent;
const campo = (rotulo) => document.querySelector(`input[aria-label="${rotulo}"]`);
const botao = (rotulo) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === rotulo);
const alerta = () => document.querySelector('[role="alert"]')?.textContent;
const titulo = () => document.querySelector('h1').textContent;

async function escrever(el, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function clicar(el) {
  await act(async () => { el.click(); await new Promise((r) => setTimeout(r, 0)); });
}

const IDENTIFICADA = { status: 200, corpo: { ok: true, token: 'passe-1', firstName: 'Maria', expiresInSec: 1800 } };

async function identificar() {
  respostas.push(IDENTIFICADA);
  await escrever(campo('Seu CPF'), '52998224725');
  await clicar(botao('Continuar'));
  await escrever(campo('Sua data de nascimento'), '23041990');
  await clicar(botao('Confirmar que sou aluno'));
}

// Identifica a aluna, preenche o amigo e para na conferência ("Tudo certo, Maria?").
async function ateConferencia() {
  await identificar();
  await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
  await clicar(botao('Continuar'));
  await escrever(campo('WhatsApp do seu amigo'), '51987654321');
  await clicar(botao('Continuar'));
  await clicar(botao('Continuar'));
}
const passe = () => document.querySelector('.ur-pass');
const selo = () => document.querySelector('.ur-pass-stub span').textContent;
const RODAPE = 'Tem dúvida ou não é aluno ativo?';
const FECHAR = 'Pode fechar esta página.';

beforeEach(() => {
  respostas = [];
  chamadas = [];
  fetchFalso();
});

afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('o passo a passo do link universal', () => {
  it('abre no CPF, só avança com CPF válido e formata o campo', async () => {
    await montar();
    expect(titulo()).toBe('Traga um amigo.');
    expect(botao('Continuar').disabled).toBe(true);
    await escrever(campo('Seu CPF'), '52998224726');
    expect(texto()).toContain('Confira o CPF');
    expect(botao('Continuar').disabled).toBe(true);
    await escrever(campo('Seu CPF'), '52998224725');
    expect(campo('Seu CPF').value).toBe('529.982.247-25');
    expect(botao('Continuar').disabled).toBe(false);
  });

  it('identifica o aluno: manda CPF em dígitos e a data em ISO, e troca os passos 1 e 2 pela linha de confirmação', async () => {
    await montar();
    await identificar();
    expect(chamadas[0]).toEqual({
      action: 'referral-identify', slug: 'academia-teste', cpf: '52998224725', birthDate: '1990-04-23', website: '',
    });
    expect(texto()).toContain('Aluno confirmado');
    expect(texto()).toContain('Maria');
    expect(campo('Seu CPF')).toBeNull();
    expect(campo('Sua data de nascimento')).toBeNull();
  });

  it('depois de identificar, o foco vai para o nome do amigo', async () => {
    await montar();
    await identificar();
    expect(document.activeElement).toBe(campo('Nome do seu amigo'));
  });

  it('dados que não conferem: mostra o aviso do mockup e fica no passo da data', async () => {
    await montar();
    respostas.push({ status: 404, corpo: { error: 'nao_encontrado' } });
    await escrever(campo('Seu CPF'), '52998224725');
    await clicar(botao('Continuar'));
    await escrever(campo('Sua data de nascimento'), '23041990');
    await clicar(botao('Confirmar que sou aluno'));
    expect(alerta()).toBe(NOT_FOUND_MESSAGE);
    expect(campo('Sua data de nascimento')).toBeTruthy();
    expect(texto()).not.toContain('Aluno confirmado');
  });

  it('muitas tentativas: aviso e botão desligado até a pessoa mexer na data', async () => {
    await montar();
    respostas.push({ status: 429, corpo: { error: 'limite' } });
    await escrever(campo('Seu CPF'), '52998224725');
    await clicar(botao('Continuar'));
    await escrever(campo('Sua data de nascimento'), '23041990');
    await clicar(botao('Confirmar que sou aluno'));
    expect(alerta()).toBe(TOO_MANY_MESSAGE);
    expect(botao('Confirmar que sou aluno').disabled).toBe(true);
    await escrever(campo('Sua data de nascimento'), '23041991');
    expect(botao('Confirmar que sou aluno').disabled).toBe(false);
  });

  it('percorre os passos até emitir o passe, mandando o passe e nunca o ref', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    await clicar(botao('Musculação'));
    await clicar(botao('Continuar'));
    expect(texto()).toContain('Tudo certo, Maria?');
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    await clicar(botao('Emitir passe'));
    expect(chamadas[1]).toEqual({
      action: 'referral-signup', slug: 'academia-teste', token: 'passe-1', name: 'Pedro Lima',
      whatsapp: '(51) 9 8765-4321', modalidade: 'Musculação', website: '',
    });
    expect(titulo()).toBe('Passe emitido, Maria.');
    expect(texto()).toContain('EMITIDO');
    expect(texto()).toContain('Pedro');
  });

  it('pular a modalidade segue sem ela', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    await clicar(botao('Ainda não sabe? Pular'));
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    await clicar(botao('Emitir passe'));
    expect(chamadas[1].modalidade).toBe('');
  });

  it('academia sem modalidade cadastrada não tem o passo da modalidade', async () => {
    await montar({ ...INFO, modalities: [] });
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    expect(texto()).toContain('Tudo certo, Maria?');
  });

  it('"Indicar outro amigo" volta ao nome com a aluna ainda identificada; "Terminar" recomeça', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    await clicar(botao('Emitir passe'));
    await clicar(botao('Indicar outro amigo'));
    expect(campo('Nome do seu amigo').value).toBe('');
    expect(texto()).toContain('Aluno confirmado');
    await clicar(botao('Não sou eu'));
    expect(campo('Seu CPF').value).toBe('');
    expect(texto()).not.toContain('Aluno confirmado');
  });

  it('"Não sou eu" apaga tudo do amigo e recomeça no CPF', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Não sou eu'));
    expect(campo('Seu CPF')).toBeTruthy();
    expect(texto()).not.toContain('Pedro');
    expect(titulo()).toBe('Traga um amigo.');
  });

  it('passe vencido no envio: volta ao CPF com o aviso e sem dados da pessoa', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    respostas.push({ status: 401, corpo: { error: 'passe_expirado' } });
    await clicar(botao('Emitir passe'));
    expect(alerta()).toBe(PASS_EXPIRED_MESSAGE);
    expect(campo('Seu CPF').value).toBe('');
    expect(texto()).not.toContain('Aluno confirmado');
  });

  it('CPF e nascimento nunca vão para a URL, o título ou outro endereço que não o da API', async () => {
    const fn = fetch;
    await montar();
    await identificar();
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('');
    expect(document.title).not.toMatch(/\d{4}/);
    expect(fn.mock.calls.every((c) => c[0] === '/api/tenant-resolve')).toBe(true);
  });

  it('não guarda o passe nem os dados no armazenamento do navegador', async () => {
    await montar();
    await identificar();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('o campo escondido (honeypot) existe e está fora do Tab e da leitura', async () => {
    await montar();
    const hp = document.querySelector('input[name="website"]');
    expect(hp).toBeTruthy();
    expect(hp.tabIndex).toBe(-1);
    expect(hp.getAttribute('aria-hidden')).toBe('true');
  });

  it('a página abre sem foco em nenhum campo, também no StrictMode do dev', async () => {
    await montar();
    expect(document.activeElement).toBe(document.body);
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar(INFO, { estrito: true });
    expect(document.activeElement).toBe(document.body);
    expect(campo('Seu CPF')).toBeTruthy();
  });

  it('o selo do passe diz "Indicação sua" antes de reconhecer a aluna e "Indicação de Maria" depois', async () => {
    await montar();
    expect(selo()).toBe('Indicação sua');
    await identificar();
    expect(selo()).toBe('Indicação de Maria');
  });

  it('o passe dá o tranco ao avançar, cai ao emitir e não mexe ao voltar', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    expect(passe().classList.contains('tick')).toBe(true);
    expect(passe().classList.contains('enter')).toBe(false);
    await clicar(document.querySelector('button[aria-label="Editar nome do amigo"]'));
    expect(passe().classList.contains('tick')).toBe(false);
    expect(passe().classList.contains('enter')).toBe(false);
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    await clicar(botao('Emitir passe'));
    expect(passe().classList.contains('enter')).toBe(true);
    expect(passe().classList.contains('big')).toBe(true);
    expect(passe().classList.contains('tick')).toBe(false);
    await clicar(botao('Indicar outro amigo'));
    expect(passe().classList.contains('tick')).toBe(false);
    expect(passe().classList.contains('enter')).toBe(false);
    await clicar(botao('Não sou eu'));
    expect(passe().classList.contains('tick')).toBe(false);
  });

  it.each([
    ['sem rede', () => vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); })), NETWORK_MESSAGE],
    ['falha do servidor', () => respostas.push({ status: 500, corpo: {} }), FAILED_MESSAGE],
    ['limite com a mensagem do servidor', () => respostas.push({ status: 429, corpo: { message: 'Muitos pedidos, espere um pouco.' } }), 'Muitos pedidos, espere um pouco.'],
  ])('erro ao emitir (%s): mostra o aviso certo e fica na conferência', async (_nome, prepara, esperado) => {
    await montar();
    await ateConferencia();
    prepara();
    await clicar(botao('Emitir passe'));
    expect(alerta()).toBe(esperado);
    expect(texto()).toContain('Tudo certo, Maria?');
    expect(botao('Emitir passe').disabled).toBe(false);
    expect(titulo()).toBe('Traga um amigo.');
  });

  it('"Editar" de um passo feito reabre o passo com o valor que estava', async () => {
    await montar();
    await escrever(campo('Seu CPF'), '52998224725');
    await clicar(botao('Continuar'));
    expect(campo('Seu CPF')).toBeNull();
    await clicar(document.querySelector('button[aria-label="Editar CPF"]'));
    expect(campo('Seu CPF').value).toBe('529.982.247-25');
    expect(campo('Sua data de nascimento')).toBeNull();

    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    expect(campo('Nome do seu amigo')).toBeNull();
    await clicar(document.querySelector('button[aria-label="Editar nome do amigo"]'));
    expect(campo('Nome do seu amigo').value).toBe('Pedro Lima');
    expect(campo('WhatsApp do seu amigo')).toBeNull();
  });

  it('a modalidade desmarca no segundo clique e só uma fica marcada', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    const marcada = (nome) => botao(nome).getAttribute('aria-pressed');
    expect([marcada('Musculação'), marcada('Funcional')]).toEqual(['false', 'false']);
    await clicar(botao('Musculação'));
    expect([marcada('Musculação'), marcada('Funcional')]).toEqual(['true', 'false']);
    await clicar(botao('Funcional'));
    expect([marcada('Musculação'), marcada('Funcional')]).toEqual(['false', 'true']);
    await clicar(botao('Funcional'));
    expect([marcada('Musculação'), marcada('Funcional')]).toEqual(['false', 'false']);
  });

  it('"Ainda não sabe? Pular" depois de escolher uma modalidade segue sem ela', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    await clicar(botao('Musculação'));
    await clicar(botao('Ainda não sabe? Pular'));
    expect(texto()).toContain('Sem preferência');
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    await clicar(botao('Emitir passe'));
    expect(chamadas[1].modalidade).toBe('');
  });

  it('o rodapé de dúvida aparece nos passos e "Pode fechar esta página." só no passe emitido', async () => {
    await montar();
    expect(texto()).toContain(RODAPE);
    expect(texto()).not.toContain(FECHAR);
    await ateConferencia();
    expect(texto()).toContain(RODAPE);
    expect(texto()).not.toContain(FECHAR);
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    await clicar(botao('Emitir passe'));
    expect(texto()).toContain(FECHAR);
    expect(texto()).not.toContain(RODAPE);
  });

  it('na conferência o foco vai para o título, e não para o botão de emitir', async () => {
    await montar();
    await ateConferencia();
    const tituloConferencia = document.querySelector('.ur-final-q');
    expect(tituloConferencia.textContent).toBe('Tudo certo, Maria?');
    expect(document.activeElement).toBe(tituloConferencia);
    expect(document.activeElement).not.toBe(botao('Emitir passe'));
    expect(document.querySelector('.ur-sr').textContent).toBe('Tudo certo, Maria?');
  });

  it('o CSS dá 44 px de alvo de toque às modalidades e aos links', () => {
    const css = readFileSync(join(AQUI, '../../views/public/universalReferral.css'), 'utf8');
    expect(css).toMatch(/\.ur-chip\s*\{[^}]*[\s;{]height:\s*44px/);
    expect(css).toMatch(/\.ur-link\s*\{[^}]*\bmin-height:\s*44px/);
    expect(css).toMatch(/\.ur-link\s*\{[^}]*\bmin-width:\s*44px/);
  });

  it('o CSS desliga o movimento com prefers-reduced-motion', () => {
    const css = readFileSync(join(AQUI, '../../views/public/universalReferral.css'), 'utf8');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toMatch(/animation:\s*none\s*!important/);
  });
});
