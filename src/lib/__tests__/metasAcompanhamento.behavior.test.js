// @vitest-environment jsdom
// O acompanhamento das Metas da academia (spec 2026-11-29-comissao-no-contrato-
// e-metas, "O acompanhamento", proposta B), em jsdom: a lista com os anéis e os
// percentuais, a meta escolhida indo para o endereço, o painel com a pílula do
// ritmo e o ranking, a curva só no faturamento e na receita, a meta batida com
// o reflexo e o mês fechado. As metas, os títulos e os contratos são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const m = vi.hoisted(() => ({ porMes: {}, titulos: [] }));
vi.mock('../metas/metasWrites.js', () => ({ salvarMeta: vi.fn(async () => {}), copiarMesAnterior: vi.fn(async () => {}) }));
vi.mock('../../hooks/useMetasDoMes.js', () => ({
  useMetasDoMes: ({ mes, active }) => ({ mes, metas: active ? (m.porMes[mes] ?? []) : null, erro: false }),
}));
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: ({ active }) => (active ? m.titulos : null) }));
const { MetasSection } = await import('../../views/settings/metas/MetasSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// 29/11/2026: dia 29 de 30.
const AGORA = new Date(2026, 10, 29, 10, 0);
const D = (y, mes, d) => new Date(y, mes - 1, d, 10);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const planos = [{ id: 'p1', name: 'Clube+ Start', order: 1 }];
const usersList = [{ id: 'a', name: 'Ana Souza', role: 'consultant' }, { id: 'b', name: 'Bruno Lima', role: 'consultant' }];
const contratos = [
  { id: 'k1', leadId: 'l1', consultantId: 'a', planId: 'p1', value: 1200, status: 'ativo', durationMonths: 12, createdAt: D(2026, 11, 2), startsAt: D(2026, 11, 2), endsAt: D(2027, 11, 2), comissaoRegra: { geraComissao: true, comissaoPorVendaCentavos: 0, percentualMeta: 50 } },
  { id: 'k2', leadId: 'l2', consultantId: 'b', planId: 'p1', value: 2988, status: 'ativo', durationMonths: 12, createdAt: D(2026, 11, 10), startsAt: D(2026, 11, 10), endsAt: D(2027, 11, 10) },
  { id: 'k3', leadId: 'l3', consultantId: 'a', planId: 'p1', value: 1000, status: 'ativo', durationMonths: 12, createdAt: D(2026, 10, 5), startsAt: D(2026, 10, 5), endsAt: D(2027, 10, 5) },
];
const fat = { id: 'mfat', tipo: 'faturamento', alvo: 6000000, divisao: [{ userId: 'a', alvo: 3000000 }, { userId: 'b', alvo: 3000000 }] };
const rec = { id: 'mrec', tipo: 'receita', alvo: 100000, divisao: [] };
const alu = { id: 'malu', tipo: 'alunos', alvo: 600, divisao: [] };
const ven = { id: 'mven', tipo: 'vendas_contrato', planoId: 'p1', alvo: 2, divisao: [] };

function Onde() {
  return h('output', { 'data-onde': '' }, useLocation().search);
}

let root = null;
async function montar(busca = '') {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [`/acad/configuracoes/metas${busca}`] },
      h(ToastContext.Provider, { value: toast },
        h(GeneralConfigContext.Provider, { value: { contratos } },
          h(MetasSection, { db: {}, appUser: { id: 'g1', name: 'Johnny', role: 'admin' }, planos, usersList, agora: AGORA }),
          h(Onde)))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  m.porMes = {};
  m.titulos = [];
});

const lista = () => document.body.querySelector('ul[aria-label="Metas do mês"]');
const itens = () => [...lista().querySelectorAll('button')];
const item = (texto) => itens().find((b) => b.textContent.includes(texto));
const painel = () => document.body.querySelector('section[aria-label*="da meta"]');
const endereco = () => document.body.querySelector('[data-onde]').textContent;
const curva = () => painel().querySelector('svg[role="img"]');
const clicar = async (el) => { expect(el).toBeTruthy(); await act(async () => { el.click(); }); };

describe('o acompanhamento das metas', () => {
  it('a lista mostra o percentual e quanto falta de cada meta', async () => {
    m.porMes['2026-11'] = [fat, rec, alu, ven];
    m.titulos = [{ id: 't1', contratoId: 'k1', status: 'pago', recebimento: { valorCentavos: 60000, data: '2026-11-02' } }];
    await montar();
    // Faturamento: 1.200 × 50% + 2.988 = R$ 3.588 de R$ 60.000.
    expect(item('Faturamento').textContent).toContain('5%');
    expect(item('Faturamento').textContent).toMatch(/Faltam R\$\s?56\.412,00/);
    expect(item('Receita').textContent).toContain('60%');
    // Alunos ativos: os três contratos vigentes.
    expect(item('Alunos ativos').textContent).toContain('Faltam 597 alunos');
    expect(item('Vendas Clube+ Start').textContent).toContain('100%');
    expect(item('Vendas Clube+ Start').textContent).toContain('Batida');
    expect(item('Faturamento').getAttribute('aria-pressed')).toBe('true');
  });

  it('o painel da primeira meta tem a pílula do ritmo, a curva e o ranking pelo percentual', async () => {
    m.porMes['2026-11'] = [fat, rec];
    await montar();
    expect(painel().textContent).toContain('Até o dia 29 de 30');
    // 358.800 centavos em 29 dias, no ritmo: 358.800 / 29 × 30 = 371.172.
    expect(painel().textContent).toMatch(/No ritmo, fecha em R\$\s?3\.711,72/);
    expect(curva().getAttribute('aria-label')).toContain('Faturamento do mês dia a dia');
    const ranking = [...painel().querySelectorAll('ol li')].map((li) => li.textContent);
    expect(ranking[0]).toContain('Bruno Lima');
    expect(ranking[1]).toContain('Ana Souza');
  });

  it('clicar numa meta leva a escolha ao endereço e troca o painel; alunos e vendas ficam sem curva', async () => {
    m.porMes['2026-11'] = [fat, rec, alu, ven];
    await montar();
    await clicar(item('Receita'));
    expect(endereco()).toBe('?meta=mrec');
    expect(item('Receita').getAttribute('aria-pressed')).toBe('true');
    expect(item('Faturamento').getAttribute('aria-pressed')).toBe('false');
    expect(curva().getAttribute('aria-label')).toContain('Receita do mês dia a dia');
    await clicar(item('Alunos ativos'));
    expect(painel().textContent).toContain('Clientes ativos agora');
    expect(painel().textContent).toContain('Faltam 597 alunos');
    expect(curva()).toBe(null);
    await clicar(item('Vendas Clube+ Start'));
    expect(curva()).toBe(null);
    expect(painel().textContent).toContain('Meta batida');
    expect(painel().className).toContain('metas-brilho');
  });

  it('a meta do endereço abre no painel, e trocar de mês esquece a escolha', async () => {
    m.porMes['2026-11'] = [fat, rec];
    m.porMes['2026-10'] = [{ ...fat, id: 'mout', alvo: 120000 }];
    await montar('?meta=mrec');
    expect(item('Receita').getAttribute('aria-pressed')).toBe('true');
    await clicar(document.body.querySelector('[aria-label="Mês anterior"]'));
    expect(endereco()).toBe('?mes=2026-10');
    // Outubro fechado: o contrato k3 (R$ 1.000) contra R$ 1.200.
    expect(painel().textContent).toContain('Mês fechado');
    expect(painel().textContent).toContain('Fechou em 83% da meta');
    expect(painel().textContent).not.toContain('No ritmo');
  });
});
