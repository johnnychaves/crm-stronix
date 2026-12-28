// @vitest-environment jsdom
// Os três painéis da Visão geral têm dois desenhos (o do Stronilead e o da
// STRONIX Gestão) sobre o mesmo hook. Aqui os dois recebem o mesmo painel, e
// todo número do antigo precisa aparecer no novo: no quadro ou na gaveta dele.
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { makeCtx as crmCtx, FUNNELS } from './fixtures/crmCtx.js';

const lido = vi.hoisted(() => ({}));
vi.mock('../../hooks/usePainelCrm.js', () => ({ usePainelCrm: () => lido.crm }));
vi.mock('../../hooks/useOperacional.js', () => ({ useOperacional: () => lido.operacional }));
vi.mock('../../hooks/useGerencial.js', () => ({ useGerencial: () => lido.gerencial }));

const { metricsOf } = await import('../crm/metrics.js');
const { metricsOf: operacionalOf } = await import('../operacional/metrics.js');
const { normalizeContract } = await import('../operacional/base.js');
const { TooltipProvider } = await import('../../components/ui/tooltip.jsx');
const { CrmDashboard } = await import('../../views/dashboard/CrmDashboard.jsx');
const { OperacionalDashboard } = await import('../../views/dashboard/OperacionalDashboard.jsx');
const { GerencialDashboard } = await import('../../views/dashboard/GerencialDashboard.jsx');
const { CrmGestao } = await import('../../views/dashboard/gestao/CrmGestao.jsx');
const { OperacionalGestao } = await import('../../views/dashboard/gestao/OperacionalGestao.jsx');
const { GerencialGestao } = await import('../../views/dashboard/gestao/GerencialGestao.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeAll(() => { globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });

const nada = () => {};
const barra = (x = {}) => ({
  subline: 'frase do mês', monthKey: '2026-09', monthOptions: [{ key: '2026-09', label: 'Setembro 2026', note: 'em andamento' }, { key: '2026-08', label: 'Agosto 2026' }],
  onMonth: vi.fn(), canPrev: true, onPrev: vi.fn(), canNext: false, onNext: vi.fn(), compareOn: true, compareKey: '2026-08', compareOptions: [{ key: '2026-08', label: 'Agosto 2026' }], onCompare: vi.fn(), ...x,
});

let raiz; let caixa;
afterEach(() => { act(() => raiz?.unmount()); caixa?.remove(); raiz = null; });
function monta(el) {
  if (raiz) { act(() => raiz.unmount()); caixa.remove(); }
  caixa = document.createElement('div');
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
  act(() => raiz.render(el));
  return caixa;
}
// Os números escritos na tela, nas falas e nas dicas.
function numeros(el) {
  const textos = [...el.querySelectorAll('*')].flatMap((e) => [
    ...[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data), e.getAttribute('aria-label') || '', e.getAttribute('title') || '',
  ]);
  return new Set(textos.flatMap((t) => t.match(/\d[\d.,]*%?/g) || []).map((n) => n.replace(/[.,]$/, '')));
}
const quadros = () => [...caixa.querySelectorAll('section > div button[aria-haspopup=dialog]')];
const gaveta = () => document.querySelector('[data-slot=sheet-content]');
const fecha = () => act(() => gaveta().querySelector('[data-slot=sheet-close]').click());
function abre(nome) {
  act(() => quadros().find((b) => b.textContent === nome).click());
  return gaveta();
}
function semFaltar(antigo, novo) {
  const antes = numeros(monta(h(TooltipProvider, null, antigo)));
  const agora = numeros(monta(novo));
  for (const q of quadros()) {
    numeros(abre(q.textContent)).forEach((n) => agora.add(n));
    fecha();
  }
  expect(antes.size).toBeGreaterThan(10);
  expect([...antes].filter((n) => !agora.has(n))).toEqual([]);
}
const botao = (nome) => [...caixa.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent).startsWith(nome));

function painelDoCrm({ userId = null, funnelId = null, monthKey = '2026-09' } = {}) {
  const ctx = crmCtx();
  return {
    cur: metricsOf(ctx, { monthKey, userId, funnelId }), cmp: metricsOf(ctx, { monthKey: '2026-08', userId, funnelId }), series: {},
    team: { rows: ctx.users.filter((u) => !userId || u.id === userId).map((user) => ({ user, m: metricsOf(ctx, { monthKey, userId: user.id, funnelId }) })), others: null },
    compareOn: true, shownName: monthKey === '2026-09' ? 'setembro' : 'agosto', cmpName: 'agosto', person: userId, personName: 'Ana Ribeiro',
    funnelId, funnelName: funnelId ? 'Vendas' : '', onPick: vi.fn(), onClear: vi.fn(),
  };
}

const D = (m, d, hora = 10) => new Date(2026, m - 1, d, hora);
const USERS = [{ id: 'ana', authUid: 'u-ana', name: 'Ana Ribeiro', dailyVolumeTarget: 10 }, { id: 'diego', authUid: 'u-diego', name: 'Diego Santos', dailyVolumeTarget: 0 }];
const C = (id, x = {}) => normalizeContract({ id, leadId: id, consultantId: 'ana', status: 'ativo', startsAt: D(1, 1), endsAt: D(12, 31), createdAt: D(1, 1), ...x });
function painelDoOperacional(userId = null) {
  const ctx = {
    now: new Date(2026, 8, 11, 14), users: USERS, config: { metaWeekdays: [1, 2, 3, 4, 5], renewalCheckpoints: [90, 60, 30], renewalGraceDays: 15 },
    contracts: [
      C('a1'), C('a2', { consultantId: 'diego' }), C('novo', { startsAt: D(9, 2), createdAt: D(9, 2) }), C('vence', { endsAt: D(9, 5) }),
      C('b1', { endsAt: D(9, 3) }), C('b2', { startsAt: D(9, 4), createdAt: D(9, 1), renewedFromId: 'b1', leadId: 'b1' }),
      C('saiu', { status: 'cancelado', cancelledAt: D(9, 8), cancelReason: 'Preço' }), C('sem', { status: 'cancelado', cancelledAt: D(9, 9) }),
    ],
    leadsById: new Map(), liveLeads: [{ consultantId: 'ana', status: 'Novo', nextFollowUp: D(9, 1) }],
    months: {
      '2026-09': {
        history: [{ consultantId: 'ana', date: '2026-09-01' }, { consultantId: 'diego', date: '2026-09-02' }], leadsCreated: [],
        interactions: [
          ...[2, 3, 4].map((d) => ({ id: `t${d}`, type: 'daily_goal_done', dailyGoalCategory: 'contato_hoje', leadId: `x${d}`, actorAuthUid: 'u-ana', createdAt: D(9, d) })),
          ...Array.from({ length: 12 }, (_, i) => ({ id: `v${i}`, type: 'note', volumeKind: 'mensagem', leadId: `y${i}`, actorAuthUid: 'u-ana', createdAt: D(9, 3) })),
        ],
      },
      '2026-08': { history: [], interactions: [], leadsCreated: [] },
    },
  };
  const m = (monthKey, id = userId) => operacionalOf(ctx, { monthKey, userId: id });
  return {
    cur: m('2026-09'), cmp: m('2026-08'), series: { active: [{ key: '2026-07', value: 4 }, { key: '2026-08', value: 6 }, { key: '2026-09', value: 5 }] },
    team: USERS.filter((u) => !userId || u.id === userId).map((user) => ({ user, m: m('2026-09', user.id) })), compareOn: true, shownName: 'setembro', cmpName: 'agosto',
    person: userId, personName: 'Ana Ribeiro', milestoneItems: [{ days: 90, total: 10, done: 8, pct: 80 }, { days: 60, total: 9, done: 3, pct: 33 }, { days: 30, total: null, done: null, pct: null }], onPick: vi.fn(),
  };
}

const painelDoGerencial = (x = {}) => ({
  period: { monthName: 'setembro', running: true, day: 17 },
  curve: { days: 30, cutDay: 17, cur: Array.from({ length: 30 }, (_, i) => (i < 17 ? (i + 1) * 4000 : null)), prev: Array.from({ length: 30 }, (_, i) => (i + 1) * 3000), prevAtCut: 51000, prevName: 'agosto' },
  sold: {
    mix: [{ type: 'nova', count: 21, value: 34700, delta: { up: true, tone: 'good', text: '10%', baseline: 'R$ 31.600 nos mesmos dias de agosto' } }, { type: 'renovacao', count: 14, value: 29800 }, { type: 'retorno', count: 2, value: 3500 }],
    delta: { up: true, text: '33%', name: 'agosto' }, discount: { pct: 8, abs: 6800 }, clawback: { count: 2, value: 3100 },
  },
  wallet: { count: 628, monthly: 134200, ticket: 214, lockedCount: 19 },
  risk: { horizon: [{ days: 30, label: 'Até 30 dias', count: 63, v: 13100, blind: 2 }, { days: 60, label: '31 a 60 dias', count: 48, v: 9800, blind: 0 }], walletMonthly: 134200, lapsedCount: 29 },
  exits: { items: [{ kind: 'cancelamento', label: 'Cancelamentos', count: 7, v: 1480, delta: { up: true, tone: 'bad', text: '+3', baseline: '4 contratos' } }, { kind: 'trancamento', label: 'Trancamentos', count: 4, v: 820 }] },
  churn: { pct: 3.2, exits: 18, base: 560, delta: null },
  sellers: { rows: [{ id: 'u1', name: 'Ana Ribeiro', role: 'Consultora', count: 16, value: 31200, monthly: 232 }, { id: 'u2', name: 'Diego Santos', role: 'Consultor', count: 13, value: 24800, monthly: 241 }] },
  plans: { items: [{ name: 'Anual Musculação', count: 26400, times: 11 }, { name: 'Mensal', count: 7500, times: 8 }], total: 68000 },
  sources: { items: [{ name: 'Instagram', count: 29600, times: 14 }], total: 68000 },
  flags: {}, texts: {}, contratosEstado: 'pronto', onGoToPipeline: vi.fn(), ...x,
});

describe('os painéis da Gestão mostram os mesmos números', () => {
  it.each([[{}], [{ funnelId: 'ven' }], [{ userId: 'ana', funnelId: 'ven' }], [{ monthKey: '2026-08' }]])('CRM %o', (recorte) => {
    const painel = painelDoCrm(recorte);
    lido.crm = { barra: barra(), avisos: [], loading: false, painel };
    semFaltar(h(CrmDashboard, painel), h(CrmGestao));
  });

  it.each([[null], ['ana'], ['diego']])('Operacional, pessoa %s', (pessoa) => {
    const painel = painelDoOperacional(pessoa);
    lido.operacional = { barra: barra(), avisos: [], loading: false, painel };
    semFaltar(h(OperacionalDashboard, painel), h(OperacionalGestao));
  });

  it('Gerencial', () => {
    const painel = painelDoGerencial();
    lido.gerencial = { barra: barra(), painel };
    semFaltar(h(GerencialDashboard, painel), h(GerencialGestao));
  });
});

describe('o que a tela da Gestão faz', () => {
  it('a seta do mês fica apagada no limite e não troca nada', () => {
    const b = barra();
    lido.gerencial = { barra: b, painel: painelDoGerencial() };
    monta(h(GerencialGestao));
    expect(caixa.querySelector('.gestao h1').textContent).toBe('Gerencial');
    const proximo = botao('Próximo mês');
    expect(proximo.getAttribute('aria-disabled')).toBe('true');
    act(() => proximo.click());
    expect(b.onNext).not.toHaveBeenCalled();
    act(() => botao('Mês anterior').click());
    expect(b.onPrev).toHaveBeenCalledTimes(1);
  });

  it('os contratos que não chegaram nunca viram zero', () => {
    lido.gerencial = { barra: barra(), painel: painelDoGerencial({ contratosEstado: 'carregando' }) };
    expect(monta(h(GerencialGestao)).textContent).toContain('Carregando os contratos…');
    lido.gerencial = { barra: barra(), painel: painelDoGerencial({ contratosEstado: 'erro' }) };
    monta(h(GerencialGestao));
    expect(caixa.querySelector('[role=alert]').textContent).toContain('Não deu para ler os contratos');
    expect(caixa.textContent).not.toContain('R$');
  });

  it('o mês sem venda guarda a carteira e o risco', () => {
    lido.gerencial = { barra: barra(), painel: painelDoGerencial({ flags: { monthNoSales: true }, texts: { emptyMonth: { title: 'Nenhuma venda em setembro', text: 'Texto do mês vazio.' } } }) };
    const texto = monta(h(GerencialGestao)).textContent;
    expect(texto).toContain('Nenhuma venda em setembro');
    expect(texto).toContain('Carteira por mês');
    expect(texto).toContain('Vence em 90 dias');
    expect(texto).not.toContain('Quem vendeu');
  });

  it('o nome na meta filtra a tela, e a fala diz o resultado', () => {
    const painel = painelDoOperacional();
    lido.operacional = { barra: barra(), avisos: ['Não foi possível carregar os dados de agosto.'], loading: true, painel };
    monta(h(OperacionalGestao));
    expect(caixa.querySelector('[role=status]').textContent).toContain('agosto');
    expect(caixa.querySelector('[aria-busy=true]')).toBeTruthy();
    const ana = botao('Ana. ');
    expect(ana.getAttribute('aria-label')).toMatch(/bateu a meta em 1 de \d+ dias.*Ver a tela só dessa pessoa$/);
    act(() => ana.click());
    expect(painel.onPick).toHaveBeenCalledWith('ana');
  });

  // Johnny, 28/12/2026: "Muita coisa escrita na visão geral, quero um novo, mais minimalista".
  it('a tela só tem nome, número e desenho: as frases moram na gaveta', () => {
    lido.operacional = { barra: barra(), avisos: [], loading: false, painel: painelDoOperacional() };
    lido.gerencial = { barra: barra(), painel: painelDoGerencial() };
    lido.crm = { barra: barra(), avisos: [], loading: false, painel: painelDoCrm({ funnelId: 'ven' }) };
    for (const Tela of [OperacionalGestao, GerencialGestao, CrmGestao]) {
      monta(h(Tela));
      const longos = [...caixa.querySelectorAll('[aria-busy] *')].flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data)).filter((t) => t.length > 32);
      expect(longos).toEqual([]);
    }
    monta(h(OperacionalGestao));
    expect(abre('Meta diária').textContent).toContain('As duas metas medem coisas diferentes');
  });

  it('quem saiu sem motivo gravado vira linha, e a soma fecha', () => {
    lido.operacional = { barra: barra(), avisos: [], loading: false, painel: painelDoOperacional() };
    monta(h(OperacionalGestao));
    const quadro = abre('Cancelados').textContent;
    expect(quadro).toContain('Contratos cancelados2');
    expect(quadro).toMatch(/Sem motivo|Outro/);
  });

  it('o CRM sem funil pede um, e com pessoa escolhida volta à equipe', () => {
    const painel = painelDoCrm({ userId: 'ana' });
    lido.crm = { barra: barra({ person: 'ana', people: [{ id: 'ana', name: 'Ana Ribeiro' }], onPerson: nada, funnel: 'all', funnels: FUNNELS, onFunnel: nada }), avisos: [], loading: false, painel };
    monta(h(CrmGestao));
    expect(caixa.textContent).toContain('escolha um funil');
    expect(abre('Onde os leads travam').textContent).toContain('Cada funil tem as suas etapas');
    fecha();
    const pessoas = abre('Conversão por pessoa');
    expect(pessoas.querySelector('[data-pessoa=ana]').getAttribute('aria-pressed')).toBe('true');
    act(() => [...pessoas.querySelectorAll('button')].find((b) => b.textContent === 'Ver a equipe toda').click());
    expect(painel.onClear).toHaveBeenCalledTimes(1);
    expect(gaveta()).toBeNull();
  });

  it('o mês que falhou avisa no lugar do meio da tela', () => {
    const painel = painelDoCrm();
    lido.crm = { barra: barra(), avisos: [], loading: false, painel: { ...painel, cur: { ...painel.cur, failed: true } } };
    const texto = monta(h(CrmGestao)).textContent;
    expect(texto).toContain('Os números de setembro não carregaram');
    expect(texto).not.toContain('Leads novos');
  });
});
