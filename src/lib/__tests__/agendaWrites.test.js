// A gravação da Agenda (spec 2026-12-03-agendas, seções 5, 6, 7 e 12; tarefa 6
// do plano do PR 2) contra um Firestore falso em memória, em que a transação só
// grava no fim e não grava nada quando recusa.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ store: new Map(), writes: [], seq: 0 }));

vi.mock('../firebase.js', () => ({
  appId: 'acad',
  LEADS_PATH: 'stronix_leads',
  INTERACTIONS_PATH: 'stronix_interactions',
  AGENDA_AULAS_PATH: 'stronix_agenda_aulas',
  AGENDA_FIXOS_PATH: 'stronix_agenda_fixos',
}));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...p) => ({ path: p.join('/') }),
  doc: (parent, ...p) => {
    if (p.length === 0) { m.seq += 1; return { id: `novo${m.seq}`, path: `${parent.path}/novo${m.seq}` }; }
    return { id: p[p.length - 1], path: p.join('/') };
  },
  serverTimestamp: () => 'SERVIDOR',
  runTransaction: async (_db, fn) => {
    const pendentes = [];
    const tx = {
      get: async (ref) => ({ id: ref.id, exists: () => m.store.has(ref.path), data: () => m.store.get(ref.path) }),
      set: (ref, data) => { pendentes.push({ path: ref.path, data }); },
    };
    const r = await fn(tx);
    for (const w of pendentes) { m.writes.push(w); m.store.set(w.path, w.data); }
    return r;
  },
}));

const { marcarAluno, cancelarReserva, porFixo, tirarFixo } = await import('../agenda/agendaWrites.js');
const { CHAVES_AULA, CHAVES_AULA_OBRIGATORIAS, CHAVES_FIXOS } = await import('../agenda/chavesDaAgenda.js');
const { AGENDA_FIXO_TYPE } = await import('../leads.js');
const { aulasDaSemana } = await import('../agenda/semana.js');

const AULAS = 'artifacts/acad/public/data/stronix_agenda_aulas';
const FIXOS = 'artifacts/acad/public/data/stronix_agenda_fixos';
const LEADS = 'artifacts/acad/public/data/stronix_leads';
const INTER = 'artifacts/acad/public/data/stronix_interactions';

const appUser = { id: 'doc-u1', authUid: 'u1', name: 'Ana' };
const horario = { id: 'h1', diaSemana: 4, inicio: '18:00', vagas: 8 };
const grade = { id: 'g1', modalidadeId: 'mod-func', ativo: true, horarios: [horario] };
const aulaDe = (dia, extra = {}) => ({
  chave: `g1_${dia}_1800`, gradeId: 'g1', horarioId: 'h1', dia, inicio: '18:00', vagas: 8, duracaoMin: 60,
  modalidadeId: 'mod-func', unitId: 'u-centro', professorId: 'p1', professorName: 'Heloísa', ...extra,
});
const QUI = '2026-12-10';
const fixoDoc = (alunos) => ({ tenantId: 'acad', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'mod-func', alunos, alunoIds: alunos.map((a) => a.leadId) });
const reservaMarcada = (leadId) => ({ leadId, nome: leadId, contractId: 'c', origem: 'checkin', status: 'marcada', marcadaEm: 'x', porUid: 'u0' });

beforeEach(() => { m.store.clear(); m.writes.length = 0; m.seq = 0; });

describe('marcarAluno', () => {
  it('a primeira marcação cria a aula com os fixos e o aluno novo, só com as chaves da regra', async () => {
    m.store.set(`${FIXOS}/g1_h1`, fixoDoc([{ leadId: 'f1', nome: 'Fixa', desde: '2026-12-01', porUid: 'u0' }]));
    await marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade, aluno: { leadId: 'l1', nome: 'Bia' }, contractId: 'k1' });

    expect(m.writes.map((w) => w.path)).toEqual([`${AULAS}/g1_${QUI}_1800`]);
    const d = m.writes[0].data;
    expect(d.reservas.map((r) => [r.leadId, r.origem, r.status])).toEqual([['f1', 'fixo', 'marcada'], ['l1', 'checkin', 'marcada']]);
    expect(d.reservas[1]).toMatchObject({ contractId: 'k1', porUid: 'u1', nome: 'Bia' });
    expect(d).toMatchObject({ ocupadas: 2, alunoIds: ['f1', 'l1'], status: 'aberta', fila: [], tenantId: 'acad', atualizadoPorId: 'u1', atualizadoEm: 'SERVIDOR', vagas: 8, dia: QUI, inicio: '18:00' });
    for (const k of Object.keys(d)) expect(CHAVES_AULA).toContain(k);
    for (const k of CHAVES_AULA_OBRIGATORIAS) expect(d).toHaveProperty(k);
    expect(Object.values(d).includes(undefined)).toBe(false);
  });

  it('a aula com 8 de 8 recusa LOTADA sem gravar', async () => {
    m.store.set(`${AULAS}/g1_${QUI}_1800`, { ...aulaDe(QUI), reservas: Array.from({ length: 8 }, (_, i) => reservaMarcada(`a${i}`)), fila: [] });
    await expect(marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade, aluno: { leadId: 'l1', nome: 'Bia' }, contractId: 'k1' }))
      .rejects.toMatchObject({ code: 'LOTADA' });
    expect(m.writes).toEqual([]);
  });

  it('recusa JA_MARCADO a quem já está na aula', async () => {
    m.store.set(`${AULAS}/g1_${QUI}_1800`, { ...aulaDe(QUI), reservas: [reservaMarcada('l1')], fila: [] });
    await expect(marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade, aluno: { leadId: 'l1', nome: 'Bia' } }))
      .rejects.toMatchObject({ code: 'JA_MARCADO' });
    expect(m.writes).toEqual([]);
  });

  it('duas marcações seguidas deixam as duas reservas', async () => {
    await marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade, aluno: { leadId: 'l1', nome: 'Bia' }, contractId: 'k1' });
    await marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade, aluno: { leadId: 'l2', nome: 'Caio' }, contractId: 'k2' });
    const d = m.store.get(`${AULAS}/g1_${QUI}_1800`);
    expect(d.reservas.map((r) => r.leadId)).toEqual(['l1', 'l2']);
    expect(d.ocupadas).toBe(2);
  });

  it('remarcar quem cancelou troca a reserva e não duplica', async () => {
    m.store.set(`${AULAS}/g1_${QUI}_1800`, { ...aulaDe(QUI), reservas: [{ ...reservaMarcada('l1'), status: 'cancelada', canceladaNoPrazo: true }], fila: [], alunoIds: ['l1'] });
    await marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade, aluno: { leadId: 'l1', nome: 'Bia' }, contractId: 'k1' });
    const d = m.store.get(`${AULAS}/g1_${QUI}_1800`);
    expect(d.reservas).toHaveLength(1);
    expect(d.reservas[0]).toMatchObject({ leadId: 'l1', status: 'marcada' });
    expect(d).toMatchObject({ ocupadas: 1, alunoIds: ['l1'] });
  });
});

describe('cancelarReserva', () => {
  it('cancelar a aula fixa de um dia cria a aula com a fixa cancelada e o aluno em alunoIds', async () => {
    m.store.set(`${FIXOS}/g1_h1`, fixoDoc([{ leadId: 'f1', nome: 'Fixa', desde: '2026-12-01', porUid: 'u0' }]));
    await cancelarReserva({ db: {}, appUser, aula: aulaDe(QUI), grade, leadId: 'f1', noPrazo: true });
    const d = m.store.get(`${AULAS}/g1_${QUI}_1800`);
    expect(d.reservas).toEqual([expect.objectContaining({ leadId: 'f1', origem: 'fixo', status: 'cancelada', canceladaNoPrazo: true, canceladaPorUid: 'u1' })]);
    expect(typeof d.reservas[0].canceladaEm).toBe('string');
    expect(d).toMatchObject({ ocupadas: 0, alunoIds: ['f1'] });
  });

  it('noPrazo false grava canceladaNoPrazo false', async () => {
    m.store.set(`${AULAS}/g1_${QUI}_1800`, { ...aulaDe(QUI), reservas: [reservaMarcada('l1')], fila: [] });
    await cancelarReserva({ db: {}, appUser, aula: aulaDe(QUI), grade, leadId: 'l1', noPrazo: false });
    expect(m.store.get(`${AULAS}/g1_${QUI}_1800`).reservas[0]).toMatchObject({ status: 'cancelada', canceladaNoPrazo: false });
  });

  it('sem reserva recusa NAO_MARCADO', async () => {
    await expect(cancelarReserva({ db: {}, appUser, aula: aulaDe(QUI), grade, leadId: 'l1', noPrazo: true }))
      .rejects.toMatchObject({ code: 'NAO_MARCADO' });
    expect(m.writes).toEqual([]);
  });
});

describe('porFixo', () => {
  const lead = { name: 'Bia', consultantId: 'c1', consultantAuthUid: 'ac1' };
  const chamar = (extra = {}) => porFixo({
    db: {}, appUser, grade, horario, aluno: { leadId: 'l1', nome: 'Bia' }, desde: QUI, aulasGravadas: [], modalidadeNome: 'Funcional', ...extra,
  });

  it('grava o documento de fixos e a interação, sem gravar aula', async () => {
    m.store.set(`${LEADS}/l1`, lead);
    await chamar();
    expect(m.writes.map((w) => w.path)).toEqual([`${FIXOS}/g1_h1`, `${INTER}/novo1`]);
    const f = m.writes[0].data;
    expect(Object.keys(f).sort()).toEqual([...CHAVES_FIXOS].sort());
    expect(f).toMatchObject({ tenantId: 'acad', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'mod-func', alunoIds: ['l1'], atualizadoPorId: 'u1', atualizadoEm: 'SERVIDOR' });
    expect(f.alunos).toEqual([{ leadId: 'l1', nome: 'Bia', desde: QUI, porUid: 'u1' }]);
    expect(f.alunoIds).toHaveLength(f.alunos.length);
    expect(m.writes[1].data).toMatchObject({
      leadId: 'l1', type: AGENDA_FIXO_TYPE, text: 'Horário fixo: quinta às 18:00, Funcional, a partir de 10/12.',
      leadConsultantId: 'c1', leadConsultantAuthUid: 'ac1', actorAuthUid: 'u1',
    });
    expect(m.writes.some((w) => w.path.startsWith(LEADS) || w.path.startsWith(AULAS))).toBe(false);
  });

  it('sem o nome da modalidade, o texto fica sem ela', async () => {
    m.store.set(`${LEADS}/l1`, lead);
    await chamar({ modalidadeNome: undefined });
    expect(m.writes[1].data.text).toBe('Horário fixo: quinta às 18:00, a partir de 10/12.');
  });

  it('recusa JA_FIXO e SEM_VAGA_DE_FIXO', async () => {
    m.store.set(`${LEADS}/l1`, lead);
    m.store.set(`${FIXOS}/g1_h1`, fixoDoc([{ leadId: 'l1', nome: 'Bia', desde: '2026-12-01', porUid: 'u0' }]));
    await expect(chamar()).rejects.toMatchObject({ code: 'JA_FIXO' });
    m.store.set(`${FIXOS}/g1_h1`, fixoDoc(Array.from({ length: 8 }, (_, i) => ({ leadId: `a${i}`, nome: 'x', desde: '2026-12-01', porUid: 'u0' }))));
    await expect(chamar()).rejects.toMatchObject({ code: 'SEM_VAGA_DE_FIXO' });
    expect(m.writes).toEqual([]);
  });

  it('recusa AULA_LOTADA com o dia e o da semana seguinte', async () => {
    m.store.set(`${LEADS}/l1`, lead);
    const dia = '2026-12-17';
    m.store.set(`${AULAS}/g1_${dia}_1800`, { ...aulaDe(dia), reservas: Array.from({ length: 8 }, (_, i) => reservaMarcada(`a${i}`)), fila: [] });
    await expect(chamar({ aulasGravadas: [`g1_${QUI}_1800`, `g1_${dia}_1800`] }))
      .rejects.toMatchObject({ code: 'AULA_LOTADA', dia, proximoDia: '2026-12-24' });
    expect(m.writes).toEqual([]);
  });

  it('recusa LEAD_SUMIU', async () => {
    await expect(chamar()).rejects.toMatchObject({ code: 'LEAD_SUMIU' });
    expect(m.writes).toEqual([]);
  });
});

describe('tirarFixo', () => {
  it('grava só o documento de fixos e a interação', async () => {
    m.store.set(`${LEADS}/l1`, { name: 'Bia', consultantId: 'c1' });
    m.store.set(`${FIXOS}/g1_h1`, fixoDoc([
      { leadId: 'l1', nome: 'Bia', desde: '2026-12-01', porUid: 'u0' },
      { leadId: 'l2', nome: 'Caio', desde: '2026-12-01', porUid: 'u0' },
    ]));
    await tirarFixo({ db: {}, appUser, grade, horario, leadId: 'l1', modalidadeNome: 'Funcional' });
    expect(m.writes.map((w) => w.path)).toEqual([`${FIXOS}/g1_h1`, `${INTER}/novo1`]);
    expect(m.writes[0].data).toMatchObject({ alunoIds: ['l2'], alunos: [expect.objectContaining({ leadId: 'l2' })] });
    expect(Object.keys(m.writes[0].data).sort()).toEqual([...CHAVES_FIXOS].sort());
    expect(m.writes[1].data).toMatchObject({ type: AGENDA_FIXO_TYPE, text: 'Horário fixo retirado: quinta às 18:00, Funcional.' });
  });

  it('sem o aluno recusa NAO_FIXO', async () => {
    m.store.set(`${LEADS}/l1`, { name: 'Bia' });
    await expect(tirarFixo({ db: {}, appUser, grade, horario, leadId: 'l1' })).rejects.toMatchObject({ code: 'NAO_FIXO' });
    expect(m.writes).toEqual([]);
  });
});

describe('correções da revisão', () => {
  const chave = `g1_${QUI}_1800`;
  const fixaF1 = () => m.store.set(`${FIXOS}/g1_h1`, fixoDoc([{ leadId: 'f1', nome: 'Fixa', desde: '2026-12-01', porUid: 'u0' }]));

  it('remarcar quem cancelou a fixa reativa a fixa, e cancelar de novo não traz o aluno de volta na leitura', async () => {
    fixaF1();
    await cancelarReserva({ db: {}, appUser, aula: aulaDe(QUI), grade, leadId: 'f1', noPrazo: true });
    await marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade, aluno: { leadId: 'f1', nome: 'Fixa' }, contractId: 'k1' });
    let d = m.store.get(`${AULAS}/${chave}`);
    expect(d.reservas).toEqual([{ leadId: 'f1', nome: 'Fixa', contractId: null, origem: 'fixo', status: 'marcada' }]);
    expect(d.ocupadas).toBe(1);

    await cancelarReserva({ db: {}, appUser, aula: aulaDe(QUI), grade, leadId: 'f1', noPrazo: true });
    d = m.store.get(`${AULAS}/${chave}`);
    expect(d.reservas.map((r) => `${r.leadId}:${r.origem}:${r.status}`)).toEqual(['f1:fixo:cancelada']);
    expect(d.ocupadas).toBe(0);
    const aula = aulasDaSemana({ grades: [grade], fixos: [m.store.get(`${FIXOS}/g1_h1`)], docs: [d], segunda: '2026-12-07' })
      .find((a) => a.chave === chave);
    expect(aula.reservas.some((r) => r.leadId === 'f1' && r.status === 'marcada')).toBe(false);
    expect(aula.ocupadas).toBe(0);
  });

  it('quem deixou de ser fixo e tinha a fixa cancelada volta como check-in, com a fixa de histórico', async () => {
    m.store.set(`${AULAS}/${chave}`, { ...aulaDe(QUI), reservas: [{ leadId: 'l1', nome: 'Bia', contractId: null, origem: 'fixo', status: 'cancelada', canceladaNoPrazo: true }], fila: [] });
    await marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade, aluno: { leadId: 'l1', nome: 'Bia' }, contractId: 'k1' });
    expect(m.store.get(`${AULAS}/${chave}`).reservas.map((r) => `${r.origem}:${r.status}`)).toEqual(['fixo:cancelada', 'checkin:marcada']);
  });

  it('sem grade, a gravação não concilia com os fixos', async () => {
    fixaF1();
    await marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade: null, aluno: { leadId: 'l1', nome: 'Bia' } });
    expect(m.store.get(`${AULAS}/${chave}`).reservas.map((r) => r.leadId)).toEqual(['l1']);
  });

  it('o horário que mudou de 07:00 para 08:00 com o mesmo id não concilia a aula antiga das 07:00', async () => {
    fixaF1();
    const g = { ...grade, horarios: [{ ...horario, inicio: '08:00' }] };
    const antiga = aulaDe(QUI, { chave: `g1_${QUI}_0700`, inicio: '07:00' });
    await marcarAluno({ db: {}, appUser, aula: antiga, grade: g, aluno: { leadId: 'l1', nome: 'Bia' } });
    expect(m.store.get(`${AULAS}/g1_${QUI}_0700`).reservas.map((r) => r.leadId)).toEqual(['l1']);
  });

  it('a aula fechada recusa AULA_FECHADA ao marcar e ao cancelar', async () => {
    m.store.set(`${AULAS}/${chave}`, { ...aulaDe(QUI), status: 'cancelada', reservas: [reservaMarcada('l2')], fila: [] });
    await expect(marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade, aluno: { leadId: 'l1', nome: 'Bia' } }))
      .rejects.toMatchObject({ code: 'AULA_FECHADA' });
    await expect(cancelarReserva({ db: {}, appUser, aula: aulaDe(QUI), grade, leadId: 'l2', noPrazo: true }))
      .rejects.toMatchObject({ code: 'AULA_FECHADA' });
    expect(m.writes).toEqual([]);
  });

  it('a aula fechada fica fora da conferência de lotação do porFixo', async () => {
    m.store.set(`${LEADS}/l1`, { name: 'Bia' });
    m.store.set(`${AULAS}/${chave}`, { ...aulaDe(QUI), status: 'cancelada', reservas: Array.from({ length: 8 }, (_, i) => reservaMarcada(`a${i}`)), fila: [] });
    await porFixo({ db: {}, appUser, grade, horario, aluno: { leadId: 'l1', nome: 'Bia' }, desde: QUI, aulasGravadas: [chave] });
    expect(m.writes.map((w) => w.path)).toEqual([`${FIXOS}/g1_h1`, `${INTER}/novo1`]);
  });

  it('cancelar numa aula que segue acima das vagas recusa ACIMA_DAS_VAGAS sem gravar', async () => {
    m.store.set(`${AULAS}/${chave}`, { ...aulaDe(QUI), vagas: 2, reservas: ['a', 'b', 'c', 'd'].map(reservaMarcada), fila: [] });
    await expect(cancelarReserva({ db: {}, appUser, aula: aulaDe(QUI), grade, leadId: 'a', noPrazo: true }))
      .rejects.toMatchObject({ code: 'ACIMA_DAS_VAGAS' });
    expect(m.writes).toEqual([]);
  });

  it('usa o agora recebido na marcação e no cancelamento', async () => {
    const agora = new Date('2026-12-10T12:00:00Z');
    await marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade, aluno: { leadId: 'l1', nome: 'Bia' }, agora });
    expect(m.store.get(`${AULAS}/${chave}`).reservas[0].marcadaEm).toBe('2026-12-10T12:00:00.000Z');
    await cancelarReserva({ db: {}, appUser, aula: aulaDe(QUI), grade, leadId: 'l1', noPrazo: true, agora });
    expect(m.store.get(`${AULAS}/${chave}`).reservas[0].canceladaEm).toBe('2026-12-10T12:00:00.000Z');
  });

  it('porFixo recusa DESDE_INVALIDO sem ler nem gravar', async () => {
    await expect(porFixo({ db: {}, appUser, grade, horario, aluno: { leadId: 'l1', nome: 'Bia' }, desde: '10/12' }))
      .rejects.toMatchObject({ code: 'DESDE_INVALIDO' });
    expect(m.writes).toEqual([]);
  });
});
