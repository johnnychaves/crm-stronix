// @vitest-environment jsdom
// O Remarcar da Meta com o módulo Stronix 2.0 (decisão do Johnny, 27/11/2026):
// o lead mostra sempre o compromisso pendente mais cedo. O caso: freepass de 2
// aulas, terça A e quinta B; falta na terça e a próxima tentativa, na terça
// seguinte, vira avulsa (o freepass está cheio). O lead passa a apontar para a
// quinta (B), e não para a avulsa, senão B sumiria da Agenda de hoje na quinta.
// A tela é a de verdade (DailyGoalView), e o Firestore é falso: as gravações
// do registro e da interação só anotam a chamada.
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

const { DailyGoalView } = await import('../../views/DailyGoalView.jsx');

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
async function montar(lead = LEAD, config = CONFIG) {
  m.lead = lead;
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/acad/meta-diaria'] },
      h(ToastContext.Provider, { value: toast },
        h(LeadProfileContext.Provider, { value: profile },
          h(GeneralConfigContext.Provider, { value: config },
            h(DailyGoalView, {
              leads: [lead], agendaLeads: [lead], interactions: [], appUser: CONSULTOR, statuses: [], db: {},
              usersList: [CONSULTOR], listenersActive: true,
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

describe('o Remarcar da Meta aponta o lead para o compromisso pendente mais cedo', () => {
  it('falta na aula A e próxima tentativa avulsa na terça seguinte: o lead aponta para a aula B do freepass', async () => {
    await montar();
    const agora = document.querySelector('article[aria-label^="Agora"]');
    await clicar([...agora.querySelectorAll('button')].find((b) => b.textContent.includes('Não compareceu')));
    // O "Agendar próxima tentativa" abre com o freepass cheio: a aula fica avulsa.
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    await act(async () => { await Promise.resolve(); });
    expect(document.body.textContent).toContain('Aula avulsa: o freepass já tem as 2 aulas');
    await clicar(botao('Em 7 dias'));
    await clicar(botao('Agendar tentativa'));

    // O registro da tentativa nasce avulso (fora do freepass).
    const [pedido, planejado] = rescheduleRecordWrites.mock.calls[0];
    expect(pedido.aula).toMatchObject({ freepassId: null, scheduledFor: new Date(2026, 9, 20, 9, 0) });
    expect(planejado.records.find((r) => r.id === planejado.currentAulaId)).toMatchObject({ status: 'agendada', freepassId: null });
    // O Não compareceu também grava por logInteractions; o Remarcar é a última chamada.
    const [, , , payloads, leadUpdate] = logInteractions.mock.calls.at(-1);
    // A interação fala da tentativa marcada; o lead aponta para a B.
    expect(payloads[0].text).toContain('20/10/2026');
    expect(leadUpdate).toMatchObject({
      currentAulaId: 'B', appointmentType: 'aula_experimental', appointmentScheduledFor: B_AT, nextFollowUp: B_AT,
      appointmentOutcome: null, appointmentProfessorId: 'p1', nextFollowUpNote: null,
    });
    // O dono da tarefa não muda no Remarcar.
    expect(leadUpdate).not.toHaveProperty('appointmentOwnerId');
  });

  it('sem o módulo, o lead aponta para a tentativa marcada, como antes', async () => {
    CONSULTOR.tenantModules = [];
    try {
      await montar();
      const agora = document.querySelector('article[aria-label^="Agora"]');
      await clicar([...agora.querySelectorAll('button')].find((b) => b.textContent.includes('Não compareceu')));
      await clicar(botao('Em 7 dias'));
      await clicar(botao('Agendar tentativa'));
      const leadUpdate = logInteractions.mock.calls.at(-1)[4];
      const { currentAulaId } = rescheduleRecordWrites.mock.calls[0][1];
      expect(currentAulaId).not.toBe('A');
      expect(leadUpdate).toMatchObject({ currentAulaId, appointmentScheduledFor: new Date(2026, 9, 20, 9, 0) });
    } finally {
      CONSULTOR.tenantModules = ['faltosos'];
    }
  });
});

// Review de 01/12/2026 (G3 e G7). O registro da tentativa entra no mesmo lote
// do lead: se o lote falhar, nada fica gravado. E a janela aberta enquanto
// outra aba mudava o agendamento não grava por cima.
describe('o Remarcar grava o registro no lote do lead e confere o lead antes', () => {
  async function naoVeioEAgenda() {
    await montar();
    const agora = document.querySelector('article[aria-label^="Agora"]');
    await clicar([...agora.querySelectorAll('button')].find((b) => b.textContent.includes('Não compareceu')));
    await clicar(botao('Em 7 dias'));
  }

  it('o registro novo e o fechamento da aula vão no gancho do lote, e não em gravações soltas', async () => {
    await naoVeioEAgenda();
    await clicar(botao('Agendar tentativa'));
    const extra = logInteractions.mock.calls.at(-1)[5];
    const gravados = [];
    extra({ set: (ref, data) => gravados.push(['set', ref.path, data]), update: (ref, data) => gravados.push(['update', ref.path, data]) });
    const novaAula = gravados.find(([op, path]) => op === 'set' && path.includes('stronix_aulas'));
    expect(novaAula[2]).toMatchObject({ leadId: 'l1', status: 'agendada', scheduledFor: new Date(2026, 9, 20, 9, 0), createdAt: 'TS' });
  });

  it('o agendamento mudou em outra aba com a janela aberta: recusa e não grava', async () => {
    await naoVeioEAgenda();
    const chamadas = logInteractions.mock.calls.length;
    // Outra aba remarcou a aula para outro dia enquanto o pop-up estava aberto.
    m.lead = { ...LEAD, appointmentScheduledFor: new Date(2026, 9, 16, 8, 0), nextFollowUp: new Date(2026, 9, 16, 8, 0), currentAulaId: 'Z' };
    await clicar(botao('Agendar tentativa'));
    expect(logInteractions.mock.calls.length).toBe(chamadas);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('mudou enquanto a janela estava aberta'));
  });

  it('depois do "Não veio" o desfecho gravado não conta como mudança', async () => {
    await naoVeioEAgenda();
    m.lead = { ...LEAD, appointmentOutcome: 'no_show' };
    await clicar(botao('Agendar tentativa'));
    expect(logInteractions.mock.calls.at(-1)[3][0].text).toContain('Próxima tentativa');
  });
});

// Review de 01/12/2026: um contato de verdade delegado ao Bruno ficou guardado
// no lead. O "Quando voltar a falar?" depois do Compareceu gravava a data nova
// sem tirar o dono, e o contato que a Ana escolheu ia para a Meta do Bruno.
describe('o "Quando voltar a falar?" depois do desfecho', () => {
  it('grava o contato novo para o dono do lead, sem o dono do contato antigo', async () => {
    const delegado = { ...LEAD, nextFollowUp: new Date(2026, 9, 14, 10, 0), nextFollowUpType: 'Mensagem', nextFollowUpOwnerId: 'bruno', nextFollowUpOwnerName: 'Bruno' };
    await montar(delegado);
    const agora = document.querySelector('article[aria-label^="Agora"]');
    await clicar([...agora.querySelectorAll('button')].find((b) => b.textContent.includes('Compareceu')));
    await clicar(botao('Em 7 dias'));
    await clicar(botao('Agendar contato'));
    const patch = logInteraction.mock.calls.at(-1)[4];
    expect(patch).toMatchObject({ nextFollowUpOwnerId: null, nextFollowUpOwnerName: null });
  });
});

// Horários de aula experimental, entrega 3 (10/12/2026): com horário da
// modalidade, a próxima tentativa escolhe da lista, e a vaga vai no lote, com
// o id fixo do horário, do dia e do número, apontando para o registro novo.
describe('o Remarcar com horário de aula experimental', () => {
  // Terças às 9h (a de hoje já passou).
  const HORARIOS = [{ id: 'he_terca09', diaSemana: 2, inicio: '09:00', duracaoMin: 60, vagas: 2, modalidadeIds: ['m1'] }];
  const COM_HORARIOS = { ...CONFIG, horariosExperimental: HORARIOS };

  async function naoVeio() {
    await montar(LEAD, COM_HORARIOS);
    const agora = document.querySelector('article[aria-label^="Agora"]');
    await clicar([...agora.querySelectorAll('button')].find((b) => b.textContent.includes('Não compareceu')));
    await act(async () => { await Promise.resolve(); });
  }

  it('escolhe a terça seguinte às 9h e grava a vaga 1 no mesmo lote', async () => {
    m.vagas = {};
    await naoVeio();
    expect(document.querySelector('[data-slot="horarios"]')).not.toBeNull();
    const as9 = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === '09:00, 2 vagas');
    await clicar(as9);
    await clicar(botao('Agendar tentativa'));
    const [, planejado] = rescheduleRecordWrites.mock.calls[0];
    const extra = logInteractions.mock.calls.at(-1)[5];
    const gravados = [];
    extra({ set: (ref, data) => gravados.push(['set', ref.path, data]), update: (ref, data) => gravados.push(['update', ref.path, data]) });
    const vaga = gravados.find(([, path]) => path.includes('stronix_exp_vagas'));
    expect(vaga[1]).toContain('he_terca09_2026-10-20_1');
    expect(vaga[2]).toMatchObject({ horarioId: 'he_terca09', dia: '2026-10-20', n: 1, aulaId: planejado.currentAulaId, inicio: new Date(2026, 9, 20, 9, 0), porUid: 'auth-2' });
  });

  it('o horário que encheu enquanto a janela estava aberta não grava', async () => {
    await naoVeio();
    const as9 = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === '09:00, 2 vagas');
    await clicar(as9);
    const chamadas = logInteractions.mock.calls.length;
    // Duas pessoas levaram as duas vagas no meio.
    const outra = (id) => ({ id, leadId: 'x', type: 'aula', status: 'agendada', modality: 'Pilates', scheduledFor: new Date(2026, 9, 20, 9, 0) });
    m.aulas = [...m.aulas, outra('X1'), outra('X2')];
    await clicar(botao('Agendar tentativa'));
    expect(logInteractions.mock.calls.length).toBe(chamadas);
    expect(toast.warning).toHaveBeenCalledWith('Esse horário acabou de ser ocupado. Escolha outro.');
    m.aulas = m.aulas.filter((r) => !r.id.startsWith('X'));
  });
});
