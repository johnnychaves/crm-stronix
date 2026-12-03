// @vitest-environment jsdom
// Agendas, PR 2, Tarefa 10: a aba Aulas da ficha montada de verdade, com as
// leituras da Agenda e as gravações trocadas por dublês.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { hrefFor } from '../routes.js';
import { chaveDaAula } from '../agenda/semana.js';

const fs = vi.hoisted(() => ({ grades: [], fixos: [], aulas: [], ativos: [] }));
const escritas = vi.hoisted(() => ({ porFixo: vi.fn(), tirarFixo: vi.fn(), cancelarReserva: vi.fn(), gravadas: vi.fn() }));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  return {
    ...real,
    doc: (_db, ...parts) => ({ path: parts.join('/') }),
    onSnapshot: (_ref, ok) => { ok({ exists: () => false, data: () => undefined }); return () => {}; },
    getDoc: async () => ({ exists: () => false, data: () => undefined }),
  };
});
vi.mock('../firebase.js', () => ({
  appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', CONTRACTS_PATH: 'contratos',
  AULAS_PATH: 'stronix_aulas', FREEPASS_PATH: 'stronix_freepass', TITULOS_PATH: 'titulos',
  FALTOSOS_PATH: 'stronix_faltosos', PRESENCAS_PATH: 'stronix_presencas', AGENDA_AULAS_PATH: 'stronix_agenda_aulas',
  db: {}, auth: {}, storage: {},
}));
vi.mock('../../hooks/useReferrals.js', () => ({ useReferrals: () => ({ count: 0, items: [], loading: false, reload: () => {} }) }));
vi.mock('../../hooks/useLeadFreepasses.js', () => ({ useLeadFreepasses: () => [] }));
vi.mock('../../hooks/useLeadAulas.js', () => ({ useLeadAulas: () => [] }));
vi.mock('../../hooks/useLeadTimeline.js', () => ({ useLeadTimeline: () => [] }));
vi.mock('../../hooks/useLeadTitulos.js', () => ({ useLeadTitulos: () => ({ titulos: null, erro: false }) }));
vi.mock('../../hooks/useGrades.js', () => ({ useGrades: ({ active }) => { fs.ativos.push(active); return { grades: fs.grades, erro: null }; } }));
vi.mock('../../hooks/useFixos.js', () => ({ useFixos: () => ({ fixos: fs.fixos, erro: null }) }));
vi.mock('../../hooks/useAulasDoAluno.js', () => ({ useAulasDoAluno: () => ({ aulas: fs.aulas, erro: null }) }));
vi.mock('../agenda/agendaWrites.js', () => ({
  porFixo: escritas.porFixo, tirarFixo: escritas.tirarFixo, cancelarReserva: escritas.cancelarReserva,
}));
vi.mock('../agenda/aulasGravadas.js', () => ({ aulasGravadasDoHorario: escritas.gravadas }));

const { LeadProfileView } = await import('../../views/LeadProfileView.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const CONSULTOR = { id: 'u2', name: 'Ana', role: 'consultant', tenantId: 'acad', authUid: 'auth-2', tenantModules: ['faltosos'] };
const PROFESSOR = { id: 'u3', name: 'Leo', role: 'professor', professorId: 'p1', tenantId: 'acad', authUid: 'auth-3', tenantModules: ['faltosos'] };
const ALUNO = {
  id: 'l1', name: 'Carla Mendes', whatsapp: '11988887777', status: 'Venda', lifecycleStage: 'cliente', createdAt: new Date(2026, 0, 2),
  tags: [], consultantId: 'u2', consultantName: 'Ana', clienteSince: new Date(2026, 0, 10),
  currentContractId: 'c1', currentContractStatus: 'ativo', currentPlanName: 'Flow',
  currentContractStartsAt: new Date(2026, 0, 10), currentContractEndsAt: new Date(2027, 2, 14),
};
const LEAD = { ...ALUNO, status: 'Novo', lifecycleStage: 'lead', clienteSince: null, currentContractId: null, currentContractStatus: null };
const CONTRATO = {
  id: 'c1', leadId: 'l1', status: 'ativo', planName: 'Flow', startsAt: new Date(2026, 0, 10), endsAt: new Date(2027, 2, 14),
  agendaRegra: { pilates: { aulasSemana: 3 } },
};
const CONFIG = {
  modalities: [{ id: 'pilates', name: 'Pilates' }], trialClassOptions: [1], units: [], metaWeekdays: [1, 2, 3, 4, 5], slaOverdueDays: 3,
  dailyVolumeTarget: 0, planos: [], contratos: [CONTRATO], contractThresholdDays: 30, renewalCheckpoints: [90, 60, 30],
  renewalGraceDays: 15, professores: [], dores: [], freepassTypes: [],
};
// O prazo de cancelamento longo (3000 min) deixa a aula de amanhã fora do prazo.
const GRADE = {
  id: 'g1', modalidadeId: 'pilates', name: 'Pilates', professorName: 'Leo', ativo: true, prazos: { cancelaAteMin: 3000 },
  horarios: [
    { id: 'h1', diaSemana: 1, inicio: '07:00', vagas: 4 },
    { id: 'h2', diaSemana: 4, inicio: '18:00', vagas: 4 },
    { id: 'h3', diaSemana: 4, inicio: '19:00', vagas: 1 },
  ],
};
const QUI = chaveDaAula('g1', '2026-12-03', '18:00');
const SEG = chaveDaAula('g1', '2026-11-30', '07:00');
const SEG_PASSADA = chaveDaAula('g1', '2026-11-23', '07:00');
const profile = { openProfile: () => {}, leadHref: (leadId) => hrefFor('acad', 'ficha', { leadId }), from: null };

let root = null;
async function montar({ lead = ALUNO, tab = 'aulas', appUser = CONSULTOR, config = CONFIG } = {}) {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/acad/ficha/l1'] },
      h(ToastContext.Provider, { value: toast },
        h(LeadProfileContext.Provider, { value: profile },
          h(GeneralConfigContext.Provider, { value: config },
            h(LeadProfileView, {
              lead, tab, onTab: () => {}, onBack: () => {}, appUser,
              statuses: [], tags: [], lossReasons: [], usersList: [appUser], db: {}, funnels: [],
            }))))));
  });
}
const abaAulas = () => [...document.querySelectorAll('[role="tab"]')].find((t) => t.id.endsWith('-trigger-aulas'));
const abaAtiva = () => document.querySelector('[role="tab"][data-state="active"]')?.id.split('-trigger-').pop();
const botoes = (texto) => [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === texto);
const botao = (texto) => botoes(texto)[0];
const clicar = async (el) => { await act(async () => { el.click(); }); };
const status = () => document.querySelector('[role="status"]')?.textContent ?? '';

beforeEach(() => {
  // Quarta, 02/12/2026, 10h em Brasília.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-02T13:00:00Z'));
  fs.grades = [GRADE];
  fs.fixos = [
    { id: 'g1_h1', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'pilates', alunos: [{ leadId: 'l1', nome: 'Carla Mendes', desde: '2026-11-02' }] },
    { id: 'g1_h3', gradeId: 'g1', horarioId: 'h3', modalidadeId: 'pilates', alunos: [{ leadId: 'outro', nome: 'Bia', desde: '2026-11-02' }] },
  ];
  fs.aulas = [
    { id: SEG, gradeId: 'g1', horarioId: 'h1', modalidadeId: 'pilates', dia: '2026-11-30', inicio: '07:00', status: 'aberta',
      reservas: [{ leadId: 'l1', origem: 'fixo', status: 'presente' }] },
    { id: QUI, gradeId: 'g1', horarioId: 'h2', modalidadeId: 'pilates', dia: '2026-12-03', inicio: '18:00', status: 'aberta',
      reservas: [{ leadId: 'l1', origem: 'avulsa', status: 'marcada' }] },
    { id: SEG_PASSADA, gradeId: 'g1', horarioId: 'h1', modalidadeId: 'pilates', dia: '2026-11-23', inicio: '07:00', status: 'aberta',
      reservas: [{ leadId: 'l1', origem: 'fixo', status: 'cancelada', canceladaNoPrazo: false }] },
  ];
  fs.ativos = [];
  Object.values(escritas).forEach((f) => { f.mockReset(); f.mockResolvedValue(undefined); });
  escritas.gravadas.mockResolvedValue(['ja-gravada']);
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('quando a aba aparece', () => {
  it('lead não tem a aba, e o link /aulas abre a Linha do tempo', async () => {
    await montar({ lead: LEAD });
    expect(abaAulas()).toBeUndefined();
    expect(abaAtiva()).toBe('timeline');
  });

  it('sem o Stronix 2.0 não tem a aba', async () => {
    await montar({ appUser: { ...CONSULTOR, tenantModules: [] } });
    expect(abaAulas()).toBeUndefined();
    expect(abaAtiva()).toBe('timeline');
  });

  it('cliente sem contrato com regra de agenda não tem a aba', async () => {
    await montar({ config: { ...CONFIG, contratos: [{ ...CONTRATO, agendaRegra: {} }] } });
    expect(abaAulas()).toBeUndefined();
  });

  it('a aba fechada não lê a Agenda', async () => {
    await montar({ tab: 'timeline' });
    expect(abaAulas()).toBeTruthy();
    expect(fs.ativos).toEqual([]);
  });
});

describe('a aba Aulas', () => {
  it('mostra a regra, os fixos, a semana, as próximas e o histórico', async () => {
    await montar();
    expect(abaAtiva()).toBe('aulas');
    expect(fs.ativos.every(Boolean)).toBe(true);
    const texto = document.body.textContent;
    expect(texto).toContain('Pilates · 3 aulas por semana');
    expect(texto).toContain('Segunda 07:00');
    expect(texto).toContain('desde 02/11');
    expect(texto).toContain('Falta 2 horários fixos');
    // Segunda presente e quinta marcada.
    expect(texto).toContain('2 de 3');
    expect(texto).toContain('Quinta, 03/12 às 18:00');
    expect(texto).toContain('Segunda, 07/12 às 07:00');
    expect(texto).toContain('Presente');
    expect(texto).toContain('Cancelada fora do prazo');
    // A aba não repete o nome do aluno.
    expect(document.querySelector('[role="tabpanel"][id$="-content-aulas"]').textContent).not.toContain('Carla');
  });

  it('pôr fixo grava com a próxima aula do horário como início', async () => {
    await montar();
    await clicar(botao('Pôr horário fixo'));
    await clicar(botao('Qui'));
    const h2 = [...document.querySelectorAll('[aria-label="Horário"] button')].find((b) => b.textContent.startsWith('18:00'));
    expect(h2.textContent).toContain('4 vagas de fixo');
    await clicar(h2);
    await clicar(botao('Pôr horário fixo'));
    expect(escritas.gravadas).toHaveBeenCalledWith(expect.objectContaining({ gradeId: 'g1', horarioId: 'h2', desde: '2026-12-03' }));
    expect(escritas.porFixo).toHaveBeenCalledWith(expect.objectContaining({
      desde: '2026-12-03', aulasGravadas: ['ja-gravada'], aluno: { leadId: 'l1', nome: 'Carla Mendes' }, modalidadeNome: 'Pilates',
    }));
    expect(escritas.porFixo.mock.calls[0][0].horario.id).toBe('h2');
    expect(status()).toContain('Horário fixo posto: quinta às 18:00, a partir de 03/12.');
  });

  it('horário lotado de fixos fica desligado com "Sem vaga de fixo"', async () => {
    await montar();
    await clicar(botao('Pôr horário fixo'));
    await clicar(botao('Qui'));
    const h3 = [...document.querySelectorAll('[aria-label="Horário"] button')].find((b) => b.textContent.startsWith('19:00'));
    expect(h3.disabled).toBe(true);
    expect(h3.textContent).toContain('Sem vaga de fixo');
  });

  it('a aula lotada no início oferece o dia seguinte', async () => {
    escritas.porFixo.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'AULA_LOTADA', dia: '2026-12-03', proximoDia: '2026-12-10' }));
    await montar();
    await clicar(botao('Pôr horário fixo'));
    await clicar(botao('Qui'));
    const achar = () => [...document.querySelectorAll('[aria-label="Horário"] button')].find((b) => b.textContent.startsWith('18:00'));
    await clicar(achar());
    await clicar(botao('Pôr horário fixo'));
    expect(status()).toContain('A aula de 03/12 já está lotada. Comece o horário fixo em 10/12.');
    await clicar(botao('Pôr horário fixo'));
    expect(escritas.porFixo.mock.calls[1][0].desde).toBe('2026-12-10');
  });

  it('tirar pede confirmação e chama o tirarFixo', async () => {
    await montar();
    await clicar(botao('Tirar'));
    expect(document.body.textContent).toContain('Tirar o horário fixo de segunda às 07:00?');
    await clicar(botao('Tirar o horário'));
    expect(escritas.tirarFixo).toHaveBeenCalledWith(expect.objectContaining({ leadId: 'l1', modalidadeNome: 'Pilates' }));
    expect(escritas.tirarFixo.mock.calls[0][0].horario.id).toBe('h1');
  });

  it('cancelar fora do prazo avisa e grava com noPrazo false', async () => {
    await montar();
    await clicar(document.querySelector(`[data-cancelar="${QUI}"]`));
    expect(document.body.textContent).toContain('Fora do prazo de cancelamento');
    await clicar(botao('Cancelar a aula'));
    expect(escritas.cancelarReserva).toHaveBeenCalledWith(expect.objectContaining({ leadId: 'l1', noPrazo: false }));
    expect(escritas.cancelarReserva.mock.calls[0][0].aula.chave).toBe(QUI);
  });

  it('o erro da gravação vira frase, sem a mensagem crua', async () => {
    escritas.tirarFixo.mockRejectedValueOnce(Object.assign(new Error('FirebaseError: denied'), { code: 'permission-denied' }));
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await montar();
    await clicar(botao('Tirar'));
    await clicar(botao('Tirar o horário'));
    expect(status()).toContain('Não deu para gravar. Tente de novo.');
    expect(status()).not.toContain('denied');
    erro.mockRestore();
  });

  it('o professor vê tudo, sem botões de gravar', async () => {
    await montar({ appUser: PROFESSOR });
    expect(document.body.textContent).toContain('2 de 3');
    expect(botao('Tirar')).toBeUndefined();
    expect(botao('Pôr horário fixo')).toBeUndefined();
    expect(botao('Cancelar')).toBeUndefined();
  });
});
