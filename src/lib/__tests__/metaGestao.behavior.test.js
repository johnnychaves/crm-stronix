// @vitest-environment jsdom
// A Meta diária do consultor na STRONIX Gestão (views/meta): a tela, as janelas
// e o que cada uma grava. As contas têm os próprios testes; aqui o que importa é
// a ligação com o useMetaDiaria e com o desfechoDaMeta. O Firestore é falso.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { hrefFor } from '../routes.js';

const m = vi.hoisted(() => ({ aulas: [], freepasses: [], lead: null, novo: 0, vagas: {} }));
vi.mock('../firebase.js', async (original) => ({
  ...(await original()),
  appId: 'acad', db: {}, auth: {}, storage: {},
}));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  collection: (_db, ...p) => ({ path: p.join('/') }),
  doc: (col, ...rest) => {
    // doc(db, ...caminho) ou doc(coleção), que sorteia o id.
    if (rest.length > 1) return { path: rest.join('/'), id: rest.at(-1) };
    const id = rest[0] ?? `novo${++m.novo}`;
    return { path: `${col.path}/${id}`, id };
  },
  // O Remarcar relê o lead antes de gravar.
  // A vaga do horário de experimental (stronix_exp_vagas) sai de m.vagas.
  getDoc: async (ref) => (ref.path.includes('stronix_exp_vagas')
    ? { exists: () => Boolean(m.vagas[ref.id]), id: ref.id, data: () => m.vagas[ref.id] }
    : { exists: () => Boolean(m.lead), id: ref.id, data: () => m.lead }),
  query: (col) => ({ col }),
  where: () => ({}),
  onSnapshot: () => () => {},
  getDocs: async (q) => {
    const list = q.col.path.endsWith('stronix_freepass') ? m.freepasses : m.aulas;
    return { docs: list.map((r) => ({ id: r.id, data: () => r })) };
  },
  serverTimestamp: () => 'TS',
}));
const logInteractions = vi.fn(async () => []);
const logInteraction = vi.fn(async () => {});
vi.mock('../interactions.js', () => ({ logInteraction: (...a) => logInteraction(...a), logInteractions: (...a) => logInteractions(...a) }));
// O registro do Remarcar vai no lote do lead (rescheduleRecordWrites, de verdade):
// anota a aula nova que ele planeja.
const rescheduleRecordWrites = vi.fn();
vi.mock('../aulasWrites.js', async (original) => {
  const real = await original();
  return {
    ...real,
    applyOutcomeToAula: vi.fn(async () => {}),
    rescheduleRecordWrites: (...a) => { const r = real.rescheduleRecordWrites(...a); rescheduleRecordWrites(a[0], r); return r; },
  };
});
// Os registros dos horários (ao vivo na tela) são os mesmos da leitura do lead.
vi.mock('../../hooks/useRegistrosDosHorarios.js', () => ({
  useRegistrosDosHorarios: ({ enabled }) => ({ registros: enabled ? m.aulas : null, erro: null }),
}));
vi.mock('../dailyGoalHistory.js', () => ({ recordGoalHit: vi.fn(async () => true) }));
vi.mock('canvas-confetti', () => ({ default: () => {} }));

const { MetaGestao } = await import('../../views/meta/MetaGestao.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const CONSULTOR = { id: 'u2', name: 'Ana Consultora', role: 'consultant', tenantId: 'acad', authUid: 'auth-2', tenantModules: ['faltosos'] };
// Terça, 13/10/2026, 10h. A aula A foi hoje às 9h; a B é na quinta, 15/10, às 18h.
const NOW = new Date(2026, 9, 13, 10, 0);
const A_AT = new Date(2026, 9, 13, 9, 0);
const B_AT = new Date(2026, 9, 15, 18, 0);
const T_AULAS = { id: 't2', name: 'Pilates 2 aulas', modalidadeId: 'm1', kind: 'aulas', quantity: 2, padrao: true, ativo: true };
const FP = {
  id: 'f1', leadId: 'l1', kind: 'aulas', total: 2, aulas: 2, typeName: 'Pilates 2 aulas', modalidadeId: 'm1', modalidadeName: 'Pilates',
  status: 'correndo', startsAt: new Date(2026, 9, 13), endsAt: new Date(2026, 9, 15), contractAtStart: null,
};
const aulaRec = (id, at, over = {}) => ({ id, leadId: 'l1', type: 'aula', status: 'agendada', scheduledFor: at, modality: 'Pilates', freepassId: 'f1', professorId: 'p1', professorName: 'Leonardo', ...over });
const LEAD = {
  id: 'l1', name: 'Rafaela Souza', whatsapp: '11988887777', status: 'Agendado', createdAt: new Date(2026, 8, 1),
  consultantId: 'u2', consultantName: 'Ana Consultora', consultantAuthUid: 'auth-2',
  appointmentType: 'aula_experimental', appointmentScheduledFor: A_AT, nextFollowUp: A_AT, nextFollowUpType: 'Aula Experimental',
  appointmentModality: 'Pilates', appointmentProfessorId: 'p1', appointmentProfessorName: 'Leonardo', currentAulaId: 'A',
  freepassId: 'f1', freepassKind: 'aulas', freepassTotal: 2, freepassAulas: 2, freepassStatus: 'correndo', freepassContractAtStart: null,
};
const CONFIG = {
  modalities: [{ id: 'm1', name: 'Pilates' }], trialClassOptions: [1], units: [], metaWeekdays: [1, 2, 3, 4, 5],
  slaOverdueDays: 3, dailyVolumeTarget: 0, planos: [], contratos: [], contractThresholdDays: 30, renewalCheckpoints: [90, 60, 30],
  renewalGraceDays: 15, professores: [{ id: 'p1', nome: 'Leonardo', modalidadeIds: ['m1'] }], dores: [], freepassTypes: [T_AULAS],
};
const profile = { openProfile: () => {}, leadHref: (leadId) => hrefFor('acad', 'ficha', { leadId }), from: 'dailyGoal' };

let root = null;
async function montar(leads = LEAD, props = {}) {
  const lista = [leads].flat();
  const [lead] = lista;
  const config = CONFIG;
  m.lead = lead;
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/acad/meta-diaria'] },
      h(ToastContext.Provider, { value: toast },
        h(LeadProfileContext.Provider, { value: profile },
          h(GeneralConfigContext.Provider, { value: config },
            h(MetaGestao, {
              leads: lista, agendaLeads: [], interactions: [], appUser: CONSULTOR, statuses: [], db: {},
              usersList: [CONSULTOR], listenersActive: true, ...props,
            }))))));
  });
}
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  // Depois do Não compareceu: A fechou como falta; B segue pendente; C é a avulsa que o Remarcar grava.
  m.aulas = [aulaRec('A', A_AT, { status: 'no_show' }), aulaRec('B', B_AT)];
  m.freepasses = [FP];
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  logInteractions.mockClear();
  logInteraction.mockClear();
  rescheduleRecordWrites.mockClear();
  toast.error.mockClear();
  vi.useRealTimers();
});

const agora = () => document.querySelector('article[aria-label^="Agora"]');
const janela = () => document.querySelector('[role="dialog"]');
const digitar = async (el, v) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const noMenu = async (gatilho, item) => {
  await act(async () => { gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  await clicar([...document.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent.includes(item)));
  await act(async () => { await new Promise((r) => { setTimeout(r, 5); }); });
};
const CONTATO = { id: 'l2', name: 'Otávio Lins', whatsapp: '11977776666', status: 'Em conversa', createdAt: new Date(2026, 8, 1), consultantId: 'u2', consultantName: 'Ana Consultora', nextFollowUp: new Date(2026, 9, 13, 15, 0), nextFollowUpType: 'Mensagem', source: 'Google', nextFollowUpNote: 'Chamar depois do almoço.' };
const RENOVA = { id: 'l3', name: 'Lúcia Fontoura', whatsapp: '11966665555', status: 'Venda', lifecycleStage: 'cliente', lifecycleBucket: 'cliente', createdAt: new Date(2025, 8, 1), clienteSince: new Date(2025, 10, 1), consultantId: 'u2', currentContractId: 'c1', currentPlanName: 'Anual Pilates', currentContractStatus: 'ativo', currentContractEndsAt: new Date(2026, 10, 10) };

describe('a Meta diária da Gestão', () => {
  it('mostra o Agora com a frase, os fatos e as ações da aula, sem repetir a origem', async () => {
    await montar({ ...LEAD, source: 'Instagram', dor: 'Emagrecer', observation: 'Sai do trabalho às 13h.' });
    expect(agora().textContent).toContain('A aula experimental era às 09:00 e ainda está sem desfecho.');
    expect(agora().textContent).toContain('Sua última anotaçãoSai do trabalho às 13h.');
    expect(agora().textContent.match(/Instagram/g)).toHaveLength(1);
    expect(agora().querySelector('a').getAttribute('href')).toBe('/acad/ficha/l1');
    expect(document.body.textContent).toContain('Tarefas feitas hoje');
  });

  it('o Compareceu grava o desfecho pela regra da Meta', async () => {
    await montar();
    await clicar(botao('Compareceu'));
    const texto = JSON.stringify([...logInteraction.mock.calls, ...logInteractions.mock.calls].map((c) => c[3]));
    expect(texto).toContain('"dailyGoalCategory":"aula_hoje"');
    expect(texto).toContain('"appointmentOutcome":"attended"');
  });

  it('Remarcar abre no dia e horário, confere e grava a data nova', async () => {
    await montar();
    await noMenu(agora().querySelector('[aria-label="Mais ações"]'), 'Remarcar');
    expect(janela().textContent).toContain('Que dia e horário?');
    await clicar(janela().querySelector('[data-dia="2026-10-20"]'));
    await clicar(botao('10:00'));
    await clicar(botao('Continuar'));
    expect(janela().textContent).toContain('Leonardo');
    expect(janela().querySelector('[data-slot="freepass-line"]').textContent).not.toBe('');
    await clicar([...janela().querySelectorAll('button')].find((b) => b.textContent === 'Remarcar'));
    const [, lead, , itens] = logInteractions.mock.calls[0];
    expect(lead.id).toBe('l1');
    expect(itens[0]).toMatchObject({ type: 'daily_goal_done', dailyGoalCategory: 'aula_hoje', appointmentOutcome: 'rescheduled', volumeKind: 'aula_experimental' });
    expect(itens[0].rescheduledFor).toEqual(new Date(2026, 9, 20, 10, 0));
    expect(janela()).toBeNull();
  });

  it('Concluir o contato abre a janela no "Contato feito" e grava a marca', async () => {
    await montar(CONTATO);
    await clicar(botao('Concluir'));
    expect(janela().textContent).toContain('O contato foi feito?');
    expect(janela().textContent).toContain('Mensagem marcada para hoje às 15:00');
    await clicar([...janela().querySelectorAll('button')].find((b) => b.textContent === 'Concluir'));
    expect(logInteraction.mock.calls[0][3]).toMatchObject({ type: 'daily_goal_done', dailyGoalCategory: 'contato_hoje' });
    expect(janela()).toBeNull();
  });

  it('Reagendar pede o motivo e nasce em amanhã às 9h', async () => {
    await montar(CONTATO);
    await clicar(botao('Reagendar'));
    const confirmar = () => [...janela().querySelectorAll('button')].find((b) => b.textContent === 'Reagendar');
    await clicar(confirmar());
    expect(logInteractions).not.toHaveBeenCalled();
    expect(janela().textContent).toContain('Escreva o motivo do reagendamento.');
    expect(janela().querySelector('[data-dia="2026-10-13"]').disabled).toBe(true);
    await digitar(janela().querySelector('textarea'), 'Viajou');
    await clicar(confirmar());
    const [, , , itens] = logInteractions.mock.calls[0];
    expect(itens[0].text).toContain('Motivo do reagendamento: Viajou');
    expect(itens[1].rescheduledFor).toEqual(new Date(2026, 9, 14, 9, 0));
  });

  it('não vai renovar pede o motivo da lista e grava o nome dele', async () => {
    await montar(RENOVA);
    await clicar(botao('Concluir'));
    expect(janela().textContent).toContain('Anual Pilates');
    await clicar(botao('Não vai renovar'));
    await clicar(botao('Registrar perda'));
    expect(logInteractions).not.toHaveBeenCalled();
    await clicar(botao('Preço'));
    await clicar(botao('Registrar perda'));
    expect(logInteractions.mock.calls[0][3][0]).toMatchObject({ renewalOutcome: 'declined', renewalDeclineReason: 'Preço' });
  });

  it('a linha da fila traz a tarefa para o Agora, com o foco, e o Pular a devolve', async () => {
    await montar([LEAD, CONTATO]);
    expect(agora().getAttribute('aria-label')).toBe('Agora: Rafaela Souza');
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.includes('Fazer agora: Otávio')));
    expect(agora().getAttribute('aria-label')).toBe('Agora: Otávio Lins');
    expect(document.activeElement).toBe(agora());
    expect(botao('Voltar à ordem sugerida')).not.toBeNull();
    await clicar(botao('Pular por agora'));
    expect(agora().getAttribute('aria-label')).toBe('Agora: Rafaela Souza');
  });

  it('quem só olha não tem ação nenhuma', async () => {
    await montar([LEAD, CONTATO], { vendo: { ...CONSULTOR, name: 'Rafael Souza' }, appUser: { ...CONSULTOR, id: 'g', role: 'admin' } });
    expect(document.body.textContent).toContain('Você está só olhando a Meta de Rafael.');
    for (const b of ['Compareceu', 'Não compareceu', 'Conversar']) expect([...agora().querySelectorAll('button')].some((x) => x.textContent === b), b).toBe(false);
    expect(document.querySelector('[aria-label^="Compareceu:"]')).toBeNull();
  });

  it('com a base chegando, não diz que o dia está vazio', async () => {
    await montar([], { pronto: false });
    expect(document.body.textContent).toContain('Carregando a Meta de hoje');
    expect(document.body.textContent).not.toContain('está vazia');
  });
});
