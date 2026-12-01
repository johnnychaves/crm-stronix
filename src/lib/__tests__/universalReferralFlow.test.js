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
// O botão "desligado" usa aria-disabled e fica no Tab: o foco não se perde e o teclado ouve o motivo.
const desligado = (el) => el.getAttribute('aria-disabled') === 'true';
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
    expect(desligado(botao('Continuar'))).toBe(true);
    await escrever(campo('Seu CPF'), '52998224726');
    expect(texto()).toContain('Confira o CPF');
    expect(desligado(botao('Continuar'))).toBe(true);
    await escrever(campo('Seu CPF'), '52998224725');
    expect(campo('Seu CPF').value).toBe('529.982.247-25');
    expect(desligado(botao('Continuar'))).toBe(false);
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
    expect(desligado(botao('Confirmar que sou aluno'))).toBe(true);
    await escrever(campo('Sua data de nascimento'), '23041991');
    expect(desligado(botao('Confirmar que sou aluno'))).toBe(false);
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
    expect(desligado(botao('Emitir passe'))).toBe(false);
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
    expect(tituloConferencia.tagName).toBe('H2');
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

// ---- fetch que só responde quando o teste manda, para provar as corridas ----
function fetchPendente() {
  const pendentes = [];
  vi.stubGlobal('fetch', vi.fn((_url, opts) => new Promise((resolve) => {
    chamadas.push(JSON.parse(opts.body));
    pendentes.push((r) => resolve({ status: r.status, json: async () => r.corpo }));
  })));
  return pendentes;
}
async function responder(pendentes, i, r) {
  await act(async () => { pendentes[i](r); await new Promise((x) => setTimeout(x, 0)); });
}
async function ateOCpfEaData() {
  await escrever(campo('Seu CPF'), '52998224725');
  await clicar(botao('Continuar'));
  await escrever(campo('Sua data de nascimento'), '23041990');
}
const editarCpf = () => document.querySelector('button[aria-label="Editar CPF"]');

// Com o CPF já aceito, digita o nascimento e confirma (o servidor reconhece a aluna).
async function concluirIdentificacao() {
  await escrever(campo('Sua data de nascimento'), '23041990');
  respostas.push(IDENTIFICADA);
  await clicar(botao('Confirmar que sou aluno'));
}

describe('o botão desligado fica no Tab e o foco não se perde', () => {
  it('"Confirmar que sou aluno" durante a requisição: sem disabled, com aria-disabled, foco no botão e um pedido só', async () => {
    await montar();
    await ateOCpfEaData();
    const pend = fetchPendente();
    const b = botao('Confirmar que sou aluno');
    b.focus();
    await clicar(b);
    expect(b.textContent).toBe('Conferindo…');
    expect(b.hasAttribute('disabled')).toBe(false);
    expect(desligado(b)).toBe(true);
    expect(document.activeElement).toBe(b);
    await clicar(b);
    expect(pend.length).toBe(1);
  });

  it('"Emitir passe" durante a requisição: sem disabled, com aria-disabled, foco no botão e um pedido só', async () => {
    await montar();
    await ateConferencia();
    const pend = fetchPendente();
    const b = botao('Emitir passe');
    b.focus();
    await clicar(b);
    expect(b.textContent).toBe('Emitindo…');
    expect(b.hasAttribute('disabled')).toBe(false);
    expect(desligado(b)).toBe(true);
    expect(document.activeElement).toBe(b);
    await clicar(b);
    expect(pend.length).toBe(1);
  });

  it('nenhum "Continuar" usa disabled, e o desligado não avança nem pelo clique nem pelo Enter', async () => {
    await montar();
    const b = botao('Continuar');
    expect(b.hasAttribute('disabled')).toBe(false);
    expect(desligado(b)).toBe(true);
    await clicar(b);
    expect(campo('Seu CPF')).toBeTruthy();
    expect(campo('Sua data de nascimento')).toBeNull();
    await escrever(campo('Seu CPF'), '52998224725');
    await clicar(botao('Continuar'));
    await concluirIdentificacao();
    expect(botao('Continuar').hasAttribute('disabled')).toBe(false);
    expect(desligado(botao('Continuar'))).toBe(true);
    await clicar(botao('Continuar'));
    expect(campo('Nome do seu amigo')).toBeTruthy();
    expect(campo('WhatsApp do seu amigo')).toBeNull();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    expect(botao('Continuar').hasAttribute('disabled')).toBe(false);
    expect(desligado(botao('Continuar'))).toBe(true);
    await clicar(botao('Continuar'));
    expect(campo('WhatsApp do seu amigo')).toBeTruthy();
    expect(texto()).not.toContain('Tudo certo');
  });

  it('limite de tentativas: o botão fica aria-disabled e o Enter no campo não manda de novo', async () => {
    await montar();
    respostas.push({ status: 429, corpo: { error: 'limite' } });
    await ateOCpfEaData();
    await clicar(botao('Confirmar que sou aluno'));
    expect(chamadas.length).toBe(1);
    expect(desligado(botao('Confirmar que sou aluno'))).toBe(true);
    await act(async () => { campo('Sua data de nascimento').form.requestSubmit(); await new Promise((x) => setTimeout(x, 0)); });
    expect(chamadas.length).toBe(1);
  });
});

describe('resposta lenta que chega depois de a pessoa recomeçar', () => {
  it('"Não sou eu" no meio do "Emitir passe": a resposta é ignorada e a tela fica no CPF', async () => {
    await montar();
    await ateConferencia();
    const pend = fetchPendente();
    await clicar(botao('Emitir passe'));
    expect(pend.length).toBe(1);
    await clicar(botao('Não sou eu'));
    expect(campo('Seu CPF')).toBeTruthy();
    await responder(pend, 0, { status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    expect(titulo()).toBe('Traga um amigo.');
    expect(passe().classList.contains('big')).toBe(false);
    expect(campo('Seu CPF').value).toBe('');
    expect(texto()).not.toContain('Passe emitido');
    expect(texto()).not.toContain('Aluno confirmado');
  });

  it('depois da resposta ignorada, identificar de novo e emitir funciona', async () => {
    await montar();
    await ateConferencia();
    const pend = fetchPendente();
    await clicar(botao('Emitir passe'));
    await clicar(botao('Não sou eu'));
    await responder(pend, 0, { status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    fetchFalso();
    await ateConferencia();
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    await clicar(botao('Emitir passe'));
    expect(titulo()).toBe('Passe emitido, Maria.');
  });

  it('"Editar CPF" no meio do "Confirmar que sou aluno": a resposta de reconhecimento é ignorada', async () => {
    await montar();
    await ateOCpfEaData();
    const pend = fetchPendente();
    await clicar(botao('Confirmar que sou aluno'));
    await clicar(editarCpf());
    await responder(pend, 0, IDENTIFICADA);
    expect(campo('Seu CPF').value).toBe('529.982.247-25');
    expect(texto()).not.toContain('Aluno confirmado');
    expect(campo('Nome do seu amigo')).toBeNull();
    expect(titulo()).toBe('Traga um amigo.');
  });

  it('com dois pedidos no ar, só vale a resposta do último e o botão não destrava no meio', async () => {
    await montar();
    await ateOCpfEaData();
    const pend = fetchPendente();
    await clicar(botao('Confirmar que sou aluno'));
    await clicar(editarCpf());
    await clicar(botao('Continuar'));
    await clicar(botao('Confirmar que sou aluno'));
    expect(pend.length).toBe(2);
    await responder(pend, 0, IDENTIFICADA);
    expect(texto()).not.toContain('Aluno confirmado');
    expect(desligado(botao('Conferindo…'))).toBe(true);
    await responder(pend, 1, { status: 200, corpo: { ok: true, token: 'passe-2', firstName: 'Joana' } });
    expect(texto()).toContain('Joana');
    expect(texto()).not.toContain('Maria');
    expect(campo('Nome do seu amigo')).toBeTruthy();
  });
});

describe('erro de envio velho não volta', () => {
  it('o aviso do envio some quando a pessoa sai da conferência e volta', async () => {
    await montar();
    await ateConferencia();
    respostas.push({ status: 500, corpo: {} });
    await clicar(botao('Emitir passe'));
    expect(alerta()).toBe(FAILED_MESSAGE);
    await clicar(document.querySelector('button[aria-label="Editar nome do amigo"]'));
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    expect(texto()).toContain('Tudo certo, Maria?');
    expect(alerta()).toBeUndefined();
  });
});

describe('o leitor de tela recebe a validação e a razão do botão', () => {
  const descricao = (el) => document.getElementById(el.getAttribute('aria-describedby'));

  it('CPF: a região de status existe desde o início, vazia, e recebe o erro; o campo e o botão apontam para a razão certa', async () => {
    await montar();
    const input = campo('Seu CPF');
    const status = document.getElementById('ur-err-cpf');
    // A região viva já está montada e vazia antes do erro: é o que faz o leitor de tela anunciar o texto que entra nela.
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toBe('');
    expect(descricao(input).textContent).toBe('Usamos só para achar o seu cadastro de aluno.');
    expect(descricao(input).hasAttribute('role')).toBe(false);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(botao('Continuar').getAttribute('aria-describedby')).toBe('ur-sr-cpf');
    expect(document.getElementById('ur-sr-cpf').textContent).toBe('Digite os 11 números do CPF para continuar.');
    await escrever(input, '5299822472');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(botao('Continuar').getAttribute('aria-describedby')).toBe('ur-sr-cpf');
    await escrever(input, '52998224726');
    expect(document.getElementById('ur-err-cpf')).toBe(status);
    expect(status.textContent).toBe('Confira o CPF, ele parece incorreto.');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(descricao(input)).toBe(status);
    expect(botao('Continuar').getAttribute('aria-describedby')).toBe('ur-err-cpf');
    expect(texto()).not.toContain('Usamos só para achar');
    await escrever(input, '52998224725');
    expect(document.getElementById('ur-err-cpf')).toBe(status);
    expect(status.textContent).toBe('');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(descricao(input).textContent).toContain('Usamos só para achar');
    expect(botao('Continuar').hasAttribute('aria-describedby')).toBe(false);
  });

  it('data: a região de status fica montada, o erro entra nela, e o botão aponta para a razão enquanto a data é a causa', async () => {
    await montar();
    await ateOCpfEaData();
    const input = campo('Sua data de nascimento');
    const b = botao('Confirmar que sou aluno');
    const status = document.getElementById('ur-err-birth');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toBe('');
    expect(input.hasAttribute('aria-describedby')).toBe(false);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(document.getElementById('ur-sr-birth').textContent).toBe('Digite a data de nascimento com dia, mês e ano para continuar.');
    await escrever(input, '');
    expect(b.getAttribute('aria-describedby')).toBe('ur-sr-birth');
    await escrever(input, '3102199');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(b.getAttribute('aria-describedby')).toBe('ur-sr-birth');
    await escrever(input, '31021990');
    expect(document.getElementById('ur-err-birth')).toBe(status);
    expect(status.textContent).toBe('Confira a data.');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(descricao(input)).toBe(status);
    expect(b.getAttribute('aria-describedby')).toBe('ur-err-birth');
    expect(desligado(b)).toBe(true);
    await escrever(input, '23041990');
    expect(status.textContent).toBe('');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(input.hasAttribute('aria-describedby')).toBe(false);
    expect(desligado(b)).toBe(false);
    expect(b.hasAttribute('aria-describedby')).toBe(false);
  });

  it('nome e WhatsApp do amigo: o campo tem a dica, e o botão só aponta para ela enquanto está desligado', async () => {
    await montar();
    await identificar();
    const nome = campo('Nome do seu amigo');
    expect(descricao(nome).textContent).toBe('Escreva o nome do seu amigo para continuar.');
    expect(descricao(nome).classList.contains('ur-sr')).toBe(true);
    expect(botao('Continuar').getAttribute('aria-describedby')).toBe(nome.getAttribute('aria-describedby'));
    await escrever(nome, 'Pedro Lima');
    expect(desligado(botao('Continuar'))).toBe(false);
    expect(botao('Continuar').hasAttribute('aria-describedby')).toBe(false);
    await clicar(botao('Continuar'));
    const fone = campo('WhatsApp do seu amigo');
    expect(descricao(fone).textContent).toContain('A equipe chama nesse número');
    const dica = document.getElementById('ur-sr-phone');
    expect(dica.textContent).toBe('Digite o WhatsApp do seu amigo com DDD para continuar.');
    expect(dica.classList.contains('ur-sr')).toBe(true);
    expect(desligado(botao('Continuar'))).toBe(true);
    expect(botao('Continuar').getAttribute('aria-describedby')).toBe('ur-sr-phone');
    await escrever(fone, '5198765');
    expect(botao('Continuar').getAttribute('aria-describedby')).toBe('ur-sr-phone');
    await escrever(fone, '51987654321');
    expect(desligado(botao('Continuar'))).toBe(false);
    expect(botao('Continuar').hasAttribute('aria-describedby')).toBe(false);
  });
});

describe('o passe é uma imagem com texto para o leitor de tela', () => {
  it('antes de tudo, durante o preenchimento e depois de emitir', async () => {
    await montar();
    expect(passe().getAttribute('role')).toBe('img');
    expect(passe().hasAttribute('aria-hidden')).toBe(false);
    expect(passe().getAttribute('aria-label')).toBe('Passe de visita, ainda sem nome. Indicação sua. Academia Teste.');
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    expect(passe().getAttribute('aria-label')).toBe('Passe de visita para Pedro. Indicação de Maria. Academia Teste.');
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    await clicar(botao('Musculação'));
    await clicar(botao('Continuar'));
    expect(passe().getAttribute('aria-label')).toBe(
      'Passe de visita para Pedro, (51) 9 8765-4321, Musculação. Indicação de Maria. Academia Teste.',
    );
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    await clicar(botao('Emitir passe'));
    expect(passe().getAttribute('role')).toBe('img');
    expect(passe().getAttribute('aria-label')).toBe(
      'Passe de visita para Pedro, (51) 9 8765-4321, Musculação. Indicação de Maria. Academia Teste. Emitido.',
    );
  });
});

describe('os campos de texto não passam pelo corretor e não ganham nome nem id', () => {
  it('CPF, data e telefone sem corretor nem autocorreção; nome sem corretor; CPF e data sem name nem id', async () => {
    await montar();
    await identificar();
    expect(campo('Nome do seu amigo').getAttribute('spellcheck')).toBe('false');
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    const fone = campo('WhatsApp do seu amigo');
    expect(fone.getAttribute('spellcheck')).toBe('false');
    expect(fone.getAttribute('autocorrect')).toBe('off');
    await clicar(botao('Não sou eu'));
    const cpf = campo('Seu CPF');
    expect(cpf.getAttribute('spellcheck')).toBe('false');
    expect(cpf.getAttribute('autocorrect')).toBe('off');
    await escrever(cpf, '52998224725');
    await clicar(botao('Continuar'));
    const data = campo('Sua data de nascimento');
    expect(data.getAttribute('spellcheck')).toBe('false');
    expect(data.getAttribute('autocorrect')).toBe('off');
    for (const el of [cpf, data]) {
      expect(el.hasAttribute('name')).toBe(false);
      expect(el.hasAttribute('id')).toBe(false);
    }
  });
});

describe('o passe emitido mostra o que foi enviado', () => {
  it('o que a pessoa edita enquanto o envio demora não muda o passe, o aria-label nem o resumo', async () => {
    await montar();
    await ateConferencia();
    const pend = fetchPendente();
    await clicar(botao('Emitir passe'));
    expect(chamadas.at(-1)).toMatchObject({ name: 'Pedro Lima', whatsapp: '(51) 9 8765-4321', modalidade: '' });
    // Durante o "Emitindo…" a pessoa volta, troca o número e escolhe uma modalidade.
    await clicar(document.querySelector('button[aria-label="Editar WhatsApp do amigo"]'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654300');
    await clicar(botao('Continuar'));
    await clicar(botao('Funcional'));
    await clicar(botao('Continuar'));
    expect(texto()).toContain('Tudo certo, Maria?');
    await responder(pend, 0, { status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    expect(titulo()).toBe('Passe emitido, Maria.');
    expect(passe().classList.contains('big')).toBe(true);
    const linha = document.querySelector('.ur-pass-line').textContent;
    expect(linha).toContain('(51) 9 8765-4321');
    expect(linha).not.toContain('4300');
    expect(linha).not.toContain('Funcional');
    expect(passe().getAttribute('aria-label')).toBe('Passe de visita para Pedro, (51) 9 8765-4321. Indicação de Maria. Academia Teste. Emitido.');
  });

  it('"Indicar outro amigo" e "Terminar" largam o que foi enviado', async () => {
    await montar();
    await ateConferencia();
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    await clicar(botao('Emitir passe'));
    expect(passe().getAttribute('aria-label')).toContain('(51) 9 8765-4321');
    await clicar(botao('Indicar outro amigo'));
    expect(passe().getAttribute('aria-label')).toBe('Passe de visita, ainda sem nome. Indicação de Maria. Academia Teste.');
    await escrever(campo('Nome do seu amigo'), 'Joao Souza');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51912345678');
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Joao' } });
    await clicar(botao('Emitir passe'));
    expect(passe().getAttribute('aria-label')).toBe('Passe de visita para Joao, (51) 9 1234-5678. Indicação de Maria. Academia Teste. Emitido.');
    await clicar(botao('Terminar'));
    expect(passe().getAttribute('aria-label')).toBe('Passe de visita, ainda sem nome. Indicação sua. Academia Teste.');
  });
});

describe('"Confirmar que sou aluno" só pede o reconhecimento com os dados completos', () => {
  const tentar = async () => {
    await clicar(botao('Confirmar que sou aluno'));
    await act(async () => { campo('Sua data de nascimento').form.requestSubmit(); await new Promise((x) => setTimeout(x, 0)); });
  };

  it.each([
    ['vazia', ''],
    ['incompleta', '2304'],
    ['com dia e mês sem ano', '23/04/19'],
    ['que não existe', '31021990'],
    ['no futuro', '23042099'],
  ])('data %s: nem o clique nem o Enter mandam pedido', async (_nome, data) => {
    await montar();
    await ateOCpfEaData();
    // ateOCpfEaData já digitou uma data certa: troca pela do caso (a vazia apaga).
    await escrever(campo('Sua data de nascimento'), data);
    await tentar();
    expect(fetch).not.toHaveBeenCalled();
    expect(chamadas.length).toBe(0);
    expect(texto()).not.toContain('Aluno confirmado');
    expect(campo('Sua data de nascimento')).toBeTruthy();
  });

  it('CPF inválido não deixa chegar ao passo da data, e nada é enviado', async () => {
    await montar();
    await escrever(campo('Seu CPF'), '52998224726');
    await clicar(botao('Continuar'));
    await act(async () => { campo('Seu CPF').form.requestSubmit(); await new Promise((x) => setTimeout(x, 0)); });
    expect(campo('Sua data de nascimento')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('com os dados certos o pedido sai uma vez', async () => {
    await montar();
    await ateOCpfEaData();
    respostas.push(IDENTIFICADA);
    await clicar(botao('Confirmar que sou aluno'));
    expect(chamadas.length).toBe(1);
    expect(texto()).toContain('Aluno confirmado');
  });
});

describe('resposta do servidor sem corpo ou com corpo null', () => {
  it('no reconhecimento: mostra o aviso de falha e destrava o botão', async () => {
    await montar();
    await ateOCpfEaData();
    respostas.push({ status: 200, corpo: null });
    await clicar(botao('Confirmar que sou aluno'));
    expect(alerta()).toBe(FAILED_MESSAGE);
    expect(botao('Confirmar que sou aluno').textContent).toBe('Confirmar que sou aluno');
    expect(desligado(botao('Confirmar que sou aluno'))).toBe(false);
  });

  it('no envio: mostra o aviso de falha e destrava o botão', async () => {
    await montar();
    await ateConferencia();
    respostas.push({ status: 200, corpo: null });
    await clicar(botao('Emitir passe'));
    expect(alerta()).toBe(FAILED_MESSAGE);
    expect(botao('Emitir passe').textContent).toBe('Emitir passe');
    expect(desligado(botao('Emitir passe'))).toBe(false);
  });
});

describe('academia sem nome cadastrado', () => {
  it.each([['vazio', ''], ['ausente', undefined]])('nome %s: o passe, o aria-label e o cabeçalho usam o texto de reserva, nunca "undefined"', async (_n, displayName) => {
    await montar({ ...INFO, displayName });
    expect(passe().getAttribute('aria-label')).toBe('Passe de visita, ainda sem nome. Indicação sua. Sua academia.');
    expect(document.querySelector('.ur-pass-stub').textContent).toContain('Sua academia');
    expect(document.querySelector('.ur-gname').textContent).toBe('Sua academia');
    expect(document.body.textContent).not.toContain('undefined');
  });
});

describe('o CSS da página pública', () => {
  const css = readFileSync(join(AQUI, '../../views/public/universalReferral.css'), 'utf8');
  const cor = (nome) => {
    const m = new RegExp(`${nome}:\\s*(#[0-9A-Fa-f]{6})`).exec(css);
    return m && m[1];
  };
  const luz = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const razao = (a, b) => {
    const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };

  it('o anel de foco dos links fica por dentro da caixa, porque o passo corta o que passa da borda', () => {
    expect(css).toMatch(/\.ur-step\s*\{[^}]*overflow:\s*hidden/);
    expect(css).toMatch(/\.ur-link:focus-visible\s*\{[^}]*outline-offset:\s*-3px/);
  });

  it('o botão desligado é aria-disabled, nunca o atributo disabled', () => {
    expect(css).toContain(".ur-btn[aria-disabled='true']");
    expect(css).not.toMatch(/\[disabled\]/);
  });

  it('o placeholder tem 4,5:1 e a linha do campo tem 3:1 sobre o card', () => {
    const card = cor('--card');
    expect(razao(cor('--ph'), card)).toBeGreaterThanOrEqual(4.5);
    expect(razao(cor('--input-line'), card)).toBeGreaterThanOrEqual(3);
    expect(css).toMatch(/\.ur-input\s*\{[^}]*border-bottom:\s*1\.5px solid var\(--input-line\)/);
    expect(css).toMatch(/\.ur-input::placeholder\s*\{[^}]*color:\s*var\(--ph\)/);
  });

  it('a região de status do erro não ocupa espaço quando está vazia', () => {
    expect(css).toMatch(/\.ur-status\s*\{[^}]*margin:\s*0/);
    expect(css).toMatch(/\.ur-status:not\(:empty\)\s*\{[^}]*margin-top:\s*10px/);
  });

  it('com movimento reduzido o selo continua visível pelo estilo base', () => {
    expect(css).toMatch(/\.ur-seal\s*\{[^}]*opacity:\s*\.88/);
    expect(css).toMatch(/\.ur-seal\s*\{[^}]*rotate\(-14deg\)/);
    const reduzido = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduzido).not.toContain('.ur-seal');
  });
});
