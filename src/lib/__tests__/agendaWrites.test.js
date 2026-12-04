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

const {
  marcarAluno, cancelarReserva, porFixo, tirarFixo, entrarNaFila, sairDaFila, cancelarAulasDaAcademia, cancelarAulasDoContrato,
} = await import('../agenda/agendaWrites.js');
const { saldoDeReposicao } = await import('../agenda/reposicao.js');
const { instanteDaAula } = await import('../agenda/semana.js');
const { FRASES_DA_AGENDA, fraseDoErro } = await import('../agenda/errosDaAgenda.js');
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

describe('PR 3: reposição, fila, exceção e cancelamento', () => {
  // Terça, 08/12, ao meio-dia de Brasília; a aula é na quinta, 10/12, às 18:00.
  const AGORA = new Date('2026-12-08T15:00:00Z');
  const chave = `g1_${QUI}_1800`;
  const g2 = { ...grade, horarios: [{ ...horario, vagas: 2 }] };
  const aula2 = (dia = QUI) => aulaDe(dia, { chave: `g1_${dia}_1800`, vagas: 2 });
  const comAula = (reservas, extra = {}, dia = QUI) => m.store.set(`${AULAS}/g1_${dia}_1800`, { ...aula2(dia), reservas, fila: [], ...extra });
  const lida = (dia = QUI) => m.store.get(`${AULAS}/g1_${dia}_1800`);
  const marcar = (leadId, extra = {}) => marcarAluno({ db: {}, appUser, aula: aula2(), grade: g2, aluno: { leadId, nome: leadId }, contractId: `k-${leadId}`, agora: AGORA, ...extra });
  const naFila = (leadId) => ({ leadId, nome: leadId, entrouEm: 'x', porUid: 'u0' });

  describe('marcarAluno', () => {
    it('vaga disputada: a segunda marcação na última vaga recusa LOTADA e não grava', async () => {
      comAula([reservaMarcada('a')]);
      await marcar('l1');
      const escritas = m.writes.length;
      await expect(marcar('l2')).rejects.toMatchObject({ code: 'LOTADA' });
      expect(m.writes).toHaveLength(escritas);
      expect(lida().reservas.map((r) => r.leadId)).toEqual(['a', 'l1']);
    });

    it('com a aula cheia, libera só quem está fora, com a chave do motivo', async () => {
      comAula([reservaMarcada('t1'), reservaMarcada('a')]);
      await marcar('l3', { fora: { t1: 'trancado' } });
      const d = lida();
      expect(d.reservas[0]).toMatchObject({ leadId: 't1', status: 'cancelada', canceladaNoPrazo: null, canceladaComo: 'trancado', canceladaPorUid: 'u1' });
      expect(d.reservas.at(-1)).toMatchObject({ leadId: 'l3', status: 'marcada', origem: 'checkin' });
      expect(d.ocupadas).toBe(2);
      expect(d.alunoIds).toEqual(['t1', 'a', 'l3']);
    });

    it('com vaga sobrando, ninguém de fora é liberado', async () => {
      comAula([reservaMarcada('t1')]);
      await marcar('l3', { fora: { t1: 'trancado' } });
      expect(lida().reservas[0]).toMatchObject({ leadId: 't1', status: 'marcada' });
    });

    it('reposição grava a origem e o crédito usado', async () => {
      await marcar('l1', { origem: 'reposicao', creditoUsado: 'academia' });
      expect(lida().reservas[0]).toMatchObject({ leadId: 'l1', origem: 'reposicao', creditoUsado: 'academia' });
    });

    it('a marcação comum não grava creditoUsado', async () => {
      await marcar('l1', { creditoUsado: 'aluno' });
      expect(lida().reservas[0]).not.toHaveProperty('creditoUsado');
    });

    it('exceção grava na reserva, na lista excecoes e na linha do tempo', async () => {
      m.store.set(`${LEADS}/l1`, { name: 'Bia', consultantId: 'c1', consultantAuthUid: 'ac1' });
      await marcar('l1', { excecao: { motivo: '  aluna vai viajar na semana que vem  ' }, modalidadeNome: 'Funcional' });
      const d = lida();
      expect(d.reservas[0]).toMatchObject({ leadId: 'l1', origem: 'checkin', excecao: { porUid: 'u1', motivo: 'aluna vai viajar na semana que vem' } });
      expect(d.excecoes).toEqual(['l1']);
      const inter = m.writes.find((w) => w.path.startsWith(INTER)).data;
      expect(inter).toMatchObject({
        leadId: 'l1', type: AGENDA_FIXO_TYPE, gradeId: 'g1', horarioId: 'h1', leadConsultantId: 'c1',
        text: 'Aula com exceção: quinta, 10/12 às 18:00, Funcional. Motivo: aluna vai viajar na semana que vem.',
      });
      expect(m.writes.some((w) => w.path.startsWith(LEADS))).toBe(false);
    });

    it('a marcação sem exceção mantém a lista excecoes como estava', async () => {
      comAula([], { excecoes: ['x'] });
      await marcar('l1');
      expect(lida().excecoes).toEqual(['x']);
    });

    it('exceção sem motivo recusa MOTIVO_VAZIO, e com o lead apagado recusa LEAD_SUMIU, sem gravar', async () => {
      await expect(marcar('l1', { excecao: { motivo: '   ' } })).rejects.toMatchObject({ code: 'MOTIVO_VAZIO' });
      await expect(marcar('l1', { excecao: { motivo: 'viagem' } })).rejects.toMatchObject({ code: 'LEAD_SUMIU' });
      expect(m.writes).toEqual([]);
    });

    it('exceção na aula lotada recusa LOTADA', async () => {
      m.store.set(`${LEADS}/l1`, { name: 'Bia' });
      comAula([reservaMarcada('a'), reservaMarcada('b')]);
      await expect(marcar('l1', { excecao: { motivo: 'viagem' } })).rejects.toMatchObject({ code: 'LOTADA' });
      expect(m.writes).toEqual([]);
    });

    it('quem estava na fila sai dela ao ser marcado', async () => {
      comAula([], { fila: [naFila('l1'), naFila('l2')] });
      await marcar('l1');
      expect(lida().fila.map((e) => e.leadId)).toEqual(['l2']);
    });
  });

  describe('promoção da fila no cancelamento', () => {
    const cheia = () => comAula([reservaMarcada('ana'), reservaMarcada('dan')], { fila: [naFila('bia'), naFila('caio')] });
    const cancelarAna = (promover, agora = AGORA) => cancelarReserva({ db: {}, appUser, aula: aula2(), grade: g2, leadId: 'ana', noPrazo: true, agora, promover });

    it('a Bia sobe como aula comum, sai da fila e o Caio fica', async () => {
      cheia();
      const r = await cancelarAna([{ leadId: 'bia', contractId: 'kb', origem: 'checkin', creditoUsado: null }]);
      const d = lida();
      expect(r).toEqual({ subiu: { leadId: 'bia', nome: 'bia', origem: 'checkin' } });
      const bia = d.reservas.find((x) => x.leadId === 'bia');
      expect(bia).toMatchObject({ origem: 'checkin', status: 'marcada', daFila: true, contractId: 'kb' });
      expect(bia).not.toHaveProperty('creditoUsado');
      expect(d.fila.map((e) => e.leadId)).toEqual(['caio']);
      expect(d.ocupadas).toBe(2);
    });

    it('a Bia sobe como reposição, com o crédito da academia', async () => {
      cheia();
      await cancelarAna([{ leadId: 'bia', contractId: 'kb', origem: 'reposicao', creditoUsado: 'academia' }]);
      expect(lida().reservas.find((x) => x.leadId === 'bia')).toMatchObject({ origem: 'reposicao', creditoUsado: 'academia', daFila: true });
    });

    it('a Bia pulada fica na fila, na mesma posição, e o Caio sobe', async () => {
      cheia();
      await cancelarAna([{ leadId: 'caio', contractId: 'kc', origem: 'checkin', creditoUsado: null }]);
      const d = lida();
      expect(d.reservas.find((x) => x.leadId === 'caio')).toMatchObject({ status: 'marcada', daFila: true });
      expect(d.fila.map((e) => e.leadId)).toEqual(['bia']);
    });

    it('quem saiu da fila antes da gravação não sobe, e a vaga fica aberta', async () => {
      comAula([reservaMarcada('ana'), reservaMarcada('dan')], { fila: [naFila('caio')] });
      const r = await cancelarAna([{ leadId: 'bia', contractId: 'kb', origem: 'checkin', creditoUsado: null }]);
      const d = lida();
      expect(r).toEqual({ subiu: null });
      expect(d.ocupadas).toBe(1);
      expect(d.fila.map((e) => e.leadId)).toEqual(['caio']);
    });

    it('a Bia saiu da fila no meio: sobe o Caio, o seguinte da lista do quemSobe', async () => {
      comAula([reservaMarcada('ana'), reservaMarcada('dan')], { fila: [naFila('caio')] });
      const r = await cancelarAna([
        { leadId: 'bia', contractId: 'kb', origem: 'reposicao', creditoUsado: 'aluno' },
        { leadId: 'caio', contractId: 'kc', origem: 'checkin', creditoUsado: null },
      ]);
      expect(r).toEqual({ subiu: { leadId: 'caio', nome: 'caio', origem: 'checkin' } });
      expect(lida().fila).toEqual([]);
    });

    it('com a fila fechada (20 min antes, fecha 30 min antes) ninguém sobe', async () => {
      cheia();
      await cancelarAna([{ leadId: 'bia', contractId: 'kb', origem: 'checkin', creditoUsado: null }], new Date('2026-12-10T20:40:00Z'));
      const d = lida();
      expect(d.ocupadas).toBe(1);
      expect(d.fila.map((e) => e.leadId)).toEqual(['bia', 'caio']);
    });
  });

  describe('entrar e sair da fila', () => {
    const entrar = (leadId, extra = {}) => entrarNaFila({ db: {}, appUser, aula: aula2(), grade: g2, aluno: { leadId, nome: leadId }, agora: AGORA, ...extra });

    it('entra no fim da fila, sem gastar vaga', async () => {
      comAula([reservaMarcada('a'), reservaMarcada('b')], { fila: [naFila('x')] });
      await entrar('l1');
      const d = lida();
      expect(d.fila.at(-1)).toEqual({ leadId: 'l1', nome: 'l1', entrouEm: AGORA.toISOString(), porUid: 'u1' });
      expect(d.ocupadas).toBe(2);
    });

    it('recusa JA_MARCADO, JA_NA_FILA, TEM_VAGA e FILA_CHEIA sem gravar', async () => {
      comAula([reservaMarcada('a'), reservaMarcada('b')], { fila: [naFila('l1')] });
      await expect(entrar('a')).rejects.toMatchObject({ code: 'JA_MARCADO' });
      await expect(entrar('l1')).rejects.toMatchObject({ code: 'JA_NA_FILA' });
      await expect(entrar('l2', { fora: { b: 'trancado' } })).rejects.toMatchObject({ code: 'TEM_VAGA' });
      comAula([reservaMarcada('a')]);
      await expect(entrar('l2')).rejects.toMatchObject({ code: 'TEM_VAGA' });
      comAula([reservaMarcada('a'), reservaMarcada('b')], { fila: Array.from({ length: 50 }, (_, i) => naFila(`f${i}`)) });
      await expect(entrar('l2')).rejects.toMatchObject({ code: 'FILA_CHEIA' });
      expect(m.writes).toEqual([]);
    });

    it('sair tira só ele; quem não está recusa NAO_NA_FILA', async () => {
      comAula([reservaMarcada('a'), reservaMarcada('b')], { fila: [naFila('l1'), naFila('l2')] });
      await sairDaFila({ db: {}, appUser, aula: aula2(), grade: g2, leadId: 'l1', agora: AGORA });
      expect(lida().fila.map((e) => e.leadId)).toEqual(['l2']);
      await expect(sairDaFila({ db: {}, appUser, aula: aula2(), grade: g2, leadId: 'l1', agora: AGORA })).rejects.toMatchObject({ code: 'NAO_NA_FILA' });
    });
  });

  describe('cancelarAulasDaAcademia', () => {
    const cancelar = (aulas, extra = {}) => cancelarAulasDaAcademia({ db: {}, appUser, aulas, grades: [g2], motivo: 'feriado', agora: AGORA, ...extra });

    it('cancela a aula: crédito da academia aos marcados, o de fora só liberado, fila vazia', async () => {
      comAula([reservaMarcada('a'), reservaMarcada('t1'), { ...reservaMarcada('c'), status: 'cancelada', canceladaNoPrazo: true }], { vagas: 3, fila: [naFila('f')] });
      const r = await cancelar([aula2()], { foraPorAula: { [chave]: { t1: 'sem-contrato' } } });
      expect(r).toEqual({ aulas: 1, alunos: 1 });
      const d = lida();
      expect(d).toMatchObject({ status: 'cancelada', canceladaPor: { uid: 'u1', nome: 'Ana' }, canceladaMotivo: 'feriado', fila: [], ocupadas: 0 });
      expect(d.reservas[0]).toMatchObject({ leadId: 'a', status: 'cancelada', canceladaComo: 'academia', canceladaNoPrazo: null, creditoDaAcademia: true });
      expect(d.reservas[1]).toMatchObject({ leadId: 't1', canceladaComo: 'sem-contrato' });
      expect(d.reservas[1]).not.toHaveProperty('creditoDaAcademia');
      expect(d.reservas[2]).toMatchObject({ leadId: 'c', canceladaNoPrazo: true });
      for (const k of Object.keys(d)) expect(CHAVES_AULA).toContain(k);
    });

    it('a fixa nunca gravada também ganha o crédito', async () => {
      m.store.set(`${FIXOS}/g1_h1`, fixoDoc([{ leadId: 'f1', nome: 'Fixa', desde: '2026-12-01', porUid: 'u0' }]));
      await cancelar([aula2()]);
      expect(lida().reservas).toEqual([expect.objectContaining({ leadId: 'f1', origem: 'fixo', creditoDaAcademia: true })]);
    });

    it('cancelar de novo pula a aula, e marcar nela recusa AULA_FECHADA', async () => {
      comAula([reservaMarcada('a')]);
      await cancelar([aula2()]);
      const escritas = m.writes.length;
      expect(await cancelar([aula2()])).toEqual({ aulas: 0, alunos: 0 });
      expect(m.writes).toHaveLength(escritas);
      await expect(marcar('l1')).rejects.toMatchObject({ code: 'AULA_FECHADA' });
    });

    it('sem motivo recusa MOTIVO_VAZIO', async () => {
      await expect(cancelar([aula2()], { motivo: ' ' })).rejects.toMatchObject({ code: 'MOTIVO_VAZIO' });
      expect(m.writes).toEqual([]);
    });

    it('cancela o dia numa transação, sem tocar a aula que já começou', async () => {
      const SEX = '2026-12-11';
      const hs = ['07:00', '19:00', '20:00'].map((inicio, i) => ({ id: `s${i}`, diaSemana: 5, inicio, vagas: 4 }));
      const gs = { id: 'gs', modalidadeId: 'mod-func', ativo: true, horarios: hs };
      const aulas = hs.map((h) => ({ chave: `gs_${SEX}_${h.inicio.replace(':', '')}`, gradeId: 'gs', horarioId: h.id, dia: SEX, inicio: h.inicio, vagas: 4, modalidadeId: 'mod-func' }));
      aulas.forEach((a, i) => m.store.set(`${AULAS}/${a.chave}`, { ...a, reservas: [reservaMarcada(`x${i}`), reservaMarcada(`y${i}`)], fila: [] }));
      const r = await cancelarAulasDaAcademia({ db: {}, appUser, aulas, grades: [gs], motivo: 'chuva', agora: new Date('2026-12-11T13:00:00Z') });
      expect(r).toEqual({ aulas: 2, alunos: 4 });
      expect(m.writes.map((w) => w.path)).toEqual(aulas.slice(1).map((a) => `${AULAS}/${a.chave}`));
      expect(m.store.get(`${AULAS}/${aulas[0].chave}`).status).toBeUndefined();
    });
  });

  describe('cancelarAulasDoContrato', () => {
    const SAB = '2026-12-17';
    const regra = { 'mod-func': { aulasSemana: 2, reposicoes: { quantidade: 2, periodo: 'mes' } } };
    const outro = { id: 'k9', leadId: 'l1', status: 'ativo', agendaRegra: regra, startsAt: instanteDaAula('2026-11-01', '00:00'), endsAt: instanteDaAula('2027-11-01', '00:00') };
    const move = { ...outro, id: 'k1', status: 'cancelado' };
    const chamar = (contratosQueFicam = [], contratoCancelado = move) => cancelarAulasDoContrato({
      db: {}, appUser, leadId: 'l1', contratoCancelado, chaves: [chave, `g1_${SAB}_1800`], aPartirDe: '2026-12-15', contratosQueFicam, planos: [], agora: AGORA,
    });

    it('libera só a reserva marcada depois do fim, sem crédito', async () => {
      comAula([reservaMarcada('l1'), reservaMarcada('a')]);
      comAula([reservaMarcada('l1'), reservaMarcada('a')], {}, SAB);
      expect(await chamar()).toEqual({ aulas: 1 });
      expect(m.writes.map((w) => w.path)).toEqual([`${AULAS}/g1_${SAB}_1800`]);
      const d = lida(SAB);
      expect(d.reservas[0]).toMatchObject({ leadId: 'l1', status: 'cancelada', canceladaComo: 'contrato', canceladaNoPrazo: null });
      expect(d.reservas[0]).not.toHaveProperty('creditoDaAcademia');
      expect(d.ocupadas).toBe(1);
      expect(lida().reservas[0].status).toBe('marcada');
    });

    it('com outro contrato valendo para a modalidade, nada muda', async () => {
      comAula([reservaMarcada('l1')], {}, SAB);
      expect(await chamar([outro])).toEqual({ aulas: 0 });
      expect(m.writes).toEqual([]);
    });

    const pil = { 'mod-pil': { aulasSemana: 2, reposicoes: { quantidade: 2, periodo: 'mes' } } };
    const flow = { ...outro, id: 'k8', agendaRegra: pil };

    it('o outro contrato de outra modalidade não segura a aula do cancelado', async () => {
      comAula([reservaMarcada('l1')], {}, SAB);
      expect(await chamar([flow])).toEqual({ aulas: 1 });
      expect(lida(SAB).reservas[0]).toMatchObject({ status: 'cancelada', canceladaComo: 'contrato' });
    });

    it('a aula de modalidade que o cancelado não cobria não muda (Move cancelado, Flow trancado)', async () => {
      comAula([reservaMarcada('l1')], { modalidadeId: 'mod-pil' }, SAB);
      expect(await chamar([{ ...flow, status: 'trancado', pausedAt: instanteDaAula('2026-12-01', '00:00') }])).toEqual({ aulas: 0 });
      expect(m.writes).toEqual([]);
      expect(lida(SAB).reservas[0].status).toBe('marcada');
    });

    it('mantém a lista excecoes', async () => {
      comAula([reservaMarcada('l1')], { excecoes: ['l1'] }, SAB);
      await chamar();
      expect(lida(SAB).excecoes).toEqual(['l1']);
    });
  });

  describe('porFixo com fixo sem contrato', () => {
    const fixos2 = () => m.store.set(`${FIXOS}/g1_h1`, fixoDoc([
      { leadId: 'sc', nome: 'Sem', desde: '2026-11-05', porUid: 'u0' },
      { leadId: 'ok', nome: 'Ok', desde: '2026-11-01', porUid: 'u0' },
    ]));
    const chamar = (semContrato) => porFixo({ db: {}, appUser, grade: g2, horario: g2.horarios[0], aluno: { leadId: 'l1', nome: 'Bia' }, desde: QUI, modalidadeNome: 'Funcional', semContrato });

    it('o sem contrato sai do horário, com a linha na ficha dele, e o novo entra', async () => {
      m.store.set(`${LEADS}/l1`, { name: 'Bia' });
      m.store.set(`${LEADS}/sc`, { name: 'Sem' });
      fixos2();
      await chamar(['sc']);
      const f = m.store.get(`${FIXOS}/g1_h1`);
      expect(f.alunos.map((a) => [a.leadId, a.ate ?? null])).toEqual([['sc', QUI], ['ok', null], ['l1', null]]);
      const inters = m.writes.filter((w) => w.path.startsWith(INTER)).map((w) => [w.data.leadId, w.data.text]);
      expect(inters).toEqual([
        ['l1', 'Horário fixo: quinta às 18:00, Funcional, a partir de 10/12.'],
        ['sc', 'Horário fixo retirado: quinta às 18:00, Funcional, sem contrato valendo.'],
      ]);
    });

    it('sem ninguém em semContrato, recusa SEM_VAGA_DE_FIXO', async () => {
      m.store.set(`${LEADS}/l1`, { name: 'Bia' });
      fixos2();
      await expect(chamar([])).rejects.toMatchObject({ code: 'SEM_VAGA_DE_FIXO' });
      expect(m.writes).toEqual([]);
    });
  });

  describe('o saldo depois das gravações', () => {
    const regra = { 'mod-func': { aulasSemana: 1, reposicoes: { quantidade: 2, periodo: 'mes' } } };
    const contrato = (leadId) => ({ id: `k-${leadId}`, leadId, status: 'ativo', agendaRegra: regra, startsAt: instanteDaAula('2026-11-01', '00:00'), endsAt: instanteDaAula('2027-11-01', '00:00') });
    const docs = () => [...m.store].filter(([p]) => p.startsWith(AULAS)).map(([p, d]) => ({ ...d, id: p.split('/').pop() }));
    const saldo = (leadId, dia) => saldoDeReposicao({ leadId, modalidadeId: 'mod-func', dia, contratos: [contrato(leadId)], planos: [], docs: docs(), grades: [g2], fixos: [] });

    it('cancelar no prazo dá 1 crédito, e marcar a reposição o gasta', async () => {
      await marcar('l1');
      await cancelarReserva({ db: {}, appUser, aula: aula2(), grade: g2, leadId: 'l1', noPrazo: true, agora: AGORA });
      expect(saldo('l1', '2026-12-17')).toMatchObject({ total: 1, proximo: 'aluno' });
      await marcarAluno({ db: {}, appUser, aula: aula2('2026-12-17'), grade: g2, aluno: { leadId: 'l1', nome: 'l1' }, origem: 'reposicao', creditoUsado: 'aluno', agora: AGORA });
      expect(saldo('l1', '2026-12-24')).toMatchObject({ total: 0, proximo: null });
    });

    it('a aula cancelada pela academia dá o crédito, e subir da fila como reposição o gasta', async () => {
      const QUI0 = '2026-12-03';
      comAula([reservaMarcada('bia')], {}, QUI0);
      await cancelarAulasDaAcademia({ db: {}, appUser, aulas: [aula2(QUI0)], grades: [g2], motivo: 'feriado', agora: new Date('2026-12-01T12:00:00Z') });
      expect(saldo('bia', QUI)).toMatchObject({ total: 1, proximo: 'academia' });
      comAula([reservaMarcada('ana'), reservaMarcada('dan')], { fila: [naFila('bia')] });
      await cancelarReserva({ db: {}, appUser, aula: aula2(), grade: g2, leadId: 'ana', noPrazo: true, agora: AGORA, promover: [{ leadId: 'bia', contractId: 'k-bia', origem: 'reposicao', creditoUsado: 'academia' }] });
      expect(saldo('bia', '2026-12-17')).toMatchObject({ total: 0, proximo: null });
    });
  });
  describe('ajustes da revisão', () => {
    it('a fixa cancelada no prazo que sobe da fila volta a valer, sem check-in ao lado', async () => {
      m.store.set(`${FIXOS}/g1_h1`, fixoDoc([{ leadId: 'f1', nome: 'Fixa', desde: '2026-12-01', porUid: 'u0' }]));
      comAula([
        { leadId: 'f1', nome: 'Fixa', contractId: null, origem: 'fixo', status: 'cancelada', canceladaNoPrazo: true, canceladaEm: 'x', canceladaPorUid: 'u0' },
        reservaMarcada('a'), reservaMarcada('b'),
      ], { fila: [naFila('f1')] });
      const r = await cancelarReserva({ db: {}, appUser, aula: aula2(), grade: g2, leadId: 'a', noPrazo: true, agora: AGORA,
        promover: [{ leadId: 'f1', contractId: 'kf', origem: 'reposicao', creditoUsado: 'aluno' }] });
      const d = lida();
      const daF1 = d.reservas.filter((x) => x.leadId === 'f1');
      expect(daF1).toHaveLength(1);
      expect(daF1[0]).toMatchObject({ origem: 'fixo', status: 'marcada' });
      expect(Object.keys(daF1[0]).some((k) => k.startsWith('cancelada'))).toBe(false);
      expect(daF1[0]).not.toHaveProperty('creditoUsado');
      expect(d.fila).toEqual([]);
      expect(r.subiu).toMatchObject({ leadId: 'f1', origem: 'fixo' });
    });

    it('aula cheia com dois de fora libera só um', async () => {
      comAula([reservaMarcada('t1'), reservaMarcada('t2')]);
      await marcar('l3', { fora: { t1: 'trancado', t2: 'sem-contrato' } });
      const d = lida();
      expect(d.reservas.map((x) => [x.leadId, x.status])).toEqual([['t1', 'cancelada'], ['t2', 'marcada'], ['l3', 'marcada']]);
      expect(d.ocupadas).toBe(2);
    });

    it('entrar na fila depois que ela fechou recusa FILA_FECHADA', async () => {
      comAula([reservaMarcada('a'), reservaMarcada('b')]);
      await expect(entrarNaFila({ db: {}, appUser, aula: aula2(), grade: g2, aluno: { leadId: 'l1', nome: 'l1' }, agora: new Date('2026-12-10T20:40:00Z') }))
        .rejects.toMatchObject({ code: 'FILA_FECHADA' });
      expect(m.writes).toEqual([]);
      expect(fraseDoErro({ code: 'FILA_FECHADA' })).toBe(FRASES_DA_AGENDA.FILA_FECHADA);
      expect(FRASES_DA_AGENDA.FILA_FECHADA).toBeTruthy();
    });

    it('excecoes gravada continua igual no cancelar, no cancelar da academia e no entrar na fila', async () => {
      comAula([reservaMarcada('x'), reservaMarcada('b')], { excecoes: ['x'] });
      await cancelarReserva({ db: {}, appUser, aula: aula2(), grade: g2, leadId: 'b', noPrazo: true, agora: AGORA });
      expect(lida().excecoes).toEqual(['x']);
      await marcar('c');
      await entrarNaFila({ db: {}, appUser, aula: aula2(), grade: g2, aluno: { leadId: 'l1', nome: 'l1' }, agora: AGORA });
      expect(lida().excecoes).toEqual(['x']);
      await cancelarAulasDaAcademia({ db: {}, appUser, aulas: [aula2()], grades: [g2], motivo: 'feriado', agora: AGORA });
      expect(lida().excecoes).toEqual(['x']);
    });

    it('a reposição na aula cancelada pela academia não conta em alunos', async () => {
      comAula([reservaMarcada('a'), { ...reservaMarcada('r1'), origem: 'reposicao', creditoUsado: 'aluno' }]);
      expect(await cancelarAulasDaAcademia({ db: {}, appUser, aulas: [aula2()], grades: [g2], motivo: 'feriado', agora: AGORA }))
        .toEqual({ aulas: 1, alunos: 1 });
    });
  });
});
