// As peças da aba Contratos renderizadas sozinhas, em node (renderToString),
// com os fatos vindos das funções puras de lib/contractsTab.js.
// Nenhuma delas tem link nem lê contexto, então não precisam de Router.
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { contractFactsOf } from '../contractsTab.js';
import { ContratosAnteriores } from '../../components/profile/contracts/ContratosAnteriores.jsx';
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

describe('ContratosAnteriores', () => {
  const todos = [trimestral, start24, emUso, proximo];
  const render = (props) => renderToString(createElement(ContratosAnteriores, { firstName: 'Ana', hasContract: true, ...props }));

  // Johnny (24/12/2026): "mostrando no máximo o nome do contrato e a data que
  // acabou", e a setinha abre o resto.
  it('fechada, a linha diz só o nome e quando acabou', () => {
    const html = render({ rows: [start24, trimestral].map((c) => contractFactsOf(c, todos, HOJE, 30)) });
    expect(html).toContain('>Contratos anteriores<');
    expect(html).toContain('>Start<');
    expect(html).toContain('>Terminou em 10/10/2025<');
    expect(html).toContain('>Trimestral<');
    expect(html).toContain('>Cancelado em 22/06/2024<');
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(2);
    ['R$', '>Fechado por<', '>Valor<', 'Financeiro'].forEach((t) => expect(html).not.toContain(t));
  });

  it('aberta, mostra valor, desconto, datas, como terminou, trancamento, origem, quem fechou e o código', () => {
    const html = render({ rows: [contractFactsOf(start24, todos, HOJE, 30)], defaultOpenId: 's1' });
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('R$ 1.188,00');
    expect(html).toContain('R$\u00a099,00 por mês');
    expect(html).toContain('>Sem desconto<');
    expect(html).toContain('>20/09/2024<');
    expect(html).toContain('>20/09/2025<');
    expect(html).toContain('>12 meses<');
    expect(html).toContain('>Renovou<');
    expect(html).toContain('20 dias depois, pelo trancamento');
    expect(html).toContain('>20 dias, 1 vez<');
    expect(html).toContain('05/01/2025 a 25/01/2025');
    expect(html).toContain('>Retorno, 89 dias depois<');
    expect(html).toContain('veio de Trimestral, até 22/06/2024');
    expect(html).toContain('>Ana<');
    expect(html).toContain('Contrato S1.');
  });

  it('o cancelado aberto diz o motivo, a observação e o desconto com a tabela', () => {
    const cancelado = { ...emUso, status: 'cancelado', cancelledAt: D(2026, 9, 25), cancelReason: 'Financeiro', cancelNote: 'Vai voltar em janeiro' };
    const html = render({ rows: [contractFactsOf(cancelado, [start24, cancelado], HOJE, 30)], hasContract: false, defaultOpenId: 'k1' });
    expect(html).toContain('>Cancelado em 25/09/2026<');
    expect(html).toContain('Financeiro. Vai voltar em janeiro');
    expect(html).toContain('R$ 120,00');
    expect(html).toContain('Fidelidade, tabela R$\u00a01.428,00');
    expect(html).toContain('>Nunca trancou<');
  });

  // Johnny (11/12/2026): no Stronilead o trancamento some, a não ser que algum
  // contrato da lista tenha sido trancado antes.
  it('no Stronilead (trancamento: false), sem o Trancamento, menos com trancamento antigo', () => {
    const semPausa = render({ rows: [contractFactsOf(trimestral, todos, HOJE, 30)], defaultOpenId: 't1', trancamento: false });
    expect(semPausa).not.toContain('>Trancamento<');
    const comPausa = render({ rows: [contractFactsOf(start24, todos, HOJE, 30)], defaultOpenId: 's1', trancamento: false });
    expect(comPausa).toContain('>Trancamento<');
  });

  // Decisão do Johnny (30/09/2026): o trancado que a renovação alcançou volta a
  // correr junto com ela. A pausa fecha em 12/10 (22 dias) e o contrato vale
  // até 02/11/2026: em uso até lá, terminado depois, com a nota e os períodos.
  it('trancado quando a renovação começou: em uso até o fim andado e terminado depois, com a nota e os períodos', () => {
    const trancado = { ...emUso, status: 'trancado', pausedAt: D(2026, 9, 20), pausedDaysTotal: 5, pauseHistory: [{ pausedAt: D(2026, 3, 1), resumedAt: D(2026, 3, 6) }] };
    const aberta = render({ rows: [contractFactsOf(trancado, [trancado, proximo], D(2026, 10, 15), 30)], defaultOpenId: 'k1' });
    expect(aberta).toContain('>Em uso até 02/11/2026<');
    expect(aberta).toContain('Estava trancado quando a renovação começou e voltou a correr junto com ela.');
    expect(aberta).toContain('01/03/2026 a 06/03/2026; 20/09/2026 a 12/10/2026');
    expect(aberta).toContain('>27 dias, 2 vezes<');
    const depois = render({ rows: [contractFactsOf(trancado, [trancado, proximo], D(2026, 12, 15), 30)] });
    expect(depois).toContain('>Terminou em 02/11/2026<');
  });

  it('a renovação desfeita diz "Nunca começou", sem média nem ordem de renovação', () => {
    const desfeita = { ...proximo, status: 'cancelado', cancelledAt: D(2026, 9, 30), cancelReason: 'Outro' };
    const html = render({ rows: [contractFactsOf(desfeita, [emUso, desfeita], HOJE, 30)], defaultOpenId: 'k2' });
    expect(html.match(/>Nunca começou</g)).toHaveLength(2);
    expect(html).toContain('>Renovação<');
    expect(html).not.toContain('1ª renovação');
    expect(html).not.toContain('por mês');
  });

  it('sem contrato anterior', () => {
    expect(render({ rows: [] })).toContain('Este é o primeiro contrato de Ana.');
    expect(render({ rows: [], hasContract: false })).toContain('Os contratos que acabarem aparecem aqui.');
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
    countdown: { label: 'Restam', days: 11, note: 'vence 11/10/2026' }, vigencia: { elapsedPct: 97 },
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
    expect(classeDe(`veio de ${ORIGEM}`)).toContain('[overflow-wrap:anywhere]');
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
    expect(html).toMatch(/<section data-slot="proximo-contrato" class="[^"]*@container/);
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
  it('mostra o selo, que abre a janela', () => {
    const html = renderToString(createElement(NextContractStrip, { ...props, isReadOnly: false }));
    expect(html).toContain('aria-label="Assinatura do contrato: Não assinado"');
  });
  it('só leitura: fica o selo, sem Ativar nem os três pontinhos', () => {
    const html = renderToString(createElement(NextContractStrip, { ...props, isReadOnly: true }));
    expect(html).toContain('aria-label="Assinatura do contrato: Não assinado"');
    expect(html).not.toContain('Ativar agora');
    expect(html).not.toContain('Mais ações');
  });
  it('sem contrato para assinar, nada de selo', () => {
    const html = renderToString(createElement(NextContractStrip, { ...props, assinatura: null, isReadOnly: false }));
    expect(html).not.toContain('Assinatura');
  });
});
