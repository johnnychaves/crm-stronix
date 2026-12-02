// @vitest-environment jsdom
// O quadro do Pipeline montado (review de 02/12/2026): permissões de mudar
// fase, perda e venda; a releitura do lead antes de gravar; a trava do clique
// duplo; o menu Mover como Dialog; o aviso ao leitor de tela; e as colunas que
// dizem "Carregando…" ou que não carregaram, em vez de vazio. As leituras e as
// gravações são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const s = vi.hoisted(() => ({ paged: {}, getDoc: null, perdaServidor: 0 }));
vi.mock('../firebase.js', () => ({ appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', db: {}, auth: {}, storage: {} }));
vi.mock('firebase/firestore', async (orig) => ({
  ...(await orig()),
  doc: vi.fn((...p) => ({ path: p.slice(1).join('/') })),
  getDoc: vi.fn(() => s.getDoc()),
  updateDoc: vi.fn(() => Promise.resolve()),
  serverTimestamp: () => 'agora',
}));
vi.mock('../interactions.js', () => ({ logInteraction: vi.fn(() => Promise.resolve()) }));
vi.mock('../aulasWrites.js', () => ({ markConvertingAula: vi.fn(() => Promise.resolve()) }));
vi.mock('../../hooks/usePagedLeads.js', () => ({
  usePagedLeads: vi.fn(({ specKey, enabled }) => {
    const nome = String(specKey).split(/[-:]/)[0];
    const st = (enabled && s.paged[nome]) || { items: [], ready: true, error: null };
    return { items: st.items, ready: st.ready, error: st.error, loading: false, hasMore: false, loadMore: () => {}, reload: () => {}, patchItem: () => {} };
  }),
}));
vi.mock('../../hooks/useRenewalBoard.js', () => ({ useRenewalBoard: () => ({ pages: {}, failed: {}, loading: false, reload: () => {}, patchLead: () => {} }) }));
vi.mock('../../hooks/useLeadCount.js', () => ({ useLeadCount: () => null }));
vi.mock('../../hooks/useFunnelCounts.js', () => ({ useFunnelCounts: () => ({ counts: { perda: s.perdaServidor } }) }));
vi.mock('../../modals/LancarContrato.jsx', () => ({ LancarContrato: () => h('div', { 'data-modal': 'venda' }) }));

const { logInteraction } = await import('../interactions.js');
const firestore = await import('firebase/firestore');
const { ToastContext } = await import('../../contexts/ToastContext.jsx');
const { LeadProfileContext } = await import('../../contexts/LeadProfileContext.jsx');
const { KanbanView } = await import('../../views/KanbanView.jsx');

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'kanban' };
const FUNIS = [{ id: 'f1', name: 'Comercial', isDefault: true }, { id: 'fv', name: 'Vencidos', systemKind: 'expired' }];
const ETAPAS = [
  { id: 's1', name: 'Contato', funnelId: 'f1', color: 'blue' },
  { id: 's2', name: 'Agendado', funnelId: 'f1', color: 'green' },
  { id: 'v1', name: 'Venceu', funnelId: 'fv', color: 'amber', isEntry: true },
];
const ANA = { id: 'l1', name: 'Ana Lima', status: 'Contato', funnelId: 'f1', consultantId: 'g', createdAt: new Date(2026, 10, 2), nextFollowUp: null };
const GESTOR = { id: 'g', name: 'Johnny', role: 'admin', authUid: 'ug', tenantId: 'acad' };
const consultor = (permissoes) => ({ id: 'c', name: 'Bia', role: 'consultant', authUid: 'uc', tenantId: 'acad', acesso: { permissoes } });
const snap = (data) => ({ id: data.id, exists: () => true, data: () => data });

let root = null;
async function montar({ appUser = GESTOR, url = '/acad/pipeline?funil=f1&resp=', leads = [ANA] } = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [url] },
      h(ToastContext.Provider, { value: toast }, h(LeadProfileContext.Provider, { value: PERFIL },
        h(KanbanView, {
          leads, interactions: [], appUser, statuses: ETAPAS, usersList: [GESTOR], lossReasons: [{ id: 'r', name: 'Preço' }],
          db: {}, funnels: FUNIS, selectedFunnelId: 'f1', setSelectedFunnelId: () => {},
        })))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null; document.body.innerHTML = ''; vi.clearAllMocks();
  s.paged = {}; s.getDoc = () => Promise.resolve(snap(ANA)); s.perdaServidor = 0;
});
s.getDoc = () => Promise.resolve(snap(ANA));

const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });
const coluna = (nome) => [...document.querySelectorAll('section[aria-labelledby]')]
  .find((sec) => document.getElementById(sec.getAttribute('aria-labelledby'))?.textContent === nome);
const soltar = async (el, leadId) => {
  const ev = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: { getData: () => leadId } });
  await act(async () => { el.dispatchEvent(ev); });
};
const botao = (texto, dentro = document.body) => [...dentro.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto));
const mover = () => document.querySelector('button[aria-label="Mover lead para outra etapa"]');

describe('quadro do Pipeline', () => {
  it('cada coluna é uma seção com o nome no título', async () => {
    await montar();
    expect(coluna('Contato')).toBeTruthy();
    expect(coluna('Venda')).toBeTruthy();
  });

  it('sem mudar fase o card não arrasta, não tem Mover, e o soltar é recusado', async () => {
    await montar({ appUser: consultor(['lead.criar']) });
    expect(document.querySelector('article').getAttribute('draggable')).toBe('false');
    expect(mover()).toBeNull();
    await soltar(coluna('Agendado'), 'l1');
    expect(toast.warning).toHaveBeenCalledWith('Essa ação não está liberada para o seu acesso.');
    expect(logInteraction).not.toHaveBeenCalled();
  });

  it('o Mover é um dialog: Esc fecha, e mover grava, avisa e leva o foco à coluna', async () => {
    await montar();
    await act(async () => { mover().click(); });
    const dlg = document.querySelector('[role="dialog"]');
    expect(dlg.textContent).toContain('Mover lead');
    expect(dlg.textContent).toContain('matrícula');
    await act(async () => { dlg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    await act(async () => { mover().click(); });
    await act(async () => { botao('Agendado', document.querySelector('[role="dialog"]')).click(); });
    await esperar();
    expect(firestore.getDoc).toHaveBeenCalled();
    expect(logInteraction).toHaveBeenCalledTimes(1);
    expect(document.querySelector('p[role="status"]').textContent).toBe('Ana foi para Agendado.');
    expect(document.activeElement?.textContent).toBe('Agendado');
  });

  it('o lead que mudou em outra aba não é gravado', async () => {
    s.getDoc = () => Promise.resolve(snap({ ...ANA, status: 'Agendado' }));
    await montar();
    await soltar(coluna('Agendado'), 'l1');
    await esperar();
    expect(toast.warning).toHaveBeenCalledWith('Esse lead mudou em outra aba. Confira o quadro.');
    expect(logInteraction).not.toHaveBeenCalled();
  });

  it('soltar o mesmo card duas vezes antes da resposta grava uma vez', async () => {
    let solta;
    s.getDoc = () => new Promise((r) => { solta = () => r(snap(ANA)); });
    await montar();
    await soltar(coluna('Agendado'), 'l1');
    await soltar(coluna('Agendado'), 'l1');
    await act(async () => { solta(); });
    await esperar();
    expect(logInteraction).toHaveBeenCalledTimes(1);
  });

  it('a Perda pede lead.perda e a Venda pede contrato.editar', async () => {
    await montar({ appUser: consultor(['ficha.mudarFase']) });
    await act(async () => { mover().click(); });
    await act(async () => { botao('Perda', document.querySelector('[role="dialog"]')).click(); });
    expect(toast.warning).toHaveBeenLastCalledWith('Essa ação não está liberada para o seu acesso.');
    await act(async () => { mover().click(); });
    await act(async () => { botao('Venda', document.querySelector('[role="dialog"]')).click(); });
    expect(toast.warning).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[data-modal="venda"]')).toBeNull();
  });

  it('confirmar a perda duas vezes grava uma vez', async () => {
    let solta;
    s.getDoc = () => new Promise((r) => { solta = () => r(snap(ANA)); });
    await montar();
    await act(async () => { mover().click(); });
    await act(async () => { botao('Perda', document.querySelector('[role="dialog"]')).click(); });
    const confirmar = botao('Confirmar Perda');
    await act(async () => { confirmar.click(); });
    await act(async () => { confirmar.click(); });
    expect(confirmar.getAttribute('aria-disabled')).toBe('true');
    await act(async () => { solta(); });
    await esperar();
    expect(logInteraction).toHaveBeenCalledTimes(1);
  });

  it('Venda e Perda dizem Carregando… e não carregou, nunca vazio nem total', async () => {
    s.paged.venda = { items: [], ready: false, error: null };
    s.paged.perda = { items: [], ready: true, error: new Error('x') };
    s.perdaServidor = 37;
    await montar();
    expect(coluna('Venda').textContent).toContain('Carregando…');
    expect(coluna('Venda').textContent).not.toContain('Nenhuma venda');
    expect(coluna('Perda').textContent).toContain('Não deu para carregar esta coluna.');
    expect(coluna('Perda').textContent).not.toContain('37');
  });

  it('no Vencidos a Perda conta a lista, e recusar de novo não regrava', async () => {
    const recusado = { id: 'v9', name: 'Caio Reis', status: 'Venda', lifecycleStage: 'cliente', renewalDeclined: true, consultantId: 'g' };
    s.paged.vencidos = { items: [recusado], ready: true, error: null };
    await montar({ url: '/acad/pipeline?funil=fv&resp=' });
    const perda = coluna('Perda');
    expect(perda.querySelector('header').textContent).toContain('1');
    await soltar(perda, 'v9');
    expect(firestore.updateDoc).not.toHaveBeenCalled();
    await act(async () => { mover().click(); });
    expect(document.querySelector('[role="dialog"]').textContent).toContain('matricular de novo');
  });
});
