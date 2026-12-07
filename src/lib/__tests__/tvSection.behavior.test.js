// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const fs = vi.hoisted(() => ({ tenant: null }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  doc: (_db, ...p) => ({ caminho: p.join('/') }),
  onSnapshot: (_ref, ok) => { ok({ exists: () => fs.tenant != null, data: () => fs.tenant }); return () => {}; },
}));
vi.mock('../firebase.js', () => ({ db: {}, auth: { currentUser: { getIdToken: async () => 'tok' } } }));

const { TvSection } = await import('../../views/settings/TvSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const KEY = `tvk_${'a'.repeat(48)}`;
let root = null;
let chamadas = [];

async function montar() {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => { root.render(h(ToastContext.Provider, { value: toast }, h(TvSection, { db: {}, appUser: { tenantId: 'acad' } }))); });
}
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);

beforeEach(() => {
  fs.tenant = null;
  chamadas = [];
  globalThis.fetch = vi.fn(async (url, opcoes) => {
    chamadas.push({ url, corpo: JSON.parse(opcoes.body) });
    return { ok: true, json: async () => ({ key: KEY, keyPrefix: KEY.slice(0, 12) }) };
  });
  vi.stubGlobal('confirm', () => true);
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('cartão STRONIX TV', () => {
  it('mostra o endereço da ponte e o identificador da academia', async () => {
    await montar();
    expect(document.body.textContent).toContain('https://stronilead.com.br/api/zap');
    expect(document.body.textContent).toContain('acad');
    expect(botao('Gerar chave')).toBeTruthy();
  });

  it('gerar chama a api e mostra a chave uma vez', async () => {
    await montar();
    await act(async () => { botao('Gerar chave').click(); });
    expect(chamadas[0]).toEqual({ url: '/api/zap', corpo: { action: 'tv-generate' } });
    expect(document.body.textContent).toContain(KEY);
  });

  it('com chave: mostra o começo dela, o último pedido e revoga', async () => {
    fs.tenant = { integrations: { tv: { keyHash: 'h', keyPrefix: 'tvk_aaaaaaaa', lastSeenAt: new Date('2026-12-03T15:00:00Z') } } };
    await montar();
    expect(document.body.textContent).toContain('tvk_aaaaaaaa');
    expect(document.body.textContent).not.toContain('Nenhum ainda');
    await act(async () => { botao('Revogar').click(); });
    expect(chamadas.at(-1).corpo).toEqual({ action: 'tv-revoke' });
  });
});
