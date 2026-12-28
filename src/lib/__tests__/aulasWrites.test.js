// Gravação no histórico de aulas (stronix_aulas) usada pelo Remarcar da Meta
// Diária e pelo assistente de agendamento da ficha. Sem Firebase de verdade:
// firebase/firestore e ../firebase.js são falsos, e os registros vivem num Map
// em memória. As gravações ficam anotadas em `updates` e `adds` e também valem
// no Map, para o teste do Dashboard CRM ler os registros como ficaram.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { appointmentsOf } from '../crm/appointments.js';
import { buildSchedulePatch } from '../schedulePatch.js';

const m = vi.hoisted(() => ({ docs: new Map(), updates: [], adds: [], recusar: false }));

vi.mock('../firebase.js', () => ({ appId: 'acad', AULAS_PATH: 'stronix_aulas', LEADS_PATH: 'stronix_leads' }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...p) => ({ path: p.join('/') }),
  // doc(coleção), sem id, sorteia um: aqui é sempre 'gerado'.
  doc: (a, ...p) => (p.length ? { path: p.join('/'), id: p[p.length - 1] } : { path: `${a.path}/gerado`, id: 'gerado' }),
  query: (col, ...filtros) => ({ col, filtros }),
  where: (campo, op, valor) => ({ campo, op, valor }),
  getDoc: async (ref) => {
    const d = m.docs.get(ref.id);
    return { exists: () => Boolean(d), data: () => d };
  },
  getDocs: async (q) => {
    const leadId = q.filtros.find((f) => f.campo === 'leadId')?.valor;
    const docs = [...m.docs.entries()]
      .filter(([, d]) => d.leadId === leadId)
      .map(([id, d]) => ({ id, data: () => d }));
    return { docs };
  },
  updateDoc: async (ref, patch) => {
    if (m.recusar) throw new Error('permission-denied');
    m.updates.push({ id: ref.id, patch });
    m.docs.set(ref.id, { ...m.docs.get(ref.id), ...patch });
  },
  addDoc: async (_col, data) => {
    if (m.recusar) throw new Error('permission-denied');
    m.adds.push(data);
    const id = m.adds.length === 1 ? 'novo' : `novo-${m.adds.length}`;
    m.docs.set(id, data);
    return { id };
  },
  serverTimestamp: () => 'TS',
}));

const { upsertScheduledAppointment, upsertScheduledAula, closeOpenAppointment, recordNewAppointment, markConvertingAula, clearAulaOutcome, rescheduleRecordWrites } = await import('../aulasWrites.js');
const { recordPlanFor } = await import('../aulas.js');

const DIA_VELHO = new Date('2026-10-01T21:00:00.000Z');
const DIA_NOVO = new Date('2026-10-06T21:00:00.000Z');
const lead = { id: 'lead-1', name: 'Mariana Souza', consultantId: 'u-ana', currentAulaId: 'a1' };

beforeEach(() => {
  m.docs.clear();
  m.updates.length = 0;
  m.adds.length = 0;
  m.recusar = false;
});

describe('upsertScheduledAppointment (visita)', () => {
  it('sem unidade no pedido, muda a data da visita aberta e mantém a unidade do registro', async () => {
    m.docs.set('v1', { type: 'visita', leadId: 'lead-1', status: 'agendada', unit: 'Centro', scheduledFor: DIA_VELHO });

    const id = await upsertScheduledAppointment({ db: {}, lead, type: 'visita', fields: { scheduledFor: DIA_NOVO } });

    expect(id).toBe('v1');
    expect(m.updates).toEqual([{ id: 'v1', patch: { scheduledFor: DIA_NOVO } }]);
    expect(m.adds).toEqual([]);
  });

  it('com unidade no pedido, grava a unidade junto, como o assistente da ficha', async () => {
    m.docs.set('v1', { type: 'visita', leadId: 'lead-1', status: 'agendada', unit: 'Centro', scheduledFor: DIA_VELHO });

    await upsertScheduledAppointment({ db: {}, lead, type: 'visita', fields: { unit: 'Zona Sul', scheduledFor: DIA_NOVO } });

    expect(m.updates).toEqual([{ id: 'v1', patch: { unit: 'Zona Sul', scheduledFor: DIA_NOVO } }]);
  });

  it('sem visita aberta, cria o registro, com unidade nula quando o pedido não traz', async () => {
    m.docs.set('v0', { type: 'visita', leadId: 'lead-1', status: 'no_show', scheduledFor: DIA_VELHO });

    const id = await upsertScheduledAppointment({ db: {}, lead, type: 'visita', fields: { scheduledFor: DIA_NOVO } });

    expect(id).toBe('novo');
    expect(m.updates).toEqual([]);
    expect(m.adds).toHaveLength(1);
    expect(m.adds[0]).toMatchObject({ type: 'visita', leadId: 'lead-1', status: 'agendada', unit: null, scheduledFor: DIA_NOVO, createdAt: 'TS' });
  });
});

describe('closeOpenAppointment', () => {
  it('fecha a visita aberta do lead com o status pedido e a hora do servidor', async () => {
    m.docs.set('v1', { type: 'visita', leadId: 'lead-1', status: 'agendada', scheduledFor: DIA_VELHO });

    const id = await closeOpenAppointment({ db: {}, lead, type: 'visita', status: 'no_show' });

    expect(id).toBe('v1');
    expect(m.updates).toEqual([{ id: 'v1', patch: { status: 'no_show', outcomeAt: 'TS' } }]);
  });

  it('não mexe em visita já resolvida nem na aula do lead', async () => {
    m.docs.set('v1', { type: 'visita', leadId: 'lead-1', status: 'attended', scheduledFor: DIA_VELHO });
    m.docs.set('a1', { type: 'aula', leadId: 'lead-1', status: 'agendada', scheduledFor: DIA_VELHO });

    const id = await closeOpenAppointment({ db: {}, lead, type: 'visita', status: 'cancelled' });

    expect(id).toBeNull();
    expect(m.updates).toEqual([]);
  });

  it('não fecha registro aberto de outra data: pode ser histórico antigo, como no applyOutcomeToAula', async () => {
    const leadDoDia = { ...lead, appointmentScheduledFor: DIA_NOVO };
    m.docs.set('v1', { type: 'visita', leadId: 'lead-1', status: 'agendada', scheduledFor: DIA_VELHO });
    m.docs.set('a1', { type: 'aula', leadId: 'lead-1', status: 'agendada', scheduledFor: DIA_VELHO });

    expect(await closeOpenAppointment({ db: {}, lead: leadDoDia, type: 'visita', status: 'no_show' })).toBeNull();
    expect(await closeOpenAppointment({ db: {}, lead: leadDoDia, type: 'aula', status: 'cancelled' })).toBeNull();
    expect(m.updates).toEqual([]);

    m.docs.set('v1', { type: 'visita', leadId: 'lead-1', status: 'agendada', scheduledFor: DIA_NOVO });
    expect(await closeOpenAppointment({ db: {}, lead: leadDoDia, type: 'visita', status: 'no_show' })).toBe('v1');
  });

  it('fecha a aula do currentAulaId só quando ela ainda está agendada', async () => {
    m.docs.set('a1', { type: 'aula', leadId: 'lead-1', status: 'agendada', scheduledFor: DIA_VELHO });
    expect(await closeOpenAppointment({ db: {}, lead, type: 'aula', status: 'cancelled' })).toBe('a1');
    expect(m.updates).toEqual([{ id: 'a1', patch: { status: 'cancelled', outcomeAt: 'TS' } }]);

    m.updates.length = 0;
    m.docs.set('a1', { type: 'aula', leadId: 'lead-1', status: 'no_show', scheduledFor: DIA_VELHO });
    expect(await closeOpenAppointment({ db: {}, lead, type: 'aula', status: 'no_show' })).toBeNull();
    expect(m.updates).toEqual([]);
  });
});

// O assistente de agendamento da ficha (handleWizardConfirm) grava o registro
// por aqui, na regra do Remarcar da Meta Diária (recordPlanFor, em aulas.js).
describe('recordNewAppointment: o registro do agendamento novo do assistente', () => {
  // Setembro e outubro no horário local, como o Dashboard CRM conta.
  const SET_28 = new Date(2026, 8, 28, 18, 0);
  const OUT_06 = new Date(2026, 9, 6, 18, 0);
  const comVisita = (extra = {}) => ({
    ...lead, appointmentType: 'visita', appointmentScheduledFor: SET_28, appointmentUnit: 'Centro', ...extra,
  });
  const visita = (extra = {}) => ({ type: 'visita', leadId: 'lead-1', status: 'agendada', unit: 'Centro', scheduledFor: SET_28, ...extra });
  const novaVisita = { unit: 'Centro', scheduledFor: OUT_06 };
  const novaAula = { professorId: 'p1', professorName: 'Carla Dias', soloTraining: false, modality: 'Pilates', scheduledFor: OUT_06 };

  it('visita com "Não veio" e outra visita em outro dia: a que faltou fecha como falta, e a data nova abre outro registro', async () => {
    m.docs.set('v1', visita());

    const aulaId = await recordNewAppointment({ db: {}, lead: comVisita({ appointmentOutcome: 'no_show' }), appointmentType: 'visita', fields: novaVisita });

    expect(m.updates).toEqual([{ id: 'v1', patch: { status: 'no_show', outcomeAt: 'TS' } }]);
    expect(m.adds).toHaveLength(1);
    expect(m.adds[0]).toMatchObject({ type: 'visita', leadId: 'lead-1', status: 'agendada', unit: 'Centro', scheduledFor: OUT_06 });
    expect(m.docs.get('v1')).toMatchObject({ status: 'no_show', scheduledFor: SET_28 });
    // A visita não mexe no ponteiro da aula.
    expect(aulaId).toBe('a1');
  });

  it('visita com "Compareceu" e outra visita: a que aconteceu fecha como compareceu', async () => {
    m.docs.set('v1', visita());

    await recordNewAppointment({ db: {}, lead: comVisita({ appointmentOutcome: 'attended' }), appointmentType: 'visita', fields: novaVisita });

    expect(m.docs.get('v1')).toMatchObject({ status: 'attended', scheduledFor: SET_28 });
    expect(m.adds).toHaveLength(1);
  });

  it('visita sem desfecho remarcada: o registro em aberto só muda de data, como antes', async () => {
    m.docs.set('v1', visita());

    await recordNewAppointment({ db: {}, lead: comVisita(), appointmentType: 'visita', fields: novaVisita });

    expect(m.updates).toEqual([{ id: 'v1', patch: { unit: 'Centro', scheduledFor: OUT_06 } }]);
    expect(m.adds).toEqual([]);
  });

  it('o mesmo horário com o desfecho marcado antes da hora: o registro continua em aberto e é o mesmo', async () => {
    m.docs.set('v1', visita());

    await recordNewAppointment({
      db: {}, lead: comVisita({ appointmentOutcome: 'no_show' }), appointmentType: 'visita', fields: { unit: 'Centro', scheduledFor: new Date(SET_28) },
    });

    expect(m.docs.get('v1')).toMatchObject({ status: 'agendada' });
    expect(m.adds).toEqual([]);
  });

  it('visita trocada por aula: a visita fecha como cancelada, e o lead passa a apontar para a aula nova', async () => {
    m.docs.set('v1', visita());

    const aulaId = await recordNewAppointment({ db: {}, lead: comVisita({ currentAulaId: null }), appointmentType: 'aula_experimental', fields: novaAula });

    expect(m.docs.get('v1')).toMatchObject({ status: 'cancelled' });
    expect(aulaId).toBe('novo');
    expect(m.docs.get('novo')).toMatchObject({ type: 'aula', status: 'agendada', professorId: 'p1', modality: 'Pilates', scheduledFor: OUT_06 });
  });

  it('visita com "Compareceu" trocada por aula: a visita fecha como compareceu, e não como cancelada', async () => {
    m.docs.set('v1', visita());

    await recordNewAppointment({
      db: {}, lead: comVisita({ appointmentOutcome: 'attended', currentAulaId: null }), appointmentType: 'aula_experimental', fields: novaAula,
    });

    expect(m.docs.get('v1')).toMatchObject({ status: 'attended' });
  });

  it('aula trocada por visita: a aula do currentAulaId fecha como cancelada, e o ponteiro continua o do lead', async () => {
    m.docs.set('a1', { type: 'aula', leadId: 'lead-1', status: 'agendada', scheduledFor: SET_28 });
    const comAula = { ...lead, appointmentType: 'aula_experimental', appointmentScheduledFor: SET_28 };

    const aulaId = await recordNewAppointment({ db: {}, lead: comAula, appointmentType: 'visita', fields: novaVisita });

    expect(m.docs.get('a1')).toMatchObject({ status: 'cancelled' });
    expect(m.adds[0]).toMatchObject({ type: 'visita', scheduledFor: OUT_06 });
    expect(aulaId).toBe('a1');
  });

  it('aula com "Não veio" que não chegou ao registro: fecha como falta, e a aula nova nasce noutro registro', async () => {
    m.docs.set('a1', { type: 'aula', leadId: 'lead-1', status: 'agendada', scheduledFor: SET_28 });
    const comAula = { ...lead, appointmentType: 'aula_experimental', appointmentScheduledFor: SET_28, appointmentOutcome: 'no_show' };

    const aulaId = await recordNewAppointment({ db: {}, lead: comAula, appointmentType: 'aula_experimental', fields: novaAula });

    expect(m.docs.get('a1')).toMatchObject({ status: 'no_show', scheduledFor: SET_28 });
    expect(aulaId).toBe('novo');
  });

  it('mensagem e ligação não mexem em registro', async () => {
    m.docs.set('v1', visita());

    expect(await recordNewAppointment({ db: {}, lead: comVisita({ appointmentOutcome: 'no_show' }), appointmentType: null, fields: { scheduledFor: OUT_06 } }))
      .toBe('a1');
    expect(m.updates).toEqual([]);
    expect(m.adds).toEqual([]);
  });

  it('gravação recusada não derruba o agendamento: cada falha vai para o console e o ponteiro da aula fica o do lead', async () => {
    m.docs.set('v1', visita());
    m.recusar = true;
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(recordNewAppointment({
      db: {}, lead: comVisita({ appointmentOutcome: 'no_show' }), appointmentType: 'aula_experimental', fields: novaAula,
    })).resolves.toBe('a1');
    expect(erro.mock.calls.map(([texto]) => texto)).toEqual(['closeOpenAppointment falhou', 'upsertScheduledAula falhou']);
    erro.mockRestore();
  });

  // O que o Johnny pediu: agendar de novo depois de um desfecho não apaga o
  // desfecho do painel. O lead depois do assistente é o do buildSchedulePatch,
  // e os registros chegam ao painel como o useCrmSources entrega.
  it.each([
    ['a falta', 'no_show', { missed: 1, came: 0 }],
    ['o comparecimento', 'attended', { missed: 0, came: 1 }]
  ])('Dashboard CRM: %s de setembro continua em setembro depois de agendar de novo em outubro', async (_, appointmentOutcome, setembro) => {
    m.docs.set('v1', visita());
    const antes = comVisita({ appointmentOutcome });

    const currentAulaId = await recordNewAppointment({ db: {}, lead: antes, appointmentType: 'visita', fields: novaVisita });
    const depois = { ...antes, ...buildSchedulePatch({ typeLabel: 'Visita', date: OUT_06, unidade: 'Centro', currentAulaId }) };

    const registros = [...m.docs.entries()].map(([id, d]) => ({ id, ...d }));
    const noMes = (start, end) => appointmentsOf(registros, { start, end, leadOf: () => depois, inScope: () => true });
    expect(noMes(new Date(2026, 8, 1), new Date(2026, 9, 1))).toMatchObject({ total: 1, pending: 0, ...setembro });
    expect(noMes(new Date(2026, 9, 1), new Date(2026, 10, 1))).toMatchObject({ total: 1, missed: 0, came: 0, pending: 1 });
  });
});

describe('freepassId no registro de aula', () => {
  const base = { professorId: 'p1', professorName: 'Carla', soloTraining: false, modality: 'Pilates', scheduledFor: DIA_NOVO };

  it('mover sem freepassId no pedido não mexe no campo do registro', async () => {
    m.docs.set('a1', { type: 'aula', leadId: 'lead-1', status: 'agendada', freepassId: 'fp1' });
    await upsertScheduledAppointment({ db: {}, lead, fields: base });
    expect('freepassId' in m.updates[0].patch).toBe(false);
  });
  it('mover com freepassId null tira a aula do freepass', async () => {
    m.docs.set('a1', { type: 'aula', leadId: 'lead-1', status: 'agendada', freepassId: 'fp1' });
    await upsertScheduledAppointment({ db: {}, lead, fields: { ...base, freepassId: null } });
    expect(m.updates[0].patch.freepassId).toBeNull();
  });
  it('mover com id grava o id', async () => {
    m.docs.set('a1', { type: 'aula', leadId: 'lead-1', status: 'agendada' });
    await upsertScheduledAppointment({ db: {}, lead, fields: { ...base, freepassId: 'fp2' } });
    expect(m.updates[0].patch.freepassId).toBe('fp2');
  });
  it('criar grava o id ou null', async () => {
    const semAula = { ...lead, currentAulaId: null };
    await upsertScheduledAppointment({ db: {}, lead: semAula, fields: { ...base, freepassId: 'fp3' } });
    await upsertScheduledAppointment({ db: {}, lead: semAula, fields: base });
    expect(m.adds[0].freepassId).toBe('fp3');
    expect(m.adds[1].freepassId).toBeNull();
  });
  it('recordNewAppointment com fresh cria registro novo sem fechar nem mover a aula pendente', async () => {
    m.docs.set('a1', { type: 'aula', leadId: 'lead-1', status: 'agendada', scheduledFor: DIA_VELHO });
    const id = await recordNewAppointment({
      db: {}, lead: { ...lead, appointmentType: 'aula_experimental', appointmentScheduledFor: DIA_VELHO },
      appointmentType: 'aula_experimental', fields: { ...base, freepassId: 'fp1' }, fresh: true,
    });
    expect(id).toBe('novo');
    expect(m.updates).toHaveLength(0);
    expect(m.adds[0]).toMatchObject({ type: 'aula', leadId: 'lead-1', status: 'agendada', freepassId: 'fp1', createdAt: 'TS', consultantId: 'u-ana' });
  });
  it('fresh em visita é ignorado', async () => {
    m.docs.set('v1', { type: 'visita', leadId: 'lead-1', status: 'agendada', unit: 'Centro', scheduledFor: DIA_VELHO });
    await recordNewAppointment({
      db: {}, lead: { ...lead, appointmentType: 'visita', appointmentScheduledFor: DIA_VELHO },
      appointmentType: 'visita', fields: { unit: 'Centro', scheduledFor: DIA_NOVO }, fresh: true,
    });
    expect(m.adds).toHaveLength(0);
    expect(m.updates[0].id).toBe('v1');
  });
  it('fresh com gravação recusada devolve o ponteiro do lead', async () => {
    m.recusar = true;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const id = await recordNewAppointment({ db: {}, lead, appointmentType: 'aula_experimental', fields: base, fresh: true });
    expect(id).toBe('a1');
    spy.mockRestore();
  });
});

describe('markConvertingAula grava o professor do lead pelo histórico', () => {
  it('troca de professor grava o histórico no lead', async () => {
    m.docs.set('lead-1', { name: 'Ana', professorId: 'p0', professorName: 'Bruno' });
    m.docs.set('aula-1', { leadId: 'lead-1', type: 'aula', status: 'attended', professorId: 'p1', professorName: 'Heloísa', scheduledFor: new Date('2026-12-01T18:00:00Z') });

    await markConvertingAula({ db: {}, leadId: 'lead-1' });

    const doLead = m.updates.find((u) => u.id === 'lead-1');
    expect(doLead.patch).toEqual({
      professorId: 'p1',
      professorName: 'Heloísa',
      professorHistory: [{ professorId: 'p0', since: null }, { professorId: 'p1', since: expect.any(Date) }],
    });
  });

  it('quem treina sem professor continua sem, mesmo com a aula de um', async () => {
    m.docs.set('lead-1', { name: 'Ana', professorId: null, professorName: null, semProfessor: true });
    m.docs.set('aula-1', { leadId: 'lead-1', type: 'aula', status: 'attended', professorId: 'p1', professorName: 'Heloísa', scheduledFor: new Date('2026-12-01T18:00:00Z') });
    await markConvertingAula({ db: {}, leadId: 'lead-1' });
    expect(m.docs.get('lead-1')).toMatchObject({ professorId: null, semProfessor: true });
    expect(m.docs.get('aula-1').converted).toBe(true);
  });

  it('o mesmo professor não regrava o lead', async () => {
    m.docs.set('lead-1', { name: 'Ana', professorId: 'p1', professorName: 'Heloísa' });
    m.docs.set('aula-1', { leadId: 'lead-1', type: 'aula', status: 'attended', professorId: 'p1', professorName: 'Heloísa', scheduledFor: new Date('2026-12-01T18:00:00Z') });

    await markConvertingAula({ db: {}, leadId: 'lead-1' });

    expect(m.updates.find((u) => u.id === 'lead-1')).toBeUndefined();
    expect(m.updates.find((u) => u.id === 'aula-1').patch).toMatchObject({ converted: true });
  });
});

// Review de 01/12/2026: o desfazer do desfecho voltava a aula do
// currentAulaId para 'agendada' sem conferir a data, e apagava o desfecho de
// uma aula antiga quando o currentAulaId tinha ficado para trás.
describe('clearAulaOutcome confere a data, como o applyOutcomeToAula', () => {
  it('a aula do mesmo horário volta para agendada', async () => {
    m.docs.set('a1', { type: 'aula', leadId: 'lead-1', status: 'attended', scheduledFor: DIA_NOVO });
    await clearAulaOutcome({ db: {}, lead: { ...lead, appointmentScheduledFor: DIA_NOVO } });
    expect(m.updates).toEqual([{ id: 'a1', patch: { status: 'agendada', outcomeAt: null } }]);
  });

  it('a aula de outro dia fica com o desfecho dela', async () => {
    m.docs.set('a1', { type: 'aula', leadId: 'lead-1', status: 'attended', scheduledFor: DIA_VELHO });
    await clearAulaOutcome({ db: {}, lead: { ...lead, appointmentScheduledFor: DIA_NOVO } });
    expect(m.updates).toEqual([]);
  });
});

// Review de 01/12/2026 (G3): o Remarcar da Meta gravava o registro em
// gravações soltas antes do lote do lead, e uma falha no lote deixava um
// registro a mais. O rescheduleRecordWrites planeja o mesmo sobre os registros
// lidos, para o registro entrar no lote. Cada caso roda o caminho antigo
// (closeOpenAppointment e os upserts) e o novo, e os registros têm de ficar iguais.
describe('rescheduleRecordWrites faz o mesmo que as gravações soltas do Remarcar', () => {
  const lidos = () => [...m.docs.entries()].filter(([, d]) => d.leadId === 'lead-1').map(([id, d]) => ({ id, ...d }));
  const batchFalso = () => ({
    set: (ref, data) => m.docs.set(ref.id, data),
    update: (ref, patch) => m.docs.set(ref.id, { ...m.docs.get(ref.id), ...patch }),
  });

  async function caminhoAntigo(l, { type, at, afterNoShow = false, aula, visita }) {
    const plan = recordPlanFor(l, { type, at, afterNoShow });
    if (plan.close) await closeOpenAppointment({ db: {}, lead: l, ...plan.close });
    let currentAulaId = l.currentAulaId || null;
    if (aula) currentAulaId = await upsertScheduledAula({ db: {}, lead: l, fields: aula });
    if (plan.upsertVisita) await upsertScheduledAppointment({ db: {}, lead: l, type: 'visita', fields: visita });
    return currentAulaId;
  }

  function caminhoNovo(l, { type, at, afterNoShow = false, aula, visita }) {
    const r = rescheduleRecordWrites({
      db: {}, lead: l, plan: recordPlanFor(l, { type, at, afterNoShow }), records: lidos(),
      aula: aula || null, visita: aula ? null : visita,
    });
    r.apply(batchFalso());
    return r.currentAulaId;
  }

  async function comparar(inicio, l, pedido) {
    m.docs.clear(); for (const [id, d] of inicio) m.docs.set(id, { ...d });
    const idAntigo = await caminhoAntigo(l, pedido);
    const antigo = new Map([...m.docs].map(([id, d]) => [id === 'novo' ? 'NOVO' : id, d]));
    m.docs.clear(); for (const [id, d] of inicio) m.docs.set(id, { ...d });
    const idNovo = caminhoNovo(l, pedido);
    const novo = new Map([...m.docs].map(([id, d]) => [id === 'gerado' ? 'NOVO' : id, d]));
    expect(novo).toEqual(antigo);
    expect(idNovo === 'gerado' ? 'NOVO' : idNovo).toBe(idAntigo === 'novo' ? 'NOVO' : idAntigo);
    return novo;
  }

  it('visita remarcada sem desfecho: move a visita aberta e mantém a unidade', async () => {
    const l = { ...lead, currentAulaId: null, appointmentType: 'visita', appointmentScheduledFor: DIA_VELHO };
    const docs = await comparar([['v1', { type: 'visita', leadId: 'lead-1', status: 'agendada', unit: 'Centro', scheduledFor: DIA_VELHO }]], l,
      { type: 'visita', at: DIA_NOVO, visita: { scheduledFor: DIA_NOVO } });
    expect(docs.get('v1')).toMatchObject({ status: 'agendada', unit: 'Centro', scheduledFor: DIA_NOVO });
    expect(docs.size).toBe(1);
  });

  it('visita que teve "Compareceu" e ganha outra data: fecha a antiga e abre outra', async () => {
    const l = { ...lead, currentAulaId: null, appointmentType: 'visita', appointmentScheduledFor: DIA_VELHO, appointmentOutcome: 'attended' };
    const docs = await comparar([['v1', { type: 'visita', leadId: 'lead-1', status: 'agendada', scheduledFor: DIA_VELHO }]], l,
      { type: 'visita', at: DIA_NOVO, visita: { scheduledFor: DIA_NOVO } });
    expect(docs.get('v1').status).toBe('attended');
    expect(docs.get('NOVO')).toMatchObject({ type: 'visita', status: 'agendada', scheduledFor: DIA_NOVO });
  });

  it('troca de visita para aula: a visita fecha como cancelada e a aula nasce', async () => {
    const l = { ...lead, currentAulaId: null, appointmentType: 'visita', appointmentScheduledFor: DIA_VELHO };
    const docs = await comparar([['v1', { type: 'visita', leadId: 'lead-1', status: 'agendada', scheduledFor: DIA_VELHO }]], l,
      { type: 'aula_experimental', at: DIA_NOVO, aula: { modality: 'Pilates', professorId: 'p1', professorName: 'Leo', scheduledFor: DIA_NOVO } });
    expect(docs.get('v1').status).toBe('cancelled');
    expect(docs.get('NOVO')).toMatchObject({ status: 'agendada', modality: 'Pilates', scheduledFor: DIA_NOVO });
  });

  it('próxima tentativa depois do "Não veio": a aula aberta fecha como falta e a nova nasce', async () => {
    const l = { ...lead, appointmentType: 'aula_experimental', appointmentScheduledFor: DIA_VELHO };
    const docs = await comparar([['a1', { type: 'aula', leadId: 'lead-1', status: 'agendada', scheduledFor: DIA_VELHO }]], l,
      { type: 'aula_experimental', at: DIA_NOVO, afterNoShow: true, aula: { modality: 'Pilates', scheduledFor: DIA_NOVO } });
    expect(docs.get('a1').status).toBe('no_show');
    expect(docs.get('NOVO')).toMatchObject({ status: 'agendada', scheduledFor: DIA_NOVO });
  });

  it('registro aberto de outra data não é fechado', async () => {
    const l = { ...lead, currentAulaId: null, appointmentType: 'visita', appointmentScheduledFor: DIA_NOVO, appointmentOutcome: 'no_show' };
    const docs = await comparar([['v1', { type: 'visita', leadId: 'lead-1', status: 'agendada', scheduledFor: DIA_VELHO }]], l,
      { type: 'visita', at: new Date('2026-10-09T21:00:00.000Z'), visita: { scheduledFor: new Date('2026-10-09T21:00:00.000Z') } });
    expect(docs.get('v1').status).toBe('agendada');
  });

  it('não grava nada até o apply: o registro só vai no lote de quem chama', () => {
    m.docs.set('v1', { type: 'visita', leadId: 'lead-1', status: 'agendada', scheduledFor: DIA_VELHO });
    const l = { ...lead, currentAulaId: null, appointmentType: 'visita', appointmentScheduledFor: DIA_VELHO };
    const r = rescheduleRecordWrites({ db: {}, lead: l, plan: recordPlanFor(l, { type: 'visita', at: DIA_NOVO }), records: lidos(), visita: { scheduledFor: DIA_NOVO } });
    expect(m.docs.get('v1').scheduledFor).toBe(DIA_VELHO);
    expect(m.updates).toEqual([]);
    expect(m.adds).toEqual([]);
    // Os registros devolvidos já são os de depois, para o freepass recontar.
    expect(r.records.find((x) => x.id === 'v1').scheduledFor).toBe(DIA_NOVO);
  });
});
