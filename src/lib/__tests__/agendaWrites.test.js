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
const { usoNaSemana, vagasDeFixo } = await import('../agenda/aluno.js');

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
    await tirarFixo({ db: {}, appUser, grade, horario, leadId: 'l1', modalidadeNome: 'Funcional', agora: new Date('2026-12-08T15:00:00Z') });
    expect(m.writes.map((w) => w.path)).toEqual([`${FIXOS}/g1_h1`, `${INTER}/novo1`]);
    // O aluno fica no documento com o fim do fixo, para as aulas que passaram.
    expect(m.writes[0].data).toMatchObject({
      alunoIds: ['l1', 'l2'],
      alunos: [expect.objectContaining({ leadId: 'l1', ate: '2026-12-10' }), expect.objectContaining({ leadId: 'l2' })],
    });
    expect(m.writes[0].data.alunos[1].ate).toBeUndefined();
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
    // Aula que já começou: fica com as vagas gravadas (a futura seguiria a grade).
    await expect(cancelarReserva({ db: {}, appUser, aula: aulaDe(QUI), grade, leadId: 'a', noPrazo: true, agora: new Date('2026-12-11T12:00:00Z') }))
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

describe('revisão final do PR 2', () => {
  // Terça, 08/12, ao meio-dia de Brasília.
  const TERCA = new Date('2026-12-08T15:00:00Z');
  const hSeg = { id: 'hs', diaSemana: 1, inicio: '18:00', vagas: 8 };
  const hQua = { id: 'hq', diaSemana: 3, inicio: '18:00', vagas: 8 };
  const hSex = { id: 'hx', diaSemana: 5, inicio: '18:00', vagas: 8 };
  const g2 = { id: 'g2', modalidadeId: 'mod-func', ativo: true, professorId: 'p1', professorName: 'Heloísa', horarios: [hSeg, hQua, hSex] };
  const docFixo = (h, alunos) => ({ tenantId: 'acad', gradeId: 'g2', horarioId: h.id, modalidadeId: 'mod-func', alunos, alunoIds: alunos.map((a) => a.leadId) });
  const ana = { leadId: 'ana', nome: 'Ana', desde: '2026-11-30', porUid: 'u0' };

  it('Ana troca a segunda pela sexta na terça: a segunda que passou continua com ela e a semana conta 3', async () => {
    m.store.set(`${LEADS}/ana`, { name: 'Ana' });
    m.store.set(`${FIXOS}/g2_hs`, docFixo(hSeg, [ana]));
    m.store.set(`${FIXOS}/g2_hq`, docFixo(hQua, [ana]));
    await tirarFixo({ db: {}, appUser, grade: g2, horario: hSeg, leadId: 'ana', agora: TERCA });
    await porFixo({ db: {}, appUser, grade: g2, horario: hSex, aluno: { leadId: 'ana', nome: 'Ana' }, desde: '2026-12-11' });

    const seg = m.store.get(`${FIXOS}/g2_hs`);
    expect(seg.alunos).toEqual([{ ...ana, ate: '2026-12-14' }]);
    expect(seg.alunoIds).toEqual(['ana']);
    expect(vagasDeFixo({ horario: hSeg, fixosDoc: seg })).toBe(8);

    const fixos = ['g2_hs', 'g2_hq', 'g2_hx'].map((id) => m.store.get(`${FIXOS}/${id}`));
    const semana = aulasDaSemana({ grades: [g2], fixos, docs: [], segunda: '2026-12-07', agora: TERCA });
    expect(semana.find((a) => a.dia === '2026-12-07').ocupadas).toBe(1);
    expect(usoNaSemana({ aulas: semana, leadId: 'ana', modalidadeId: 'mod-func' })).toBe(3);
    const seguinte = aulasDaSemana({ grades: [g2], fixos, docs: [], segunda: '2026-12-14', agora: TERCA });
    expect(seguinte.find((a) => a.dia === '2026-12-14').ocupadas).toBe(0);
  });

  it('tirar no dia, antes da aula começar, tira a aula daquele dia; depois de começar, ela fica', async () => {
    m.store.set(`${FIXOS}/g2_hs`, docFixo(hSeg, [ana]));
    await tirarFixo({ db: {}, appUser, grade: g2, horario: hSeg, leadId: 'ana', agora: new Date('2026-12-07T20:00:00Z') });
    expect(m.store.get(`${FIXOS}/g2_hs`).alunos[0].ate).toBe('2026-12-07');
    m.store.set(`${FIXOS}/g2_hs`, docFixo(hSeg, [ana]));
    await tirarFixo({ db: {}, appUser, grade: g2, horario: hSeg, leadId: 'ana', agora: new Date('2026-12-07T21:00:00Z') });
    expect(m.store.get(`${FIXOS}/g2_hs`).alunos[0].ate).toBe('2026-12-14');
  });

  it('o fixo que ainda não tinha começado sai do documento', async () => {
    m.store.set(`${FIXOS}/g2_hs`, docFixo(hSeg, [{ ...ana, desde: '2026-12-14' }]));
    await tirarFixo({ db: {}, appUser, grade: g2, horario: hSeg, leadId: 'ana', agora: TERCA });
    expect(m.store.get(`${FIXOS}/g2_hs`)).toMatchObject({ alunos: [], alunoIds: [] });
  });

  it('tirar de novo recusa NAO_FIXO, e pôr de novo cria uma entrada nova, guardando a antiga', async () => {
    m.store.set(`${LEADS}/ana`, { name: 'Ana' });
    m.store.set(`${FIXOS}/g2_hs`, docFixo(hSeg, [{ ...ana, ate: '2026-12-14' }]));
    await expect(tirarFixo({ db: {}, appUser, grade: g2, horario: hSeg, leadId: 'ana', agora: TERCA })).rejects.toMatchObject({ code: 'NAO_FIXO' });
    await porFixo({ db: {}, appUser, grade: g2, horario: hSeg, aluno: { leadId: 'ana', nome: 'Ana' }, desde: '2026-12-21' });
    const d = m.store.get(`${FIXOS}/g2_hs`);
    expect(d.alunos.map((a) => [a.desde, a.ate ?? null])).toEqual([['2026-11-30', '2026-12-14'], ['2026-12-21', null]]);
    expect(d.alunoIds).toEqual(['ana', 'ana']);
  });

  it('o fixo retirado não ocupa vaga de fixo no porFixo', async () => {
    m.store.set(`${LEADS}/l1`, { name: 'Bia' });
    const cheio = Array.from({ length: 8 }, (_, i) => ({ leadId: `a${i}`, nome: 'x', desde: '2026-11-30', porUid: 'u0', ...(i === 0 ? { ate: '2026-12-14' } : {}) }));
    m.store.set(`${FIXOS}/g2_hs`, docFixo(hSeg, cheio));
    await porFixo({ db: {}, appUser, grade: g2, horario: hSeg, aluno: { leadId: 'l1', nome: 'Bia' }, desde: '2026-12-14' });
    expect(m.store.get(`${FIXOS}/g2_hs`).alunos).toHaveLength(9);
  });

  it('a lista passa de 50 só com retirados: sai o retirado mais antigo, para a regra aceitar', async () => {
    m.store.set(`${LEADS}/l1`, { name: 'Bia' });
    const velhos = Array.from({ length: 50 }, (_, i) => ({ leadId: `a${i}`, nome: 'x', desde: '2026-01-05', porUid: 'u0', ate: `2026-${String(Math.floor(i / 4) + 1).padStart(2, '0')}-0${(i % 4) + 1}` }));
    m.store.set(`${FIXOS}/g2_hs`, docFixo(hSeg, velhos));
    await porFixo({ db: {}, appUser, grade: g2, horario: hSeg, aluno: { leadId: 'l1', nome: 'Bia' }, desde: '2026-12-14' });
    const d = m.store.get(`${FIXOS}/g2_hs`);
    expect(d.alunos).toHaveLength(50);
    expect(d.alunos.some((a) => a.leadId === 'a0')).toBe(false);
    expect(d.alunos.at(-1).leadId).toBe('l1');
  });

  it('a aula futura gravada passa a ter o professor, as vagas e a duração da grade de agora; a passada não muda', async () => {
    const gNova = { ...grade, professorId: 'p9', professorName: 'Leonardo', horarios: [{ ...horario, vagas: 10, duracaoMin: 45 }] };
    m.store.set(`${AULAS}/g1_${QUI}_1800`, { ...aulaDe(QUI), reservas: [reservaMarcada('l2')], fila: [] });
    await marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade: gNova, aluno: { leadId: 'l1', nome: 'Bia' }, agora: new Date('2026-12-09T12:00:00Z') });
    expect(m.store.get(`${AULAS}/g1_${QUI}_1800`)).toMatchObject({ professorId: 'p9', professorName: 'Leonardo', vagas: 10, duracaoMin: 45 });

    m.store.set(`${AULAS}/g1_${QUI}_1800`, { ...aulaDe(QUI), reservas: [reservaMarcada('l2')], fila: [] });
    await marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade: gNova, aluno: { leadId: 'l1', nome: 'Bia' }, agora: new Date('2026-12-11T12:00:00Z') });
    expect(m.store.get(`${AULAS}/g1_${QUI}_1800`)).toMatchObject({ professorId: 'p1', professorName: 'Heloísa', vagas: 8, duracaoMin: 60 });
  });

  it('avulso na quinta que vira fixo a partir da quinta sai da aula com um cancelamento só', async () => {
    const agora = new Date('2026-12-09T12:00:00Z');
    m.store.set(`${LEADS}/l1`, { name: 'Bia' });
    await marcarAluno({ db: {}, appUser, aula: aulaDe(QUI), grade, aluno: { leadId: 'l1', nome: 'Bia' }, agora });
    await porFixo({ db: {}, appUser, grade, horario, aluno: { leadId: 'l1', nome: 'Bia' }, desde: QUI, aulasGravadas: [`g1_${QUI}_1800`] });
    await cancelarReserva({ db: {}, appUser, aula: aulaDe(QUI), grade, leadId: 'l1', noPrazo: true, agora });
    const d = m.store.get(`${AULAS}/g1_${QUI}_1800`);
    expect(d.ocupadas).toBe(0);
    const [quinta] = aulasDaSemana({ grades: [grade], fixos: [m.store.get(`${FIXOS}/g1_h1`)], docs: [{ id: `g1_${QUI}_1800`, ...d }], segunda: '2026-12-07', agora });
    expect(quinta.ocupadas).toBe(0);
    expect(quinta.reservas.filter((r) => r.leadId === 'l1').map((r) => r.status)).toEqual(['cancelada']);
  });
});
