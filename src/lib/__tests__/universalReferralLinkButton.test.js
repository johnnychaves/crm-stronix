// @vitest-environment jsdom
// O botão do cabeçalho que copia o link universal de indicação, ao lado do
// "Cadastrar lead". Só aparece com o módulo ligado. No primeiro clique de cada
// pessoa abre um pop-up que explica o link, e dali em diante copia direto.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

const gravar = vi.hoisted(() => vi.fn());
vi.mock('../rotinasWrites.js', () => ({ dismissIntro: gravar }));

const { ToastProvider } = await import('../../contexts/ToastContext.jsx');
const { UniversalReferralLinkButton } = await import('../../components/layout/UniversalReferralLinkButton.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LINK = 'https://stronilead.com.br/i/academia-teste';
const DB = { falso: true };
const USUARIO = { id: 'u1', tenantId: 'academia-teste', tenantModules: ['indicacao_universal'] };
let root = null;
let escrever;

async function montar(appUser) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(ToastProvider, null, h(UniversalReferralLinkButton, { appUser, db: DB }))); });
}

const botao = () => document.querySelector('button');
const dialogo = () => document.querySelector('[role="dialog"]');
const botaoDoDialogo = (texto) => [...dialogo().querySelectorAll('button')].find((b) => b.textContent.trim() === texto);

async function apertar(el) {
  await act(async () => { el.click(); await new Promise((r) => setTimeout(r, 0)); });
}

beforeEach(() => {
  gravar.mockReset();
  gravar.mockResolvedValue(undefined);
  escrever = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true });
});

afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('UniversalReferralLinkButton', () => {
  it('o botão se chama Link de indicação universal, sem ícone e com o texto sempre à vista', async () => {
    await montar(USUARIO);
    expect(botao().textContent).toBe('Link de indicação universal');
    expect(botao().querySelector('svg')).toBeNull();
    expect(botao().querySelector('.sr-only')).toBeNull();
  });

  it('no primeiro clique abre o pop-up que explica o link, sem copiar, e guarda que a pessoa já viu', async () => {
    await montar(USUARIO);
    await apertar(botao());
    expect(dialogo()).not.toBeNull();
    expect(dialogo().textContent).toContain('Link de indicação universal');
    expect(dialogo().textContent).toContain('Um link só para a academia inteira');
    expect(dialogo().textContent).toContain('plano ativo ou a vencer');
    expect(dialogo().textContent).toContain('funil de Indicações');
    expect(dialogo().textContent).toContain('sino');
    expect(escrever).not.toHaveBeenCalled();
    expect(gravar).toHaveBeenCalledTimes(1);
    expect(gravar).toHaveBeenCalledWith({ db: DB, userId: 'u1', introId: 'link-indicacao' });
  });

  it('o "Copiar link" do pop-up copia o endereço oficial, avisa e fecha o pop-up', async () => {
    await montar(USUARIO);
    await apertar(botao());
    await apertar(botaoDoDialogo('Copiar link'));
    expect(escrever).toHaveBeenCalledWith(LINK);
    expect(document.body.textContent).toContain('Link de indicação copiado');
    expect(dialogo()).toBeNull();
  });

  it('"Agora não" fecha sem copiar, e o clique seguinte já copia direto, sem abrir de novo nem gravar de novo', async () => {
    await montar(USUARIO);
    await apertar(botao());
    await apertar(botaoDoDialogo('Agora não'));
    expect(dialogo()).toBeNull();
    expect(escrever).not.toHaveBeenCalled();

    await apertar(botao());
    expect(escrever).toHaveBeenCalledWith(LINK);
    expect(dialogo()).toBeNull();
    expect(gravar).toHaveBeenCalledTimes(1);
  });

  it('quem já viu o pop-up, no cadastro, copia direto no primeiro clique', async () => {
    await montar({ ...USUARIO, introsDismissed: { 'link-indicacao': true } });
    await apertar(botao());
    expect(escrever).toHaveBeenCalledWith(LINK);
    expect(dialogo()).toBeNull();
    expect(gravar).not.toHaveBeenCalled();
  });

  it('a marca das Rotinas não vale para este pop-up', async () => {
    await montar({ ...USUARIO, introsDismissed: { rotinas: true } });
    await apertar(botao());
    expect(dialogo()).not.toBeNull();
    expect(escrever).not.toHaveBeenCalled();
  });

  it('se não der para guardar a marca, o pop-up abre do mesmo jeito e não volta na mesma sessão', async () => {
    gravar.mockRejectedValue(new Error('negado'));
    await montar(USUARIO);
    await apertar(botao());
    expect(dialogo()).not.toBeNull();
    await apertar(botaoDoDialogo('Agora não'));

    await apertar(botao());
    expect(escrever).toHaveBeenCalledWith(LINK);
    expect(dialogo()).toBeNull();
  });

  it('se a cópia falhar, mostra o link para copiar à mão', async () => {
    escrever = vi.fn(async () => { throw new Error('negado'); });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true });
    await montar({ ...USUARIO, introsDismissed: { 'link-indicacao': true } });
    await apertar(botao());
    expect(document.body.textContent).toContain(LINK);
    expect(document.body.textContent).not.toContain('Link de indicação copiado');
  });

  it('sem o módulo, não desenha nada', async () => {
    await montar({ ...USUARIO, tenantModules: ['faltosos'] });
    expect(document.body.textContent).toBe('');
  });

  it('sem usuário ou sem academia, não desenha nada', async () => {
    await montar(null);
    expect(document.body.textContent).toBe('');
  });
});

// A tela não decide sozinha: o botão só chega a quem cria lead se estiver montado
// no bloco do "Cadastrar lead" do cabeçalho, e o cartão antigo saiu das Configurações.
describe('o botão está no cabeçalho e saiu das Configurações', () => {
  const pasta = join(dirname(fileURLToPath(import.meta.url)), '../..');
  const app = readFileSync(join(pasta, 'App.jsx'), 'utf8');
  const configuracoes = readFileSync(join(pasta, 'views/settings/SettingsView.jsx'), 'utf8');

  it('o App monta o botão logo depois do "Cadastrar lead", dentro de uma proteção, com o banco', () => {
    const cadastrar = app.indexOf('Cadastrar lead\n');
    const botaoMontado = app.indexOf('<UniversalReferralLinkButton appUser={appUser} db={db} />', cadastrar);
    const ajuda = app.indexOf('title="Central de ajuda"', cadastrar);
    expect(cadastrar).toBeGreaterThan(-1);
    expect(botaoMontado).toBeGreaterThan(cadastrar);
    expect(botaoMontado).toBeLessThan(ajuda);
    expect(app.slice(cadastrar, botaoMontado)).toContain('<SilentErrorBoundary>');
  });

  it('as Configurações não têm mais o cartão do link', () => {
    expect(configuracoes).not.toContain('UniversalReferralLink');
  });
});
