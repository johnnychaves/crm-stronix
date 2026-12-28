// @vitest-environment jsdom
// A aba Vendas da tela Financeiro (spec 2026-12-02-financeiro-vendas): os
// três números, a barra por tipo, a lista por dia, a cancelada riscada, o
// período sem venda, o carregando e a falha das parcelas.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { normalizeContracts } from '../operacional/base.js';
import { brl } from '../financeiro/telaFinanceiro.js';
import { vendasDoPeriodo } from '../financeiro/vendas.js';
import { VendasAba } from '../../views/financeiro/VendasAba.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'financeiro' };
const em = (dia, h = 13) => new Date(`${dia}T${String(h).padStart(2, '0')}:00:00Z`);
const CONTRATOS = normalizeContracts([
  { id: 'k1', leadId: 'l1', leadName: 'Mariana Souza', personKey: 'p1', planName: 'Clube+ Start', value: 1307.98, createdAt: em('2026-12-02'), startsAt: em('2026-12-02'), consultantId: 'u1', consultantName: 'Ana Júlia' },
  { id: 'k3', leadId: 'l3', leadName: 'Lucas Melo', personKey: 'p3', planName: 'Clube+ Start', value: 1307.98, createdAt: em('2026-12-01'), startsAt: em('2026-12-01'), cancelledAt: em('2026-12-02'), status: 'cancelado', consultantId: 'u1', consultantName: 'Ana Júlia' },
]);
const TITULOS = [{ id: 'av1', leadId: 'l6', contratoId: null, origem: 'cobranca', descricao: 'Reavaliação física', status: 'pago', valorCentavos: 6900, criadoEm: em('2026-12-02', 15), criadoPorId: 'u2', criadoPorNome: 'Hosiel' }];
const JANELA = { tipo: 'semana', de: '2026-11-30', ate: '2026-12-03', rotulo: 'Esta semana' };
const leadsById = new Map([['l6', { id: 'l6', name: 'Carla Dias' }]]);

let root = null;
async function montar(props) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, null, h(LeadProfileContext.Provider, { value: PERFIL },
      h(VendasAba, { vendas: vendasDoPeriodo({ contratos: CONTRATOS, titulos: TITULOS, janela: JANELA }), erro: false, janela: JANELA, onPeriodo: vi.fn(), onIntervalo: vi.fn(), leadsById, ...props }))));
  });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; });

describe('aba Vendas', () => {
  it('mostra os números, a barra por tipo e a lista por dia', async () => {
    await montar();
    const t = document.body.textContent;
    expect(t).toContain('Vendido no período');
    // 1.307,98 + 1.307,98 (a cancelada conta) + 69,00.
    expect(t).toContain(brl(268496));
    expect(t).toContain(`${brl(130798)} cancelados depois`);
    expect(t).toContain('Matrícula nova');
    expect(t).toContain('Avulsa');
    expect(t).toContain('Quarta, 02/12');
    expect(t).toContain('Terça, 01/12');
    expect(t).toContain('Reavaliação física');
    expect(t).toContain('Carla Dias');
    const link = [...document.body.querySelectorAll('a')].find((a) => a.textContent === 'Mariana Souza');
    expect(link?.getAttribute('href')).toBe('/acad/ficha/l1');
  });

  it('a cancelada depois fica riscada e diz isso no lugar do pagamento', async () => {
    await montar();
    const linha = [...document.body.querySelectorAll('tr')].find((tr) => tr.textContent.includes('Lucas Melo'));
    expect(linha.textContent).toContain('Cancelada depois');
    expect(linha.querySelector('.line-through')).not.toBeNull();
  });

  it('as colunas têm a mesma largura em todos os dias', async () => {
    await montar();
    const tabelas = [...document.body.querySelectorAll('table')];
    expect(tabelas.length).toBe(2);
    tabelas.forEach((t) => {
      expect(t.className).toContain('table-fixed');
      expect([...t.querySelectorAll('col')].map((c) => c.style.width || c.className)).toEqual(['', '150px', '170px', '140px', 'w-[116px]']);
    });
  });

  it('período sem venda', async () => {
    await montar({ vendas: vendasDoPeriodo({ contratos: [], titulos: [], janela: JANELA }) });
    expect(document.body.textContent).toContain('Nada vendido neste período.');
  });

  it('carregando', async () => {
    await montar({ vendas: null });
    expect(document.body.textContent).toContain('Carregando as vendas…');
  });

  it('a falha das parcelas é dita', async () => {
    await montar({ erro: true });
    expect(document.body.querySelector('[role="alert"]')?.textContent).toContain('Não deu para ler as avulsas e os pagamentos. Recarregue a página.');
  });
});
