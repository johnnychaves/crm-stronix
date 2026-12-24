// @vitest-environment jsdom
// O professor não recebe o tutorial da jornada de venda, do lead ao cliente: ele
// não abre Pipeline, Leads nem Configurações, que são as telas do tutorial
// (spec 2026-10-02-professor-e-faltosos-design.md).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { WalkthroughModal } from '../../components/WalkthroughModal.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const T = 'stronix-crm-app';
const consultor = { id: 'u-consultor', role: 'consultant', tenantId: T };
const professor = { id: 'u-professor', role: 'professor', professorId: 'p1', tenantId: T };

let root = null;
async function montar(elemento) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(elemento); });
}

beforeEach(() => { localStorage.clear(); });
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  localStorage.clear();
});

const dialogo = () => document.querySelector('[role="dialog"]');

describe('tutorial da jornada de venda', () => {
  it('abre sozinho para o consultor que ainda não viu', async () => {
    await montar(h(WalkthroughModal, { appUser: consultor }));
    expect(dialogo()).not.toBeNull();
  });

  it('não abre para o professor', async () => {
    await montar(h(WalkthroughModal, { appUser: professor }));
    expect(dialogo()).toBeNull();
  });
});
