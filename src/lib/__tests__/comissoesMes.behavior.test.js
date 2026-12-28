// @vitest-environment jsdom
// src/lib/__tests__/comissoesMes.behavior.test.js
// A aba do mês de Comissões (jsdom, spec 2026-11-29-comissoes, seção 3): a
// tabela da equipe com por venda, por meta e total, a pessoa sem comissão com
// traço, a linha da equipe, as setas do mês (até o mês atual) e a aba no
// endereço. A leitura é um dublê; a conta tem teste próprio
// (comissoesCalcular.test.js).
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { regraLida } from '../comissoes/regras.js';
import { readScreenParams } from '../screenParams.js';

const AGORA = new Date(2026, 10, 20, 15);
regrasDoTeste.push(
  regraLida('nova', { tipo: 'venda', nome: 'Matrícula nova', percentual: 5, tiposVenda: ['nova'] }),
  regraLida('meta', { tipo: 'meta', nome: 'Bateu o faturamento', metaTipo: 'faturamento', fixoCentavos: 35000 }),
);
const leitura = vi.hoisted(() => ({ metas: [], titulos: [], config: { quando: 'venda', canceladaDepois: 'descontar', migrado: true } }));
vi.mock('../comissoes/comissoesWrites.js', () => ({
  salvarRegra: vi.fn(), excluirRegra: vi.fn(), gravarConfigComissoes: vi.fn(async () => {}), migrarComissaoDosContratos: vi.fn(async () => 0),
}));
const regrasDoTeste = vi.hoisted(() => []);
vi.mock('../../hooks/useComissoes.js', () => ({
  useComissoes: () => ({ config: leitura.config, regras: regrasDoTeste, erro: false }),
}));
vi.mock('../../hooks/useNiveisDaAcademia.js', () => ({ useNiveisDaAcademia: () => ({ niveis: [{ id: 'meta', nome: 'Meta' }], carregado: true, erro: false }) }));
vi.mock('../../hooks/useMetasDoMes.js', () => ({ useMetasDoMes: () => ({ metas: leitura.metas, erro: false }) }));
vi.mock('../../hooks/useTitulosDoFit.js', () => ({ useTitulosDoFit: ({ active }) => (active ? [] : null) }));
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: () => leitura.titulos }));
vi.mock('../../hooks/useTitulosEstornadosDoMes.js', () => ({ useTitulosEstornadosDoMes: () => [] }));
vi.mock('../../hooks/useMinuteClock.js', () => ({ useMinuteClock: () => AGORA }));
// O fechamento tem teste próprio (comissoesFechamento.behavior.test.js): aqui o mês está aberto.
vi.mock('../../hooks/useFechamentoDoMes.js', () => ({ useFechamentoDoMes: () => ({ fechamento: null, pessoas: [], carregado: true }) }));
vi.mock('../../hooks/useContasPagar.js', () => ({ useContasDaComissao: () => ({ contas: null, erro: false }) }));
vi.mock('../../hooks/usePessoasFechadas.js', () => ({ usePessoasFechadas: () => [] }));
const { ComissoesSection } = await import('../../views/settings/comissoes/ComissoesSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const D = (m, d) => new Date(2026, m - 1, d, 10);
const contratos = [
  { id: 'k1', leadId: 'l1', leadName: 'Lucas', consultantId: 'ana', planId: 'p1', value: 1200, status: 'ativo', createdAt: D(11, 3), startsAt: D(11, 3), endsAt: D(12, 3) },
  { id: 'k2', leadId: 'l2', leadName: 'Bia', consultantId: 'bruno', planId: 'p1', value: 600, status: 'ativo', createdAt: D(11, 9), startsAt: D(11, 9), endsAt: D(12, 9) },
  { id: 'k3', leadId: 'l3', leadName: 'Rui', consultantId: 'bruno', planId: 'p1', value: 800, status: 'ativo', createdAt: D(10, 9), startsAt: D(10, 9), endsAt: D(12, 9) },
];
const usersList = [
  { id: 'ana', name: 'Ana Souza', role: 'consultant' },
  { id: 'bruno', name: 'Bruno Lima', role: 'consultant' },
  { id: 'carla', name: 'Carla Dias', role: 'consultant' },
];
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };

let root = null;
async function montar(url) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [url] }, h(GeneralConfigContext.Provider, { value: { contratos, planos: [] } },
      h(ToastContext.Provider, { value: toast }, h(ComissoesSection, { db: {}, appUser: { id: 'g1', role: 'admin' }, planos: [], usersList })))));
  });
}
beforeEach(() => {
  leitura.metas = [{ id: 'm1', tipo: 'faturamento', alvo: 100000, divisao: [{ userId: 'ana', alvo: 50000 }, { userId: 'bruno', alvo: 90000 }] }];
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
});

const linhas = () => [...document.querySelectorAll('tbody tr, tfoot tr')].map((tr) => [...tr.children].map((c) => c.textContent.trim()));
const botao = (rotulo) => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === rotulo || b.textContent.trim() === rotulo);
const clicar = async (el) => { await act(async () => { el.click(); }); };

describe('aba do mês de Comissões', () => {
  it('mostra a conta da equipe, com quem não tem comissão e a linha da equipe', async () => {
    await montar('/acad/configuracoes/comissoes?aba=mes');
    expect(document.querySelector('[aria-label="O que mostrar"] [aria-pressed="true"]').textContent).toBe('Comissões do mês');
    expect(document.querySelector('section h2').textContent).toBe('Novembro de 2026');
    expect(botao('Nova regra')).toBeUndefined();
    // Ana: 5% de R$ 1.200 e a meta de faturamento batida (R$ 1.200 contra R$ 500).
    // Bruno: 5% de R$ 600, sem bater a parte dele. Carla vende e não tem comissão.
    expect(linhas()).toEqual([
      ['Ana Souza', '1', 'R$ 60,00', 'R$ 350,00', 'R$ 410,00'],
      ['Bruno Lima', '1', 'R$ 30,00', '—', 'R$ 30,00'],
      ['Carla Dias', '—', '—', '—', '—'],
      ['Equipe', '2', 'R$ 90,00', 'R$ 350,00', 'R$ 440,00'],
    ]);
    // A coluna dos descontos só aparece quando o mês tem algum desconto.
    expect([...document.querySelectorAll('thead th')].map((th) => th.textContent)).not.toContain('Descontos');
  });

  it('as setas trocam o mês, até o mês atual', async () => {
    await montar('/acad/configuracoes/comissoes?aba=mes');
    expect(botao('Mês seguinte').disabled).toBe(true);
    leitura.metas = [];
    await clicar(botao('Mês anterior'));
    expect(document.querySelector('section h2').textContent).toBe('Outubro de 2026');
    expect(linhas()).toEqual([
      ['Bruno Lima', '1', 'R$ 40,00', '—', 'R$ 40,00'],
      ['Ana Souza', '—', '—', '—', '—'],
      ['Carla Dias', '—', '—', '—', '—'],
      ['Equipe', '1', 'R$ 40,00', '—', 'R$ 40,00'],
    ]);
    expect(botao('Mês seguinte').disabled).toBe(false);
  });

  it('com regra de prêmio da equipe, a tabela ganha a coluna do prêmio', async () => {
    regrasDoTeste.push(regraLida('pe', { tipo: 'equipe', nome: 'Prêmio', metaTipo: 'faturamento', fixoCentavos: 100000, rateio: 'igual' }));
    try {
      await montar('/acad/configuracoes/comissoes?aba=mes');
      expect([...document.querySelectorAll('thead th')].map((th) => th.textContent)).toContain('Prêmio da equipe');
      // A academia fez R$ 1.800 contra R$ 1.000: o prêmio de R$ 1.000 dividido igual entre Ana e Bruno.
      expect(linhas()).toEqual([
        ['Ana Souza', '1', 'R$ 60,00', 'R$ 350,00', 'R$ 500,00', 'R$ 910,00'],
        ['Bruno Lima', '1', 'R$ 30,00', '—', 'R$ 500,00', 'R$ 530,00'],
        ['Carla Dias', '—', '—', '—', '—', '—'],
        ['Equipe', '2', 'R$ 90,00', 'R$ 350,00', 'R$ 1.000,00', 'R$ 1.440,00'],
      ]);
    } finally {
      regrasDoTeste.pop();
    }
  });

  it('no mês da troca de "Quando a venda conta", a venda de antes paga na venda e a de depois, por parcela', async () => {
    const antes = leitura.config;
    leitura.config = { ...antes, quando: 'recebimento', quandoAntes: [{ quando: 'venda', ate: '2026-11-05' }] };
    leitura.titulos = [
      { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: 'Parcela 1', valorCentavos: 10000, status: 'pago', recebimento: { valorCentavos: 10000, data: '2026-11-03' } },
      { id: 't2', leadId: 'l2', contratoId: 'k2', rotulo: 'Parcela 1', valorCentavos: 10000, status: 'pago', recebimento: { valorCentavos: 10000, data: '2026-11-09' } },
    ];
    leitura.metas = [];
    try {
      await montar('/acad/configuracoes/comissoes?aba=mes');
      // Ana vendeu dia 3, antes da troca: 5% de R$ 1.200, e a parcela dela não paga de novo.
      // Bruno vendeu dia 9, depois: 5% da parcela de R$ 100.
      expect(linhas().slice(0, 2)).toEqual([
        ['Ana Souza', '1', 'R$ 60,00', '—', 'R$ 60,00'],
        ['Bruno Lima', '1', 'R$ 5,00', '—', 'R$ 5,00'],
      ]);
      expect(document.body.textContent).toContain('Recebimento desfeito depois do fechamento');
      expect(document.body.textContent).toContain('Venda cancelada depois do fechamento');
    } finally {
      leitura.config = antes;
      leitura.titulos = [];
    }
  });

  it('a aba Regras é o padrão, e a aba mora no endereço', async () => {
    await montar('/acad/configuracoes/comissoes');
    expect(document.querySelector('[aria-label="O que mostrar"] [aria-pressed="true"]').textContent).toBe('Regras');
    expect(botao('Nova regra')).toBeTruthy();
    expect(readScreenParams('settings', '?aba=mes').abaComissoes).toBe('mes');
    expect(readScreenParams('settings', '?aba=outra').abaComissoes).toBe(null);
  });
});
