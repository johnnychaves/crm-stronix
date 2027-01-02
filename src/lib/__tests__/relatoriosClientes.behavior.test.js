// @vitest-environment jsdom
// Os relatórios de Clientes do Stronilead na tela de verdade (jsdom). Os da STRONIX
// Gestão ficam no relatoriosGestao.behavior.test.js. Os contratos vêm do contexto do app e os leads deles por
// id; só o Date, o Firestore e a carga do painel CRM são trocados.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { configFinanceiro } from '../financeiro/config.js';
import { hrefFor } from '../routes.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const m = vi.hoisted(() => ({ pedidos: [], leads: [], falha: false, meses: null, download: vi.fn(), docs: {}, lidos: [] }));
vi.mock('../firebase.js', () => ({
  appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', FALTOSOS_PATH: 'faltosos', ASSINATURAS_PATH: 'assinaturas', TITULOS_PATH: 'titulos', db: {}, auth: {}, storage: {},
}));
vi.mock('../../hooks/useCrmSources.js', () => {
  const vazio = { months: {}, leadsById: new Map(), loading: false, failedKeys: [] };
  return { useCrmSources: (args) => { m.meses = args.monthKeys; return vazio; } };
});
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()), query: (...a) => a, where: (campo, op, ids) => ids, documentId: () => 'id',
  collection: (...p) => p.at(-1),
  doc: (_db, ...p) => p.join('/'),
  // As leituras ao vivo do retrato: m.docs guarda o que cada coleção devolve.
  onSnapshot: (q, ok) => {
    const nome = Array.isArray(q) ? q[0] : q;
    m.lidos.push(nome);
    const v = m.docs[nome];
    ok(nome.startsWith('tenants/') ? { data: () => v ?? {} } : { docs: (v || []).map((d) => ({ id: d.id, data: () => d })) });
    return () => {};
  },
}));
vi.mock('../../hooks/monthSources.js', async (original) => ({
  ...(await original()),
  colRef: () => 'leads',
  serverDocs: async ([, ids]) => {
    m.pedidos.push(ids);
    if (m.falha) throw new Error('sem rede');
    return m.leads.filter((l) => ids.includes(l.id)).map((l) => ({ id: l.id, data: () => l }));
  },
}));
vi.mock('../operacional/queries.js', async (original) => ({ ...(await original()), retryWithBackoff: (fn) => fn() }));
vi.mock('../csvExport.js', async (original) => ({ ...(await original()), downloadCsv: m.download }));

const { ToastProvider } = await import('../../contexts/ToastContext.jsx');
const { leadsPorIdDaSessao } = await import('../../hooks/monthSources.js');
const { RelatoriosView } = await import('../../views/relatorios/RelatoriosView.jsx');

const NOW = new Date(2026, 11, 22, 18, 0);
const D = (y, mes, d) => new Date(y, mes - 1, d, 12);
const GESTORA = { id: 'ana', name: 'Ana Ribeiro', role: 'admin', tenantId: 'acad', authUid: 'a1' };
const EQUIPE = [GESTORA, { id: 'diego', name: 'Diego Santos', role: 'consultant', tenantId: 'acad', authUid: 'd1' }];
const contrato = (id, over) => ({
  id: `c-${id}`, leadId: id, leadName: `Pessoa ${id}`, consultantId: 'diego', planId: 'p1', planName: 'Clube', status: 'ativo',
  value: 2400, durationMonths: 12, startsAt: D(2026, 6, 10), endsAt: D(2027, 6, 10), createdAt: D(2026, 6, 10), ...over,
});
const CONTRATOS = [
  contrato('ativa', {}),
  contrato('nova', { planId: 'p2', planName: 'Funcional', startsAt: D(2026, 12, 5), endsAt: D(2027, 12, 5), createdAt: D(2026, 12, 5) }),
  contrato('saiu', { status: 'cancelado', cancelledAt: D(2026, 12, 10), cancelReason: 'Mudou de cidade' }),
  contrato('venceu', { startsAt: D(2025, 12, 3), endsAt: D(2026, 12, 3), createdAt: D(2025, 12, 3) }),
  contrato('vence', { startsAt: D(2026, 1, 15), endsAt: D(2027, 1, 15), createdAt: D(2026, 1, 15) }),
];
const LEADS = ['ativa', 'nova', 'saiu', 'venceu', 'vence'].map((id) => ({
  id, name: `Pessoa ${id}`, consultantId: 'diego', professorId: id === 'nova' ? 'f2' : 'f1', tenantId: 'acad',
}));
const CONFIG = {
  contratos: CONTRATOS, planos: [{ id: 'p1', name: 'Clube' }, { id: 'p2', name: 'Funcional' }],
  professores: [{ id: 'f1', name: 'Rafa' }, { id: 'f2', name: 'Duda' }], renewalGraceDays: 15,
  financeiro: { ...configFinanceiro(null), pronta: true, erro: false },
};

const profile = { openProfile: () => {}, leadHref: (leadId) => hrefFor('acad', 'ficha', { leadId }), from: 'relatorios' };
const Sonda = () => h('output', { 'data-sonda': '' }, useLocation().search);
let root = null;
let container = null;
async function montar(section, query = '', props = {}, config = {}) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [`/acad/relatorios/${section}${query}`] },
      h(GeneralConfigContext.Provider, { value: { ...CONFIG, ...config } },
        h(LeadProfileContext.Provider, { value: profile }, h(ToastProvider, null, h(RelatoriosView, {
          db: {}, appUser: GESTORA, usersList: EQUIPE, funnels: [], sources: [], liveLeads: [], interactions: [],
          contratosEstado: 'pronto', section, onSection: () => {}, ...props,
        })))),
      h(Sonda)));
  });
  await act(async () => {});
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(NOW);
  Object.assign(m, { pedidos: [], leads: LEADS, falha: false, meses: null, docs: {}, lidos: [] });
  m.download.mockClear();
  leadsPorIdDaSessao.clear();
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const texto = () => container.textContent;
const botao = (t) => [...container.querySelectorAll('main button, button')].find((b) => b.textContent.includes(t));
const fichas = () => [...container.querySelectorAll('tbody a[href]')].map((a) => a.getAttribute('href').split('/').pop()).sort();
const sonda = () => container.querySelector('[data-sonda]').textContent;
const submenu = (t) => [...container.querySelectorAll('nav[aria-label="Relatórios"] a')].find((a) => a.textContent.includes(t));
const clicar = async (el) => { await act(async () => { el.click(); }); };

describe('Base de clientes', () => {
  it('mostra quem é cliente, e cada número abre a lista dele', async () => {
    await montar('base');
    expect(texto()).toContain('Clientes ativos');
    expect(fichas()).toEqual(['ativa', 'nova', 'vence']);
    await clicar(botao('Cancelaram'));
    expect(sonda()).toBe('?recorte=situacao%3Acancelaram');
    expect(fichas()).toEqual(['saiu']);
    expect(botao('Cancelaram').getAttribute('aria-pressed')).toBe('true');
  });

  it('não pede mês do painel CRM e lê cada lead uma vez só', async () => {
    await montar('base');
    expect(m.meses).toEqual([]);
    expect(m.pedidos.flat().sort()).toEqual(['ativa', 'nova', 'saiu', 'vence', 'venceu']);
  });

  it('a barra troca Origem e Funil por Plano e Professor, e eles filtram', async () => {
    await montar('base', '?prof=f2');
    expect(container.querySelector('[aria-label^="Origem"]')).toBeNull();
    expect(texto()).toContain('Professor');
    expect(fichas()).toEqual(['nova']);
  });

  it('com os contratos carregando não inventa zero, e com a leitura falha avisa', async () => {
    await montar('base', '', { contratosEstado: 'carregando' });
    expect(texto()).not.toContain('Clientes ativos');
    await act(async () => { root.unmount(); });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    leadsPorIdDaSessao.clear();
    m.falha = true;
    await montar('base');
    expect(texto()).not.toContain('Clientes ativos');
    expect(texto()).toContain('Não deu para');
  });

  it('o lead excluído não trava a tela: a linha usa o nome do contrato', async () => {
    m.leads = LEADS.filter((l) => l.id !== 'ativa');
    await montar('base');
    expect(fichas()).toEqual(['ativa', 'nova', 'vence']);
  });
});

describe('Renovações', () => {
  it('abre o mês que vem, e os outros relatórios não levam esse mês', async () => {
    await montar('renovacoes', '?mes=2027-01');
    expect(fichas()).toEqual(['vence']);
    expect(texto()).toContain('ninguém decidiu ainda');
    expect(submenu('Renovações').getAttribute('href')).toBe('/acad/relatorios/renovacoes?mes=2027-01');
    expect(submenu('Saídas').getAttribute('href')).toBe('/acad/relatorios/saidas');
    expect(submenu('Entrada de leads').getAttribute('href')).toBe('/acad/relatorios/entrada');
  });

  it('o mês futuro fora de Renovações cai no mês atual', async () => {
    await montar('saidas', '?mes=2027-01');
    expect(fichas()).toEqual(['saiu', 'venceu']);
  });
});

describe('Saídas', () => {
  it('diz quem saiu, por quê e quanto pagava, e o valor não é botão', async () => {
    await montar('saidas');
    expect(fichas()).toEqual(['saiu', 'venceu']);
    expect(texto()).toContain('Mudou de cidade');
    expect(texto()).toMatch(/R\$\s*400/);
    expect(botao('Pagavam por mês')).toBeUndefined();
  });

  it('exporta a lista com o nome do relatório', async () => {
    await montar('saidas');
    await clicar(botao('Exportar'));
    expect(m.download).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(m.download.mock.calls[0])).toContain('saidas');
  });
});

describe('os que só existem na Gestão', () => {
  it('no Stronilead não estão na lista ao lado, o endereço abre a Entrada, e nada é lido', async () => {
    for (const section of ['bloqueados', 'sem-vir', 'inadimplencia', 'recebimentos', 'clientes']) {
      await montar(section);
      for (const nome of ['Clientes bloqueados', 'Sem vir', 'Inadimplência']) expect(submenu(nome)).toBeUndefined();
      expect(texto(), section).toContain('Entrada de leads');
      expect(m.lidos, section).toEqual([]);
      await act(async () => { root.unmount(); });
      document.body.innerHTML = '';
    }
  });
});
