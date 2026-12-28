// @vitest-environment jsdom
// 2C: a faixa "Sem vir" e a aba Presenças na ficha, montadas de verdade, com o
// Firestore falso respondendo stronix_faltosos/{lead} e stronix_presencas/{lead}_{mês}.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { hrefFor } from '../routes.js';

const fs = vi.hoisted(() => ({ docs: {}, lidos: [], ouvidos: [], inter: [] }));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  const snap = (path) => {
    const data = fs.docs[path];
    return { id: path.split('/').pop(), exists: () => Boolean(data), data: () => data };
  };
  return {
    ...real,
    doc: (_db, ...parts) => ({ path: parts.join('/') }),
    onSnapshot: (ref, ok) => { fs.ouvidos.push(ref.path); ok(snap(ref.path)); return () => {}; },
    getDoc: async (ref) => { fs.lidos.push(ref.path); return snap(ref.path); },
  };
});
vi.mock('../firebase.js', () => ({
  appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', CONTRACTS_PATH: 'contratos',
  AULAS_PATH: 'stronix_aulas', FREEPASS_PATH: 'stronix_freepass', TITULOS_PATH: 'titulos',
  FALTOSOS_PATH: 'stronix_faltosos', PRESENCAS_PATH: 'stronix_presencas', db: {}, auth: {}, storage: {},
}));
vi.mock('../../hooks/useReferrals.js', () => ({ useReferrals: () => ({ count: 0, items: [], loading: false, reload: () => {} }) }));
vi.mock('../../hooks/useLeadFreepasses.js', () => ({ useLeadFreepasses: () => [] }));
vi.mock('../../hooks/useLeadAulas.js', () => ({ useLeadAulas: () => [] }));
vi.mock('../../hooks/useLeadTimeline.js', () => ({ useLeadTimeline: () => fs.inter }));
vi.mock('../../hooks/useLeadTitulos.js', () => ({ useLeadTitulos: () => ({ titulos: null, erro: false }) }));

const { LeadProfileView } = await import('../../views/LeadProfileView.jsx');
const { FichaGestao } = await import('../../views/ficha/FichaGestao.jsx');

// A aba tem dois desenhos, com as mesmas regras (useFrequenciaDaFicha): cada
// bloco roda na ficha do Stronilead e na da STRONIX Gestão.
let Ficha = LeadProfileView;
const nasDuas = (titulo, testes) => describe.each([['Stronilead', LeadProfileView], ['STRONIX Gestão', FichaGestao]])(`%s: ${titulo}`, (_, Componente) => {
  beforeEach(() => { Ficha = Componente; });
  testes();
});

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const BASE = 'artifacts/acad/public/data';
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const CONSULTOR = { id: 'u2', name: 'Ana', role: 'consultant', tenantId: 'acad', authUid: 'auth-2', tenantModules: ['faltosos'] };
const ALUNO = {
  id: 'l1', name: 'Carla Mendes', whatsapp: '11988887777', status: 'Venda', lifecycleStage: 'cliente', createdAt: new Date(2026, 0, 2),
  tags: [], consultantId: 'u2', consultantName: 'Ana', clienteSince: new Date(2026, 0, 10),
  currentContractId: 'c1', currentContractStatus: 'ativo', currentPlanName: 'Move',
  currentContractStartsAt: new Date(2026, 0, 10), currentContractEndsAt: new Date(2027, 2, 14),
};
const LEAD = { ...ALUNO, status: 'Novo', lifecycleStage: 'lead', clienteSince: null, currentContractId: null, currentContractStatus: null };
const CONFIG = {
  modalities: [], trialClassOptions: [1], units: [], metaWeekdays: [1, 2, 3, 4, 5], slaOverdueDays: 3, dailyVolumeTarget: 0,
  planos: [], contratos: [], contractThresholdDays: 30, renewalCheckpoints: [90, 60, 30], renewalGraceDays: 15,
  professores: [{ id: 'p1', nome: 'Heloísa' }], dores: [], freepassTypes: [],
};
const FALTANDO = {
  status: 'faltando', ultimaPresenca: '2026-11-13', inicioFalta: '2026-11-14', urgente: false, contratoTerminaEm: '2027-03-14',
  professorId: 'p1', tarefa: { status: 'pendente', inicioFalta: '2026-11-14', marco: 14 },
};
const profile = { openProfile: () => {}, leadHref: (leadId) => hrefFor('acad', 'ficha', { leadId }), from: null };

let root = null;
let onTab = vi.fn();
async function montar({ lead = ALUNO, tab = 'timeline', appUser = CONSULTOR } = {}) {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/acad/ficha/l1'] },
      h(ToastContext.Provider, { value: toast },
        h(LeadProfileContext.Provider, { value: profile },
          h(GeneralConfigContext.Provider, { value: CONFIG },
            h(Ficha, {
              lead, tab, onTab, onBack: () => {}, appUser,
              statuses: [], tags: [], lossReasons: [], usersList: [appUser], db: {}, funnels: [],
            }))))));
  });
}
const faixa = () => document.querySelector('[data-slot="falta-banner"]');
const abaFrequencia = () => [...document.querySelectorAll('[role="tab"]')].find((t) => t.id.endsWith('-trigger-frequencia'));
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);

beforeEach(() => {
  Ficha = LeadProfileView;
  // Segunda, 30/11/2026, 10h em Brasília.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-30T13:00:00Z'));
  fs.docs = {
    [`${BASE}/stronix_faltosos/l1`]: FALTANDO,
    [`${BASE}/stronix_presencas/l1_2026-11`]: { leadId: 'l1', mes: '2026-11', dias: {
      '2026-11-13': { hora: '07:04', origens: ['catraca'], modalidades: [] },
      '2026-11-11': { hora: '07:00', origens: ['agenda', 'catraca'], modalidades: ['Funcional'] },
    } },
    [`${BASE}/stronix_presencas/l1_2026-10`]: { leadId: 'l1', mes: '2026-10', dias: { '2026-10-30': { hora: '18:40', origens: ['catraca'], modalidades: [] } } },
  };
  fs.lidos = [];
  fs.ouvidos = [];
  fs.inter = [];
  onTab = vi.fn();
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('a faixa "Sem vir"', () => {
  it('aparece em âmbar no cliente faltando, com quem cuida do contato', async () => {
    await montar();
    expect(faixa().textContent).toContain('Sem vir há 17 dias, desde 13/11.');
    expect(faixa().textContent).toContain('O contato está na Meta de Heloísa.');
    expect(faixa().className).toContain('amber');
    expect(abaFrequencia().textContent).toContain('sem vir há 17 dias');
    // A aba fechada não lê os meses.
    expect(fs.lidos).toEqual([]);
  });

  it('no urgente fica rosa e diz quando o contrato termina', async () => {
    fs.docs[`${BASE}/stronix_faltosos/l1`] = { ...FALTANDO, urgente: true, contratoTerminaEm: '2026-12-12' };
    await montar();
    expect(faixa().className).toContain('rose');
    expect(faixa().textContent).toContain('O contrato termina em 12/12, daqui a 12 dias.');
  });

  it('"Ver presenças" troca para a aba', async () => {
    await montar();
    await act(async () => { botao('Ver presenças').click(); });
    expect(onTab).toHaveBeenCalledWith('frequencia');
  });

  it('o aluno que voltou não tem faixa, mas tem a aba', async () => {
    fs.docs[`${BASE}/stronix_faltosos/l1`] = { ...FALTANDO, status: 'voltou' };
    await montar();
    expect(faixa()).toBeNull();
    expect(abaFrequencia()).toBeTruthy();
  });

  it('lead não tem faixa, nem aba, nem leitura', async () => {
    await montar({ lead: LEAD, tab: 'frequencia' });
    expect(faixa()).toBeNull();
    expect(abaFrequencia()).toBeUndefined();
    expect(fs.ouvidos).toEqual([]);
    expect(fs.lidos).toEqual([]);
  });

  it('sem o Stronix 2.0, nada é lido nem desenhado', async () => {
    await montar({ appUser: { ...CONSULTOR, tenantModules: [] }, tab: 'frequencia' });
    expect(faixa()).toBeNull();
    expect(abaFrequencia()).toBeUndefined();
    expect(fs.ouvidos).toEqual([]);
    expect(fs.lidos).toEqual([]);
  });
});

const RISCO_ALTO = {
  nivel: 'alto', tipo: 'queda', motivo: 'Vinha 6 vezes a cada 2 semanas, veio 2 nas últimas 2.',
  antes: 6, agora: 2, queda: 66, semanas: [3, 3, 2, 4, 2, 0], desde: '2026-11-28', calculadoEm: '2026-11-30',
};
const pilula = () => document.querySelector('[data-slot="risco-pilula"]');

describe('a pílula do risco no cabeçalho', () => {
  it('no cliente com risco entra no lugar da dica, com as 6 barrinhas e o motivo', async () => {
    fs.docs[`${BASE}/stronix_faltosos/l1`] = { ...FALTANDO, status: 'ok' };
    await montar({ lead: { ...ALUNO, risco: RISCO_ALTO } });
    const p = pilula();
    expect(p.tagName).toBe('BUTTON');
    expect(p.textContent).toBe('Risco alto · −66%');
    expect(p.getAttribute('title')).toBe(`${RISCO_ALTO.motivo} Medido hoje de manhã.`);
    expect(p.getAttribute('aria-label')).toContain(RISCO_ALTO.motivo);
    expect(p.querySelectorAll('[aria-hidden="true"] i')).toHaveLength(6);
    await act(async () => { p.click(); });
    expect(onTab).toHaveBeenCalledWith('frequencia');
  });

  it('no aluno novo diz "aluno novo"', async () => {
    await montar({ lead: { ...ALUNO, risco: { ...RISCO_ALTO, nivel: 'medio', tipo: 'novo', queda: null, antes: null } } });
    expect(pilula().textContent).toBe('Risco médio · aluno novo');
    expect(pilula().className).toContain('amber');
  });

  it('cliente sem risco fica sem pílula e sem a dica do estado', async () => {
    await montar();
    expect(pilula()).toBeNull();
  });

  it('sem o Stronix 2.0 não há pílula', async () => {
    await montar({ lead: { ...ALUNO, risco: RISCO_ALTO }, appUser: { ...CONSULTOR, tenantModules: [] } });
    expect(pilula()).toBeNull();
  });

  it('sem o Stronix 2.0 o cliente também fica sem a dica que repetia o estado', async () => {
    const { deriveLeadState } = await import('../leadState.js');
    const { hint } = deriveLeadState(ALUNO, new Date());
    expect(hint).toBeTruthy();
    await montar({ appUser: { ...CONSULTOR, tenantModules: [] } });
    expect(document.body.textContent).not.toContain(hint);
  });
});

nasDuas('a aba Frequência: presenças', () => {
  const painel = () => document.querySelector('section[aria-label="Frequência"]');
  const estadoCard = () => document.querySelector('[data-slot="presencas-estado"]');
  const seta = (rotulo) => document.querySelector(`button[aria-label="${rotulo}"]`);

  it('lê quatro meses pelo id e abre no mês de hoje, com a hora de chegada', async () => {
    await montar({ tab: 'frequencia' });
    expect(fs.lidos).toEqual(['2026-11', '2026-10', '2026-09', '2026-08'].map((m) => `${BASE}/stronix_presencas/l1_${m}`));
    expect(painel().querySelector('h3').textContent).toBe('Novembro de 2026');
    const dia13 = document.querySelector('[data-dia="2026-11-13"]');
    expect(dia13.getAttribute('aria-label')).toBe('13/11: catraca às 07h04');
    expect(dia13.textContent).toContain('07:04');
    // Os dias depois da última presença até hoje ficam listrados, e o futuro não é botão.
    expect(document.querySelector('[data-dia="2026-11-20"]').dataset.semVir).toBe('true');
    expect(document.querySelector('[data-dia="2026-12-01"]')).toBeNull();
  });

  it('o faltoso vê "Sem vir há N dias" e os três fatos', async () => {
    await montar({ tab: 'frequencia' });
    expect(estadoCard().textContent).toContain('Sem vir há 17 dias');
    expect(painel().textContent).toContain('Última presença13/11');
    expect(painel().textContent).toContain('Nos últimos 30 dias2 vezes');
    expect(painel().textContent).toContain('Dias que costuma vir');
  });

  it('com risco mostra o nível, o motivo, desde quando e os três números', async () => {
    fs.docs[`${BASE}/stronix_faltosos/l1`] = { ...FALTANDO, status: 'ok' };
    await montar({ tab: 'frequencia', lead: { ...ALUNO, risco: RISCO_ALTO } });
    expect(estadoCard().textContent).toContain('Risco alto de abandono');
    expect(estadoCard().textContent).toContain(`${RISCO_ALTO.motivo} Em risco desde 28/11.`);
    expect(estadoCard().textContent).toContain('Queda66%');
    expect(estadoCard().textContent).toContain('Medido hoje de manhã');
    expect(abaFrequencia().textContent).toContain('risco alto de abandono');
  });

  it('o horário que costuma vir aparece com 4 presenças com hora, e fica oculto com menos', async () => {
    await montar({ tab: 'frequencia' });
    expect(painel().textContent).not.toContain('Horário que costuma vir');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    fs.docs[`${BASE}/stronix_presencas/l1_2026-11`].dias['2026-11-09'] = { hora: '07:20', origens: ['catraca'], modalidades: [] };
    await montar({ tab: 'frequencia' });
    expect(painel().textContent).toContain('Horário que costuma vir');
    expect(painel().textContent).toContain('De manhã, por volta das 07:05');
  });

  it('sem risco e sem falta é "Em dia", sem listrado', async () => {
    fs.docs[`${BASE}/stronix_faltosos/l1`] = { ...FALTANDO, status: 'ok' };
    await montar({ tab: 'frequencia' });
    expect(estadoCard().textContent).toContain('Em dia');
    expect(document.querySelector('[data-dia="2026-11-20"]').dataset.semVir).toBeUndefined();
  });

  const balao = () => document.querySelector('[role="dialog"]');
  const dia = (d) => document.querySelector(`[data-dia="${d}"]`);
  const tecla = async (el, key) => { await act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); }); };

  it('o clique num dia com presença abre o balão colado ao dia, e Esc fecha devolvendo o foco', async () => {
    await montar({ tab: 'frequencia' });
    expect(dia('2026-11-11').getAttribute('aria-haspopup')).toBe('dialog');
    await act(async () => { dia('2026-11-11').click(); });
    expect(balao().getAttribute('aria-label')).toBe('Quarta, 11/11');
    // O foco vai para o próprio balão, que se lê pelo título e pela lista.
    expect(document.activeElement).toBe(balao());
    expect(document.getElementById(balao().getAttribute('aria-describedby'))).not.toBeNull();
    expect(balao().textContent).toContain('Entrou pela catraca');
    expect(balao().textContent).toContain('Primeira presença do dia às 07:00');
    expect(balao().textContent).toContain('Aula de Funcional');
    // Sem nada da equipe, sem o link.
    expect(balao().textContent).not.toContain('Ver na Linha do tempo');
    expect(dia('2026-11-11').getAttribute('aria-expanded')).toBe('true');
    await tecla(document.activeElement, 'Escape');
    // O Radix devolve o foco num setTimeout, depois de o balão sair.
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(balao()).toBeNull();
    expect(document.activeElement).toBe(dia('2026-11-11'));
  });

  it('o dia listrado diz há quantos dias estava sem vir e o que a equipe fez, com o link para a Linha do tempo', async () => {
    fs.inter = [
      { id: 'i1', type: 'absence_contact', actorId: 'u2', consultantName: 'Ana', text: 'Contato de falta (14 dias), WhatsApp: vai voltar.', createdAt: new Date('2026-11-27T17:20:00Z') },
      { id: 'i2', type: 'daily_goal_done', text: '✅ Meta Diária', createdAt: new Date('2026-11-27T17:21:00Z') },
    ];
    await montar({ tab: 'frequencia' });
    expect(dia('2026-11-27').getAttribute('aria-label')).toContain('1 registro da equipe');
    await act(async () => { dia('2026-11-27').click(); });
    const b = balao();
    expect(b.textContent).toContain('Sem vir há 14 dias neste dia');
    expect(b.textContent).toContain('Contato de falta (14 dias), WhatsApp: vai voltar.');
    expect(b.textContent).toContain('Contato de falta, por Ana (consultor), às 14:20');
    expect(b.textContent).not.toContain('Meta Diária');
    await act(async () => { botao('Ver na Linha do tempo').click(); });
    expect(onTab).toHaveBeenCalledWith('timeline');
    expect(balao()).toBeNull();
  });

  it('dia sem presença, fora do listrado e sem registro, não abre nada', async () => {
    fs.docs[`${BASE}/stronix_faltosos/l1`] = { ...FALTANDO, status: 'ok' };
    await montar({ tab: 'frequencia' });
    expect(dia('2026-11-20').hasAttribute('aria-haspopup')).toBe(false);
    await act(async () => { dia('2026-11-20').click(); });
    expect(balao()).toBeNull();
  });

  it('as setas andam dentro do mês, com um dia só no Tab', async () => {
    await montar({ tab: 'frequencia' });
    const mes = document.querySelector('[data-mes="2026-11"]');
    const noTab = [...mes.querySelectorAll('button[data-dia]')].filter((b) => b.tabIndex === 0);
    expect(noTab.map((b) => b.dataset.dia)).toEqual(['2026-11-30']);
    noTab[0].focus();
    await act(async () => { noTab[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); });
    expect(document.activeElement.dataset.dia).toBe('2026-11-29');
  });

  it('a seta volta até o mês mais antigo com presença, lendo os meses sob demanda', async () => {
    await montar({ tab: 'frequencia' });
    const titulo = () => painel().querySelector('h3').textContent;
    expect(seta('Próximo mês').getAttribute('aria-disabled')).toBe('true');
    await act(async () => { seta('Mês anterior').click(); });
    expect(titulo()).toBe('Outubro de 2026');
    expect(document.querySelector('[data-dia="2026-10-30"]').textContent).toContain('18:40');
    // Lê o mês três antes do mostrado, para saber se ainda há presença.
    expect(fs.lidos).toContain(`${BASE}/stronix_presencas/l1_2026-07`);
    // Outubro é o mais antigo com presença: a seta para trás desliga e não anda.
    expect(seta('Mês anterior').getAttribute('aria-disabled')).toBe('true');
    await act(async () => { seta('Mês anterior').click(); });
    expect(titulo()).toBe('Outubro de 2026');
    await act(async () => { seta('Próximo mês').click(); });
    expect(titulo()).toBe('Novembro de 2026');
  });

  it('o aluno sem vir há meses chega à última presença: pela seta, um mês por clique, ou pelo atalho', async () => {
    fs.docs = {
      [`${BASE}/stronix_faltosos/l1`]: { status: 'ok', professorId: 'p1' },
      [`${BASE}/stronix_presencas/l1_2026-03`]: { leadId: 'l1', mes: '2026-03', dias: { '2026-03-10': { hora: '19:15', origens: ['catraca'], modalidades: [] } } },
    };
    await montar({ tab: 'frequencia', lead: { ...ALUNO, presenca: { ultimoDia: '2026-03-10', dias: [] } } });
    const titulo = () => painel().querySelector('h3').textContent;
    // Nenhum mês lido tem presença, mas a última conhecida é de março: a seta continua ligada.
    expect(seta('Mês anterior').getAttribute('aria-disabled')).toBe('false');
    await act(async () => { seta('Mês anterior').click(); });
    expect(titulo()).toBe('Outubro de 2026');
    expect(fs.lidos).toContain(`${BASE}/stronix_presencas/l1_2026-07`);
    expect(fs.lidos).not.toContain(`${BASE}/stronix_presencas/l1_2026-06`);
    // A lacuna é grande: o atalho leva direto, sem dezenas de cliques.
    await act(async () => { botao('Ir para a última presença (10/03)').click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(titulo()).toBe('Março de 2026');
    expect(document.querySelector('[data-dia="2026-03-10"]').textContent).toContain('19:15');
    expect(botao('Ir para a última presença (10/03)')).toBeUndefined();
    expect(document.activeElement).toBe(painel().querySelector('h3'));
  });
});
