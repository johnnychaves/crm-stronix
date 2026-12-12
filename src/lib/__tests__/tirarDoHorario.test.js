// Tirar alguém de um horário de aula experimental ou de visita pela Agenda
// diária (Johnny, 10/12/2026: "Não consigo remover a pessoa pela agenda
// diária"): o plano puro (planoParaTirar), a frase da linha do tempo e a
// gravação num lote só (tirarDoHorario).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({ byPath: {}, lead: null, commits: [], semModulo: false }));
vi.mock('../firebase.js', () => ({ appId: 'acad', AULAS_PATH: 'stronix_aulas', FREEPASS_PATH: 'stronix_freepass', LEADS_PATH: 'stronix_leads', INTERACTIONS_PATH: 'stronix_interactions' }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...p) => ({ path: p.join('/') }),
  doc: (col, ...p) => ({ path: [col?.path, ...p].filter(Boolean).join('/'), id: p[p.length - 1] }),
  query: (col) => ({ col }),
  where: () => ({}),
  getDoc: async () => ({ id: 'L1', exists: () => Boolean(m.lead), data: () => m.lead }),
  getDocs: async (q) => {
    // Como a regra de stronix_freepass: sem o módulo, ler os freepass é recusado.
    if (m.semModulo && q.col.path.endsWith('stronix_freepass')) throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
    return { docs: (m.byPath[q.col.path] || []).map(([id, d]) => ({ id, data: () => d })) };
  },
  serverTimestamp: () => 'TS',
  increment: (n) => ({ inc: n }),
}));
const logInteractions = vi.fn(async (_db, _lead, _user, _payloads, _patch, extra) => {
  const calls = [];
  extra?.({ update: (ref, data) => calls.push(['update', ref.path, data]), set: () => {} });
  m.commits.push(calls);
});
vi.mock('../interactions.js', () => ({ logInteractions: (...a) => logInteractions(...a) }));

const { planoParaTirar, textoDoCancelamento, tirarDoHorario, REGISTRO_MUDOU } = await import('../agenda/tirarDoHorarioWrites.js');

const AULAS = 'artifacts/acad/public/data/stronix_aulas';
const FPS = 'artifacts/acad/public/data/stronix_freepass';
const now = new Date(2026, 11, 10, 10, 0);
const quinta = (hh) => new Date(2026, 11, 10, hh, 0);
const reg = (id, d, over = {}) => ({ id, leadId: 'L1', leadName: 'Ana Souza', type: 'aula', status: 'agendada', scheduledFor: d, modality: 'Pilates', ...over });
const lead = (over = {}) => ({
  id: 'L1', name: 'Ana Souza', status: 'Agendado', consultantId: 'u1',
  appointmentType: 'aula_experimental', appointmentScheduledFor: quinta(15), nextFollowUp: quinta(15), nextFollowUpType: 'Aula experimental',
  currentAulaId: 'r1', ...over,
});
const fp = (over = {}) => ({
  id: 'f1', leadId: 'L1', kind: 'aulas', total: 2, aulas: 2, typeName: 'Pilates 2 aulas', modalidadeId: 'm1', modalidadeName: 'Pilates',
  status: 'correndo', startsAt: new Date(2026, 11, 1), endsAt: null, contractAtStart: null, ...over,
});

beforeEach(() => { m.byPath = {}; m.lead = null; m.commits = []; m.semModulo = false; logInteractions.mockClear(); });

describe('textoDoCancelamento', () => {
  it('diz o que foi cancelado, o dia e a hora', () => {
    expect(textoDoCancelamento(reg('r1', quinta(15)))).toBe('🚫 Aula experimental de 10/12 às 15:00 cancelada pela Agenda.');
    expect(textoDoCancelamento(reg('r1', quinta(9), { type: 'visita' }))).toBe('🚫 Visita de 10/12 às 09:00 cancelada pela Agenda.');
  });
});

describe('planoParaTirar', () => {
  it('o registro que já não está agendado não sai', () => {
    const records = [reg('r1', quinta(15), { status: 'cancelled' })];
    expect(planoParaTirar({ lead: lead(), registroId: 'r1', records, freepasses: [], freepassOn: true, now })).toBeNull();
    expect(planoParaTirar({ lead: lead(), registroId: 'x', records, freepasses: [], freepassOn: true, now })).toBeNull();
  });

  it('o agendamento do lead sai junto com o eco, como no Cancelou da Meta', () => {
    const p = planoParaTirar({ lead: lead(), registroId: 'r1', records: [reg('r1', quinta(15))], freepasses: [], freepassOn: true, now });
    expect(p.aponta).toBe(true);
    expect(p.leadPatch).toMatchObject({ appointmentScheduledFor: null, appointmentType: null, nextFollowUp: null });
    expect(p.slot).toBeNull();
    expect(p.freepass).toBeNull();
  });

  it('o registro que não é o agendamento do lead não mexe no lead', () => {
    const records = [reg('r1', quinta(15)), reg('r2', quinta(17))];
    const p = planoParaTirar({ lead: lead(), registroId: 'r2', records, freepasses: [], freepassOn: true, now });
    expect(p.aponta).toBe(false);
    expect(p.leadPatch).toEqual({});
  });

  it('com o Stronix 2.0, a aula do freepass devolve a vaga e o lead passa para o próximo compromisso', () => {
    const records = [reg('r1', quinta(15), { freepassId: 'f1' }), reg('r2', new Date(2026, 11, 12, 15), { freepassId: 'f1' })];
    const p = planoParaTirar({ lead: lead(), registroId: 'r1', records, freepasses: [fp()], freepassOn: true, now });
    expect(p.freepass).toEqual({ id: 'f1', patch: expect.objectContaining({ aulas: 1 }) });
    expect(p.slot.id).toBe('r2');
    expect(p.leadPatch).toMatchObject({ currentAulaId: 'r2', appointmentScheduledFor: new Date(2026, 11, 12, 15) });
  });

  it('sem o Stronix 2.0, o freepass fica como está', () => {
    const records = [reg('r1', quinta(15), { freepassId: 'f1' })];
    const p = planoParaTirar({ lead: lead(), registroId: 'r1', records, freepasses: [fp()], freepassOn: false, now });
    expect(p.freepass).toBeNull();
    expect(p.slot).toBeNull();
  });
});

describe('tirarDoHorario', () => {
  it('grava a anotação, o lead, o registro cancelado e o freepass num lote só', async () => {
    m.lead = lead();
    m.byPath[AULAS] = [['r1', reg('r1', quinta(15), { freepassId: 'f1' })]];
    m.byPath[FPS] = [['f1', fp({ aulas: 1 })]];
    await tirarDoHorario({ db: {}, appUser: { id: 'u1', authUid: 'a1' }, registro: { id: 'r1', leadId: 'L1' }, freepassOn: true, now });
    expect(logInteractions).toHaveBeenCalledTimes(1);
    const [, , , payloads, patch] = logInteractions.mock.calls[0];
    expect(payloads).toEqual([{ text: '🚫 Aula experimental de 10/12 às 15:00 cancelada pela Agenda.', type: 'note' }]);
    expect(patch).toMatchObject({ appointmentScheduledFor: null });
    expect(m.commits[0]).toContainEqual(['update', `${AULAS}/r1`, { status: 'cancelled', outcomeAt: 'TS' }]);
    expect(m.commits[0]).toContainEqual(['update', `${FPS}/f1`, expect.objectContaining({ aulas: 0 })]);
  });

  // Bug do code review de 11/12/2026: sem o Stronix 2.0 o Cancelar da gaveta
  // lia stronix_freepass, a regra recusava e nada era gravado.
  it('sem o Stronix 2.0 não lê os freepass e cancela assim mesmo', async () => {
    m.semModulo = true;
    m.lead = lead();
    m.byPath[AULAS] = [['r1', reg('r1', quinta(15))]];
    await tirarDoHorario({ db: {}, appUser: { id: 'u1', authUid: 'a1' }, registro: { id: 'r1', leadId: 'L1' }, freepassOn: false, now });
    expect(m.commits[0]).toContainEqual(['update', `${AULAS}/r1`, { status: 'cancelled', outcomeAt: 'TS' }]);
  });

  it('recusa quando o registro já mudou, sem gravar', async () => {
    m.lead = lead();
    m.byPath[AULAS] = [['r1', reg('r1', quinta(15), { status: 'attended' })]];
    await expect(tirarDoHorario({ db: {}, appUser: { id: 'u1' }, registro: { id: 'r1', leadId: 'L1' }, freepassOn: true, now }))
      .rejects.toMatchObject({ code: REGISTRO_MUDOU });
    expect(logInteractions).not.toHaveBeenCalled();
  });
});
