// @vitest-environment jsdom
// A tela Configurações → Conexões → STRONIX Coach, montada de verdade, com o
// Firestore falso respondendo tenants/{id}. A chave nunca aparece na tela.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const fs = vi.hoisted(() => ({ tenant: null, falha: false }));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  return {
    ...real,
    doc: (_db, ...p) => ({ caminho: p.join('/') }),
    onSnapshot: (_ref, ok, erro) => {
      if (fs.falha) erro(new Error('negado'));
      else ok({ exists: () => fs.tenant != null, data: () => fs.tenant });
      return () => {};
    },
  };
});
vi.mock('../firebase.js', () => ({ db: {}, auth: { currentUser: { getIdToken: async () => 'tok' } } }));

const { CoachSection } = await import('../../views/settings/CoachSection.jsx');
const { coachEstado } = await import('../coachIntegration.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };

let root = null;
let chamadas = [];
let resposta = { ok: true, status: 200, json: async () => ({ ok: true }) };
async function montar() {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(CoachSection, { db: {}, appUser: { tenantId: 'acad' } })));
  });
}
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);

beforeEach(() => {
  fs.tenant = null;
  fs.falha = false;
  chamadas = [];
  resposta = { ok: true, status: 200, json: async () => ({ ok: true }) };
  globalThis.fetch = vi.fn(async (url, opcoes) => {
    chamadas.push({ url, corpo: JSON.parse(opcoes.body), auth: opcoes.headers.Authorization });
    return resposta;
  });
  vi.stubGlobal('confirm', () => true);
  Object.values(toast).forEach((f) => f.mockClear());
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('coachEstado', () => {
  it('lê o estado gravado pelo servidor', () => {
    expect(coachEstado(null)).toBe('desligado');
    expect(coachEstado({ keyHash: 'h', estado: 'ligado', revokedAt: null })).toBe('ligado');
    expect(coachEstado({ keyHash: 'h', estado: 'ligando', revokedAt: null })).toBe('ligando');
    expect(coachEstado({ keyHash: 'h', estado: 'erro', revokedAt: new Date() })).toBe('erro');
    expect(coachEstado({ keyHash: 'h', estado: 'desligado', revokedAt: new Date() })).toBe('desligado');
  });
});

describe('tela', () => {
  it('desligado: oferece ligar e diz que nenhum aluno recebe convite', async () => {
    await montar();
    expect(document.body.textContent).toContain('Desligado');
    expect(document.body.textContent).toContain('não manda convite, código nem e-mail a nenhum aluno');
    expect(botao('Ligar')).toBeTruthy();
  });

  it('ligar chama coach-ligar com o token e não mostra chave nenhuma', async () => {
    await montar();
    await act(async () => { botao('Ligar').click(); });
    expect(chamadas).toEqual([{ url: '/api/zap', corpo: { action: 'coach-ligar' }, auth: 'Bearer tok' }]);
    expect(toast.success).toHaveBeenCalledWith('STRONIX Coach ligado.');
    expect(document.body.textContent).not.toMatch(/sck_/);
  });

  it('não liga sem confirmar', async () => {
    vi.stubGlobal('confirm', () => false);
    await montar();
    await act(async () => { botao('Ligar').click(); });
    expect(chamadas).toEqual([]);
  });

  it('ligado: oferece desligar e chama coach-desligar', async () => {
    fs.tenant = { integrations: { coach: { keyHash: 'h', keyPrefix: 'sck_abcd', estado: 'ligado', revokedAt: null } } };
    await montar();
    expect(document.body.textContent).toContain('Ligado');
    expect(document.body.textContent).not.toContain('sck_abcd');
    await act(async () => { botao('Desligar').click(); });
    expect(chamadas[0].corpo).toEqual({ action: 'coach-desligar' });
  });

  it('erro: mostra o aviso e o tentar de novo', async () => {
    fs.tenant = { integrations: { coach: { keyHash: 'h', estado: 'erro', revokedAt: new Date() } } };
    await montar();
    expect(document.body.textContent).toContain('não confirmou a ligação');
    expect(botao('Tentar de novo')).toBeTruthy();
  });

  it('a recusa do servidor vira aviso com a mensagem dele', async () => {
    resposta = { ok: false, status: 503, json: async () => ({ error: 'ponte_desligada', message: 'A ponte com o STRONIX Coach não está configurada.' }) };
    await montar();
    await act(async () => { botao('Ligar').click(); });
    expect(toast.error).toHaveBeenCalledWith('A ponte com o STRONIX Coach não está configurada.');
  });

  it('leitura que falha não oferece ligar nem desligar', async () => {
    fs.falha = true;
    await montar();
    expect(document.body.textContent).toContain('Não deu para ler');
    expect(botao('Ligar')).toBeFalsy();
    expect(botao('Desligar')).toBeFalsy();
  });
});
