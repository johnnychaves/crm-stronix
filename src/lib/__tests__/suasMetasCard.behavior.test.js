// @vitest-environment jsdom
// O cartão "Suas metas do mês" da Meta diária (spec 2026-11-29-comissao-no-
// contrato-e-metas, "O acompanhamento"), em jsdom: só a parte da pessoa, nada
// quando ela não está em nenhuma divisão, e a montagem na DailyGoalView só com
// o Stronix 2.0 e só na Meta da própria pessoa. Com níveis (spec
// 2026-11-29-niveis-de-meta), o texto do nível da parte dela.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const m = vi.hoisted(() => ({ metas: [], titulos: [], niveis: null }));
vi.mock('../../hooks/useMetasDoMes.js', () => ({ useMetasDoMes: ({ mes, active }) => ({ mes, metas: active ? m.metas : null, erro: false }) }));
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: ({ active }) => (active ? m.titulos : null) }));
vi.mock('../../hooks/useNiveisDaAcademia.js', () => ({ useNiveisDaAcademia: () => ({ niveis: m.niveis || [{ id: 'meta', nome: 'Meta' }], carregado: true, erro: false }) }));
const { SuasMetasCard } = await import('../../components/dailygoal/SuasMetasCard.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const AGORA = new Date(2026, 10, 20, 10);
const D = (y, mes, d) => new Date(y, mes - 1, d, 10);
const planos = [{ id: 'p1', name: 'Clube+ Start' }];
const contratos = [
  { id: 'k1', leadId: 'l1', consultantId: 'a', planId: 'p1', value: 1200, status: 'ativo', createdAt: D(2026, 11, 2), startsAt: D(2026, 11, 2), endsAt: D(2027, 11, 2) },
  { id: 'k2', leadId: 'l2', consultantId: 'b', planId: 'p1', value: 3000, status: 'ativo', createdAt: D(2026, 11, 5), startsAt: D(2026, 11, 5), endsAt: D(2027, 11, 5) },
];

let root = null;
async function montar(appUser) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(GeneralConfigContext.Provider, { value: { contratos, planos } },
      h(SuasMetasCard, { db: {}, appUser, now: AGORA })));
  });
  return container;
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  m.metas = [];
  m.titulos = [];
  m.niveis = null;
});

describe('Suas metas do mês', () => {
  it('mostra só a parte da pessoa em cada meta em que ela está na divisão', async () => {
    m.metas = [
      { id: 'f', tipo: 'faturamento', alvo: 6000000, divisao: [{ userId: 'a', alvo: 3000000 }, { userId: 'b', alvo: 3000000 }] },
      { id: 'v', tipo: 'vendas_contrato', planoId: 'p1', alvo: 2, divisao: [{ userId: 'a', alvo: 1 }] },
      { id: 'r', tipo: 'receita', alvo: 100000, divisao: [{ userId: 'b', alvo: 100000 }] },
    ];
    const c = await montar({ id: 'a', name: 'Ana' });
    expect(c.textContent).toContain('Suas metas do mês');
    expect(c.textContent).toContain('Novembro de 2026');
    expect(c.textContent).toContain('Faturamento');
    expect(c.textContent).toMatch(/R\$\s?1\.200,00 de R\$\s?30\.000,00/);
    expect(c.textContent).toContain('4%');
    expect(c.textContent).toContain('Vendas Clube+ Start');
    expect(c.textContent).toContain('Sua parte foi batida: 1 venda de 1 venda');
    // A receita é só do Bruno.
    expect(c.textContent).not.toContain('Receita');
  });

  it('com níveis: o nível batido da parte e quanto falta para o próximo', async () => {
    m.niveis = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }];
    // Ana vendeu R$ 1.200: bateu a Meta dela (R$ 1.000) e faltam R$ 300 para a Supermeta (R$ 1.500).
    m.metas = [{ id: 'f', tipo: 'faturamento', alvo: 200000, divisao: [{ userId: 'a', alvo: 100000 }], niveis: { super: { alvo: 300000, divisao: [{ userId: 'a', alvo: 150000 }] } } }];
    const c = await montar({ id: 'a', name: 'Ana' });
    expect(c.textContent).toMatch(/Meta batida · faltam R\$\s?300,00 para a Supermeta/);
    expect(c.textContent).toContain('80%');
  });

  it('com parte só num nível acima da Meta, a pessoa também vê a meta', async () => {
    m.niveis = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }];
    m.metas = [{ id: 'f', tipo: 'faturamento', alvo: 200000, divisao: [{ userId: 'b', alvo: 200000 }], niveis: { super: { alvo: 300000, divisao: [{ userId: 'a', alvo: 150000 }] } } }];
    const c = await montar({ id: 'a', name: 'Ana' });
    expect(c.textContent).toMatch(/Faltam R\$\s?300,00 para a Supermeta/);
  });

  it('não aparece para quem não está em nenhuma divisão', async () => {
    m.metas = [{ id: 'f', tipo: 'faturamento', alvo: 6000000, divisao: [{ userId: 'b', alvo: 6000000 }] }];
    const c = await montar({ id: 'a', name: 'Ana' });
    expect(c.textContent).toBe('');
  });

  it('a Meta diária só o monta com o Stronix 2.0 e na Meta da própria pessoa', () => {
    const fonte = readFileSync('src/views/DailyGoalView.jsx', 'utf8');
    expect(fonte).toMatch(/\{freepassOn && !soOlhar && <SuasMetasCard /);
    expect(readFileSync('src/hooks/useMetaDiaria.js', 'utf8')).toMatch(/const freepassOn = hasModule\(appUser\?\.tenantModules, MODULES\.FALTOSOS\)/);
  });
});
