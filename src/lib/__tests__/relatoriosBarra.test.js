// Barra dos Relatórios e lista ao lado, sem jsdom (renderToString). O conteúdo
// de Popover e de Select fechados não é renderizado, então o menu de
// consultores é testado pelo ConsultoresMenu direto.
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { RelatoriosToolbar, ConsultoresMenu } from '../../views/relatorios/RelatoriosToolbar.jsx';
import { RelatoriosRail } from '../../views/relatorios/RelatoriosRail.jsx';
import { periodFromParams } from '../period.js';

const noop = () => {};
const NOW = new Date(2026, 8, 25, 14, 30);
const people = [{ id: 'u1', name: 'Ana Ribeiro' }, { id: 'u2', name: 'Bruno Lima' }];
const base = {
  todayKey: '2026-09-25', onPeriod: noop, onRange: noop,
  monthKey: '2026-09', monthOptions: [{ key: '2026-09', label: 'Setembro de 2026 · em andamento' }], onMonth: noop,
  canPrev: true, canNext: false, onPrev: noop, onNext: noop,
  resp: [], people, onResp: noop, origem: null, origens: ['Instagram'], onOrigem: noop,
  funnel: 'all', funnels: [{ id: 'f1', name: 'Vendas' }], onFunnel: noop,
};

describe('barra dos Relatórios', () => {
  it('no modo mês: o período numa caixa só, com as setas do mês, e as pílulas de consultor, origem e funil', () => {
    const out = renderToString(createElement(RelatoriosToolbar, { ...base, period: periodFromParams({ monthKey: '2026-09' }, NOW) }));
    for (const l of ['Período', 'Mês anterior', 'Próximo mês', 'Consultor', 'Origem', 'Funil']) expect(out).toContain(`aria-label="${l}"`);
    // O botão do período diz o mês, e a lista dos meses mora no balão dele.
    expect(out).toContain('Setembro de 2026 · em andamento</span>');
    expect(out).not.toContain('aria-label="Mês de competência"');
    expect(out).toContain('Equipe toda');
    expect(out).toContain('>Todas</span>');
    expect(out).toContain('>Todos</span>');
  });

  it('fora do modo mês, sem as setas, e a pílula acesa diz o que está escolhido', () => {
    const out = renderToString(createElement(RelatoriosToolbar, {
      ...base, resp: ['u2'], origem: 'Instagram', period: periodFromParams({ periodo: 'hoje' }, NOW),
    }));
    expect(out).not.toContain('aria-label="Mês anterior"');
    expect(out).not.toContain('aria-label="Próximo mês"');
    expect(out).toContain('Hoje · 25 set');
    expect(out).toContain('Bruno Lima');
    expect(out).toContain('>Instagram</span>');
  });

  it('em Leads parados, o corte de dias em botões de escolha única no lugar do período', () => {
    const out = renderToString(createElement(RelatoriosToolbar, {
      ...base, period: periodFromParams({ monthKey: '2026-09' }, NOW), showPeriod: false, dias: 15, onDias: noop,
    }));
    expect(out).not.toContain('aria-label="Período"');
    expect(out).not.toContain('aria-label="Mês anterior"');
    expect(out).toContain('role="radiogroup"');
    for (const d of [3, 7, 15, 30]) expect(out).toContain(`aria-label="${d} dias"`);
    expect(out.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(out).toMatch(/aria-checked="true" aria-label="15 dias"/);
    // No celular, o texto ao lado do botão de filtros é o corte, e não o período.
    expect(out).toContain('Sem registro há mais de 15 dias');
    expect(out).not.toContain('Setembro de 2026 · em andamento</span>');
    for (const l of ['Consultor', 'Origem', 'Funil']) expect(out).toContain(`aria-label="${l}"`);
  });

  it('o menu de consultores marca a equipe toda ou cada pessoa', () => {
    const toda = renderToString(createElement(ConsultoresMenu, { resp: [], people, onResp: noop }));
    expect(toda.match(/aria-pressed="true"/g)).toHaveLength(1);
    const uma = renderToString(createElement(ConsultoresMenu, { resp: ['u1'], people, onResp: noop }));
    expect(uma).toContain('aria-checked="true"');
    expect(uma).not.toContain('aria-pressed="true"');
  });
});

describe('lista ao lado', () => {
  const hrefOf = (id) => `/acad/relatorios/${id}?mes=2026-09`;
  const render = (section, periodLabel) => renderToString(createElement(MemoryRouter, null,
    createElement(RelatoriosRail, { section, onSection: noop, hrefOf, periodLabel })));

  it('o grupo Leads entra aberto, diz o período, e os itens são links só com o nome', () => {
    const out = render('conversao', 'setembro de 2026');
    expect(out).toContain('>Leads</span>');
    expect(out).toContain('5 relatórios, setembro de 2026');
    expect(out).toContain('aria-expanded="true"');
    // Só o grupo do relatório aberto entra aberto: Clientes fica recolhido.
    expect(out.match(/\binert=""/g)).toHaveLength(1);
    // Leads parados não tem período: o resumo fica só na conta.
    expect(render('parados', null)).toContain('>5 relatórios</span>');
    const nav = /<nav\b[\s\S]*?<\/nav>/.exec(out)[0];
    expect(nav.match(/<a\b/g)).toHaveLength(8);
    expect(nav).toContain('href="/acad/relatorios/entrada?mes=2026-09"');
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
    expect(out.indexOf('aria-current="page"')).toBeGreaterThan(out.indexOf('Entrada de leads'));
    // Sem número nos itens (decisão do Johnny, 15/10/2026).
    expect(nav).not.toMatch(/class="num\s/);
    expect(nav.match(/aria-expanded="true"/g)).toHaveLength(1);
    expect(nav.match(/aria-expanded="false"/g)).toHaveLength(1);
    expect(nav).not.toContain('Em breve');
    expect(nav).not.toContain('sem base');
    expect(out).toContain('aria-label="Relatório"');
  });

  it('num relatório de Clientes, é o grupo Clientes que entra aberto', () => {
    const nav = /<nav\b[\s\S]*?<\/nav>/.exec(render('renovacoes', 'janeiro de 2027'))[0];
    expect(nav).toContain('3 relatórios, janeiro de 2027');
    expect(nav.match(/aria-expanded="true"/g)).toHaveLength(1);
    expect(nav.indexOf('aria-expanded="true"')).toBeGreaterThan(nav.indexOf('aria-expanded="false"'));
  });
});
