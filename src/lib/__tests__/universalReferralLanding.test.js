// @vitest-environment jsdom
// A página pública de indicação escolhe o fluxo: com o módulo ligado e sem ref,
// o passo a passo do link universal; nos outros casos, o formulário de sempre.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ReferralLandingScreen } from '../../views/public/ReferralLandingScreen.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root = null;

async function abrir({ universal, refId = '', referrerFirstName = null }) {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    status: 200,
    ok: true,
    json: async () => ({
      found: true, displayName: 'Academia Teste', logoUrl: null, referrerFirstName, modalities: ['Musculação'], universal,
    }),
  })));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(ReferralLandingScreen, { slug: 'academia-teste', refId })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('ReferralLandingScreen e o link universal', () => {
  it('módulo ligado e sem ref: abre o passo a passo', async () => {
    await abrir({ universal: true });
    expect(document.querySelector('h1').textContent).toBe('Traga um amigo.');
    expect(document.querySelector('input[aria-label="Seu CPF"]')).toBeTruthy();
  });

  it('módulo desligado e sem ref: o formulário de antes', async () => {
    await abrir({ universal: false });
    expect(document.body.textContent).toContain('Seu nome');
    expect(document.querySelector('input[aria-label="Seu CPF"]')).toBeNull();
  });

  it('com ref, mesmo com o módulo ligado: o link pessoal de antes', async () => {
    await abrir({ universal: true, refId: 'aluna-1', referrerFirstName: 'Maria' });
    expect(document.body.textContent).toContain('Maria treina aqui');
    expect(document.querySelector('input[aria-label="Seu CPF"]')).toBeNull();
  });
});
