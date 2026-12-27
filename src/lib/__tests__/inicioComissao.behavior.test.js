// @vitest-environment jsdom
// A prévia da comissão no Início (jsdom, spec 2026-11-29-comissoes, seção 3): o
// consultor vê "Sua comissão de <mês>", o total, as partes por venda e por
// meta e "De onde vem". O gestor e o professor não veem, e a academia sem regra
// não mostra o bloco. As leituras são dublês; a conta tem teste próprio
// (comissoesCalcular.test.js).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { regraLida } from '../comissoes/regras.js';

const m = vi.hoisted(() => ({ metas: [], titulos: [], anteriores: [], extras: [], comissoes: { config: null, regras: null, erro: false } }));
vi.mock('../../hooks/useMetasDoMes.js', () => ({ useMetasDoMes: ({ mes, active }) => ({ mes, metas: active ? m.metas : null, erro: false }) }));
vi.mock('../../hooks/useNiveisDaAcademia.js', () => ({ useNiveisDaAcademia: () => ({ niveis: [{ id: 'meta', nome: 'Meta' }], carregado: true, erro: false }) }));
vi.mock('../../hooks/useTitulosDoFit.js', () => ({ useTitulosDoFit: ({ active }) => (active ? [] : null) }));
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: ({ active }) => (active ? m.titulos : null) }));
vi.mock('../../hooks/useTitulosEstornadosDoMes.js', () => ({ useTitulosEstornadosDoMes: () => [] }));
vi.mock('../../hooks/useClientesDoProfessor.js', () => ({ useClientesDoProfessor: () => ({ leads: null, erro: false }) }));
vi.mock('../../hooks/useFaltososDoProfessor.js', () => ({ useFaltososDoProfessor: () => ({ estados: [], leadsById: new Map() }) }));
vi.mock('../../hooks/useAulasDeHojeDoProfessor.js', () => ({ useAulasDeHojeDoProfessor: () => ({ aulas: [], carregando: false, erro: false }) }));
vi.mock('../../hooks/usePessoasFechadas.js', () => ({ usePessoasFechadas: ({ meses, userId }) => (meses.length ? m.anteriores.filter((p) => p.userId === userId) : []) }));
vi.mock('../../hooks/useComissoes.js', () => ({ useComissoes: ({ active }) => (active ? m.comissoes : { config: null, regras: null, erro: false }) }));
const { InicioView } = await import('../../views/inicio/InicioView.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const AGORA = new Date(2026, 10, 20, 15, 0);
const D = (d) => new Date(2026, 10, d, 10);
const T = 'stronix-crm-app';
const MOD = ['faltosos'];
const contratos = [
  { id: 'k1', leadId: 'l1', leadName: 'Lucas Pereira', consultantId: 'ana', planId: 'p1', planName: 'Clube+ Start', value: 1200, status: 'ativo', durationMonths: 12, createdAt: D(2), startsAt: D(2), endsAt: new Date(2027, 10, 2) },
  { id: 'k2', leadId: 'l2', leadName: 'Bruna Alves', consultantId: 'ana', planId: 'p1', planName: 'Clube+ Start', value: 600, status: 'ativo', durationMonths: 12, createdAt: D(9), startsAt: D(9), endsAt: new Date(2027, 10, 9) },
  { id: 'k3', leadId: 'l3', leadName: 'Paulo Reis', consultantId: 'bruno', planId: 'p1', value: 3000, status: 'ativo', durationMonths: 12, createdAt: D(5), startsAt: D(5), endsAt: new Date(2027, 10, 5) },
];
const config = { get contratos() { return [...contratos, ...m.extras]; }, planos: [], modalities: [], professores: [] };
const REGRAS = [
  regraLida('nova', { tipo: 'venda', nome: 'Matrícula nova', percentual: 5, tiposVenda: ['nova'] }),
  regraLida('start', { tipo: 'venda', nome: 'Venda de Clube+ Start', fixoCentavos: 3000, contratos: ['p1'] }),
  regraLida('meta', { tipo: 'meta', nome: 'Bateu o faturamento', metaTipo: 'faturamento', fixoCentavos: 35000 }),
];
const ana = { id: 'ana', name: 'Ana Souza', role: 'consultant', tenantModules: MOD };

let root = null;
async function montar(appUser) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [`/${T}/inicio`] },
      h(GeneralConfigContext.Provider, { value: config },
        h(InicioView, { db: {}, tenantId: T, agora: AGORA, appUser, tarefas: { total: 0, pendentes: 0 }, avisos: { leads: [], handoffLeads: [], cancelamentos: [], seenIds: [], lastSeenReferralsAt: 0 } }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  m.metas = [];
  m.titulos = [];
  m.anteriores = [];
  m.extras = [];
  m.comissoes = { config: null, regras: null, erro: false };
});

const texto = () => document.body.textContent;
const previa = () => document.querySelector('[aria-labelledby="inicio-comissao"]');

describe('a prévia da comissão no Início', () => {
  it('o consultor vê o total, as partes e de onde vem', async () => {
    m.comissoes = { config: { quando: 'venda', canceladaDepois: 'descontar', migrado: true }, regras: REGRAS, erro: false };
    m.metas = [{ id: 'mf', tipo: 'faturamento', alvo: 300000, divisao: [{ userId: 'ana', alvo: 100000 }] }];
    await montar(ana);
    expect(previa().textContent).toContain('Sua comissão de novembro · prévia');
    // Lucas: 5% de R$ 1.200 + R$ 30 = R$ 90. Bruna: 5% de R$ 600 + R$ 30 = R$ 60.
    // A meta: R$ 1.800 contra a parte de R$ 1.000, batida, R$ 350.
    expect(previa().querySelector('.sr-only').textContent).toBe('R$ 500,00');
    expect(previa().textContent).toContain('Por venda2 vendasR$ 150,00');
    expect(previa().textContent).toContain('Por meta batida1 meta batidaR$ 350,00');
    const linhas = [...document.querySelectorAll('[aria-labelledby="inicio-comissao-de-onde"] tbody tr')].map((tr) => tr.textContent);
    expect(linhas).toEqual([
      'Bateu o faturamentoVocê bateu a sua parte: Faturamento · MetaBateu o faturamentoR$ 350,00',
      'Bruna AlvesMatrícula nova · Clube+ StartMatrícula nova + Venda de Clube+ StartR$ 60,00',
      'Lucas PereiraMatrícula nova · Clube+ StartMatrícula nova + Venda de Clube+ StartR$ 90,00',
    ]);
    expect(texto()).not.toContain('Paulo Reis');
  });

  it('o prêmio da equipe entra no painel e no "De onde vem", com quanto do que a equipe fez veio da pessoa', async () => {
    const premio = regraLida('pe', { tipo: 'equipe', nome: 'Prêmio do faturamento', metaTipo: 'faturamento', fixoCentavos: 100000, rateio: 'proporcional' });
    m.comissoes = { config: { quando: 'venda', canceladaDepois: 'descontar', migrado: true }, regras: [premio], erro: false };
    // A academia fez R$ 4.800 contra a meta de R$ 3.000, sem divisão: Ana fez R$ 1.800 e Bruno, R$ 3.000.
    m.metas = [{ id: 'mf', tipo: 'faturamento', alvo: 300000, divisao: [] }];
    await montar(ana);
    // R$ 1.000 × 1.800 / 4.800 = R$ 375.
    expect(previa().querySelector('.sr-only').textContent).toBe('R$ 375,00');
    expect(previa().textContent).toContain('Prêmio da equipeSua parte de R$ 1.000,00R$ 375,00');
    const linhas = [...document.querySelectorAll('[aria-labelledby="inicio-comissao-de-onde"] tbody tr')].map((tr) => tr.textContent);
    expect(linhas).toEqual(['Prêmio da equipeMeta de faturamento batida pela academia38% do que a equipe vendeuR$ 375,00']);
  });

  it('a meta individual mostra a base do percentual no "De onde vem"', async () => {
    const individual = regraLida('mi', { tipo: 'meta', nome: 'Meta individual', metaTipo: 'faturamento', percentual: 1, percentualBase: 'excedente', pessoas: ['ana'] });
    m.comissoes = { config: { quando: 'venda', canceladaDepois: 'descontar', migrado: true }, regras: [individual], erro: false };
    m.metas = [{ id: 'mf', tipo: 'faturamento', alvo: 300000, divisao: [{ userId: 'ana', alvo: 100000 }] }];
    await montar(ana);
    // Ana fez R$ 1.800 com parte de R$ 1.000: 1% de R$ 800.
    expect(previa().querySelector('.sr-only').textContent).toBe('R$ 8,00');
    const linhas = [...document.querySelectorAll('[aria-labelledby="inicio-comissao-de-onde"] tbody tr')].map((tr) => tr.textContent);
    expect(linhas).toEqual(['Meta individualVocê bateu a sua parte: Faturamento · MetaMeta individual · 1% do que passou da metaR$ 8,00']);
  });

  it('sem venda com comissão, a prévia mostra zero e diz isso', async () => {
    m.comissoes = { config: { quando: 'venda', canceladaDepois: 'descontar', migrado: true }, regras: [REGRAS[0]], erro: false };
    await montar({ ...ana, id: 'carla' });
    expect(previa().querySelector('.sr-only').textContent).toBe('R$ 0,00');
    expect(texto()).toContain('Nenhuma venda sua com comissão em novembro ainda.');
  });

  it('a academia sem regra, o gestor e o professor não veem a prévia', async () => {
    m.comissoes = { config: { quando: 'venda', canceladaDepois: 'descontar', migrado: true }, regras: [], erro: false };
    await montar(ana);
    expect(previa()).toBeNull();
    await act(async () => { root.unmount(); });
    m.comissoes = { config: { quando: 'venda', canceladaDepois: 'descontar', migrado: true }, regras: REGRAS, erro: false };
    await montar({ id: 'g1', name: 'Johnny', role: 'admin', tenantModules: MOD });
    expect(previa()).toBeNull();
    await act(async () => { root.unmount(); });
    await montar({ id: 'u6', name: 'Heloísa', role: 'professor', professorId: 'prof1', tenantModules: MOD });
    expect(previa()).toBeNull();
  });

  it('mostra os descontos da venda cancelada depois do fechamento do mês dela', async () => {
    m.comissoes = { config: { quando: 'venda', canceladaDepois: 'descontar', migrado: true }, regras: [REGRAS[0]], erro: false };
    m.extras = [{ id: 'kc', leadId: 'lc', leadName: 'Rafael Lima', consultantId: 'ana', planId: 'p1', value: 1200, status: 'cancelado', cancelledAt: D(10), createdAt: new Date(2026, 9, 15, 10), startsAt: new Date(2026, 9, 15, 10), endsAt: new Date(2027, 9, 15) }];
    m.anteriores = [{ mes: '2026-10', userId: 'ana', status: 'fechado', vendas: [{ chave: 'contrato:kc', valor: 6000 }] }];
    await montar(ana);
    // Por venda: 5% de R$ 1.200 e de R$ 600 (R$ 90). Descontos: os R$ 60 congelados de outubro.
    expect(previa().querySelector('.sr-only').textContent).toBe('R$ 30,00');
    expect(previa().textContent).toContain('Descontos1 cancelamento−R$ 60,00');
    const linhas = [...document.querySelectorAll('[aria-labelledby="inicio-comissao-de-onde"] tbody tr')].map((tr) => tr.textContent);
    expect(linhas.at(-1)).toBe('Rafael LimaCancelada, vendida em outubro de 2026Desconto−R$ 60,00');
  });

  it('no mês da troca de "Quando a venda conta", soma a venda de antes e a parcela da venda de depois', async () => {
    m.comissoes = { config: { quando: 'recebimento', quandoAntes: [{ quando: 'venda', ate: '2026-11-05' }], canceladaDepois: 'descontar', migrado: true }, regras: [REGRAS[0]], erro: false };
    m.titulos = [
      { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: 'Parcela 1', valorCentavos: 10000, status: 'pago', recebimento: { valorCentavos: 10000, data: '2026-11-02' } },
      { id: 't2', leadId: 'l2', contratoId: 'k2', rotulo: 'Parcela 1', valorCentavos: 10000, status: 'pago', recebimento: { valorCentavos: 10000, data: '2026-11-09' } },
    ];
    await montar(ana);
    // Lucas (dia 2): 5% de R$ 1.200, sem a parcela. Bruna (dia 9): 5% da parcela de R$ 100.
    expect(previa().querySelector('.sr-only').textContent).toBe('R$ 65,00');
    expect(previa().textContent).toContain('Atualiza a cada venda e a cada parcela recebida.');
  });
});
