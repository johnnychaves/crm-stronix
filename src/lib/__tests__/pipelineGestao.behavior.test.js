// @vitest-environment jsdom
// O Pipeline da Gestão montado, com as mesmas gravações e recusas do quadro do
// Stronilead (kanbanQuadro.behavior.test.js) no desenho novo: o menu "…" do
// cartão, a janela do motivo que nasce sem nenhum marcado e a pergunta do
// motivo também em Vencidos, onde antes gravava "Outro" sozinho.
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
const { PipelineGestao } = await import('../../views/pipeline/PipelineGestao.jsx');

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'kanban' };
const FUNIS = [{ id: 'f1', name: 'Comercial', isDefault: true }, { id: 'fv', name: 'Vencidos', systemKind: 'expired' }];
const ETAPAS = [
  { id: 's1', name: 'Contato', funnelId: 'f1', color: 'blue' },
  { id: 's2', name: 'Agendado', funnelId: 'f1', color: 'green' },
  { id: 'v1', name: 'Venceu', funnelId: 'fv', color: 'amber', isEntry: true },
];
const ANA = { id: 'l1', name: 'Ana Lima', status: 'Contato', funnelId: 'f1', consultantId: 'g', createdAt: new Date(2026, 10, 2), nextFollowUp: null };
const GESTOR = { id: 'g', name: 'Johnny', role: 'admin', authUid: 'ug', tenantId: 'acad', tenantModules: ['faltosos'] };
const consultor = (permissoes) => ({ id: 'c', name: 'Bia', role: 'consultant', authUid: 'uc', tenantId: 'acad', tenantModules: ['faltosos'], acesso: { permissoes } });
const snap = (data) => ({ id: data.id, exists: () => true, data: () => data });

let root = null;
async function montar({ appUser = GESTOR, url = '/acad/pipeline?funil=f1&resp=', leads = [ANA] } = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [url] },
      h(ToastContext.Provider, { value: toast }, h(LeadProfileContext.Provider, { value: PERFIL },
        h(PipelineGestao, {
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
const tecla = (el, key) => act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });
const opcoes = () => document.getElementById('opcoes-l1') || document.getElementById('opcoes-v9');
const itens = () => [...document.querySelectorAll('[role="menuitem"]')];
const escolher = async (texto) => {
  opcoes().focus();
  await tecla(opcoes(), 'Enter');
  const item = itens().find((i) => i.textContent.trim() === texto);
  await act(async () => { item.click(); });
  await esperar();
};
const janela = () => document.querySelector('[role="dialog"]');
const motivo = (nome) => [...janela().querySelectorAll('[role="radio"]')].find((r) => r.textContent.trim() === nome);
const confirmar = () => [...janela().querySelectorAll('button')].filter((b) => b.getAttribute('role') !== 'radio' && !b.textContent.includes('Voltar') && b.textContent.trim() && b.textContent.trim() !== 'Fechar').at(-1);

describe('Pipeline da Gestão', () => {
  it('nasce no visual novo, com o funil no título e cada coluna numa seção', async () => {
    await montar();
    expect(document.querySelector('.gestao h1').textContent).toContain('Comercial');
    expect(document.querySelector('.gestao header p').textContent).toBe('1 lead em aberto, mais em Contato.');
    for (const nome of ['Contato', 'Agendado', 'Venda', 'Perda']) expect(coluna(nome), nome).toBeTruthy();
    expect(coluna('Contato').querySelector('article').textContent).toContain('Sem próximo passo');
    expect(coluna('Contato').querySelector('article a').getAttribute('href')).toBe('/acad/ficha/l1');
  });

  it('sem mudar fase o cartão não arrasta, o menu não move, e o soltar é recusado', async () => {
    await montar({ appUser: consultor(['lead.criar']) });
    expect(document.querySelector('article').getAttribute('draggable')).toBe('false');
    opcoes().focus();
    await tecla(opcoes(), 'Enter');
    expect(itens().map((i) => i.textContent.trim())).toEqual(['Abrir a ficha', 'Abrir em outra guia']);
    await soltar(coluna('Agendado'), 'l1');
    expect(toast.warning).toHaveBeenCalledWith('Essa ação não está liberada para o seu acesso.');
    expect(logInteraction).not.toHaveBeenCalled();
  });

  it('mover pelo menu grava, avisa e leva o foco ao título da coluna', async () => {
    await montar();
    await escolher('Agendado');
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

  it('a Perda pede lead.perda e a Venda pede contrato.editar', async () => {
    await montar({ appUser: consultor(['ficha.mudarFase']) });
    await escolher('Marcar perda');
    await escolher('Matricular');
    expect(toast.warning).toHaveBeenCalledTimes(2);
    expect(janela()).toBeNull();
    expect(document.querySelector('[data-modal="venda"]')).toBeNull();
  });

  it('Matricular abre a venda', async () => {
    await montar();
    await escolher('Matricular');
    expect(document.querySelector('[data-modal="venda"]')).toBeTruthy();
  });

  it('o motivo nasce sem nenhum marcado, e só com ele a perda grava, uma vez', async () => {
    let solta;
    s.getDoc = () => new Promise((r) => { solta = () => r(snap(ANA)); });
    await montar();
    await escolher('Marcar perda');
    expect(janela().textContent).toContain('Por que não fechou?');
    expect(janela().querySelector('[aria-checked="true"]')).toBeNull();
    await act(async () => { confirmar().click(); });
    expect(firestore.getDoc).not.toHaveBeenCalled();
    await act(async () => { motivo('Preço').click(); });
    const b = confirmar();
    expect(b.textContent).toBe('Marcar perda');
    await act(async () => { b.click(); });
    await act(async () => { b.click(); });
    await act(async () => { solta(); });
    await esperar();
    expect(logInteraction).toHaveBeenCalledTimes(1);
    expect(janela()).toBeNull();
  });

  it('desistir da perda não grava e devolve o foco ao cartão', async () => {
    await montar();
    await escolher('Marcar perda');
    await tecla(janela(), 'Escape');
    await esperar();
    expect(janela()).toBeNull();
    expect(logInteraction).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opcoes());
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

  it('em Vencidos, "Não volta" pergunta o motivo e grava o escolhido', async () => {
    const caio = { id: 'v9', name: 'Caio Reis', status: 'Venda', lifecycleStage: 'cliente', consultantId: 'g', currentContractId: 'k1' };
    s.paged.vencidos = { items: [caio], ready: true, error: null };
    s.getDoc = () => Promise.resolve(snap(caio));
    await montar({ url: '/acad/pipeline?funil=fv&resp=' });
    await escolher('Não volta');
    expect(janela().textContent).toContain('Por que não volta?');
    expect(firestore.updateDoc).not.toHaveBeenCalled();
    const [primeiro] = janela().querySelectorAll('[role="radio"]');
    const nome = primeiro.textContent.trim();
    await act(async () => { primeiro.click(); });
    await act(async () => { confirmar().click(); });
    await esperar();
    expect(JSON.stringify([firestore.updateDoc.mock.calls, logInteraction.mock.calls])).toContain(nome);
  });

  it('a falha dos clientes vencidos aparece como aviso', async () => {
    s.paged.vencidos = { items: [], ready: true, error: new Error('x') };
    await montar({ url: '/acad/pipeline?funil=fv&resp=' });
    expect(document.querySelector('[role="alert"]').textContent).toContain('Não deu para carregar os clientes vencidos agora.');
  });
});
