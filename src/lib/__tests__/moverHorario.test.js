// Mudar o horário arrastando na Agenda diária (Johnny, 18/12/2026: "pegar um
// horário criado e arrastar para mudar o horário mudando de 15 em 15min"): o
// plano puro (planoParaMover), a frase da linha do tempo, o aviso do professor
// ocupado (professoresOcupados) e a gravação num lote só (moverNoHorario).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({ byPath: {}, lead: null, commits: [], conferidas: {} }));
vi.mock('../firebase.js', () => ({ appId: 'acad', AULAS_PATH: 'stronix_aulas', FREEPASS_PATH: 'stronix_freepass', LEADS_PATH: 'stronix_leads', INTERACTIONS_PATH: 'stronix_interactions', EXP_VAGAS_PATH: 'stronix_exp_vagas' }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...p) => ({ path: p.join('/') }),
  doc: (col, ...p) => ({ path: [col?.path, ...p].filter(Boolean).join('/'), id: p[p.length - 1] }),
  query: (col) => ({ col }),
  where: () => ({}),
  getDoc: async () => ({ id: 'L1', exists: () => Boolean(m.lead), data: () => m.lead }),
  getDocs: async (q) => ({ docs: (m.byPath[q.col.path] || []).map(([id, d]) => ({ id, data: () => d })) }),
  serverTimestamp: () => 'TS',
  increment: (n) => ({ inc: n }),
}));
// A vaga de cada horário cruzado: { n } com lugar, null cheio.
vi.mock('../agenda/horariosExpWrites.js', () => ({
  conferirVaga: async ({ horario }) => (horario.id in m.conferidas ? m.conferidas[horario.id] : { n: 1 }),
  gravarVagaNoLote: (batch, { horario, inicio, n, aulaId }) => batch.set({ path: `vaga/${horario.id}_${n}` }, { inicio, aulaId }),
}));
const logInteractions = vi.fn(async (_db, _lead, _user, _payloads, _patch, extra) => {
  const calls = [];
  extra?.({ update: (ref, data) => calls.push(['update', ref.path, data]), set: (ref, data) => calls.push(['set', ref.path, data]) });
  m.commits.push(calls);
});
vi.mock('../interactions.js', () => ({ logInteractions: (...a) => logInteractions(...a) }));

const { planoParaMover, textoDaMudanca, moverNoHorario, avisoDaMudanca, MOVER_RECUSA } = await import('../agenda/moverHorarioWrites.js');
const { professoresOcupados } = await import('../agenda/encaixe.js');

const AULAS = 'artifacts/acad/public/data/stronix_aulas';
const now = new Date(2026, 11, 14, 9, 40); // segunda 14/12
const qua = (hh, mm = 0) => new Date(2026, 11, 16, hh, mm);
const reg = (id, d, over = {}) => ({ id, leadId: 'L1', leadName: 'Ana Souza', type: 'aula', status: 'agendada', scheduledFor: d, modality: 'Pilates', professorId: 'p1', professorName: 'Carla Dias', ...over });
const lead = (over = {}) => ({
  id: 'L1', name: 'Ana Souza', status: 'Agendado', consultantId: 'u1',
  appointmentType: 'aula_experimental', appointmentScheduledFor: qua(17, 30), nextFollowUp: qua(17, 30), nextFollowUpType: 'Aula Experimental',
  nextFollowUpNote: 'Vem com a irmã', appointmentModality: 'Pilates', appointmentProfessorId: 'p1', appointmentProfessorName: 'Carla Dias',
  trialClassesPlanned: 3, currentAulaId: 'r1', ...over,
});
const fp = (over = {}) => ({
  id: 'f1', leadId: 'L1', kind: 'aulas', total: 2, aulas: 2, typeName: 'Pilates 2 aulas', modalidadeId: 'm1', modalidadeName: 'Pilates',
  status: 'correndo', startsAt: new Date(2026, 11, 1), endsAt: null, contractAtStart: null, ...over,
});
const horario = (id, hh, over = {}) => ({ id, diaSemana: 3, inicio: `${String(hh).padStart(2, '0')}:00`, duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'], ...over });
const config = {
  horariosExperimental: [horario('h15', 15), horario('h16', 16, { vagas: 2 })],
  horariosVisita: [], modalities: [{ id: 'm1', name: 'Pilates' }], units: [],
};

beforeEach(() => { m.byPath = {}; m.lead = null; m.commits = []; m.conferidas = {}; logInteractions.mockClear(); });

describe('textoDaMudanca', () => {
  it('diz o horário de antes e o novo', () => {
    expect(textoDaMudanca(reg('r1', qua(17, 30)), qua(16))).toBe('🔁 Aula experimental mudou de 16/12 às 17:30 para 16/12 às 16:00, pela Agenda.');
    expect(textoDaMudanca(reg('r1', qua(11), { type: 'visita' }), new Date(2026, 11, 17, 14, 15))).toBe('🔁 Visita mudou de 16/12 às 11:00 para 17/12 às 14:15, pela Agenda.');
  });
});

describe('planoParaMover', () => {
  const base = { lead: lead(), registroId: 'r1', at: qua(16), freepasses: [], freepassOn: false, now };

  it('recusa o que não dá para mudar', () => {
    expect(planoParaMover({ ...base, records: [reg('r1', qua(17, 30), { status: 'cancelled' })] }).recusa).toBe(MOVER_RECUSA.MUDOU);
    expect(planoParaMover({ ...base, records: [] }).recusa).toBe(MOVER_RECUSA.MUDOU);
    expect(planoParaMover({ ...base, records: [reg('r1', new Date(2026, 11, 14, 9, 0))] }).recusa).toBe(MOVER_RECUSA.COMECOU);
    expect(planoParaMover({ ...base, at: new Date(2026, 11, 14, 9, 30), records: [reg('r1', qua(17, 30))] }).recusa).toBe(MOVER_RECUSA.PASSADO);
    expect(planoParaMover({ ...base, at: qua(17, 30), records: [reg('r1', qua(17, 30))] }).recusa).toBe(MOVER_RECUSA.MESMO);
    expect(planoParaMover({ ...base, lead: lead({ appointmentOutcome: 'attended' }), records: [reg('r1', qua(17, 30))] }).recusa).toBe(MOVER_RECUSA.DESFECHO);
  });

  it('o agendamento do lead acompanha, sem perder a quantidade de aulas nem a observação', () => {
    const p = planoParaMover({ ...base, records: [reg('r1', qua(17, 30))] });
    expect(p.recusa).toBeUndefined();
    expect(p.aponta).toBe(true);
    expect(p.movido.scheduledFor).toEqual(qua(16));
    expect(p.leadPatch.appointmentScheduledFor).toEqual(qua(16));
    expect(p.leadPatch.currentAulaId).toBe('r1');
    expect(p.leadPatch.appointmentProfessorId).toBe('p1');
    // Sem o Stronix 2.0, a quantidade é o passe livre do lead (Visitante).
    expect(p.leadPatch.trialClassesPlanned).toBe(3);
    expect(p.leadPatch.nextFollowUpNote).toBe('Vem com a irmã');
    // O dono da tarefa fica como está.
    expect('appointmentOwnerId' in p.leadPatch).toBe(false);
  });

  it('a visita do lead acompanha pelo horário', () => {
    const l = lead({ appointmentType: 'visita', appointmentScheduledFor: qua(11), nextFollowUp: qua(11), nextFollowUpType: 'Visita', appointmentUnit: 'Centro', currentAulaId: null, trialClassesPlanned: null });
    const p = planoParaMover({ ...base, lead: l, at: qua(14), records: [reg('v1', qua(11), { type: 'visita', unit: 'Centro', modality: null })], registroId: 'v1' });
    expect(p.aponta).toBe(true);
    expect(p.leadPatch.appointmentScheduledFor).toEqual(qua(14));
    expect(p.leadPatch.appointmentUnit).toBe('Centro');
  });

  it('o registro que não é o agendamento do lead muda sozinho', () => {
    const p = planoParaMover({ ...base, lead: lead({ currentAulaId: 'r9', appointmentScheduledFor: qua(10) }), records: [reg('r1', qua(17, 30))] });
    expect(p.aponta).toBe(false);
    expect(p.leadPatch).toEqual({});
  });

  it('com o Stronix 2.0, o freepass reconta e o lead vai para o compromisso mais cedo', () => {
    const records = [reg('r1', qua(15), { freepassId: 'f1' }), reg('r2', qua(18), { freepassId: 'f1' })];
    const l = lead({ appointmentScheduledFor: qua(15), currentAulaId: 'r1' });
    // A aula da vez vai para depois da outra: o lead passa a apontar para a r2.
    const p = planoParaMover({ ...base, lead: l, at: new Date(2026, 11, 17, 10), records, freepasses: [fp()], freepassOn: true });
    expect(p.freepass.id).toBe('f1');
    expect(p.slot.id).toBe('r2');
    expect(p.leadPatch.currentAulaId).toBe('r2');
    expect(p.leadPatch.appointmentScheduledFor).toEqual(qua(18));
  });

  it('com o Stronix 2.0, a aula que não é a da vez não mexe no lead', () => {
    const records = [reg('r1', qua(15), { freepassId: 'f1' }), reg('r2', qua(18), { freepassId: 'f1' })];
    const l = lead({ appointmentScheduledFor: qua(15), currentAulaId: 'r1' });
    const p = planoParaMover({ ...base, lead: l, registroId: 'r2', at: qua(19), records, freepasses: [fp()], freepassOn: true });
    expect(p.slot).toBeNull();
    expect(p.leadPatch.currentAulaId).toBeUndefined();
  });
});

describe('moverNoHorario', () => {
  const chamada = (over = {}) => moverNoHorario({ db: {}, appUser: { authUid: 'u1' }, registro: { id: 'r1', leadId: 'L1' }, at: qua(16), freepassOn: false, config, now, ...over });

  it('grava o registro, a vaga do horário novo e a anotação num lote só', async () => {
    m.lead = lead();
    m.byPath[AULAS] = [['r1', reg('r1', qua(17, 30))]];
    await chamada();
    expect(logInteractions).toHaveBeenCalledTimes(1);
    const [, , , payloads, patch] = logInteractions.mock.calls[0];
    expect(payloads).toEqual([{ text: '🔁 Aula experimental mudou de 16/12 às 17:30 para 16/12 às 16:00, pela Agenda.', type: 'note' }]);
    expect(patch.appointmentScheduledFor).toEqual(qua(16));
    expect(m.commits[0]).toEqual([
      ['update', `${AULAS}/r1`, { scheduledFor: qua(16) }],
      ['set', 'vaga/h16_1', { inicio: qua(16), aulaId: 'r1' }],
    ]);
  });

  it('o horário cheio aceito na confirmação fica sem vaga; o que encheu depois barra', async () => {
    m.lead = lead();
    m.byPath[AULAS] = [['r1', reg('r1', qua(17, 30))]];
    m.conferidas = { h16: null };
    await expect(chamada()).rejects.toMatchObject({ code: MOVER_RECUSA.ENCHEU });
    expect(logInteractions).not.toHaveBeenCalled();
    await chamada({ aceitos: ['h16'] });
    expect(m.commits[0]).toEqual([['update', `${AULAS}/r1`, { scheduledFor: qua(16) }]]);
  });

  it('o encaixe às 15:30 ocupa uma vaga de cada horário que cruza', async () => {
    m.lead = lead();
    m.byPath[AULAS] = [['r1', reg('r1', qua(17, 30))]];
    await chamada({ at: qua(15, 30) });
    expect(m.commits[0].filter(([k]) => k === 'set').map(([, path]) => path)).toEqual(['vaga/h15_1', 'vaga/h16_1']);
  });

  it('o registro que mudou em outra aba não grava', async () => {
    m.lead = lead();
    m.byPath[AULAS] = [['r1', reg('r1', qua(17, 30), { status: 'cancelled' })]];
    await expect(chamada()).rejects.toMatchObject({ code: MOVER_RECUSA.MUDOU });
    expect(logInteractions).not.toHaveBeenCalled();
  });

  it('cada recusa tem um aviso', () => {
    for (const code of Object.values(MOVER_RECUSA)) expect(avisoDaMudanca({ code })).not.toBe('Não foi possível mudar o horário.');
    expect(avisoDaMudanca(new Error('x'))).toBe('Não foi possível mudar o horário.');
  });
});

describe('professoresOcupados', () => {
  const minha = reg('r1', qua(17, 30), { professorIds: ['p1', 'p2'], professorNames: ['Carla Dias', 'Bruno Lima'] });

  it('avisa o professor que tem outra aula experimental que cruza o horário novo', () => {
    const outras = [
      reg('r2', qua(16, 30), { leadName: 'Marcos Lima', professorId: 'p2', professorName: 'Bruno Lima' }),
      reg('r3', qua(18), { leadName: 'Júlia Reis', professorId: 'p1' }), // depois da hora
      reg('r4', qua(16), { leadName: 'Paula Melo', professorId: 'p1', status: 'cancelled' }),
      reg('r5', qua(16), { leadName: 'Rui Alves', type: 'visita' }),
    ];
    expect(professoresOcupados({ registro: minha, at: qua(16), registros: [minha, ...outras] }))
      .toEqual([{ nome: 'Bruno Lima', com: 'Marcos L.', hora: '16:30' }]);
  });

  it('a visita e a aula sem professor não avisam', () => {
    expect(professoresOcupados({ registro: reg('v1', qua(11), { type: 'visita' }), at: qua(16), registros: [] })).toEqual([]);
    expect(professoresOcupados({ registro: reg('r1', qua(11), { professorId: null }), at: qua(16), registros: [reg('r2', qua(16), { professorId: null })] })).toEqual([]);
  });
});
