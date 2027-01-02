// A aba Contratos da ficha nas situações da tabela "Botões em cada situação"
// da spec, renderizada pelo LeadProfileView inteiro (renderToString). Hoje é
// 30/09/2026, o Start está em uso até 11/10 e o Flow começa em 12/10, como no
// mockup aprovado. O LeadProfileView lê window.location.origin no render
// (link de indicação), por isso o window falso, como em profileTimeline.test.js.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { hrefFor } from '../routes.js';

vi.mock('../firebase.js', () => ({
  appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', CONTRACTS_PATH: 'contratos',
  db: {}, auth: {}, storage: {},
}));
vi.mock('../../hooks/useLeadTimeline.js', () => ({ useLeadTimeline: () => [] }));
// O renderToString não abre menu: aqui os três pontinhos saem abertos, para o
// teste ver que ações existem em cada situação. O menu de verdade, com o clique
// e o foco, está no contratosAba.behavior.test.js.
vi.mock('../../components/ui/dropdown-menu.jsx', async () => {
  const { createElement: h, Fragment } = await import('react');
  const passa = ({ children }) => h(Fragment, null, children);
  return {
    DropdownMenu: passa, DropdownMenuContent: passa, DropdownMenuLabel: passa, DropdownMenuGroup: passa, DropdownMenuSeparator: () => null,
    DropdownMenuTrigger: ({ children }) => h(Fragment, null, children),
    DropdownMenuItem: ({ children }) => h('div', { role: 'menuitem' }, children),
  };
});
vi.stubGlobal('window', { location: { origin: 'https://stronilead.com.br' } });

const { LeadProfileView } = await import('../../views/LeadProfileView.jsx');

const D = (y, m, d) => new Date(y, m - 1, d);
const ADMIN = { id: 'u1', name: 'Bruno', role: 'admin', tenantId: 'acad', authUid: 'auth-1' };
// O trancamento é só do Stronix 2.0 (Johnny, 11/12/2026): os botões de trancar
// são conferidos com o módulo ligado, e o Stronilead à parte.
const GESTAO = { ...ADMIN, tenantModules: ['faltosos'] };
// Sem authUid não pode editar (canEditLead): a aba não mostra botão.
const SEM_VINCULO = { id: 'u2', name: 'Visita', role: 'consultor', tenantId: 'acad' };
const profile = { openProfile: () => {}, leadHref: (leadId) => hrefFor('acad', 'ficha', { leadId }), from: null };
const CONFIG = {
  modalities: [], trialClassOptions: [1, 2, 3], units: [], metaWeekdays: [1, 2, 3, 4, 5], slaOverdueDays: 3,
  dailyVolumeTarget: 0, planos: [], contractThresholdDays: 30, renewalCheckpoints: [90, 60, 30],
  renewalGraceDays: 15, professores: [], dores: []
};

// O Start, de 11/10/2025 a 11/10/2026, em uso hoje.
const start = {
  id: 'k1', leadId: 'l1', planId: 'p1', planName: 'Start', value: 1200, listValue: 1200, durationMonths: 12,
  status: 'ativo', startsAt: D(2025, 10, 11), endsAt: D(2026, 10, 11), createdAt: D(2025, 10, 11), consultantName: 'Ana'
};
// A renovação emendada, de 12/10/2026 a 12/10/2027.
const flow = {
  id: 'k2', leadId: 'l1', planId: 'p2', planName: 'Flow', value: 1788, listValue: 1788, durationMonths: 12,
  status: 'ativo', renewedFromId: 'k1', seamless: true,
  startsAt: D(2026, 10, 12), endsAt: D(2027, 10, 12), createdAt: D(2026, 9, 28), consultantName: 'Ana'
};
// A mesma renovação, depois de um intervalo de 8 dias.
const flowDepois = { ...flow, seamless: false, startsAt: D(2026, 10, 20), endsAt: D(2027, 10, 20) };
const trancado = { ...start, status: 'trancado', pausedAt: D(2026, 9, 20), pauseReason: 'Viagem' };
const cancelado = { ...start, status: 'cancelado', cancelledAt: D(2026, 9, 25), cancelReason: 'Financeiro' };
// O Mensal de 2024, trancado 20 dias e renovado pelo Start.
const anterior = {
  id: 'k0', leadId: 'l1', planId: 'p0', planName: 'Mensal', value: 1188, listValue: 1188, durationMonths: 12,
  status: 'ativo', startsAt: D(2024, 9, 20), endsAt: D(2025, 10, 10), createdAt: D(2024, 9, 20), consultantName: 'Ana',
  pausedDaysTotal: 20, resumedAt: D(2025, 1, 25), pauseHistory: [{ pausedAt: D(2025, 1, 5), resumedAt: D(2025, 1, 25) }]
};
const startRenovado = { ...start, renewedFromId: 'k0' };
// A renovação depois de o contrato em uso ser cancelado: o cancelamento tira a
// marca de emendada dela (buildContractCancel), senão ela contaria como ativa.
const flowSemEmenda = { ...flow, seamless: false };

// A ficha com o contrato `atual` no resumo do lead, aberta na aba Contratos.
// Devolve o painel em três pedaços: o card (`hero`), a faixa do próximo
// (`strip`, vazia quando não há) e os contratos anteriores.
const aba = (atual, contratos, appUser = GESTAO) => {
  const lead = {
    id: 'l1', name: 'Ana Lima', whatsapp: '11999990000', status: 'Venda', lifecycleStage: 'cliente', isConverted: true,
    clienteSince: D(2025, 10, 11), createdAt: D(2025, 9, 1), consultantName: 'Ana',
    currentContractId: atual.id, currentPlanName: atual.planName, currentContractValue: atual.value,
    currentContractStartsAt: atual.startsAt, currentContractEndsAt: atual.endsAt,
    currentContractStatus: atual.status, currentContractSeamless: Boolean(atual.seamless)
  };
  const html = renderToString(
    createElement(MemoryRouter, { initialEntries: ['/acad/ficha/l1/contratos'] },
      createElement(LeadProfileContext.Provider, { value: profile },
        createElement(GeneralConfigContext.Provider, { value: { ...CONFIG, contratos } },
          createElement(LeadProfileView, {
            lead, tab: 'contratos', onTab: () => {}, onBack: () => {}, appUser,
            statuses: [], tags: [], lossReasons: [], usersList: [], db: {}, funnels: [],
          })))));
  const inicio = html.indexOf('role="tabpanel"');
  const historico = html.indexOf('>Contratos anteriores<');
  expect(inicio).toBeGreaterThan(-1);
  expect(historico).toBeGreaterThan(inicio);
  const painel = html.slice(inicio, historico);
  const faixa = painel.indexOf('data-slot="proximo-contrato"');
  return {
    hero: faixa === -1 ? painel : painel.slice(0, faixa),
    strip: faixa === -1 ? '' : painel.slice(faixa),
    historico: html.slice(historico)
  };
};

describe('aba Contratos: os botões em cada situação', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 30, 10, 0)); });
  afterAll(() => { vi.useRealTimers(); });

  it('contrato em uso, sem próximo: Renovar contrato, Corrigir, Trancar e Cancelar', () => {
    const { hero, strip, historico } = aba(start, [start]);
    expect(hero).toContain('>Renovar contrato<');
    ['>Corrigir contrato<', '>Trancar<', '>Cancelar contrato<'].forEach((acao) => expect(hero).toContain(acao));
    expect(hero).not.toContain('Ativar agora');
    expect(hero).toContain('>Faltam 11 dias<');
    expect(hero).toContain('>A vencer<');
    expect(hero).toContain('>11/10/2026<');
    expect(strip).toBe('');
    expect(historico).toContain('Este é o primeiro contrato de Ana.');
  });

  it('contrato em uso trancado, sem próximo: Reativar contrato, Corrigir e Cancelar', () => {
    const { hero, strip } = aba(trancado, [trancado]);
    expect(hero).toContain('>Reativar contrato<');
    expect(hero).toContain('>Corrigir contrato<');
    expect(hero).toContain('>Cancelar contrato<');
    expect(hero).not.toContain('>Trancar<');
    expect(hero).not.toContain('Renovar contrato');
    expect(hero).toContain('Trancado há');
    expect(strip).toBe('');
  });

  // Johnny (11/12/2026): o Stronilead não tranca. O trancado de antes fica só
  // com Reativar e Cancelar, e o Histórico perde a coluna Trancado.
  it('no Stronilead (sem o módulo): sem Trancar, e o trancado de antes só com Reativar e Cancelar', () => {
    const emUso = aba(start, [start], ADMIN);
    expect(emUso.hero).toContain('>Renovar contrato<');
    expect(emUso.hero).not.toContain('>Trancar<');
    expect(emUso.hero).toContain('>Corrigir contrato<');
    expect(emUso.hero).not.toContain('>Trancamento<');
    const regra = { ...trancado, trancamentoRegra: { permite: true, maxDias: 5, maxVezes: 2 } };
    const { hero } = aba(regra, [regra], ADMIN);
    expect(hero).toContain('>Reativar contrato<');
    expect(hero).toContain('>Cancelar contrato<');
    expect(hero).not.toContain('>Corrigir contrato<');
    expect(hero).not.toContain('Mudar a volta');
    expect(hero).not.toContain('limite de trancamento');
  });

  // A regra copiada na venda (spec 2026-11-28-contratos-e-configuracoes, seção 5).
  it('contrato vendido que não tranca: o Trancar some do card', () => {
    const naoTranca = { ...start, trancamentoRegra: { permite: false, maxDias: null, maxVezes: null } };
    const { hero } = aba(naoTranca, [naoTranca]);
    expect(hero).not.toContain('>Trancar<');
    expect(hero).toContain('>Cancelar contrato<');
  });

  it('trancado com a regra: o card diz o que resta ou quanto passou do limite, em âmbar', () => {
    const dentro = { ...trancado, trancamentoRegra: { permite: true, maxDias: 90, maxVezes: 2 } };
    expect(aba(dentro, [dentro]).hero).toContain('>Restam 80 dias e 1 vez<');
    const passou = { ...trancado, trancamentoRegra: { permite: true, maxDias: 5, maxVezes: 2 } };
    const { hero } = aba(passou, [passou]);
    expect(hero).toContain('Passou do limite de trancamento há 5 dias');
    expect(hero).toMatch(/text-amber-700[^"]*">Passou do limite/);
    expect(hero).toContain('>Já usou tudo<');
  });

  it('contrato em uso com próximo marcado: o card só tranca e cancela; a faixa ativa, corrige e cancela a renovação', () => {
    const { hero, strip, historico } = aba(flow, [start, flow]);
    expect(hero).toContain('>Trancar<');
    expect(hero).toContain('>Cancelar contrato<');
    expect(hero).not.toContain('>Corrigir contrato<');
    expect(hero).not.toContain('Renovar contrato');
    expect(hero).not.toContain('Ativar agora');
    expect(hero).toContain('>Em uso<');
    expect(hero).toContain('>Faltam 11 dias<');
    expect(hero).toContain('>Start<');
    expect(strip).toContain('>Próximo<');
    expect(strip).toContain('>Flow<');
    expect(strip).toContain('Ativar agora');
    expect(strip).toContain('>Corrigir contrato<');
    expect(strip).toContain('>Cancelar renovação<');
    expect(strip).toContain('>12/10/2026<');
    expect(strip).toContain('daqui a 12 dias');
    expect(strip).toContain('até 12/10/2027');
    expect(strip).toContain('R$ 1.788,00');
    expect(strip).toContain('R$ 149,00 por mês');
    expect(strip).toContain('Sem intervalo');
    // O contrato em uso não vai para os anteriores.
    expect(historico).toContain('Este é o primeiro contrato de Ana.');
  });

  it('com intervalo até o próximo, a faixa diz os dias sem contrato; trancado, o card reativa', () => {
    expect(aba(flowDepois, [start, flowDepois]).strip).toContain('8 dias sem contrato antes');
    const { hero } = aba(flow, [trancado, flow]);
    expect(hero).toContain('>Reativar<');
    expect(hero).toContain('>Cancelar contrato<');
    expect(hero).not.toContain('>Trancar<');
    expect(hero).toContain('Trancado há');
  });

  it('contrato agendado sem nenhum em uso: Ativar agora, Corrigir e Cancelar, sem Trancar', () => {
    const { hero, strip, historico } = aba(flowSemEmenda, [cancelado, flowSemEmenda]);
    expect(hero).toContain('Ativar agora');
    expect(hero).toContain('>Corrigir contrato<');
    expect(hero).toContain('>Cancelar contrato<');
    expect(hero).not.toContain('>Trancar<');
    expect(hero).not.toContain('Renovar contrato');
    expect(hero).toContain('Começa em');
    expect(hero).toContain('>Agendado<');
    expect(strip).toBe('');
    expect(historico).toContain('Cancelado em 25/09/2026');
  });

  it('vencido ou cancelado, sem próximo: Nova matrícula', () => {
    const vencido = { ...start, endsAt: D(2026, 9, 10) };
    expect(aba(vencido, [vencido]).hero).toContain('>Nova matrícula<');
    const { hero, strip } = aba(cancelado, [cancelado]);
    expect(hero).toContain('>Nova matrícula<');
    expect(hero).toContain('>Cancelado<');
    expect(strip).toBe('');
  });

  it('quem não pode editar não vê botão nenhum', () => {
    const { hero, strip } = aba(flow, [start, flow], SEM_VINCULO);
    expect(hero).not.toContain('>Trancar<');
    expect(hero).not.toContain('>Cancelar contrato<');
    expect(strip).not.toContain('Ativar agora');
    expect(strip).not.toContain('>Corrigir contrato<');
    expect(strip).toContain('>Próximo<');
  });

  it('os anteriores são os contratos que não são o destaque nem o próximo, só com o nome e o fim', () => {
    const { hero, historico } = aba(startRenovado, [anterior, startRenovado]);
    expect(hero).toContain('>1ª renovação<');
    expect(hero).toContain('veio de Mensal');
    expect(historico).toContain('>Mensal<');
    expect(historico).toContain('>Terminou em 10/10/2025<');
    // Fechada, a linha não diz mais nada (Johnny, 24/12/2026).
    expect(historico).not.toContain('R$');
    expect(historico).not.toContain('Fim previsto');
  });

  // Revisão final (01/10/2026): no último dia do contrato em uso, com o fim
  // gravado à meia-noite, o status por instante diz vencido, mas o destaque
  // é escolhido por dia do calendário. O card continua o em uso, com Trancar
  // e Cancelar; o card fechado, com Nova matrícula, gravaria um segundo
  // contrato. A faixa do próximo continua.
  it('no último dia do contrato em uso, com a renovação marcada, o card continua o em uso', () => {
    vi.setSystemTime(new Date(2026, 9, 11, 10, 0));
    try {
      const { hero, strip } = aba(flow, [start, flow]);
      expect(hero).not.toContain('Nova matrícula');
      expect(hero).not.toContain('Venceu há');
      expect(hero).toContain('>Vence hoje<');
      expect(hero).toContain('>Em uso<');
      expect(hero).toContain('>Trancar<');
      expect(hero).toContain('>Cancelar contrato<');
      expect(hero).not.toContain('Renovar contrato');
      expect(strip).toContain('>Próximo<');
    } finally {
      vi.setSystemTime(new Date(2026, 8, 30, 10, 0));
    }
  });

  // Revisão final (01/10/2026): "Cancelar renovação" com a data depois do
  // início vira cancelamento comum, e o último contrato, cancelado, deixa de
  // ser o próximo. O em uso vira o destaque sem próximo, mas não é o último
  // contrato: Renovar renovaria o cancelado e Corrigir reescreveria o resumo
  // do lead com os dados dele. Só Trancar e Cancelar, com o selo Em uso.
  // Decisão do Johnny (01/10/2026): cancelado o último contrato com outro em
  // uso, o resumo do lead passa para o que continua (buildContractCancel com
  // replacement). A aba não precisa de regra nova: o contrato que continua é
  // o último, com todos os botões, e o cancelado vai para o Histórico.
  it('com o resumo passado para o contrato que continua, ele é o destaque com todos os botões e o cancelado vai para os anteriores', () => {
    const flowCancelado = { ...flow, status: 'cancelado', cancelledAt: D(2026, 10, 20), cancelReason: 'Financeiro' };
    const { hero, strip, historico } = aba(start, [start, flowCancelado]);
    expect(hero).toContain('>Renovar contrato<');
    ['>Corrigir contrato<', '>Trancar<', '>Cancelar contrato<'].forEach((acao) => expect(hero).toContain(acao));
    expect(hero).not.toContain('>Em uso<');
    expect(hero).toContain('>Start<');
    expect(strip).toBe('');
    expect(historico).toContain('>Flow<');
    expect(historico).toContain('Cancelado em 20/10/2026');
  });

  it('o em uso que não é o último contrato só tranca e cancela, mesmo sem próximo', () => {
    const flowCancelado = { ...flow, status: 'cancelado', cancelledAt: D(2026, 10, 20), cancelReason: 'Financeiro' };
    const { hero, strip, historico } = aba(flowCancelado, [start, flowCancelado]);
    expect(hero).toContain('>Em uso<');
    expect(hero).toContain('>Trancar<');
    expect(hero).toContain('>Cancelar contrato<');
    expect(hero).not.toContain('Renovar contrato');
    expect(hero).not.toContain('>Corrigir contrato<');
    expect(hero).not.toContain('Nova matrícula');
    expect(strip).toBe('');
    expect(historico).toContain('Cancelado em 20/10/2026');
  });
});

// Adicional de modalidade: o contrato guarda a cópia em `adicionais`, e o valor e
// a média por mês já saem do total (value). A ficha só diz o que foi incluído.
describe('aba Contratos: o adicional de modalidade', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 30, 10, 0)); });
  afterAll(() => { vi.useRealTimers(); });

  const musc = { id: 'ad-musc', nome: 'Musculação', modalidadeId: 'm-musc', valorMensalTabela: 9.9, valorMensal: 9.9, meses: 12, total: 118.8, totalTabela: 118.8 };
  const pil = { id: 'ad-pil', nome: 'Pilates', modalidadeId: 'm-pil', valorMensalTabela: 49.9, valorMensal: 49.9, meses: 12, total: 598.8, totalTabela: 598.8 };
  // O Start de 1200 mais a musculação (118,80): o contrato grava o total.
  const comAdicional = { ...start, value: 1318.8, listValue: 1318.8, adicionais: [musc] };

  it('o card do contrato em uso diz o adicional embaixo do plano, e o valor e a média saem do total', () => {
    const { hero } = aba(comAdicional, [comAdicional]);
    expect(hero).toContain('Adicional: Musculação, R$ 9,90 por mês');
    expect(hero).toContain('R$ 1.318,80');
    expect(hero).toContain('R$\u00a0109,90 por mês');
    // O adicional vem depois do plano e antes dos dados.
    expect(hero.indexOf('>Start<')).toBeLessThan(hero.indexOf('Adicional: Musculação'));
    expect(hero.indexOf('Adicional: Musculação')).toBeLessThan(hero.indexOf('>Valor do contrato<'));
  });

  it('com dois adicionais, uma linha por adicional', () => {
    const dois = { ...start, value: 1917.6, listValue: 1917.6, adicionais: [musc, pil] };
    const { hero } = aba(dois, [dois]);
    expect(hero).toContain('Adicional: Musculação, R$ 9,90 por mês');
    expect(hero).toContain('Adicional: Pilates, R$ 49,90 por mês');
    expect(hero).toContain('R$\u00a0159,80 por mês');
  });

  it('contrato sem adicional não mostra a linha, nem no card nem nos anteriores', () => {
    const { hero, historico } = aba(startRenovado, [anterior, startRenovado]);
    expect(hero).not.toContain('Adicional');
    expect(historico).not.toContain('Adicional');
  });

  it('adicional malformado no contrato é ignorado, sem quebrar a aba', () => {
    const torto = { ...start, adicionais: [{ nome: 'Sem total' }, null] };
    const { hero } = aba(torto, [torto]);
    expect(hero).not.toContain('Adicional');
  });
});

// Visitante no Stronilead (Johnny, 11/12/2026): o lead no passe livre da aula
// marcada vira Visitante, com o selo e o anel azul claro (teal). Com o Stronix
// 2.0 o estado não muda (lá a etiqueta sai do freepass).
describe('cabeçalho: Visitante no passe livre', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 30, 10, 0)); });
  afterAll(() => { vi.useRealTimers(); });

  const cabecalho = (lead, appUser) => {
    const html = renderToString(
      createElement(MemoryRouter, { initialEntries: ['/acad/ficha/l2'] },
        createElement(LeadProfileContext.Provider, { value: profile },
          createElement(GeneralConfigContext.Provider, { value: { ...CONFIG, contratos: [] } },
            createElement(LeadProfileView, {
              lead, tab: 'timeline', onTab: () => {}, onBack: () => {}, appUser,
              statuses: [], tags: [], lossReasons: [], usersList: [], db: {}, funnels: [],
            })))));
    return html.slice(0, html.indexOf('role="tabpanel"'));
  };
  const lead = {
    id: 'l2', name: 'Bia Souza', whatsapp: '11988887777', status: 'Agendado', createdAt: D(2026, 9, 20), consultantName: 'Ana',
    appointmentType: 'Aula experimental', appointmentScheduledFor: D(2026, 9, 29, 9), trialClassesPlanned: 7,
  };

  it('no passe: "Visitante · faltam N dias" em teal', () => {
    const html = cabecalho(lead, ADMIN);
    expect(html).toContain('Visitante · faltam 5 dias');
    expect(html).toContain('text-teal-700');
  });

  it('passe vencido: volta a Lead', () => {
    const html = cabecalho({ ...lead, appointmentScheduledFor: D(2026, 9, 1, 9), trialClassesPlanned: 3 }, ADMIN);
    expect(html).not.toContain('Visitante');
  });

  it('com o Stronix 2.0 o passe antigo não troca o estado', () => {
    expect(cabecalho(lead, GESTAO)).not.toContain('Visitante · faltam');
  });
});
