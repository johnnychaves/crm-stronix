import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// O que a equipe faz nas aulas pela Agenda da Gestão (aula-marcar, -cancelar,
// -destinos, -reagendar e -experimental), pelo ID token. As contas são as do
// coachAulas.test.js; aqui se confere quem pode e o que fica gravado.
const ctx = vi.hoisted(() => ({ banco: null, auth: null, limite: true }));
vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: ctx.limite }) }));
vi.mock('../_perfis.js', () => ({
  podeNoServidor: async (_t, uid) => {
    const m = ctx.banco.ler(`artifacts/acad/public/data/stronix_users/${uid}`);
    return { pode: false, gestor: m?.role === 'admin', membro: m ? { ...m, id: uid } : null };
  },
}));

const { ehDaEquipe, handleAulaDaEquipe, pessoaDaAgenda } = await import('../_aulaDaEquipe.js');
const { esquecerContratos } = await import('../_coachAgendaDados.js');

const A = (nome, id) => `artifacts/acad/public/data/${nome}/${id}`;
const SEG = '2026-12-28';
const br = (dia, hora = '00:00') => new Date(`${dia}T${hora}:00-03:00`);
const QUA8 = 'g1_2026-12-30_0800';
const QUI7 = 'g1_2026-12-31_0700';
const SEX9 = 'g2_2027-01-01_0900';

async function chamar(uid, acao, corpo = {}) {
  ctx.auth = uid ? { uid, tenantId: 'acad' } : null;
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  esquecerContratos();
  await handleAulaDaEquipe({ method: 'POST', headers: {}, body: { action: `aula-${acao}`, ...corpo } }, res);
  return saida;
}
const ler = (nome, id) => ctx.banco.ler(A(nome, id));
const reservaDe = (chave, leadId) => ler('stronix_agenda_aulas', chave)?.reservas.filter((r) => r.leadId === leadId).at(-1);
const linhas = () => ctx.banco.listar(A('stronix_interactions', '').slice(0, -1)).map((c) => ctx.banco.ler(c));

beforeEach(() => {
  ctx.banco.limpar();
  ctx.limite = true;
  ctx.banco.semear('tenants/acad', { status: 'active', modules: ['faltosos'] });
  const gente = {
    gestor: { name: 'Gestor', role: 'admin' },
    rafael: { name: 'Rafael', role: 'professor', professorId: 'p1' },
    // Professor com o perfil próprio da academia, que só abre a Agenda.
    carla: { name: 'Carla', role: 'professor', professorId: 'p2', acesso: { perfilId: 'x', atende: false, permissoes: ['tela.agenda'] } },
    marina: { name: 'Marina', role: 'consultant' },
    // Marca aula, mas não recebeu a exceção, e um perfil sem a Agenda.
    semAgenda: { name: 'Lia', role: 'professor', professorId: 'p1', acesso: { perfilId: 'y', atende: false, permissoes: ['tela.clientes'] } },
  };
  for (const [id, d] of Object.entries(gente)) ctx.banco.semear(A('stronix_users', id), { authUid: id, ativo: true, ...d });
  ctx.banco.semear(A('stronix_modalities', 'pil'), { name: 'Pilates' });
  ctx.banco.semear(A('stronix_planos', 'pl'), { name: 'Pilates 2x', modalityIds: ['pil'], agenda: { pil: { aulasSemana: 2 } } });
  const h = (id, diaSemana, inicio) => ({ id, diaSemana, inicio, duracaoMin: 60, vagas: 2 });
  const prazos = { checkinAbreMin: 10080, checkinFechaMin: 0, cancelaAteMin: 120, filaFechaMin: 60 };
  ctx.banco.semear(A('stronix_grades', 'g1'), { name: 'Pilates', modalidadeId: 'pil', ativo: true, professorId: 'p1', professorName: 'Rafael', prazos, horarios: [h('h2', 3, '08:00'), h('h3', 4, '07:00')] });
  ctx.banco.semear(A('stronix_grades', 'g2'), { name: 'Pilates B', modalidadeId: 'pil', ativo: true, professorId: 'p2', professorName: 'Carla', prazos, horarios: [h('k1', 5, '09:00')] });
  for (const [id, name] of [['bia', 'Bia Lima'], ['caio', 'Caio Dias']]) {
    ctx.banco.semear(A('stronix_leads', id), { name, status: 'Venda', consultantId: 'm1', consultantAuthUid: 'um1' });
    ctx.banco.semear(A('stronix_contratos', `c-${id}`), { leadId: id, planId: 'pl', status: 'ativo', startsAt: br('2026-01-05'), endsAt: br('2027-06-01') });
  }
  vi.useFakeTimers({ toFake: ['Date'], now: br(SEG, '09:00') });
});
afterEach(() => vi.useRealTimers());

describe('quem pode', () => {
  it('sem login, sem Agenda, sem o módulo e no limite, recusa', async () => {
    expect((await chamar(null, 'marcar', { chave: QUA8, leadId: 'bia' })).status).toBe(401);
    expect((await chamar('semAgenda', 'marcar', { chave: QUA8, leadId: 'bia' })).status).toBe(403);
    expect((await chamar('ninguem', 'marcar', { chave: QUA8, leadId: 'bia' })).status).toBe(403);
    ctx.limite = false;
    expect((await chamar('rafael', 'marcar', { chave: QUA8, leadId: 'bia' })).status).toBe(429);
    ctx.limite = true;
    ctx.banco.semear('tenants/acad', { status: 'active', modules: [] });
    expect((await chamar('rafael', 'marcar', { chave: QUA8, leadId: 'bia' })).corpo.error).toBe('so_gestao');
  });
  it('o professor só na turma dele, com ou sem perfil próprio; quem marca, em qualquer uma', async () => {
    expect((await chamar('rafael', 'marcar', { chave: SEX9, leadId: 'bia' })).corpo.error).toBe('de_outro');
    expect((await chamar('carla', 'marcar', { chave: SEX9, leadId: 'bia' })).status).toBe(200);
    expect((await chamar('marina', 'marcar', { chave: QUA8, leadId: 'caio' })).status).toBe(200);
  });
  it('acima do limite só com a permissão da exceção', async () => {
    expect(pessoaDaAgenda({ role: 'admin', name: 'G' }, 'g')).toMatchObject({ papel: 'dono', excecao: true });
    expect(pessoaDaAgenda({ role: 'consultant', name: 'M' }, 'm')).toMatchObject({ papel: 'coordenacao', excecao: false });
    ctx.banco.semear(A('stronix_planos', 'pl'), { name: 'Pilates 1x', modalityIds: ['pil'], agenda: { pil: { aulasSemana: 1 } } });
    await chamar('marina', 'marcar', { chave: QUA8, leadId: 'bia' });
    expect((await chamar('marina', 'marcar', { chave: QUI7, leadId: 'bia', motivo: 'Aniversário' })).corpo.error).toBe('sem_excecao');
    expect((await chamar('gestor', 'marcar', { chave: QUI7, leadId: 'bia', motivo: 'Aniversário' })).corpo.origem).toBe('excecao');
  });
  it('só as cinco ações são daqui: a presença continua na dela', () => {
    expect(['aula-marcar', 'aula-cancelar', 'aula-destinos', 'aula-reagendar', 'aula-experimental'].every(ehDaEquipe)).toBe(true);
    expect(['aula-chegadas', 'aula-confirmar', 'toString', null].some(ehDaEquipe)).toBe(false);
  });
});

describe('o que fica gravado', () => {
  it('diz que veio da Agenda, no nome de quem fez', async () => {
    await chamar('rafael', 'marcar', { chave: QUA8, leadId: 'bia' });
    expect(reservaDe(QUA8, 'bia')).toMatchObject({ status: 'marcada', via: 'agenda', porUid: 'rafael' });
    await chamar('rafael', 'cancelar', { chave: QUA8, leadId: 'bia' });
    expect(reservaDe(QUA8, 'bia')).toMatchObject({ status: 'cancelada', canceladaVia: 'agenda', canceladaPorNome: 'Rafael', canceladaNoPrazo: true });
    expect(linhas().map((l) => [l.via, l.actorId])).toEqual([['agenda', 'rafael'], ['agenda', 'rafael']]);
  });
  it('reagenda numa vez só, e quem não cabe na nova não perde a de agora', async () => {
    await chamar('rafael', 'marcar', { chave: QUA8, leadId: 'bia' });
    const d = await chamar('rafael', 'destinos', { chave: QUA8, leadId: 'bia' });
    expect(d.corpo).toMatchObject({ segunda: SEG, noPrazo: true });
    expect(d.corpo.aulas.map((a) => [a.chave, a.pode])).toEqual([[QUI7, true], [SEX9, true]]);
    expect((await chamar('rafael', 'reagendar', { chave: QUA8, para: 'g1_2026-12-31_1900', leadId: 'bia' })).status).toBe(404);
    expect(reservaDe(QUA8, 'bia').status).toBe('marcada');
    expect((await chamar('rafael', 'reagendar', { chave: QUA8, para: QUI7, leadId: 'bia' })).status).toBe(200);
    expect(reservaDe(QUA8, 'bia')).toMatchObject({ status: 'cancelada', canceladaComo: 'reagendada', canceladaVia: 'agenda' });
    expect(reservaDe(QUI7, 'bia')).toMatchObject({ status: 'marcada', via: 'agenda', reagendadaDe: QUA8 });
  });
  it('fora do prazo pergunta antes', async () => {
    await chamar('rafael', 'marcar', { chave: QUA8, leadId: 'bia' });
    vi.setSystemTime(br('2026-12-30', '07:00'));
    expect((await chamar('rafael', 'cancelar', { chave: QUA8, leadId: 'bia' })).corpo.error).toBe('fora_do_prazo');
    expect((await chamar('rafael', 'cancelar', { chave: QUA8, leadId: 'bia', foraDoPrazo: true })).corpo.noPrazo).toBe(false);
  });
  it('o recado da experimental fica no registro e na ficha, sem mexer no lead', async () => {
    ctx.banco.semear(A('stronix_aulas', 'r1'), { leadId: 'caio', leadName: 'Caio Dias', type: 'aula', status: 'agendado', scheduledFor: br(SEG, '08:00'), professorId: 'p1', professorIds: ['p1'], modality: 'Pilates' });
    const lead = ler('stronix_leads', 'caio');
    expect((await chamar('carla', 'experimental', { id: 'r1', veio: true })).corpo.error).toBe('de_outro');
    expect((await chamar('rafael', 'experimental', { id: 'r1', veio: true, como: 'Gostou' })).status).toBe(200);
    expect(ler('stronix_aulas', 'r1').professorDiz).toMatchObject({ veio: true, como: 'Gostou', porNome: 'Rafael' });
    expect(linhas()).toMatchObject([{ via: 'agenda', text: 'Recado da aula experimental de 28/12 às 08:00: veio. Gostou' }]);
    expect(ler('stronix_leads', 'caio')).toEqual(lead);
  });
});
