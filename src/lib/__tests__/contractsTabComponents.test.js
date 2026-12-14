// As peças da aba Contratos renderizadas sozinhas, em node (renderToString),
// com a geometria e os fatos vindos das funções puras de lib/contractsTab.js.
// Nenhuma delas tem link nem lê contexto, então não precisam de Router.
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { ContractTimeline, HATCH_VIOLET } from '../../components/profile/contracts/ContractTimeline.jsx';
import { contractFactsOf, contractTimelineOf } from '../contractsTab.js';
import { ContractHistoryTable } from '../../components/profile/contracts/ContractHistoryTable.jsx';
import { ContractHeroCard } from '../../components/profile/contracts/ContractHeroCard.jsx';
import { NextContractStrip } from '../../components/profile/contracts/NextContractStrip.jsx';

const D = (y, m, d) => new Date(y, m - 1, d);
const HOJE = new Date(2026, 8, 30, 10, 0);
const K = (id, extra) => ({
  id, leadId: 'l1', planName: `Plano ${id}`, value: 1200, listValue: 1200, durationMonths: 12, status: 'ativo', consultantName: 'Ana', ...extra
});
const trimestral = K('t1', {
  planName: 'Trimestral', value: 447, listValue: 447, durationMonths: 3, status: 'cancelado',
  startsAt: D(2024, 5, 6), endsAt: D(2024, 8, 6), cancelledAt: D(2024, 6, 22), cancelReason: 'Financeiro', createdAt: D(2024, 5, 6)
});
const start24 = K('s1', {
  planName: 'Start', value: 1188, listValue: 1188, startsAt: D(2024, 9, 20), endsAt: D(2025, 10, 10), createdAt: D(2024, 9, 20),
  pausedDaysTotal: 20, resumedAt: D(2025, 1, 25), pauseHistory: [{ pausedAt: D(2025, 1, 5), resumedAt: D(2025, 1, 25) }]
});
const emUso = K('k1', {
  planName: 'Start', value: 1308, listValue: 1428, discountReason: 'Fidelidade', renewedFromId: 's1',
  startsAt: D(2025, 10, 11), endsAt: D(2026, 10, 11), createdAt: D(2025, 10, 9)
});
const proximo = K('k2', {
  planName: 'Flow', value: 1788, listValue: 1788, renewedFromId: 'k1', seamless: true,
  startsAt: D(2026, 10, 12), endsAt: D(2027, 10, 12), createdAt: D(2026, 9, 28)
});

describe('ContractTimeline', () => {
  it('desenha os segmentos com title, a hachura do próximo, a pausa, os marcos e o hoje', () => {
    const timeline = contractTimelineOf({ contracts: [trimestral, start24, emUso, proximo], heroId: 'k1', nextId: 'k2', now: HOJE, checkpoints: [90, 60, 30] });
    const html = renderToString(createElement(ContractTimeline, { timeline }));
    expect(html).toContain('>Vigência<');
    expect(html).toContain('title="Trimestral · cancelado em 22/06/2024"');
    expect(html).toContain('title="Start · 20/09/2024 a 10/10/2025"');
    expect(html).toContain('title="Start · em uso até 11/10/2026"');
    expect(html).toContain('title="Flow · começa em 12/10/2026"');
    expect(html).toContain('title="Trancado de 05/01/2025 a 25/01/2025"');
    expect(html).toContain('title="Marco de 30 dias · 11/09/2026 · passou sem contato"');
    expect(html).toContain('>hoje<');
    expect(html).toContain('>2026<');
    expect(html).toContain(`background-image:${HATCH_VIOLET}`);
    // O em uso encosta nos dois vizinhos: sem canto arredondado nas pontas.
    expect(html).toMatch(/class="absolute top-0 h-2\.5 bg-emerald-500" style="left:[\d.]+%;width:[\d.]+%"/);
    // O cancelado, solto, tem os dois cantos.
    expect(html).toMatch(/class="absolute top-0 h-2\.5 bg-rose-400 rounded-l-full rounded-r-full"/);
  });

  it('sem linha do tempo, não desenha nada', () => {
    expect(renderToString(createElement(ContractTimeline, { timeline: null }))).toBe('');
  });
});

describe('ContractHistoryTable', () => {
  const todos = [trimestral, start24, emUso, proximo];

  it('uma linha por contrato, com origem, datas, motivo, trancamento, valores e situação', () => {
    const rows = [start24, trimestral].map((c) => contractFactsOf(c, todos, HOJE, 30));
    const html = renderToString(createElement(ContractHistoryTable, { rows, firstName: 'Ana', hasContract: true }));
    expect(html).toContain('>Histórico<');
    expect(html).toContain('>2 anteriores<');
    ['>Contrato<', '>Início<', '>Fim previsto<', '>Fim de fato<', '>Trancado<', '>Valor<', '>Média por mês<', '>Situação<'].forEach((th) => expect(html).toContain(th));
    expect(html).toContain('retorno, 89 dias depois');
    expect(html).toContain('>20/09/2024<');
    expect(html).toContain('>20/09/2025<');
    expect(html).toContain('>10/10/2025<');
    expect(html).toContain('20 dias depois, pelo trancamento');
    expect(html).toContain('>20 dias<');
    expect(html).toContain('>1 vez<');
    expect(html).toContain('R$ 1.188,00');
    expect(html).toContain('R$ 99,00');
    expect(html).toContain('>Renovado<');
    expect(html).toContain('primeira matrícula');
    expect(html).toContain('cancelado · Financeiro');
    expect(html).toContain('>Nunca<');
    expect(html).toContain('>Cancelado<');
    expect(html).toContain('overflow-x-auto overscroll-x-contain');
    // Fechada, a linha não mostra os detalhes.
    expect(html).not.toContain('>Fechado por<');
  });

  it('a linha aberta mostra desconto, quem fechou, código, cancelamento e trancamentos', () => {
    const cancelado = { ...emUso, status: 'cancelado', cancelledAt: D(2026, 9, 25), cancelReason: 'Financeiro', cancelNote: 'Vai voltar em janeiro' };
    const rows = [contractFactsOf(cancelado, [start24, cancelado], HOJE, 30)];
    const html = renderToString(createElement(ContractHistoryTable, { rows, firstName: 'Ana', hasContract: false, defaultOpenId: 'k1' }));
    expect(html).toContain('>Desconto<');
    expect(html).toContain('−R$ 120,00');
    expect(html).toContain('fidelidade');
    expect(html).toContain('tabela R$ 1.428,00');
    expect(html).toContain('>Fechado por<');
    expect(html).toContain('>Ana<');
    expect(html).toContain('em 09/10/2025');
    expect(html).toContain('>Código<');
    expect(html).toContain('#K1');
    expect(html).toContain('12 meses');
    expect(html).toContain('>Cancelamento<');
    expect(html).toContain('25/09/2026');
    expect(html).toContain('Vai voltar em janeiro');
    expect(html).toContain('>Trancamentos<');
    expect(html).toContain('Nunca trancado');
    expect(html).toContain('aria-expanded="true"');
  });

  // Johnny (11/12/2026): no Stronilead a coluna Trancado e o detalhe somem,
  // a não ser que algum contrato da lista tenha sido trancado antes.
  it('no Stronilead (trancamento: false), sem a coluna Trancado nem o detalhe, menos com trancamento antigo', () => {
    const cancelado = { ...emUso, status: 'cancelado', cancelledAt: D(2026, 9, 25), cancelReason: 'Financeiro' };
    const semPausa = renderToString(createElement(ContractHistoryTable, { rows: [contractFactsOf(cancelado, [start24, cancelado], HOJE, 30)], firstName: 'Ana', hasContract: false, defaultOpenId: 'k1', trancamento: false }));
    expect(semPausa).not.toContain('>Trancado<');
    expect(semPausa).not.toContain('>Trancamentos<');
    expect(semPausa).toContain('colSpan="7"'.toLowerCase().replace('colspan', 'colSpan'));
    const comPausa = renderToString(createElement(ContractHistoryTable, { rows: [start24, trimestral].map((c) => contractFactsOf(c, todos, HOJE, 30)), firstName: 'Ana', hasContract: true, trancamento: false }));
    expect(comPausa).toContain('>Trancado<');
  });

  // Decisão do Johnny (30/09/2026): o trancado que a renovação alcançou volta a
  // correr junto com ela. A pausa fecha em 12/10 (22 dias) e o contrato vale
  // até 02/11/2026: em uso até lá, renovado depois, com a nota e os períodos.
  it('trancado quando a renovação começou: em uso até o fim andado e renovado depois, com a nota e os períodos', () => {
    const trancado = { ...emUso, status: 'trancado', pausedAt: D(2026, 9, 20), pausedDaysTotal: 5, pauseHistory: [{ pausedAt: D(2026, 3, 1), resumedAt: D(2026, 3, 6) }] };
    const aberta = renderToString(createElement(ContractHistoryTable, { rows: [contractFactsOf(trancado, [trancado, proximo], D(2026, 10, 15), 30)], firstName: 'Ana', hasContract: true, defaultOpenId: 'k1' }));
    expect(aberta).toContain('>Em uso<');
    expect(aberta).toContain('Estava trancado quando a renovação começou e voltou a correr junto com ela.');
    expect(aberta).toContain('01/03/2026 a 06/03/2026');
    expect(aberta).toContain('20/09/2026 a 12/10/2026');
    expect(aberta).toContain('>27 dias<');
    expect(aberta).toContain('>2 vezes<');
    expect(aberta).toContain('>02/11/2026<');
    const depois = renderToString(createElement(ContractHistoryTable, { rows: [contractFactsOf(trancado, [trancado, proximo], D(2026, 12, 15), 30)], firstName: 'Ana', hasContract: true }));
    expect(depois).toContain('>Renovado<');
  });

  it('a renovação desfeita: Cancelado, "nunca começou" no fim de fato, sem média nem ordem de renovação', () => {
    const desfeita = { ...proximo, status: 'cancelado', cancelledAt: D(2026, 9, 30), cancelReason: 'Outro' };
    const html = renderToString(createElement(ContractHistoryTable, { rows: [contractFactsOf(desfeita, [emUso, desfeita], HOJE, 30)], firstName: 'Ana', hasContract: true }));
    expect(html).toContain('>Cancelado<');
    expect(html).toContain('nunca começou');
    expect(html).toContain('>renovação<');
    expect(html).not.toContain('1ª renovação');
  });

  it('sem contrato anterior', () => {
    const comContrato = renderToString(createElement(ContractHistoryTable, { rows: [], firstName: 'Ana', hasContract: true }));
    expect(comContrato).toContain('Nenhum contrato anterior');
    expect(comContrato).toContain('Este é o primeiro contrato de Ana.');
    const semContrato = renderToString(createElement(ContractHistoryTable, { rows: [], firstName: 'Ana', hasContract: false }));
    expect(semContrato).toContain('O histórico de planos aparecerá aqui.');
  });
});

// Nome de plano sem espaço ("Musculação+Funcional") não tem onde quebrar e
// passava por cima do "Fechado por". O nome quebra em qualquer ponto
// (overflow-wrap: anywhere), no título do card e na origem.
describe('ContractHeroCard', () => {
  const LONGO = 'Pilates+Funcional+Musculação';
  const ORIGEM = 'Musculação+Funcional';
  const anterior = { ...start24, planName: ORIGEM };
  const atual = { ...emUso, planName: LONGO };
  const todos = [anterior, atual];
  const html = renderToString(createElement(ContractHeroCard, {
    lead: { consultantName: 'Ana' }, hero: atual, status: 'ativo', hasNext: false,
    countdown: { label: 'Restam', days: 11, note: 'vence 11/10/2026' },
    facts: contractFactsOf(atual, todos, HOJE, 30), missed: null,
    actions: { primary: 'renovar', actions: ['corrigir', 'trancar', 'cancelar'] },
    isReadOnly: false, loading: false, onRenew: () => {}, onEditContract: () => {}, onContractAction: () => {}, onActivate: () => {}
  }));
  const classeDe = (texto) => {
    const m = html.match(new RegExp(`class="([^"]*)"[^>]*>${texto.replace(/[+]/g, '\\+')}<`));
    return m ? m[1] : null;
  };

  it('o nome do plano no título quebra em qualquer ponto', () => {
    expect(classeDe(LONGO)).toContain('[overflow-wrap:anywhere]');
  });

  it('o nome do plano de origem quebra em qualquer ponto', () => {
    expect(classeDe(ORIGEM)).toContain('[overflow-wrap:anywhere]');
  });
});

// A faixa do próximo quebra pela largura dela (@container), como o card: no
// card estreito a frase ficava espremida ao lado dos três botões, e as ações
// descem para uma linha embaixo da frase.
describe('NextContractStrip', () => {
  const LONGO = 'Pilates+Funcional+Musculação';
  const html = renderToString(createElement(NextContractStrip, {
    next: proximo, facts: { ...contractFactsOf(proximo, [emUso, proximo], HOJE, 30), planName: LONGO },
    joinText: 'sem intervalo', now: HOJE, canUndo: true, isReadOnly: false, loading: false,
    onActivate: () => {}, onEditContract: () => {}, onContractAction: () => {}
  }));

  it('a faixa é o contêiner, e frase e ações ficam em coluna até a faixa ter 672 px', () => {
    expect(html).toMatch(/<section class="[^"]*@container[^"]*border-l-violet-500/);
    const corpo = html.match(/<section[^>]*><div class="([^"]*)"/);
    expect(corpo).not.toBeNull();
    expect(corpo[1].split(' ')).toEqual(expect.arrayContaining(['flex', 'flex-col', '@2xl:flex-row', '@2xl:items-center']));
  });

  it('o nome do plano quebra em qualquer ponto', () => {
    expect(html).toMatch(new RegExp(`class="[^"]*\\[overflow-wrap:anywhere\\][^"]*">${LONGO.replace(/[+]/g, '\\+')}<`));
  });
});

// Bug de 14/12/2026: a renovação lançada com contrato para assinar não mostrava
// o selo nem a ação Assinatura até começar (só o card do contrato em uso tinha).
describe('NextContractStrip com contrato para assinar', () => {
  const props = {
    next: proximo, facts: contractFactsOf(proximo, [emUso, proximo], HOJE, 30),
    joinText: 'sem intervalo', now: HOJE, canUndo: true, loading: false,
    onActivate: () => {}, onEditContract: () => {}, onContractAction: () => {},
    assinatura: { selo: { texto: 'Não assinado', tom: 'pendente' }, onAbrir: () => {} },
  };
  it('mostra o selo e a ação Assinatura', () => {
    const html = renderToString(createElement(NextContractStrip, { ...props, isReadOnly: false }));
    expect(html).toContain('aria-label="Assinatura do contrato: Não assinado"');
    expect(html).toMatch(/>Assinatura<\/button>/);
  });
  it('só leitura: fica o selo e a Assinatura, sem Ativar, Corrigir nem Cancelar', () => {
    const html = renderToString(createElement(NextContractStrip, { ...props, isReadOnly: true }));
    expect(html).toMatch(/>Assinatura<\/button>/);
    expect(html).not.toContain('Ativar agora');
    expect(html).not.toContain('Corrigir');
  });
  it('sem contrato para assinar, nada de selo', () => {
    const html = renderToString(createElement(NextContractStrip, { ...props, assinatura: null, isReadOnly: false }));
    expect(html).not.toContain('Assinatura');
  });
});
