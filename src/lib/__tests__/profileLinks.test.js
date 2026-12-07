// Da ficha para outra ficha: "Indicado por" e a aba Indicações. O LeadProfileView
// lê window.location.origin no render (link de indicação), por isso o window
// falso.
import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { hrefFor, FICHA_TABS } from '../routes.js';

// CONTRACTS_PATH entra porque a ficha o importa. Hoje ela não o usa no render,
// mas sem ele no mock o dia em que voltar a usar quebra este teste aqui, longe
// de onde a mudança aconteceu.
vi.mock('../firebase.js', () => ({
  appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', CONTRACTS_PATH: 'contratos', TITULOS_PATH: 'titulos',
  db: {}, auth: {}, storage: {},
}));
vi.mock('../../hooks/useLeadTimeline.js', () => ({ useLeadTimeline: () => [] }));
// Os títulos do Financeiro: null (carregando) por padrão, como a leitura de
// verdade no renderToString, que não roda effect.
const tit = vi.hoisted(() => ({ lista: null }));
vi.mock('../../hooks/useLeadTitulos.js', () => ({ useLeadTitulos: () => ({ titulos: tit.lista, erro: false }) }));
vi.stubGlobal('window', { location: { origin: 'https://stronilead.com.br' } });

const { LeadProfileView } = await import('../../views/LeadProfileView.jsx');
const { ReferralsSection } = await import('../../components/profile/ReferralsSection.jsx');

const TENANT = 'acad';
const profile = {
  openProfile: () => {},
  leadHref: (leadId) => hrefFor(TENANT, 'ficha', { leadId }),
  from: null,
};

const LEAD = {
  id: 'abc123', name: 'Ana Lima', whatsapp: '11999990000', status: 'Novo',
  createdAt: new Date('2026-09-01'), referredById: 'zzz999', referredByName: 'Carla Dias',
};

function render(element, config = null) {
  const conteudo = config ? createElement(GeneralConfigContext.Provider, { value: config }, element) : element;
  return renderToString(
    createElement(MemoryRouter, { initialEntries: ['/acad/ficha/abc123'] },
      createElement(LeadProfileContext.Provider, { value: profile }, conteudo)));
}

// Um contrato vigente com regra de agenda: é o que acende a aba Aulas.
const COM_AGENDA = {
  modalities: [], trialClassOptions: [1, 2, 3], freepassTypes: [], adicionais: [], units: [], metaWeekdays: [1, 2, 3, 4, 5],
  slaOverdueDays: 3, dailyVolumeTarget: 0, planos: [], contractThresholdDays: 30, renewalCheckpoints: [90, 60, 30],
  renewalGraceDays: 15, professores: [], dores: [], faltosos: null, financeiro: null,
  contratos: [{ id: 'k1', leadId: 'abc123', status: 'ativo', startsAt: new Date('2026-01-01'), endsAt: new Date('2099-01-01'), agendaRegra: { pilates: { aulasSemana: 2 } } }],
};

// authUid é o que faz a ficha renderizar em modo de edição (canEditLead). Sem
// ele o lápis do vínculo nem aparece no HTML.
// O Stronix 2.0 (tenantModules) liga a aba Financeiro, que só existe com o
// módulo e para quem vende: com ele, toda aba de FICHA_TABS é desenhada.
const ficha = (lead = LEAD, tab = undefined, config = null) => render(createElement(LeadProfileView, {
  lead, tab, onTab: () => {},
  onBack: () => {}, appUser: { id: 'u1', name: 'Bruno', role: 'admin', tenantId: 'acad', authUid: 'auth-1', tenantModules: ['faltosos'] },
  statuses: [], tags: [], lossReasons: [], usersList: [], db: {}, funnels: [],
}), config);

describe('ficha', () => {
  // "Indicado por {nome}" são dois filhos de texto, e o renderToString os
  // separa com um comentário: o HTML real é "Indicado por <!-- -->Carla Dias".
  // Por isso a busca é só pelo pedaço fixo, e o nome se confere à parte.
  it('"Indicado por" é link para a ficha de quem indicou', () => {
    const html = ficha();
    const i = html.indexOf('Indicado por');
    expect(i).toBeGreaterThan(-1);
    const abertura = html.lastIndexOf('<a ', i);
    expect(html.slice(abertura, i)).toContain('href="/acad/ficha/zzz999"');
    expect(html).toContain('Carla Dias');
  });

  it('"Indicado por" não é arrastável', () => {
    // Sem draggable={false} arrastar o texto leva o endereço da ficha para
    // outra aba ou para um campo de texto, e o clique com tremida não abre.
    const html = ficha();
    const i = html.indexOf('Indicado por');
    expect(html.slice(html.lastIndexOf('<a ', i), i)).toContain('draggable="false"');
  });

  it('indicação sem id fica texto sem link', () => {
    const html = ficha({ ...LEAD, referredById: null });
    const i = html.indexOf('Indicado por');
    expect(i).toBeGreaterThan(-1);
    expect(html.slice(html.lastIndexOf('<', i), i)).not.toContain('href');
  });

  it('o lápis do vínculo continua botão', () => {
    const html = ficha();
    const i = html.indexOf('title="Editar vínculo de indicação"');
    expect(i).toBeGreaterThan(-1);
    expect(html.lastIndexOf('<button', i)).toBeGreaterThan(html.lastIndexOf('<a ', i));
  });
});

// As abas desenhadas, na ordem, pelo que o Radix escreve no botão: o id termina
// em `-trigger-<value>` e o estado vem em data-state. Só a abertura da tag entra
// na conta, para nenhum data-state de dentro do botão ser confundido com o dele.
const abasDaFicha = (html) => html.split('<button')
  .map((pedaco) => pedaco.slice(0, pedaco.indexOf('>')))
  .filter((tag) => tag.includes('role="tab"'))
  .map((tag) => ({ aba: tag.match(/-trigger-([A-Za-z-]+)"/)?.[1] ?? null, ativa: tag.includes('data-state="active"') }));
const abaAtiva = (html) => abasDaFicha(html).find((t) => t.ativa)?.aba ?? null;

// A aba da ficha vem do endereço (/ficha/<id>/<aba>), e o segmento de cada uma
// mora em FICHA_TABS. Aqui os dois lados se encontram: a ficha renderiza com
// cada chave da tabela e a aba que acende tem que ser aquela. Aba nova na ficha
// sem entrada na tabela, ou o contrário, cai aqui.
describe('abas da ficha no endereço', () => {
  // Endereços antigos que abrem outra aba (a Frequência), sem botão próprio.
  const LEGADAS = ['presencas', 'aulas'];
  const CLIENTE = { ...LEAD, lifecycleStage: 'cliente' };

  it('cada aba da tabela de endereços acende a aba de mesmo nome', () => {
    for (const aba of Object.keys(FICHA_TABS)) {
      // Indicações e Frequência só existem na ficha de cliente. Os endereços
      // antigos de Presenças e Aulas acendem a Frequência.
      const esperada = LEGADAS.includes(aba) ? 'frequencia' : aba;
      expect(abaAtiva(ficha(['referrals', 'frequencia', ...LEGADAS].includes(aba) ? CLIENTE : LEAD, aba, COM_AGENDA)), aba).toBe(esperada);
    }
  });

  it('toda aba desenhada na ficha é uma aba da tabela de endereços', () => {
    const desenhadas = abasDaFicha(ficha(CLIENTE, 'timeline', COM_AGENDA)).map((t) => t.aba);
    expect(desenhadas.length).toBe(Object.keys(FICHA_TABS).length - LEGADAS.length);
    for (const aba of desenhadas) {
      expect(Object.prototype.hasOwnProperty.call(FICHA_TABS, aba), aba).toBe(true);
    }
  });

  it('sem o Stronix 2.0, ou para o professor, o link da aba Financeiro abre a Linha do tempo', () => {
    const semModulo = render(createElement(LeadProfileView, {
      lead: LEAD, tab: 'financeiro', onTab: () => {}, onBack: () => {},
      appUser: { id: 'u1', name: 'Bruno', role: 'admin', tenantId: 'acad', authUid: 'auth-1' },
      statuses: [], tags: [], lossReasons: [], usersList: [], db: {}, funnels: [],
    }));
    expect(abaAtiva(semModulo)).toBe('timeline');
    expect(abasDaFicha(semModulo).map((t) => t.aba)).not.toContain('financeiro');
    const professor = render(createElement(LeadProfileView, {
      lead: LEAD, tab: 'financeiro', onTab: () => {}, onBack: () => {},
      appUser: { id: 'u2', name: 'Heloísa', role: 'professor', tenantId: 'acad', authUid: 'auth-2', tenantModules: ['faltosos'] },
      statuses: [], tags: [], lossReasons: [], usersList: [], db: {}, funnels: [],
    }));
    expect(abaAtiva(professor)).toBe('timeline');
    expect(abasDaFicha(professor).map((t) => t.aba)).not.toContain('financeiro');
  });

  it('com uma parcela vencida, o cabeçalho avisa, e sem o módulo não', () => {
    tit.lista = [
      { id: 't1', contratoId: 'k1', rotulo: '1 de 10', valorCentavos: 27390, vencimento: '2020-01-10', status: 'aberto' },
      { id: 't2', contratoId: 'k1', rotulo: '2 de 10', valorCentavos: 27390, vencimento: '2099-01-10', status: 'aberto' },
    ];
    try {
      expect(ficha()).toContain('Parcela vencida');
      const semModulo = render(createElement(LeadProfileView, {
        lead: LEAD, onTab: () => {}, onBack: () => {},
        appUser: { id: 'u1', name: 'Bruno', role: 'admin', tenantId: 'acad', authUid: 'auth-1' },
        statuses: [], tags: [], lossReasons: [], usersList: [], db: {}, funnels: [],
      }));
      expect(semModulo).not.toContain('Parcela vencida');
      tit.lista = [{ id: 't2', contratoId: 'k1', rotulo: '2 de 10', valorCentavos: 27390, vencimento: '2099-01-10', status: 'aberto' }];
      expect(ficha()).not.toContain('Parcela vencida');
    } finally {
      tit.lista = null;
    }
  });

  it('sem aba no endereço, a ficha abre na Linha do tempo', () => {
    expect(abaAtiva(ficha())).toBe('timeline');
  });

  it('link da aba Indicações num lead abre a Linha do tempo', () => {
    // A aba Indicações não existe enquanto a pessoa não é cliente, e quem só é
    // lead não pode ficar com a ficha sem aba acesa.
    const html = ficha(LEAD, 'referrals');
    expect(abaAtiva(html)).toBe('timeline');
    expect(abasDaFicha(html).map((t) => t.aba)).not.toContain('referrals');
  });
});

describe('aba Indicações', () => {
  const lista = (id = 'zzz999') => render(createElement(ReferralsSection, {
    items: [{ id, name: 'Carla Dias', referredAt: new Date('2026-09-10') }],
    loading: false,
  }));

  it('cada indicado é um link para a ficha', () => {
    const html = lista();
    expect(html).toContain('href="/acad/ficha/zzz999"');
    expect(html).toContain('Carla Dias');
  });

  it('a linha inteira é o link, com hover, anel de foco e sem arrasto', () => {
    // A âncora é a linha inteira: sem draggable={false} arrastar em qualquer
    // ponto dela leva o endereço para outra aba, e o clique com tremida não
    // abre a ficha.
    const html = lista();
    const i = html.indexOf('href="/acad/ficha/zzz999"');
    const linha = html.slice(html.lastIndexOf('<a ', i), i + 300);
    expect(linha).toContain('w-full flex items-center gap-3');
    expect(linha).toContain('hover:bg-slate-50');
    expect(linha).toContain('draggable="false"');
    expect(linha).toContain('focus-visible:ring-inset');
  });

  it('id que não serve para endereço vira linha sem link e sem hover', () => {
    const html = lista('a/b');
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('hover:bg-slate-50');
    expect(html).toContain('Carla Dias');
  });
});
