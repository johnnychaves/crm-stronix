// @vitest-environment jsdom
// O cartão com o endereço do link universal, em Configurações → Perfil da
// academia. Só aparece com o módulo ligado.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastProvider } from '../../contexts/ToastContext.jsx';
import { UniversalReferralLinkCard } from '../../views/settings/UniversalReferralLinkCard.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root = null;

async function montar(appUser) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(ToastProvider, null, h(UniversalReferralLinkCard, { appUser }))); });
}

afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('UniversalReferralLinkCard', () => {
  it('com o módulo ligado, mostra o endereço oficial e copia', async () => {
    const escrever = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true });
    await montar({ tenantId: 'academia-teste', tenantModules: ['indicacao_universal'] });
    expect(document.body.textContent).toContain('https://stronilead.com.br/i/academia-teste');
    const copiar = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Copiar');
    await act(async () => { copiar.click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(escrever).toHaveBeenCalledWith('https://stronilead.com.br/i/academia-teste');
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

// A tela não decide sozinha: o cartão só chega ao gestor se estiver montado na seção
// Perfil da academia das Configurações, acima do formulário do perfil.
describe('o cartão está montado nas Configurações', () => {
  const fonte = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../views/settings/SettingsView.jsx'), 'utf8');
  const inicio = fonte.indexOf("secao === 'profile'");
  const fim = fonte.indexOf("secao === 'billing'");
  const perfil = fonte.slice(inicio, fim);

  it('a seção do perfil existe e vem antes da de cobrança', () => {
    expect(inicio).toBeGreaterThan(-1);
    expect(fim).toBeGreaterThan(inicio);
  });

  it('a seção profile monta <UniversalReferralLinkCard appUser={appUser} /> antes de <GymProfileTab />', () => {
    const cartao = perfil.indexOf('<UniversalReferralLinkCard appUser={appUser} />');
    const formulario = perfil.indexOf('<GymProfileTab />');
    expect(cartao).toBeGreaterThan(-1);
    expect(formulario).toBeGreaterThan(cartao);
  });
});
