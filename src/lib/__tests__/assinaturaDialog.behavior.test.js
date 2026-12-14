// @vitest-environment jsdom
// src/lib/__tests__/assinaturaDialog.behavior.test.js
// A janela Assinatura da ficha (jsdom). Segura o bug da revisão de 14/12/2026:
// dois cliques no Mandar antes de a tela redesenhar mandavam dois links, e o
// primeiro morria na hora (o envio novo substitui o que esperava). A trava
// agora é uma ref, e o segundo clique não chama o servidor.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const chamadas = vi.hoisted(() => ({ resolver: null, chamarAssinatura: null }));
chamadas.chamarAssinatura = vi.fn(() => new Promise((r) => { chamadas.resolver = r; }));
vi.mock('../../hooks/useAssinatura.js', () => ({ chamarAssinatura: (...a) => chamadas.chamarAssinatura(...a) }));
vi.mock('../../hooks/useAssinaturasDoContrato.js', () => ({ useAssinaturasDoContrato: () => ({ docs: [], erro: false }) }));
vi.mock('firebase/firestore', () => ({ doc: vi.fn(() => ({})), getDoc: vi.fn(async () => ({ exists: () => false, data: () => null })) }));
vi.mock('../firebase.js', () => ({ appId: 'acad', CONTRATO_MODELOS_PATH: 'stronix_contrato_modelos' }));
const { AssinaturaDialog } = await import('../../components/profile/contracts/AssinaturaDialog.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
let root = null;
let el = null;

afterEach(() => {
  act(() => root?.unmount());
  el?.remove();
  root = null;
  chamadas.chamarAssinatura.mockClear();
});

describe('Janela Assinatura: Mandar', () => {
  it('dois cliques seguidos mandam um link só', async () => {
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => {
      root.render(h(ToastContext.Provider, { value: toast }, h(AssinaturaDialog, {
        db: {}, appUser: { tenantModules: ['faltosos'] }, contrato: { id: 'c1', status: 'ativo', assinatura: {} },
        modeloId: 'm1', temModelo: true, podeMandar: true, onClose: () => {},
      })));
    });
    const botao = [...document.body.querySelectorAll('button')].find((b) => /Mandar para assinar/.test(b.textContent));
    expect(botao).toBeTruthy();
    // Os dois cliques no mesmo tique, antes de o React redesenhar.
    act(() => { botao.click(); botao.click(); });
    expect(chamadas.chamarAssinatura).toHaveBeenCalledTimes(1);
    await act(async () => { chamadas.resolver({ id: 'x', canais: { email: { situacao: 'mandado' } } }); });
  });
});
