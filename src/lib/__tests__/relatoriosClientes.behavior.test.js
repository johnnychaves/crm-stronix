// @vitest-environment jsdom
// Os relatórios de Clientes e do Financeiro na tela de verdade (jsdom). Os contratos vêm do contexto do app e os leads deles por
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

const grava = vi.hoisted(() => ({ liberarBloqueio: vi.fn(async () => {}), bloquearDeNovo: vi.fn(async () => {}), liberarBloqueioNextFit: vi.fn(async () => {}) }));
vi.mock('../bloqueioInadimplenciaWrites.js', () => ({ liberarBloqueio: grava.liberarBloqueio, bloquearDeNovo: grava.bloquearDeNovo }));
vi.mock('../bloqueioNextFitWrites.js', () => ({ liberarBloqueioNextFit: grava.liberarBloqueioNextFit }));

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

describe('Sem vir e Clientes bloqueados, só na Gestão', () => {
  const NA_GESTAO = { appUser: { ...GESTORA, tenantModules: ['faltosos'] } };
  const comPresenca = (dia) => ({ presenca: { ultimoDia: dia, ultimaHora: '08:10', dias: [dia] } });

  it('no Stronilead eles não existem: nem na lista ao lado, nem pelo endereço, nem na leitura', async () => {
    await montar('bloqueados');
    expect(submenu('Clientes bloqueados')).toBeUndefined();
    expect(submenu('Sem vir')).toBeUndefined();
    expect(texto()).not.toContain('Bloqueados hoje');
    expect(m.lidos).toEqual([]);
  });

  it('Sem vir: sem período nem dias na barra, com a lista e o aviso de quem não tem registro', async () => {
    m.leads = LEADS.map((l) => ({ ...l, ...(l.id === 'ativa' ? comPresenca('2026-12-01') : l.id === 'nova' ? comPresenca('2026-12-20') : {}) }));
    await montar('sem-vir', '', NA_GESTAO);
    expect(fichas()).toEqual(['ativa']);
    expect(texto()).toContain('21 dias');
    expect(texto()).toContain('Ninguém falou');
    expect(texto()).toContain('1 cliente ativo não tem nenhuma passagem na catraca');
    expect(container.querySelector('[role="radiogroup"]')).toBeNull();
    expect(texto()).not.toContain('dezembro de 2026');
    expect(m.lidos).not.toContain('titulos');
    await clicar(botao('Exportar'));
    expect(m.download.mock.calls[0][0]).toBe('clientes-sem-vir-2026-12-22.csv');
  });

  it('Sem vir relê os leads que a memória da sessão já tinha', async () => {
    leadsPorIdDaSessao.set('acad', new Map(LEADS.map((l) => [l.id, l])));
    m.leads = LEADS.map((l) => ({ ...l, ...comPresenca('2026-12-01') }));
    await montar('sem-vir', '', NA_GESTAO);
    expect(fichas()).toEqual(['ativa', 'nova', 'vence']);
  });

  const MARCA = { bloqueioNextFit: { ativo: true, em: '2026-12-20', devendoDesde: '2026-11-10', valorCentavos: 19990 } };

  it('Bloqueados, com o bloqueio da Gestão desligado: só quem veio da Next Fit, sem ler parcela nem a catraca', async () => {
    m.leads = LEADS.map((l) => (l.id === 'ativa' ? { ...l, ...MARCA, ...comPresenca('2026-12-22') } : l));
    m.docs = {
      leads: m.leads.filter((l) => l.bloqueioNextFit),
      titulos: [{ id: 't1', leadId: 'nova', vencimento: '2026-12-10', valorCentavos: 5000, status: 'aberto' }],
    };
    await montar('bloqueados', '', NA_GESTAO);
    // 'venceu' tem contrato vencido e 'nova' tem parcela em atraso: nenhum é bloqueado lá.
    expect(fichas()).toEqual(['ativa']);
    expect(texto()).toContain('O bloqueio por inadimplência está desligado');
    expect(texto()).toContain('R$ 199,90');
    expect(texto()).toContain('hoje, bloqueado');
    expect(m.lidos).not.toContain('titulos');
    expect(m.lidos.some((n) => n.startsWith('tenants/'))).toBe(false);
    await clicar(botao('Entraram mesmo assim'));
    expect(fichas()).toEqual(['ativa']);
  });

  it('Bloqueados, com o bloqueio ligado: entra quem tem parcela vencida além da folga', async () => {
    m.docs = {
      leads: LEADS.filter((l) => l.id === 'nova'),
      titulos: [{ id: 't1', leadId: 'nova', vencimento: '2026-12-10', valorCentavos: 5000, status: 'aberto' }],
    };
    await montar('bloqueados', '', NA_GESTAO, { financeiro: { ...configFinanceiro({ bloqueio: { ligado: true, dias: 5 } }), pronta: true, erro: false } });
    expect(fichas()).toEqual(['nova']);
    expect(texto()).toContain('A Gestão bloqueia quem tem parcela vencida há mais de 5 dias.');
    expect(texto()).toContain('R$ 50,00');
  });

  // As ações da tela que saiu do menu (Johnny, 25/12/2026).
  const janela = () => document.querySelector('[role="dialog"]');
  const nome = (t) => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === t);
  const LIGADO = { financeiro: { ...configFinanceiro({ bloqueio: { ligado: true, dias: 5 } }), pronta: true, erro: false } };
  const esperar = () => act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });

  it('Bloqueados: libera por alguns dias com motivo, tira o da Next Fit e bloqueia de novo', async () => {
    m.docs = {
      leads: [LEADS[1], { ...LEADS[4], bloqueioLiberado: { ate: '2026-12-24', motivo: 'Paga na sexta' } }, { ...LEADS[0], ...MARCA }],
      titulos: ['nova', 'vence'].map((leadId) => ({ id: `t-${leadId}`, leadId, vencimento: '2026-12-10', valorCentavos: 5000, status: 'aberto' })),
    };
    await montar('bloqueados', '', NA_GESTAO, LIGADO);
    expect([...fichas()].sort()).toEqual(['ativa', 'nova']);
    expect(container.querySelector('a[href="/acad/configuracoes/financeiro"]').textContent).toBe('Configurar o bloqueio');

    await clicar(nome('Liberar por alguns dias Pessoa nova'));
    const confirmar = (t) => [...janela().querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t));
    await clicar(confirmar('Liberar até'));
    expect(grava.liberarBloqueio).not.toHaveBeenCalled();
    const area = janela().querySelector('textarea');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, 'Paga na sexta');
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await clicar(confirmar('Liberar até'));
    expect(grava.liberarBloqueio).toHaveBeenCalledWith(expect.objectContaining({ motivo: 'Paga na sexta', lead: expect.objectContaining({ id: 'nova' }) }));
    await esperar();
    expect(janela()).toBeNull();
    expect(document.activeElement.getAttribute('aria-label')).toBe('Lista de clientes');

    await clicar(nome('Liberar da Next Fit Pessoa ativa'));
    expect(janela().textContent).toContain('desbloqueie lá também');
    await clicar(confirmar('Liberar'));
    expect(grava.liberarBloqueioNextFit).toHaveBeenCalledWith(expect.objectContaining({ lead: expect.objectContaining({ id: 'ativa' }) }));
    await esperar();

    await clicar(botao('Liberados'));
    expect(fichas()).toEqual(['vence']);
    expect(texto()).toContain('Liberado: Paga na sexta');
    await clicar(nome('Bloquear de novo Pessoa vence'));
    expect(grava.bloquearDeNovo).toHaveBeenCalledWith(expect.objectContaining({ lead: expect.objectContaining({ id: 'vence' }) }));
  });

  it('Bloqueados: sem o Receber, ou para quem não atende, a lista não tem o Liberar', async () => {
    for (const acesso of [{ atende: true, permissoes: ['tela.relatorios'] }, { atende: false, permissoes: ['tela.relatorios', 'fin.receber'] }]) {
      m.docs = { leads: [{ ...LEADS[0], ...MARCA }] };
      await montar('bloqueados', '', { appUser: { ...EQUIPE[1], tenantModules: ['faltosos'], acesso } });
      expect(fichas()).toEqual(['ativa']);
      expect(botao('Liberar')).toBeUndefined();
      expect(texto()).not.toContain('Configurar o bloqueio');
      await act(async () => { root.unmount(); });
      document.body.innerHTML = '';
    }
  });

  it('quem não abre o Financeiro vê quem está bloqueado sem o valor, e a tela diz isso', async () => {
    const appUser = { ...EQUIPE[1], tenantModules: ['faltosos'], acesso: { atende: true, permissoes: ['tela.relatorios'] } };
    m.docs = { leads: [{ ...LEADS[0], ...MARCA }] };
    await montar('bloqueados', '', { appUser });
    expect(fichas()).toEqual(['ativa']);
    expect(texto()).not.toContain('R$ 199,90');
    expect(texto()).toContain('não abre o Financeiro');
  });
});

describe('Financeiro: Recebimentos, Inadimplência e A receber, só na Gestão', () => {
  const NA_GESTAO = { appUser: { ...GESTORA, tenantModules: ['faltosos'] } };
  const COM_MULTA = { financeiro: { pronta: true, erro: false, multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 } };
  const parcela = (id, leadId, over) => ({ id, leadId, contratoId: `c-${leadId}`, rotulo: 'Parcela 1 de 2', valorCentavos: 20000, status: 'aberto', ...over });
  const VENCIDAS = [
    parcela('t1', 'ativa', { vencimento: '2026-12-19' }),
    parcela('t2', 'ativa', { vencimento: '2026-11-10', valorCentavos: 30000 }),
    parcela('t3', 'nova', { vencimento: '2026-12-10', valorCentavos: 10000 }),
  ];
  const paga = (id, leadId, data, over = {}) => parcela(id, leadId, {
    status: 'pago', recebimento: { valorCentavos: 20000, forma: 'Pix', data, porId: 'ana', porNome: 'Ana Ribeiro', ...over },
  });

  it('no Stronilead, e sem a tela Financeiro, o grupo não existe e nada é lido', async () => {
    await montar('inadimplencia');
    expect(submenu('Inadimplência')).toBeUndefined();
    expect(m.lidos).toEqual([]);
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    const appUser = { ...EQUIPE[1], tenantModules: ['faltosos'], acesso: { atende: true, permissoes: ['tela.relatorios'] } };
    await montar('recebimentos', '', { appUser });
    expect(submenu('Recebimentos')).toBeUndefined();
    expect(submenu('Sem vir')).toBeDefined();
    expect(texto()).not.toContain('O que entrou no período');
    expect(m.lidos).not.toContain('titulos');
  });

  it('Recebimentos: o total, a lista por pagamento e o filtro por forma', async () => {
    m.docs = { titulos: [paga('p1', 'ativa', '2026-12-05'), paga('p2', 'nova', '2026-12-18', { valorCentavos: 15050, forma: 'Dinheiro' })] };
    await montar('recebimentos', '', NA_GESTAO);
    expect(texto()).toMatch(/R\$\s*351/);
    expect(texto()).toContain('2 pagamentos');
    expect(texto()).toMatch(/R\$\s*150,50/);
    expect(fichas()).toEqual(['ativa', 'nova']);
    await clicar(botao('Dinheiro'));
    expect(fichas()).toEqual(['nova']);
    expect(texto()).toMatch(/R\$\s*351/);
  });

  it('Inadimplência espera a multa e os juros, e o filtro corta a parcela', async () => {
    m.docs = { titulos: VENCIDAS };
    await montar('inadimplencia', '', NA_GESTAO, { financeiro: { pronta: false, erro: false } });
    expect(texto()).toContain('Carregando as parcelas.');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar('inadimplencia', '', NA_GESTAO, COM_MULTA);
    expect(texto()).toContain('2 clientes, 3 parcelas');
    expect(texto()).toMatch(/R\$\s*600/);
    expect(fichas()).toEqual(['ativa', 'nova']);
    await clicar(botao('31 a 60 dias'));
    expect(fichas()).toEqual(['ativa']);
    expect(container.querySelector('tbody').textContent).toMatch(/R\$\s*300,00/);
    expect(container.querySelector('tbody').textContent).not.toMatch(/R\$\s*500,00/);
  });

  it('A receber: as parcelas a vencer, sem período na barra, com o arquivo do dia', async () => {
    m.docs = { titulos: [parcela('a1', 'ativa', { vencimento: '2026-12-28' }), parcela('a2', 'ativa', { vencimento: '2027-01-28' })] };
    await montar('a-receber', '', NA_GESTAO);
    expect(texto()).toMatch(/R\$\s*400/);
    expect(texto()).toContain('2 parcelas');
    expect(fichas()).toEqual(['ativa', 'ativa']);
    expect(container.querySelector('[role="radiogroup"]')).toBeNull();
    await clicar(botao('Exportar'));
    expect(m.download.mock.calls[0][0]).toBe('financeiro-a-receber-2026-12-22.csv');
  });
});
