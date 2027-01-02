// @vitest-environment jsdom
// O acompanhamento das Metas da academia (spec 2026-11-29-comissao-no-contrato-
// e-metas, "O acompanhamento", proposta B), em jsdom: a lista com os anéis e os
// percentuais, a meta escolhida indo para o endereço, o painel com a pílula do
// ritmo e o ranking, a curva só no faturamento e na receita, a meta batida com
// o reflexo e o mês fechado. Com níveis (spec 2026-11-29-niveis-de-meta), o anel
// rumo ao próximo nível, a trilha, as linhas da curva e o ranking por nível. As
// metas, os títulos, os contratos e os níveis são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { regraLida } from '../comissoes/regras.js';

const SO_A_META = [{ id: 'meta', nome: 'Meta' }];
const m = vi.hoisted(() => ({ porMes: {}, titulos: [], niveis: null }));
vi.mock('../metas/metasWrites.js', () => ({ salvarMeta: vi.fn(async () => {}), copiarMesAnterior: vi.fn(async () => {}) }));
vi.mock('../../hooks/useMetasDoMes.js', () => ({
  useMetasDoMes: ({ mes, active }) => ({ mes, metas: active ? (m.porMes[mes] ?? []) : null, erro: false }),
}));
vi.mock('../../hooks/useComissoes.js', () => ({ useComissoes: () => m.comissoes || { config: null, regras: [], erro: false } }));
vi.mock('../../hooks/useTitulosDoFit.js', () => ({ useTitulosDoFit: ({ active }) => (active ? [] : null) }));
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: ({ active }) => (active ? m.titulos : null) }));
vi.mock('../../hooks/useNiveisDaAcademia.js', () => ({ useNiveisDaAcademia: () => ({ niveis: m.niveis || [{ id: 'meta', nome: 'Meta' }], carregado: true, erro: false }) }));
const { MetasSection } = await import('../../views/settings/metas/MetasSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// O diálogo do editor (Radix) mede o conteúdo com ResizeObserver, que o jsdom não tem.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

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
  m.niveis = null;
  m.comissoes = null;
});

const lista = () => document.body.querySelector('ul[aria-label="Metas do mês"]');
const itens = () => [...lista().querySelectorAll('button')];
const item = (texto) => itens().find((b) => b.textContent.includes(texto));
const painel = () => document.body.querySelector('section[aria-label*="da meta"]');
const endereco = () => document.body.querySelector('[data-onde]').textContent;
const fecharGaveta = () => [...document.body.querySelectorAll('[role="dialog"] button')].find((b) => /fechar/i.test(b.textContent + (b.getAttribute('aria-label') || '')));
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
    expect(item('Vendas Clube+ Start').textContent).toContain('Meta batida');
    // Sem meta no endereço, nenhuma gaveta aberta.
    expect(painel()).toBe(null);
  });

  it('os detalhes da meta têm a pílula do ritmo, a curva e o ranking pelo percentual', async () => {
    m.porMes['2026-11'] = [fat, rec];
    await montar('?meta=mfat');
    expect(painel().textContent).toContain('Até o dia 29 de 30');
    // 358.800 centavos em 29 dias, no ritmo: 358.800 / 29 × 30 = 371.172.
    expect(painel().textContent).toMatch(/No ritmo, fecha em R\$\s?3\.711,72/);
    expect(curva().getAttribute('aria-label')).toContain('Faturamento do mês dia a dia');
    const ranking = [...painel().querySelectorAll('ol li')].map((li) => li.textContent);
    expect(ranking[0]).toContain('Bruno Lima');
    expect(ranking[1]).toContain('Ana Souza');
  });

  it('clicar numa meta a leva ao endereço e abre os detalhes; fechar tira do endereço; alunos e vendas ficam sem curva', async () => {
    m.porMes['2026-11'] = [fat, rec, alu, ven];
    await montar();
    await clicar(item('Receita'));
    expect(endereco()).toBe('?meta=mrec');
    expect(curva().getAttribute('aria-label')).toContain('Receita do mês dia a dia');
    await clicar(fecharGaveta());
    expect(endereco()).toBe('');
    expect(painel()).toBe(null);
    await clicar(item('Alunos ativos'));
    expect(painel().textContent).toContain('Clientes ativos agora');
    expect(painel().textContent).toContain('Faltam 597 alunos');
    expect(curva()).toBe(null);
    await clicar(fecharGaveta());
    await clicar(item('Vendas Clube+ Start'));
    expect(curva()).toBe(null);
    expect(painel().textContent).toContain('Meta batida');
  });

  it('a meta do endereço abre nos detalhes, e trocar de mês esquece a escolha', async () => {
    m.porMes['2026-11'] = [fat, rec];
    m.porMes['2026-10'] = [{ ...fat, id: 'mout', alvo: 120000 }];
    await montar('?meta=mrec');
    expect(painel().getAttribute('aria-label')).toContain('Receita');
    await clicar(document.body.querySelector('[aria-label="Mês anterior"]'));
    expect(endereco()).toBe('?mes=2026-10');
    expect(painel()).toBe(null);
    await clicar(item('Faturamento'));
    // Outubro fechado: o contrato k3 (R$ 1.000) contra R$ 1.200.
    expect(painel().textContent).toContain('Mês fechado');
    expect(painel().textContent).toContain('Fechou em 83% da meta');
    expect(painel().textContent).not.toContain('No ritmo');
  });

  it('com níveis: o anel rumo ao próximo, a pílula, a trilha, a curva e o ranking pelo nível de cada um', async () => {
    m.niveis = [...SO_A_META, { id: 'super', nome: 'Supermeta' }, { id: 'hiper', nome: 'Hipermeta' }];
    // Feito: R$ 3.588. Ana fez R$ 600 e Bruno, R$ 2.988.
    m.porMes['2026-11'] = [{
      ...fat, alvo: 300000, divisao: [{ userId: 'a', alvo: 100000 }, { userId: 'b', alvo: 200000 }],
      niveis: { super: { alvo: 360000, divisao: [{ userId: 'a', alvo: 120000 }, { userId: 'b', alvo: 240000 }] }, hiper: { alvo: 400000, divisao: [] } },
    }];
    await montar('?meta=mfat');
    expect(item('Faturamento').textContent).toContain('99%');
    expect(item('Faturamento').textContent).toMatch(/Meta batida · faltam R\$\s?12,00 para a Supermeta/);
    expect(painel().textContent).toMatch(/Rumo à Supermeta, de R\$\s?3\.600,00/);
    const trilha = painel().querySelector('[role="img"]:not(svg)');
    expect(trilha.getAttribute('aria-label')).toMatch(/Meta de R\$\s?3\.000,00 batida, Supermeta de R\$\s?3\.600,00, Hipermeta de R\$\s?4\.000,00\./);
    expect(trilha.textContent).toContain('✓ Meta');
    expect(curva().getAttribute('aria-label')).toMatch(/Supermeta de R\$\s?3\.600,00/);
    const ranking = [...painel().querySelectorAll('ol li')].map((li) => li.textContent);
    // Bruno bateu a Supermeta dele; Ana ainda não bateu a Meta dela.
    expect(ranking[0]).toContain('Bruno Lima');
    expect(ranking[0]).toContain('✓ Supermeta');
    expect(ranking[1]).toContain('Ana Souza');
    expect(ranking[1]).toMatch(/faltam R\$\s?400,00 para a Meta/);
  });

  it('com prêmio da equipe: um cartão por nível com prêmio e como o prêmio se divide hoje', async () => {
    m.niveis = [...SO_A_META, { id: 'super', nome: 'Supermeta' }];
    m.comissoes = {
      config: { quando: 'venda', canceladaDepois: 'descontar', niveisMeta: 'alto', migrado: true },
      regras: [
        regraLida('pm', { tipo: 'equipe', nome: 'Prêmio da Meta', metaTipo: 'faturamento', fixoCentavos: 50000, rateio: 'proporcional' }),
        regraLida('ps', { tipo: 'equipe', nome: 'Prêmio da Supermeta', metaTipo: 'faturamento', metaNivelId: 'super', fixoCentavos: 100000, rateio: 'proporcional' }),
      ],
      erro: false,
    };
    // Feito: R$ 3.588 contra a Meta de R$ 3.000 (batida) e a Supermeta de R$ 3.600.
    m.porMes['2026-11'] = [{ ...fat, alvo: 300000, divisao: [], niveis: { super: { alvo: 360000, divisao: [] } } }];
    await montar('?meta=mfat');
    const cartoes = [...painel().querySelectorAll('ul[aria-label="Prêmio da equipe por nível"] li')].map((li) => li.textContent);
    expect(cartoes[0]).toMatch(/Meta · R\$\s?3\.000,00R\$\s?500,00✓ Batida, vale/);
    expect(cartoes[1]).toMatch(/Supermeta · R\$\s?3\.600,00R\$\s?1\.000,00Faltam R\$\s?12,00/);
    expect(painel().textContent).toMatch(/Como os R\$\s?500,00 da Meta se dividem hoje/);
    // R$ 500 × 2.988 / 3.588 = R$ 416,38 e o centavo que sobra vai para quem fez mais.
    const divisao = [...painel().querySelectorAll('ul[aria-label="Divisão do prêmio da equipe"] li')].map((li) => li.textContent);
    expect(divisao[0]).toMatch(/Bruno LimaR\$\s?416,39 · 83%/);
    expect(divisao[1]).toMatch(/Ana SouzaR\$\s?83,61 · 17%/);
  });

  it('com prêmio em percentual da meta, os cartões mostram o prêmio do mês já calculado', async () => {
    m.niveis = [...SO_A_META, { id: 'super', nome: 'Supermeta' }];
    m.comissoes = {
      config: { quando: 'venda', canceladaDepois: 'descontar', niveisMeta: 'alto', migrado: true },
      regras: [
        regraLida('p1', { tipo: 'equipe', nome: '1% da Meta', metaTipo: 'faturamento', percentual: 1, percentualBase: 'alvoBase', rateio: 'proporcional' }),
        regraLida('p15', { tipo: 'equipe', nome: '1,5% da Meta', metaTipo: 'faturamento', metaNivelId: 'super', percentual: 1.5, percentualBase: 'alvoBase', rateio: 'proporcional' }),
      ],
      erro: false,
    };
    m.porMes['2026-11'] = [{ ...fat, alvo: 300000, divisao: [], niveis: { super: { alvo: 360000, divisao: [] } } }];
    await montar('?meta=mfat');
    const cartoes = [...painel().querySelectorAll('ul[aria-label="Prêmio da equipe por nível"] li')].map((li) => li.textContent);
    // 1% e 1,5% da Meta de R$ 3.000.
    expect(cartoes[0]).toMatch(/Meta · R\$\s?3\.000,00R\$\s?30,00✓ Batida, vale/);
    expect(cartoes[1]).toMatch(/Supermeta · R\$\s?3\.600,00R\$\s?45,00Faltam R\$\s?12,00/);
    const divisao = [...painel().querySelectorAll('ul[aria-label="Divisão do prêmio da equipe"] li')].map((li) => li.textContent);
    expect(divisao[0]).toMatch(/Bruno LimaR\$\s?24,99 · 83%/);
    expect(divisao[1]).toMatch(/Ana SouzaR\$\s?5,01 · 17%/);
  });

  it('a ordem do painel: o ranking vem antes dos níveis, da curva e do prêmio, e o Editar meta abre o editor', async () => {
    m.niveis = [...SO_A_META, { id: 'super', nome: 'Supermeta' }];
    m.comissoes = {
      config: { quando: 'venda', canceladaDepois: 'descontar', niveisMeta: 'alto', migrado: true },
      regras: [regraLida('ps', { tipo: 'equipe', nome: 'Prêmio da Supermeta', metaTipo: 'faturamento', metaNivelId: 'super', fixoCentavos: 100000, rateio: 'proporcional' })],
      erro: false,
    };
    m.porMes['2026-11'] = [{ ...fat, alvo: 300000, niveis: { super: { alvo: 360000, divisao: [] } } }];
    await montar('?meta=mfat');
    expect([...painel().querySelectorAll('h4')].map((h) => h.textContent)).toEqual(['Por consultor', 'Níveis', 'Faturamento do mês, dia a dia', 'Prêmio da equipe']);
    // A trilha mede de zero, como o anel: R$ 3.588 de R$ 3.600 mais 6%, e não de uma janela que começa em 60% do primeiro nível.
    const preenchida = painel().querySelector('[role="img"]:not(svg) > div > div');
    expect(parseFloat(preenchida.style.width)).toBeCloseTo((358800 / (360000 * 1.06)) * 100, 1);
    await clicar([...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Editar meta'));
    expect(document.body.textContent).toContain('Passo 1 de 3');
  });

  it('sem regra de prêmio, o painel não mostra o bloco do prêmio', async () => {
    m.porMes['2026-11'] = [fat];
    await montar('?meta=mfat');
    expect(painel().textContent).not.toContain('Prêmio da equipe');
  });
});
