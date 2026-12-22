import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A presença confirmada pela Agenda da Gestão (aula-chegadas e aula-confirmar),
// com o Firestore trocado pelo banco em memória (ver _catracaBanco.js).
const ctx = vi.hoisted(() => ({ banco: null, auth: null }));
vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: true }) }));
vi.mock('../_perfis.js', () => ({
  podeNoServidor: async (_t, uid) => {
    const m = ctx.banco.ler(`artifacts/acad/public/data/stronix_users/${uid}`);
    return { pode: false, gestor: m?.role === 'admin', membro: m ? { ...m, id: uid } : null };
  },
}));

const { handleAulaPresenca } = await import('../_aulaPresenca.js');

const A = (nome, id) => `artifacts/acad/public/data/${nome}/${id}`;
const DIA = '2026-12-28';
const CHAVE = `g1_${DIA}_1800`;
const br = (dia, hora) => new Date(`${dia}T${hora}:00-03:00`);
const doc = () => ctx.banco.ler(A('stronix_agenda_aulas', CHAVE));

async function chamar(uid, action, corpo = {}) {
  ctx.auth = uid ? { uid, tenantId: 'acad' } : null;
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleAulaPresenca({ method: 'POST', headers: {}, body: { action, chave: CHAVE, ...corpo } }, res);
  return saida;
}
const confirmar = (uid, corpo = { presentes: ['bia'], faltas: ['dani'] }) => chamar(uid, 'aula-confirmar', corpo);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: br(DIA, '19:10') });
  ctx.banco.limpar();
  ctx.banco.semear('tenants/acad', { status: 'active', modules: ['faltosos'], integrations: { catraca: { lastSeenAt: br(DIA, '19:08') } } });
  ctx.banco.semear(A('stronix_modalities', 'func'), { name: 'Funcional' });
  ctx.banco.semear(A('stronix_grades', 'g1'), {
    name: 'Funcional', modalidadeId: 'func', ativo: true, professorId: 'p1', professorName: 'Heloísa',
    horarios: [{ id: 'h1', diaSemana: 1, inicio: '18:00', duracaoMin: 60, vagas: 10 }],
  });
  const reserva = (leadId, nome) => ({ leadId, nome, contractId: `c-${leadId}`, origem: 'checkin', status: 'marcada', marcadaEm: 'x', porUid: 'u0' });
  ctx.banco.semear(A('stronix_agenda_aulas', CHAVE), {
    tenantId: 'acad', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'func', dia: DIA, inicio: '18:00', duracaoMin: 60, vagas: 10,
    professorId: 'p1', professorName: 'Heloísa', status: 'aberta', reservas: [reserva('bia', 'Bia Lima'), reserva('dani', 'Dani Reis')], fila: [], ocupadas: 2, alunoIds: ['bia', 'dani'],
  });
  ctx.banco.semear(A('stronix_presencas', 'dani_2026-12'), { leadId: 'dani', mes: '2026-12', dias: { [DIA]: { hora: '07:00', horas: ['07:00', '17:50'], origens: ['catraca'], modalidades: [] } } });
  ctx.banco.semear(A('stronix_users', 'gestor'), { name: 'Gestor', role: 'admin' });
  ctx.banco.semear(A('stronix_users', 'helo'), { name: 'Heloísa', role: 'professor', professorId: 'p1' });
  ctx.banco.semear(A('stronix_users', 'outro'), { name: 'Rafael', role: 'professor', professorId: 'p2' });
});
afterEach(() => vi.useRealTimers());

describe('aula-chegadas', () => {
  it('diz a hora de quem passou na catraca para a aula e que a catraca está em dia', async () => {
    expect(await chamar('helo', 'aula-chegadas')).toEqual({ status: 200, corpo: { chegadas: { dani: '17:50' }, catraca: { ligada: true, emDia: true } } });
  });
  it('com a catraca parada antes da aula, avisa que não está em dia', async () => {
    ctx.banco.semear('tenants/acad', { status: 'active', modules: ['faltosos'], integrations: { catraca: { lastSeenAt: br(DIA, '15:00') } } });
    expect((await chamar('helo', 'aula-chegadas')).corpo.catraca).toEqual({ ligada: true, emDia: false });
  });
});

describe('aula-confirmar', () => {
  it('o professor da aula confirma, com o nome dele', async () => {
    expect(await confirmar('helo')).toMatchObject({ status: 200, corpo: { presentes: 1, faltas: 1, confirmada: { por: 'Heloísa' } } });
    expect(doc()).toMatchObject({ atualizadoPorId: 'helo', concluidaPor: { nome: 'Heloísa', uid: 'helo', via: 'agenda' } });
    expect(doc().reservas.map((r) => [r.leadId, r.status, r.veioNaAcademia])).toEqual([['bia', 'presente', undefined], ['dani', 'faltou', true]]);
  });
  it('sem login, sem cadastro ou professor de outra aula: recusa e nada grava', async () => {
    expect((await confirmar(null)).status).toBe(401);
    expect((await confirmar('fantasma')).status).toBe(403);
    expect((await confirmar('outro')).status).toBe(403);
    expect(doc().concluidaEm).toBeUndefined();
  });
  it('a academia sem a Gestão não usa', async () => {
    ctx.banco.semear('tenants/acad', { status: 'active', modules: [] });
    expect((await confirmar('gestor')).status).toBe(403);
  });
  it('no dia seguinte o professor não corrige, e o gestor corrige', async () => {
    await confirmar('helo');
    vi.setSystemTime(br('2026-12-29', '09:00'));
    expect(await confirmar('helo')).toMatchObject({ status: 409, corpo: { error: 'ja_confirmada' } });
    expect((await confirmar('gestor', { presentes: ['bia', 'dani'], faltas: [] })).status).toBe(200);
    expect(doc().reservas.every((r) => r.status === 'presente')).toBe(true);
  });
});
