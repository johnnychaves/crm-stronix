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
const voltar = () => document.querySelector('button[aria-label="Voltar"]');
const raiz = () => document.querySelector('.ur-root');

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
async function enviarFormulario(el) {
  await act(async () => { el.form.requestSubmit(); await new Promise((x) => setTimeout(x, 0)); });
}

const IDENTIFICADA = { status: 200, corpo: { ok: true, token: 'passe-1', firstName: 'Maria', expiresInSec: 1800 } };
const ENVIADO = { status: 200, corpo: { ok: true, firstName: 'Pedro' } };

// Do CPF até o "Tudo certo, Maria?".
async function identificar() {
  respostas.push(IDENTIFICADA);
  await escrever(campo('Seu CPF'), '52998224725');
  await clicar(botao('Continuar'));
  await escrever(campo('Sua data de nascimento'), '23041990');
  await clicar(botao('Confirmar que sou aluno'));
}
// Confirma "Sim, sou eu" e chega na tela do amigo.
async function ateOAmigo() {
  await identificar();
  await clicar(botao('Sim, sou eu'));
}
async function preencherAmigo(nome = 'Pedro Lima', fone = '51987654321') {
  await escrever(campo('Nome do seu amigo'), nome);
  await escrever(campo('WhatsApp do seu amigo'), fone);
}
async function ateOEnvio() {
  await ateOAmigo();
  await preencherAmigo();
}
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

  it('a barra de progresso diz em que passo a pessoa está, e só há "Voltar" depois do primeiro', async () => {
    await montar();
    expect(document.querySelector('[role="img"][aria-label="Passo 1 de 4"]')).toBeTruthy();
    expect(voltar()).toBeNull();
    await escrever(campo('Seu CPF'), '52998224725');
    await clicar(botao('Continuar'));
    expect(document.querySelector('[role="img"][aria-label="Passo 2 de 4"]')).toBeTruthy();
    expect(voltar()).toBeTruthy();
  });

  it('identifica o aluno: manda CPF em dígitos e a data em ISO, e abre o "Tudo certo" com o primeiro nome', async () => {
    await montar();
    await identificar();
    expect(chamadas[0]).toEqual({
      action: 'referral-identify', slug: 'academia-teste', cpf: '52998224725', birthDate: '1990-04-23', website: '',
    });
    expect(titulo()).toBe('Tudo certo, Maria?');
    expect(texto()).toContain('Aluno confirmado');
    expect(campo('Seu CPF')).toBeNull();
    expect(campo('Sua data de nascimento')).toBeNull();
    expect(document.querySelector('[role="img"][aria-label="Passo 3 de 4"]')).toBeTruthy();
  });

  it('no "Tudo certo" o foco vai para o título, e não para o botão', async () => {
    await montar();
    await identificar();
    const t = document.querySelector('h1');
    expect(t.tabIndex).toBe(-1);
    expect(document.activeElement).toBe(t);
    expect(document.activeElement).not.toBe(botao('Sim, sou eu'));
    expect(document.querySelector('.ur-live').textContent).toBe('Tudo certo, Maria?');
  });

  it('"Sim, sou eu" abre a tela do amigo com o foco no nome', async () => {
    await montar();
    await ateOAmigo();
    expect(titulo()).toBe('Quem você quer trazer?');
    expect(document.activeElement).toBe(campo('Nome do seu amigo'));
    expect(document.querySelector('[role="img"][aria-label="Passo 4 de 4"]')).toBeTruthy();
  });

  it('dados que não conferem: mostra o aviso e fica na tela da data', async () => {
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

  it('percorre as telas até enviar o convite, mandando o passe e nunca o ref', async () => {
    await montar();
    await ateOAmigo();
    await preencherAmigo();
    await clicar(botao('Musculação'));
    respostas.push(ENVIADO);
    await clicar(botao('Enviar convite'));
    expect(chamadas[1]).toEqual({
      action: 'referral-signup', slug: 'academia-teste', token: 'passe-1', name: 'Pedro Lima',
      whatsapp: '(51) 9 8765-4321', modalidade: 'Musculação', website: '',
    });
    expect(titulo()).toBe('Convite enviado.');
    expect(texto()).toContain('A equipe da Academia Teste vai chamar Pedro no WhatsApp.');
  });

  it('a modalidade é opcional: sem escolher, o convite sai sem ela', async () => {
    await montar();
    await ateOEnvio();
    respostas.push(ENVIADO);
    await clicar(botao('Enviar convite'));
    expect(chamadas[1].modalidade).toBe('');
  });

  it('a modalidade desmarca no segundo clique e só uma fica marcada', async () => {
    await montar();
    await ateOAmigo();
    const marcada = (nome) => botao(nome).getAttribute('aria-pressed');
    expect([marcada('Musculação'), marcada('Funcional')]).toEqual(['false', 'false']);
    await clicar(botao('Musculação'));
    expect([marcada('Musculação'), marcada('Funcional')]).toEqual(['true', 'false']);
    await clicar(botao('Funcional'));
    expect([marcada('Musculação'), marcada('Funcional')]).toEqual(['false', 'true']);
    await clicar(botao('Funcional'));
    expect([marcada('Musculação'), marcada('Funcional')]).toEqual(['false', 'false']);
  });

  it('academia sem modalidade cadastrada não mostra a escolha da modalidade', async () => {
    await montar({ ...INFO, modalities: [] });
    await ateOAmigo();
    expect(document.querySelector('[role="group"]')).toBeNull();
    expect(texto()).not.toContain('quer treinar');
    await preencherAmigo();
    respostas.push(ENVIADO);
    await clicar(botao('Enviar convite'));
    expect(titulo()).toBe('Convite enviado.');
  });

  it('o nome do enviado vem do que foi no pedido quando o servidor não devolve o primeiro nome', async () => {
    await montar();
    await ateOEnvio();
    respostas.push({ status: 200, corpo: { ok: true } });
    await clicar(botao('Enviar convite'));
    expect(texto()).toContain('vai chamar Pedro no WhatsApp');
  });

  it('"Indicar outro amigo" volta à tela do amigo, vazia e com a aluna ainda identificada; "Não sou eu" recomeça', async () => {
    await montar();
    await ateOEnvio();
    respostas.push(ENVIADO);
    await clicar(botao('Enviar convite'));
    await clicar(botao('Indicar outro amigo'));
    expect(campo('Nome do seu amigo').value).toBe('');
    expect(campo('WhatsApp do seu amigo').value).toBe('');
    expect(texto()).toContain('Maria');
    await clicar(botao('Não sou eu'));
    expect(campo('Seu CPF').value).toBe('');
    expect(texto()).not.toContain('Maria');
  });

  it('"Terminar" na tela de enviado larga os dados e volta ao CPF', async () => {
    await montar();
    await ateOEnvio();
    respostas.push(ENVIADO);
    await clicar(botao('Enviar convite'));
    await clicar(botao('Terminar'));
    expect(titulo()).toBe('Traga um amigo.');
    expect(campo('Seu CPF').value).toBe('');
    expect(texto()).not.toContain('Pedro');
    expect(texto()).not.toContain('Maria');
  });

  it('"Não sou eu" no "Tudo certo" recomeça no CPF', async () => {
    await montar();
    await identificar();
    await clicar(botao('Não sou eu'));
    expect(titulo()).toBe('Traga um amigo.');
    expect(campo('Seu CPF').value).toBe('');
    expect(texto()).not.toContain('Aluno confirmado');
  });

  it('"Não sou eu" na tela do amigo apaga tudo do amigo e recomeça no CPF', async () => {
    await montar();
    await ateOAmigo();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Não sou eu'));
    expect(campo('Seu CPF')).toBeTruthy();
    expect(texto()).not.toContain('Pedro');
    expect(titulo()).toBe('Traga um amigo.');
  });

  it('"Voltar" anda uma tela: do nascimento ao CPF (que fica preenchido) e do amigo ao "Tudo certo"', async () => {
    await montar();
    await escrever(campo('Seu CPF'), '52998224725');
    await clicar(botao('Continuar'));
    await clicar(voltar());
    expect(campo('Seu CPF').value).toBe('529.982.247-25');
    expect(document.activeElement).toBe(campo('Seu CPF'));
    await clicar(botao('Continuar'));
    respostas.push(IDENTIFICADA);
    await escrever(campo('Sua data de nascimento'), '23041990');
    await clicar(botao('Confirmar que sou aluno'));
    await clicar(botao('Sim, sou eu'));
    await clicar(voltar());
    expect(titulo()).toBe('Tudo certo, Maria?');
    // A tela do "Tudo certo" não tem "Voltar": quem não é a pessoa usa o "Não sou eu".
    expect(voltar()).toBeNull();
  });

  it('passe vencido no envio: volta ao CPF com o aviso e sem dados da pessoa', async () => {
    await montar();
    await ateOEnvio();
    respostas.push({ status: 401, corpo: { error: 'passe_expirado' } });
    await clicar(botao('Enviar convite'));
    expect(alerta()).toBe(PASS_EXPIRED_MESSAGE);
    expect(campo('Seu CPF').value).toBe('');
    expect(texto()).not.toContain('Aluno confirmado');
    expect(texto()).not.toContain('Maria');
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

  it.each([
    ['sem rede', () => vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); })), NETWORK_MESSAGE],
    ['falha do servidor', () => respostas.push({ status: 500, corpo: {} }), FAILED_MESSAGE],
    ['limite com a mensagem do servidor', () => respostas.push({ status: 429, corpo: { message: 'Muitos pedidos, espere um pouco.' } }), 'Muitos pedidos, espere um pouco.'],
  ])('erro ao enviar (%s): mostra o aviso certo e fica na tela do amigo, com os dados', async (_nome, prepara, esperado) => {
    await montar();
    await ateOEnvio();
    prepara();
    await clicar(botao('Enviar convite'));
    expect(alerta()).toBe(esperado);
    expect(titulo()).toBe('Quem você quer trazer?');
    expect(campo('Nome do seu amigo').value).toBe('Pedro Lima');
    expect(desligado(botao('Enviar convite'))).toBe(false);
  });

  it('o aviso do envio some quando a pessoa sai da tela do amigo e volta', async () => {
    await montar();
    await ateOEnvio();
    respostas.push({ status: 500, corpo: {} });
    await clicar(botao('Enviar convite'));
    expect(alerta()).toBe(FAILED_MESSAGE);
    await clicar(voltar());
    await clicar(botao('Sim, sou eu'));
    expect(titulo()).toBe('Quem você quer trazer?');
    expect(alerta()).toBeUndefined();
  });

  it('o rodapé de dúvida aparece nas telas e "Pode fechar esta página." só na de enviado', async () => {
    await montar();
    expect(texto()).toContain(RODAPE);
    expect(texto()).not.toContain(FECHAR);
    await ateOEnvio();
    expect(texto()).toContain(RODAPE);
    respostas.push(ENVIADO);
    await clicar(botao('Enviar convite'));
    expect(texto()).toContain(FECHAR);
    expect(texto()).not.toContain(RODAPE);
  });

  it('na tela de enviado o foco vai para "Indicar outro amigo"', async () => {
    await montar();
    await ateOEnvio();
    respostas.push(ENVIADO);
    await clicar(botao('Enviar convite'));
    expect(document.activeElement).toBe(botao('Indicar outro amigo'));
  });
});

describe('enviar o convite com o formulário incompleto', () => {
  it('Enter sem nome leva o foco ao nome, e Enter sem WhatsApp leva ao WhatsApp, sem mandar pedido', async () => {
    await montar();
    await ateOAmigo();
    const antes = chamadas.length;
    await enviarFormulario(campo('Nome do seu amigo'));
    expect(document.activeElement).toBe(campo('Nome do seu amigo'));
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await enviarFormulario(campo('Nome do seu amigo'));
    expect(document.activeElement).toBe(campo('WhatsApp do seu amigo'));
    await escrever(campo('WhatsApp do seu amigo'), '5198765');
    await enviarFormulario(campo('Nome do seu amigo'));
    expect(chamadas.length).toBe(antes);
    expect(titulo()).toBe('Quem você quer trazer?');
  });

  it('o botão desligado não manda pedido pelo clique', async () => {
    await montar();
    await ateOAmigo();
    const antes = chamadas.length;
    await clicar(botao('Enviar convite'));
    expect(chamadas.length).toBe(antes);
    expect(botao('Enviar convite').hasAttribute('disabled')).toBe(false);
    expect(desligado(botao('Enviar convite'))).toBe(true);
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

  it('"Enviar convite" durante a requisição: sem disabled, com aria-disabled, foco no botão e um pedido só', async () => {
    await montar();
    await ateOEnvio();
    const pend = fetchPendente();
    const b = botao('Enviar convite');
    b.focus();
    await clicar(b);
    expect(b.textContent).toBe('Enviando…');
    expect(b.hasAttribute('disabled')).toBe(false);
    expect(desligado(b)).toBe(true);
    expect(document.activeElement).toBe(b);
    await clicar(b);
    expect(pend.length).toBe(1);
  });

  it('o "Continuar" do CPF não usa disabled, e o desligado não avança nem pelo clique nem pelo Enter', async () => {
    await montar();
    const b = botao('Continuar');
    expect(b.hasAttribute('disabled')).toBe(false);
    expect(desligado(b)).toBe(true);
    await clicar(b);
    expect(campo('Seu CPF')).toBeTruthy();
    expect(campo('Sua data de nascimento')).toBeNull();
    await enviarFormulario(campo('Seu CPF'));
    expect(campo('Sua data de nascimento')).toBeNull();
  });

  it('limite de tentativas: o botão fica aria-disabled e o Enter no campo não manda de novo', async () => {
    await montar();
    respostas.push({ status: 429, corpo: { error: 'limite' } });
    await ateOCpfEaData();
    await clicar(botao('Confirmar que sou aluno'));
    expect(chamadas.length).toBe(1);
    expect(desligado(botao('Confirmar que sou aluno'))).toBe(true);
    await enviarFormulario(campo('Sua data de nascimento'));
    expect(chamadas.length).toBe(1);
  });
});

describe('resposta lenta que chega depois de a pessoa recomeçar', () => {
  it('"Não sou eu" no meio do "Enviar convite": a resposta é ignorada e a tela fica no CPF', async () => {
    await montar();
    await ateOEnvio();
    const pend = fetchPendente();
    await clicar(botao('Enviar convite'));
    expect(pend.length).toBe(1);
    await clicar(botao('Não sou eu'));
    expect(campo('Seu CPF')).toBeTruthy();
    await responder(pend, 0, ENVIADO);
    expect(titulo()).toBe('Traga um amigo.');
    expect(campo('Seu CPF').value).toBe('');
    expect(texto()).not.toContain('Convite enviado');
    expect(texto()).not.toContain('Aluno confirmado');
  });

  it('depois da resposta ignorada, identificar de novo e enviar funciona', async () => {
    await montar();
    await ateOEnvio();
    const pend = fetchPendente();
    await clicar(botao('Enviar convite'));
    await clicar(botao('Não sou eu'));
    await responder(pend, 0, ENVIADO);
    fetchFalso();
    await ateOEnvio();
    respostas.push(ENVIADO);
    await clicar(botao('Enviar convite'));
    expect(titulo()).toBe('Convite enviado.');
  });

  it('"Voltar" para o CPF no meio do "Confirmar que sou aluno": a resposta de reconhecimento é ignorada', async () => {
    await montar();
    await ateOCpfEaData();
    const pend = fetchPendente();
    await clicar(botao('Confirmar que sou aluno'));
    await clicar(voltar());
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
    await clicar(voltar());
    await clicar(botao('Continuar'));
    await clicar(botao('Confirmar que sou aluno'));
    expect(pend.length).toBe(2);
    await responder(pend, 0, IDENTIFICADA);
    expect(texto()).not.toContain('Aluno confirmado');
    expect(desligado(botao('Conferindo…'))).toBe(true);
    await responder(pend, 1, { status: 200, corpo: { ok: true, token: 'passe-2', firstName: 'Joana' } });
    expect(titulo()).toBe('Tudo certo, Joana?');
    expect(texto()).not.toContain('Maria');
  });

  it('o que a pessoa edita enquanto o envio demora não muda o nome da tela de enviado', async () => {
    await montar();
    await ateOEnvio();
    const pend = fetchPendente();
    await clicar(botao('Enviar convite'));
    expect(chamadas.at(-1)).toMatchObject({ name: 'Pedro Lima', whatsapp: '(51) 9 8765-4321', modalidade: '' });
    await clicar(voltar());
    await clicar(botao('Sim, sou eu'));
    await escrever(campo('Nome do seu amigo'), 'Joao Souza');
    await responder(pend, 0, { status: 200, corpo: { ok: true } });
    expect(titulo()).toBe('Convite enviado.');
    expect(texto()).toContain('vai chamar Pedro no WhatsApp');
    expect(texto()).not.toContain('Joao');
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
    await ateOAmigo();
    const nome = campo('Nome do seu amigo');
    const fone = campo('WhatsApp do seu amigo');
    const b = botao('Enviar convite');
    expect(descricao(nome).textContent).toBe('Escreva o nome do seu amigo para continuar.');
    expect(descricao(nome).classList.contains('ur-sr')).toBe(true);
    expect(descricao(fone).textContent).toContain('A equipe chama nesse número');
    expect(document.getElementById('ur-sr-phone').textContent).toBe('Digite o WhatsApp do seu amigo com DDD para continuar.');
    expect(desligado(b)).toBe(true);
    expect(b.getAttribute('aria-describedby')).toBe('ur-sr-friend');
    await escrever(nome, 'Pedro Lima');
    expect(desligado(b)).toBe(true);
    expect(b.getAttribute('aria-describedby')).toBe('ur-sr-phone');
    await escrever(fone, '5198765');
    expect(b.getAttribute('aria-describedby')).toBe('ur-sr-phone');
    await escrever(fone, '51987654321');
    expect(desligado(b)).toBe(false);
    expect(b.hasAttribute('aria-describedby')).toBe(false);
  });

  it('o grupo das modalidades tem nome e o texto do campo diz que é opcional', async () => {
    await montar();
    await ateOAmigo();
    const grupo = document.querySelector('[role="group"]');
    expect(document.getElementById(grupo.getAttribute('aria-labelledby')).textContent).toBe('O que seu amigo quer treinar? (opcional)');
  });
});

describe('os campos de texto não passam pelo corretor e não ganham nome nem id', () => {
  it('CPF, data e telefone sem corretor nem autocorreção; nome sem corretor; CPF e data sem name nem id', async () => {
    await montar();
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
    await clicar(voltar());
    await ateOAmigo();
    expect(campo('Nome do seu amigo').getAttribute('spellcheck')).toBe('false');
    expect(campo('WhatsApp do seu amigo').getAttribute('spellcheck')).toBe('false');
    expect(campo('WhatsApp do seu amigo').getAttribute('autocorrect')).toBe('off');
  });
});

describe('"Confirmar que sou aluno" só pede o reconhecimento com os dados completos', () => {
  const tentar = async () => {
    await clicar(botao('Confirmar que sou aluno'));
    await enviarFormulario(campo('Sua data de nascimento'));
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

  it('CPF inválido não deixa chegar à tela da data, e nada é enviado', async () => {
    await montar();
    await escrever(campo('Seu CPF'), '52998224726');
    await clicar(botao('Continuar'));
    await enviarFormulario(campo('Seu CPF'));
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
    await ateOEnvio();
    respostas.push({ status: 200, corpo: null });
    await clicar(botao('Enviar convite'));
    expect(alerta()).toBe(FAILED_MESSAGE);
    expect(botao('Enviar convite').textContent).toBe('Enviar convite');
    expect(desligado(botao('Enviar convite'))).toBe(false);
  });
});

describe('o logo e a cor são da academia', () => {
  it('usa o logo de fundo escuro, com o logo geral de reserva, e o nome quando não há logo', async () => {
    await montar({ ...INFO, logoDarkUrl: 'https://x/escuro.png', logoUrl: 'https://x/geral.png' });
    expect(document.querySelector('.ur-topo img').getAttribute('src')).toBe('https://x/escuro.png');
    expect(document.querySelector('.ur-topo img').getAttribute('alt')).toBe('Academia Teste');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar({ ...INFO, logoDarkUrl: null, logoUrl: 'https://x/geral.png' });
    expect(document.querySelector('.ur-topo img').getAttribute('src')).toBe('https://x/geral.png');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar();
    expect(document.querySelector('.ur-topo img')).toBeNull();
    expect(document.querySelector('.ur-gname').textContent).toBe('Academia Teste');
  });

  it('na tela de enviado o logo sai do topo: a cor que toma a tela pode ser a mesma dele', async () => {
    await montar({ ...INFO, logoDarkUrl: 'https://x/escuro.png' });
    await ateOEnvio();
    expect(document.querySelector('.ur-topo img')).toBeTruthy();
    respostas.push(ENVIADO);
    await clicar(botao('Enviar convite'));
    expect(document.querySelector('.ur-topo img')).toBeNull();
    expect(texto()).toContain('A equipe da Academia Teste');
  });

  it('as cores das peças e da tela de enviado saem da cor da academia', async () => {
    await montar({ ...INFO, accentColor: '#FF542C' });
    expect(raiz().style.getPropertyValue('--ur-cena')).toBe('#FF542C');
    expect(raiz().style.getPropertyValue('--ur-cena-sobre')).toBe('#FFFFFF');
    expect(raiz().style.getPropertyValue('--ur-cena-texto')).toBe('#0E0E0D');
  });

  it('o desenho é enfeite: fica fora da leitura de tela, e sem canvas a tela de enviado tem fundo próprio', async () => {
    await montar();
    const cena = document.querySelector('canvas.ur-cena');
    expect(cena.getAttribute('aria-hidden')).toBe('true');
    // O jsdom não desenha: é o mesmo caso do navegador sem canvas.
    expect(cena.hasAttribute('data-sem-desenho')).toBe(true);
    await ateOEnvio();
    respostas.push(ENVIADO);
    await clicar(botao('Enviar convite'));
    expect(document.querySelector('.ur-page').classList.contains('ur-cheia')).toBe(true);
  });

  it('a cor da academia vai para a página, com o texto legível sobre ela; sem cor vale o azul do Stronilead', async () => {
    await montar({ ...INFO, accentColor: '#178F7A' });
    expect(raiz().style.getPropertyValue('--ur-acc')).toBe('#178F7A');
    expect(raiz().style.getPropertyValue('--ur-acc-ink')).toBe('#FFFFFF');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar({ ...INFO, accentColor: '#F0BC4A' });
    expect(raiz().style.getPropertyValue('--ur-acc-ink')).toBe('#0E0E0D');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar();
    expect(raiz().style.getPropertyValue('--ur-acc')).toBe('#2B59FF');
  });
});

describe('academia sem nome cadastrado', () => {
  it.each([['vazio', ''], ['ausente', undefined]])('nome %s: o cabeçalho e a tela de enviado usam o texto de reserva, nunca "undefined"', async (_n, displayName) => {
    await montar({ ...INFO, displayName });
    expect(document.querySelector('.ur-gname').textContent).toBe('Sua academia');
    await ateOEnvio();
    respostas.push(ENVIADO);
    await clicar(botao('Enviar convite'));
    expect(texto()).toContain('A equipe da Sua academia vai chamar Pedro');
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

  it('o CSS dá 44 px de alvo de toque às modalidades, aos links e ao "Voltar"', () => {
    expect(css).toMatch(/\.ur-chip\s*\{[^}]*[\s;{]height:\s*44px/);
    expect(css).toMatch(/\.ur-link\s*\{[^}]*\bmin-height:\s*44px/);
    expect(css).toMatch(/\.ur-link\s*\{[^}]*\bmin-width:\s*44px/);
    expect(css).toMatch(/\.ur-volta\s*\{[^}]*\bwidth:\s*44px/);
    expect(css).toMatch(/\.ur-volta\s*\{[^}]*\bheight:\s*44px/);
  });

  it('o CSS desliga o movimento com prefers-reduced-motion', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toMatch(/animation:\s*none\s*!important/);
  });

  it('o botão desligado é aria-disabled, nunca o atributo disabled', () => {
    expect(css).toContain(".ur-btn[aria-disabled='true']");
    expect(css).not.toMatch(/\[disabled\]/);
  });

  it('o placeholder tem 4,5:1 sobre o campo e a borda do campo tem 3:1 sobre o fundo', () => {
    expect(razao(cor('--ph'), cor('--grafite'))).toBeGreaterThanOrEqual(4.5);
    expect(razao(cor('--campo-linha'), cor('--carvao'))).toBeGreaterThanOrEqual(3);
    expect(css).toMatch(/\.ur-grupo\s*\{[^}]*border:\s*1px solid var\(--campo-linha\)/);
    expect(css).toMatch(/\.ur-input::placeholder\s*\{[^}]*color:\s*var\(--ph\)/);
  });

  it('o texto de apoio tem 4,5:1 sobre o fundo escuro', () => {
    expect(razao(cor('--nevoa'), cor('--carvao'))).toBeGreaterThanOrEqual(4.5);
  });

  it('a região de status do erro não ocupa espaço quando está vazia', () => {
    expect(css).toMatch(/\.ur-status:not\(:empty\)\s*\{[^}]*margin-top:\s*10px/);
    expect(css).not.toMatch(/\.ur-status\s*\{[^}]*margin-top/);
  });

  it('o botão de ação fica fixo embaixo da tela', () => {
    expect(css).toMatch(/\.ur-acao\s*\{[^}]*position:\s*sticky/);
    expect(css).toMatch(/\.ur-acao\s*\{[^}]*bottom:\s*0/);
    // overflow hidden no .ur-root viraria a área de rolagem, e o botão soltaria do rodapé.
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).toMatch(/\.ur-root\s*\{[^}]*overflow-x:\s*clip/);
  });

  it('a cor da tela de enviado vem das variáveis da academia, com o azul do Stronilead de reserva', () => {
    expect(css).toMatch(/--cena:\s*var\(--ur-cena,\s*#2B59FF\)/);
    expect(css).toMatch(/\.ur-cheia:has\(\.ur-cena\[data-sem-desenho\]\)\s*\{[^}]*background:\s*var\(--cena\)/);
    expect(css).toMatch(/\.ur-enviado \.ur-sub[^{]*\{[^}]*color:\s*var\(--cena-texto\)/);
  });

  it('o botão desligado e o texto do erro continuam legíveis', () => {
    expect(razao('#A1A1A8', '#2C2C2E')).toBeGreaterThanOrEqual(4.5);
    expect(css).toMatch(/--off:\s*#2C2C2E;\s*--off-ink:\s*#A1A1A8/);
    expect(css).toMatch(/\.ur-btn\[aria-disabled='true'\]\s*\{[^}]*background:\s*var\(--off\);\s*color:\s*var\(--off-ink\)/);
    expect(razao('#FFB3A3', cor('--carvao'))).toBeGreaterThanOrEqual(4.5);
  });
});
