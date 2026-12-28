// @vitest-environment jsdom
// Os Relatórios da STRONIX Gestão na tela de verdade (jsdom), nos três degraus: o
// grupo, o relatório e a lista. Os contratos vêm do contexto do app e os leads
// deles por id; só o Date, o Firestore e a carga do painel CRM são trocados.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { configFinanceiro } from '../financeiro/config.js';
import { hrefFor, parseAppPath } from '../routes.js';
import { D as noMes, L, makeCtx, NOW as SETEMBRO } from './fixtures/crmCtx.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const m = vi.hoisted(() => ({ pedidos: [], leads: [], falha: false, meses: null, download: vi.fn(), docs: {}, lidos: [], filtros: [], crm: null }));
vi.mock('../firebase.js', () => ({
  appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', FALTOSOS_PATH: 'faltosos', ASSINATURAS_PATH: 'assinaturas', TITULOS_PATH: 'titulos', db: {}, auth: {}, storage: {},
}));
vi.mock('../../hooks/useCrmSources.js', () => {
  const vazio = { months: {}, leadsById: new Map(), loading: false, failedKeys: [] };
  return { useCrmSources: (args) => { m.meses = args.monthKeys; return m.crm ?? vazio; } };
});
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()), query: (...a) => a, where: (campo, op, ids) => { m.filtros.push([campo, op, ids]); return ids; }, documentId: () => 'id',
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
const { RelatoriosGestao } = await import('../../views/relatorios/gestao/RelatoriosGestao.jsx');

const NOW = new Date(2026, 11, 22, 18, 0);
const D = (y, mes, d) => new Date(y, mes - 1, d, 12);
const GESTORA = { id: 'ana', name: 'Ana Ribeiro', role: 'admin', tenantId: 'acad', authUid: 'a1', tenantModules: ['faltosos'] };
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
const Sonda = () => { const { pathname, search } = useLocation(); return h('output', { 'data-sonda': '' }, pathname + search); };
// O App tira o relatório do endereço, e o navegador tem o voltar.
let navegar = null;
function NoApp(props) {
  navegar = useNavigate();
  return h(RelatoriosGestao, { ...props, section: parseAppPath(useLocation().pathname).sub ?? 'leads' });
}
let root = null;
let container = null;
async function montar(caminho, props = {}, config = {}) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [`/acad/relatorios${caminho}`] },
      h(GeneralConfigContext.Provider, { value: { ...CONFIG, ...config } },
        h(LeadProfileContext.Provider, { value: profile }, h(ToastProvider, null, h(NoApp, {
          db: {}, appUser: GESTORA, usersList: EQUIPE, funnels: [], sources: [], liveLeads: [], interactions: [],
          contratosEstado: 'pronto', ...props,
        })))),
      h(Sonda)));
  });
  await act(async () => {});
}
async function desmontar() {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(NOW);
  Object.assign(m, { pedidos: [], leads: LEADS, falha: false, meses: null, docs: {}, lidos: [], filtros: [], crm: null });
  m.download.mockClear();
  leadsPorIdDaSessao.clear();
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const tela = () => container.querySelector('.gestao');
const texto = () => tela().textContent;
const link = (t) => [...tela().querySelectorAll('a[href]')].find((a) => a.textContent.includes(t));
const botao = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t));
const nomeado = (t) => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === t);
// Quem está na tabela da lista (a versão da tela estreita é outra, com as mesmas linhas).
const tabela = () => tela().querySelector('[role="table"]');
const fichas = () => (tabela() ? [...tabela().querySelectorAll('a[href]')].map((a) => a.getAttribute('href').split('/').pop()) : []);
const sonda = () => container.querySelector('[data-sonda]').textContent.replace('/acad/relatorios', '');
const titulo = () => tela().querySelector('h1').textContent;
const clicar = async (el) => { await act(async () => { el.click(); }); };
// O menu do Radix abre pelo teclado, e a opção é um item de menu.
const abrirMenu = async (el) => { await act(async () => { el.focus(); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }); };
const item = (t) => [...document.querySelectorAll('[role^="menuitem"]')].find((x) => x.textContent.includes(t));
const esperar = () => act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });

const comPresenca = (dia) => ({ presenca: { ultimoDia: dia, ultimaHora: '08:10', dias: [dia] } });
const MARCA = { bloqueioNextFit: { ativo: true, em: '2026-12-20', devendoDesde: '2026-11-10', valorCentavos: 19990 } };
const LIGADO = { financeiro: { ...configFinanceiro({ bloqueio: { ligado: true, dias: 5 } }), pronta: true, erro: false } };
const SEM_FINANCEIRO = { ...EQUIPE[1], tenantModules: ['faltosos'], acesso: { atende: true, permissoes: ['tela.relatorios'] } };
const parcela = (id, leadId, over) => ({ id, leadId, contratoId: `c-${leadId}`, rotulo: 'Parcela 1 de 2', valorCentavos: 20000, status: 'aberto', ...over });

describe('os três degraus', () => {
  it('o grupo tem um número por relatório, e o clique leva ao relatório, à lista e de volta', async () => {
    await montar('/clientes');
    expect(titulo()).toBe('Relatórios de Clientes');
    expect(texto()).toContain('Dezembro');
    expect(texto()).toContain('Agora');
    expect(link('Base de clientes').textContent).toContain('3clientes ativos');
    expect(link('Base de clientes').textContent).toContain('1 entrou e 2 saíram');

    await clicar(link('Base de clientes'));
    expect(sonda()).toBe('/base');
    expect(titulo()).toBe('Base de clientes');
    expect(document.activeElement.textContent).toBe('Base de clientes');
    expect(tabela()).toBeNull();
    expect(botao('Exportar')).toBeUndefined();

    await clicar(link('Cancelaram'));
    expect(sonda()).toBe('/base?recorte=situacao%3Acancelaram');
    expect(titulo()).toBe('Cancelaram');
    expect(texto()).toContain('1 cliente em dezembro');
    expect(fichas()).toEqual(['saiu']);

    await clicar(link('Voltar para Base'));
    expect(sonda()).toBe('/base');
    await clicar(link('Ver todos'));
    expect(sonda()).toBe('/base?lista=1');
    // Quem termina antes vem primeiro.
    expect(fichas()).toEqual(['vence', 'ativa', 'nova']);
    await act(async () => { navegar(-1); });
    expect(sonda()).toBe('/base');
    await clicar(link('Voltar para Clientes'));
    expect(titulo()).toBe('Relatórios de Clientes');
  });

  it('o grupo todo lê cada lead uma vez, e nada é relido ao abrir um relatório', async () => {
    await montar('/clientes');
    const lidos = m.pedidos.flat().sort();
    expect(lidos).toEqual(['ativa', 'nova', 'saiu', 'vence', 'venceu']);
    expect(m.meses).toEqual([]);
    const antes = m.lidos.length;
    await clicar(link('Saídas'));
    expect(m.pedidos.flat()).toHaveLength(lidos.length);
    expect(m.lidos).toHaveLength(antes);
    expect(m.lidos).not.toContain('titulos');
  });

  it('com os contratos carregando não inventa zero; um relatório que falha não derruba os outros', async () => {
    await montar('/clientes', { contratosEstado: 'carregando' });
    expect(link('Base de clientes').textContent).toContain('Carregando');
    expect(link('Base de clientes').textContent).not.toMatch(/\d/);
    await desmontar();
    await montar('/clientes', {}, { financeiro: { ...CONFIG.financeiro, erro: true } });
    expect(link('Clientes bloqueados').textContent).toContain('Não deu para carregar');
    expect(link('Base de clientes').textContent).toContain('3clientes ativos');
    await desmontar();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    leadsPorIdDaSessao.clear();
    m.falha = true;
    await montar('/base');
    expect(tela().querySelector('[role="status"]').textContent).toContain('Não deu para carregar');
  });

  it('o período e os filtros vão junto de um degrau para o outro, e o mês que vem só existe em Renovações', async () => {
    await montar('/renovacoes?mes=2027-01&resp=diego');
    expect(texto()).toContain('Janeiro de 2027');
    expect(texto()).toContain('1contrato vence');
    expect(texto()).toContain('Ninguém decidiu ainda');
    expect(link('Voltar para').getAttribute('href')).toBe('/acad/relatorios/clientes?resp=diego');
    expect(link('Ver todos').getAttribute('href')).toBe('/acad/relatorios/renovacoes?mes=2027-01&resp=diego&lista=1');
    expect(link('Financeiro').getAttribute('href')).toBe('/acad/relatorios/financeiro?resp=diego');
    expect(nomeado('Próximo mês').getAttribute('aria-disabled')).toBeNull();
    await clicar(nomeado('Mês anterior'));
    expect(sonda()).toBe('/renovacoes?resp=diego');
  });

  it('a divisão troca pelo título e continua escolhida na volta da lista', async () => {
    await montar('/saidas');
    // O motivo de antes ("Mudou de cidade") aparece com o nome da lista única.
    expect(link('Ficou longe').textContent).toContain('50%');
    await abrirMenu(nomeado('Ver por motivo. Trocar'));
    await clicar(item('Como saiu'));
    await clicar(link('Venceram sem renovar'));
    expect(fichas()).toEqual(['venceu']);
    await clicar(link('Voltar para Saídas'));
    expect(nomeado('Ver por como saiu. Trocar')).toBeDefined();
  });

  it('o recorte que ficou sem ninguém no período abre vazio, com o nome dele, e não com todo mundo', async () => {
    await montar('/saidas?mes=2026-11&recorte=professor%3Af1');
    expect(titulo()).toBe('Rafa');
    expect(texto()).toContain('0 saídas em novembro');
    expect(texto()).toContain('Ninguém por aqui');
    expect(botao('Exportar').disabled).toBe(true);
  });
});

describe('a planilha e a impressão, só na lista', () => {
  it('exporta e imprime a lista com o recorte dela', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      const folha = document.body.querySelector(':scope > [data-relatorio-impresso]');
      expect(folha.querySelector('h1').textContent).toBe('Saídas');
      expect([...folha.querySelectorAll('tbody tr')].map((tr) => tr.cells[0].textContent)).toEqual(['Pessoa saiu']);
      expect(folha.textContent).toContain('Lista filtrada por');
      expect(folha.textContent).not.toMatch(/WhatsApp|CPF|Stronilead/);
      expect(folha.querySelector('.ri-marca').textContent).toBe('STRONIX Gestão');
    });
    await montar('/saidas?recorte=situacao%3Acancelaram');
    await abrirMenu(botao('Exportar'));
    await clicar(item('Baixar a planilha'));
    expect(m.download).toHaveBeenCalledTimes(1);
    expect(m.download.mock.calls[0][0]).toBe('clientes-saidas-2026-12-01-a-2026-12-22.csv');
    expect(m.download.mock.calls[0][1]).not.toContain('Pessoa venceu');
    await esperar();
    await abrirMenu(botao('Exportar'));
    await clicar(item('Imprimir'));
    await esperar();
    expect(print).toHaveBeenCalledTimes(1);
    await act(async () => { window.dispatchEvent(new Event('afterprint')); });
    expect(document.body.querySelector(':scope > [data-relatorio-impresso]')).toBeNull();
  });

  it('quem não exporta não vê o botão', async () => {
    await montar('/saidas?lista=1', { appUser: SEM_FINANCEIRO });
    expect(fichas()).toEqual(['saiu', 'venceu']);
    expect(botao('Exportar')).toBeUndefined();
  });
});

describe('Leads', () => {
  const doPainel = () => {
    vi.setSystemTime(SETEMBRO);
    const c = makeCtx();
    m.crm = { months: { '2026-07': { leadsCreated: [], converted: [], lost: [], aulas: [], interactions: [] }, ...c.months }, leadsById: c.leadsById, loading: false, failedKeys: [] };
    return { funnels: c.funnels, sources: [{ name: 'Instagram' }, { name: 'Indicação' }], liveLeads: c.liveLeads, interactions: c.months['2026-09'].interactions };
  };

  it('o endereço curto abre o grupo Leads, com os cinco relatórios', async () => {
    await montar('', doPainel());
    expect(titulo()).toBe('Relatórios de Leads');
    expect(link('Entrada de leads').textContent).toContain('Instagram trouxe mais: 4 de 5');
    expect(link('Conversão').textContent).toContain('20%');
    expect(link('Conversão').textContent).toContain('De 5 leads, 1 matriculou');
    expect(link('Visitas e aulas').textContent).toContain('1 veio e 1 faltou');
    expect(link('Perdas').textContent).toContain('Motivo mais comum: preço, 1');
    expect(link('Leads parados').textContent).toContain('sem próximo contato marcado');
  });

  it('a Entrada compara com o mês anterior, tem o gráfico por dia, e a barra abre a lista da origem', async () => {
    await montar('/entrada', doPainel());
    expect(texto()).toContain('5leads novos');
    expect(texto()).toMatch(/1 a mais que até 14 de agosto/);
    expect(tela().querySelector('[role="img"]').getAttribute('aria-label')).toContain('02/09, 4 leads');
    await clicar(link('Instagram'));
    expect(titulo()).toBe('Instagram');
    expect(texto()).toContain('4 leads em setembro');
  });

  it('com o mês que falhou, só Leads parados mostra número', async () => {
    const props = doPainel();
    m.crm = { ...m.crm, failedKeys: ['2026-09'] };
    await montar('/leads', props);
    expect(link('Entrada de leads').textContent).toContain('Não deu para carregar');
    expect(link('Leads parados').textContent).toContain('em aberto');
  });

  it('a lista mostra 50 por vez, e o foco vai para a primeira que apareceu', async () => {
    const props = doPainel();
    const leads = Array.from({ length: 60 }, (_, i) => L(`m${i}`, { name: `Aluno ${i}`, createdAt: noMes(9, 2, 10, i % 60) }));
    m.crm = { ...m.crm, months: { ...m.crm.months, '2026-09': { ...m.crm.months['2026-09'], leadsCreated: leads } }, leadsById: new Map(leads.map((l) => [l.id, l])) };
    await montar('/entrada?lista=1', props);
    expect(fichas()).toHaveLength(50);
    await clicar(botao('Mostrar mais'));
    expect(fichas()).toHaveLength(60);
    expect(document.activeElement.closest('[data-linha]').dataset.linha).toBe('50');
  });
});

describe('Sem vir e Clientes bloqueados', () => {
  it('Sem vir: sem período, com a lista e o aviso de quem não tem registro', async () => {
    m.leads = LEADS.map((l) => ({ ...l, ...(l.id === 'ativa' ? comPresenca('2026-12-01') : l.id === 'nova' ? comPresenca('2026-12-20') : {}) }));
    await montar('/sem-vir');
    expect(texto()).toContain('1há mais de 7 dias');
    expect(texto()).toContain('Com 1 ninguém falou ainda');
    expect(texto()).toContain('1 cliente ativo não tem nenhuma passagem na catraca');
    expect(container.querySelector('[aria-label="Período"]')).toBeNull();
    await clicar(link('Ver todos'));
    expect(fichas()).toEqual(['ativa']);
    expect(texto()).toContain('21 dias');
    expect(texto()).toContain('1 cliente');
    await abrirMenu(botao('Exportar'));
    await clicar(item('Baixar a planilha'));
    expect(m.download.mock.calls[0][0]).toBe('clientes-sem-vir-2026-12-22.csv');
  });

  it('relê os leads que a memória da sessão já tinha', async () => {
    leadsPorIdDaSessao.set('acad', new Map(LEADS.map((l) => [l.id, l])));
    m.leads = LEADS.map((l) => ({ ...l, ...comPresenca('2026-12-01') }));
    await montar('/sem-vir?lista=1');
    expect(fichas().sort()).toEqual(['ativa', 'nova', 'vence']);
  });

  it('Bloqueados, com o bloqueio da Gestão desligado: só quem veio da Next Fit, sem ler parcela', async () => {
    m.leads = LEADS.map((l) => (l.id === 'ativa' ? { ...l, ...MARCA, ...comPresenca('2026-12-22') } : l));
    m.docs = {
      leads: m.leads.filter((l) => l.bloqueioNextFit),
      titulos: [{ id: 't1', leadId: 'nova', vencimento: '2026-12-10', valorCentavos: 5000, status: 'aberto' }],
    };
    await montar('/bloqueados');
    expect(texto()).toContain('1bloqueado hoje');
    expect(texto()).toContain('O bloqueio por inadimplência está desligado');
    expect(texto()).toContain('R$ 199,90');
    expect(m.lidos).not.toContain('titulos');
    await clicar(link('Entraram mesmo assim'));
    expect(fichas()).toEqual(['ativa']);
    expect(texto()).toContain('Já bloqueado');
  });

  it('Bloqueados, com o bloqueio ligado: entra quem tem parcela vencida além da folga', async () => {
    m.docs = {
      leads: LEADS.filter((l) => l.id === 'nova'),
      titulos: [{ id: 't1', leadId: 'nova', vencimento: '2026-12-10', valorCentavos: 5000, status: 'aberto' }],
    };
    await montar('/bloqueados', {}, LIGADO);
    expect(texto()).toContain('A Gestão bloqueia quem tem parcela vencida há mais de 5 dias.');
    expect(link('Configurar o bloqueio').getAttribute('href')).toBe('/acad/configuracoes/financeiro');
    // No dedo, o link tem a altura dos outros alvos (era texto solto de 16 px).
    expect(link('Configurar o bloqueio').className).toContain('pointer-coarse:h-11');
    await clicar(link('Ver todos'));
    expect(fichas()).toEqual(['nova']);
    expect(texto()).toContain('R$ 50,00');
  });

  const janela = () => document.querySelector('[role="dialog"]');

  it('libera por alguns dias com motivo, tira o da Next Fit e bloqueia de novo', async () => {
    m.docs = {
      leads: [LEADS[1], { ...LEADS[4], bloqueioLiberado: { ate: '2026-12-24', motivo: 'Paga na sexta' } }, { ...LEADS[0], ...MARCA }],
      titulos: ['nova', 'vence'].map((leadId) => ({ id: `t-${leadId}`, leadId, vencimento: '2026-12-10', valorCentavos: 5000, status: 'aberto' })),
    };
    await montar('/bloqueados?lista=1', {}, LIGADO);
    expect(fichas().sort()).toEqual(['ativa', 'nova']);

    await clicar(nomeado('Liberar por alguns dias Pessoa nova'));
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

    await clicar(nomeado('Liberar da Next Fit Pessoa ativa'));
    expect(janela().textContent).toContain('Desbloqueie na Next Fit também');
    await clicar(confirmar('Liberar'));
    expect(grava.liberarBloqueioNextFit).toHaveBeenCalledWith(expect.objectContaining({ lead: expect.objectContaining({ id: 'ativa' }) }));
    await esperar();

    await clicar(link('Voltar para'));
    await clicar(link('Liberados'));
    expect(fichas()).toEqual(['vence']);
    expect(texto()).toContain('Liberado: Paga na sexta');
    await clicar(nomeado('Bloquear de novo Pessoa vence'));
    expect(grava.bloquearDeNovo).toHaveBeenCalledWith(expect.objectContaining({ lead: expect.objectContaining({ id: 'vence' }) }));
  });

  it('sem o Receber, ou para quem não atende, a lista não tem o Liberar', async () => {
    for (const acesso of [{ atende: true, permissoes: ['tela.relatorios'] }, { atende: false, permissoes: ['tela.relatorios', 'fin.receber'] }]) {
      m.docs = { leads: [{ ...LEADS[0], ...MARCA }] };
      await montar('/bloqueados?lista=1', { appUser: { ...SEM_FINANCEIRO, acesso } });
      expect(fichas()).toEqual(['ativa']);
      expect(botao('Liberar')).toBeUndefined();
      await desmontar();
    }
  });

  it('quem não abre o Financeiro vê quem está bloqueado sem o valor, e a tela diz isso', async () => {
    m.docs = { leads: [{ ...LEADS[0], ...MARCA }] };
    await montar('/bloqueados', { appUser: SEM_FINANCEIRO });
    expect(texto()).toContain('1bloqueado hoje');
    expect(texto()).not.toContain('R$ 199,90');
    expect(texto()).toContain('não abre o Financeiro');
    expect(texto()).not.toContain('Configurar o bloqueio');
  });
});

describe('Financeiro', () => {
  const COM_MULTA = { financeiro: { pronta: true, erro: false, multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 } };
  const paga = (id, leadId, data, over = {}) => parcela(id, leadId, {
    status: 'pago', recebimento: { valorCentavos: 20000, forma: 'Pix', data, porId: 'ana', porNome: 'Ana Ribeiro', ...over },
  });

  it('sem a tela Financeiro, o grupo não existe, o endereço abre Leads e nenhuma parcela é lida', async () => {
    await montar('/recebimentos', { appUser: SEM_FINANCEIRO });
    expect(link('Financeiro')).toBeUndefined();
    expect(link('Clientes')).toBeDefined();
    expect(titulo()).toBe('Relatórios de Leads');
    expect(m.lidos).not.toContain('titulos');
  });

  it('com "Só os dele", as três leituras levam o dono, e as telas dizem que são só as dele', async () => {
    const acesso = { atende: true, permissoes: ['tela.relatorios', 'tela.financeiro'], alcance: { financeiro: 'meu' } };
    m.docs = { titulos: [paga('p1', 'ativa', '2026-12-05')] };
    await montar('/financeiro', { appUser: { ...SEM_FINANCEIRO, acesso } });
    expect(m.lidos.filter((n) => n === 'titulos')).toHaveLength(3);
    expect(m.filtros.filter(([campo]) => campo === 'donoAuthUid')).toEqual(Array(3).fill(['donoAuthUid', '==', 'd1']));
    await clicar(link('Recebimentos'));
    expect(texto()).toContain('Aqui estão só as parcelas dos seus clientes.');
    expect(botao('Exportar')).toBeUndefined();
  });

  it('Recebimentos: o total, e a forma abre os pagamentos dela', async () => {
    m.docs = { titulos: [paga('p1', 'ativa', '2026-12-05'), paga('p2', 'nova', '2026-12-18', { valorCentavos: 15050, forma: 'Dinheiro' })] };
    await montar('/recebimentos');
    expect(texto()).toMatch(/R\$\s*351recebidos/);
    expect(texto()).toContain('2 pagamentos');
    await clicar(link('Dinheiro'));
    expect(fichas()).toEqual(['nova']);
    expect(texto()).toMatch(/R\$\s*150,50/);
  });

  it('Inadimplência espera a multa e os juros, e o filtro corta a parcela', async () => {
    m.docs = { titulos: [
      parcela('t1', 'ativa', { vencimento: '2026-12-19' }),
      parcela('t2', 'ativa', { vencimento: '2026-11-10', valorCentavos: 30000 }),
      parcela('t3', 'nova', { vencimento: '2026-12-10', valorCentavos: 10000 }),
    ] };
    await montar('/inadimplencia', {}, { financeiro: { pronta: false, erro: false } });
    expect(texto()).toContain('Carregando os números.');
    await desmontar();
    await montar('/inadimplencia', {}, COM_MULTA);
    expect(texto()).toMatch(/R\$\s*600vencidos em aberto/);
    expect(texto()).toContain('2 clientes, 1 há mais de 30 dias');
    await clicar(link('31 a 60 dias'));
    expect(fichas()).toEqual(['ativa']);
    expect(tabela().textContent).toMatch(/R\$\s*300,00/);
    expect(tabela().textContent).not.toMatch(/R\$\s*500,00/);
  });

  it('A receber: as parcelas a vencer, sem período, com o arquivo do dia', async () => {
    m.docs = { titulos: [parcela('a1', 'ativa', { vencimento: '2026-12-28' }), parcela('a2', 'ativa', { vencimento: '2027-01-28' })] };
    await montar('/a-receber');
    expect(texto()).toMatch(/R\$\s*400a vencer/);
    expect(container.querySelector('[aria-label="Período"]')).toBeNull();
    await clicar(link('Janeiro de 2027'));
    expect(fichas()).toEqual(['ativa']);
    await abrirMenu(botao('Exportar'));
    await clicar(item('Baixar a planilha'));
    expect(m.download.mock.calls[0][0]).toBe('financeiro-a-receber-2026-12-22.csv');
  });
});
