// @vitest-environment jsdom
// O botão do cabeçalho que copia o link universal de indicação, ao lado do
// "Cadastrar lead". Só aparece com o módulo ligado.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastProvider } from '../../contexts/ToastContext.jsx';
import { UniversalReferralLinkButton } from '../../components/layout/UniversalReferralLinkButton.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LINK = 'https://stronilead.com.br/i/academia-teste';
let root = null;

async function montar(appUser) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(ToastProvider, null, h(UniversalReferralLinkButton, { appUser }))); });
}

const botao = () => document.querySelector('button');

async function clicar() {
  await act(async () => { botao().click(); await new Promise((r) => setTimeout(r, 0)); });
}

afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('UniversalReferralLinkButton', () => {
  it('com o módulo ligado, um clique copia o endereço oficial e avisa', async () => {
    const escrever = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true });
    await montar({ tenantId: 'academia-teste', tenantModules: ['indicacao_universal'] });
    expect(botao().textContent).toContain('Copiar link de indicação');
    await clicar();
    expect(escrever).toHaveBeenCalledWith(LINK);
    expect(document.body.textContent).toContain('Link de indicação copiado');
  });

  it('se a cópia falhar, mostra o link para copiar à mão', async () => {
    const escrever = vi.fn(async () => { throw new Error('negado'); });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true });
    await montar({ tenantId: 'academia-teste', tenantModules: ['indicacao_universal'] });
    await clicar();
    expect(document.body.textContent).toContain(LINK);
    expect(document.body.textContent).not.toContain('Link de indicação copiado');
  });

  it('sem o módulo, não desenha nada', async () => {
    await montar({ tenantId: 'academia-teste', tenantModules: ['faltosos'] });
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

  it('o App monta o botão logo depois do "Cadastrar lead", dentro de uma proteção', () => {
    const cadastrar = app.indexOf('Cadastrar lead\n');
    const botaoMontado = app.indexOf('<UniversalReferralLinkButton appUser={appUser} />', cadastrar);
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
