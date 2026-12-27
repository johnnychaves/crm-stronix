import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A agenda da equipe no STRONIX Coach (coach-semana), com o Firestore trocado
// pelo banco em memória da catraca (ver _catracaBanco.js).
const ctx = vi.hoisted(() => ({ banco: null, limite: { ok: true, chamadas: [] } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return {
    adminDb: ctx.banco.adminDb,
    admin: ctx.banco.admin,
    adminAuth: { getUser: async () => ({ email: 'gestor@academia.com' }) },
    verifyRequest: async () => null,
  };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => false }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ pode: false, gestor: false, membro: null }) }));
vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (chave) => {
    ctx.limite.chamadas.push(chave);
    return ctx.limite.ok ? { ok: true } : { ok: false, retryAfterMs: 1000 };
  },
}));

const { handleCoach } = await import('../_coach.js');
const { generateCoachKey } = await import('../_coachKey.js');
const { esquecerContratos } = await import('../_coachAgendaDados.js');
const { semanaValida } = await import('../_coachSemanaRegras.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
// Segunda, 28/12/2026, 17:30 em Brasília. A semana vai até 03/01.
const SEG = '2026-12-28';
const br = (dia, hora = '00:00') => new Date(`${dia}T${hora}:00-03:00`);

async function chamar(corpo = {}, { chave = CHAVE } = {}) {
  const req = { method: 'POST', headers: { 'x-coach-key': chave }, body: { action: 'coach-semana', tenant: ACAD, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCoach(req, res);
  return saida;
}

const experimental = (id, leadId, quando, extra = {}) => ctx.banco.semear(A('stronix_aulas', id), {
  leadId, leadName: 'Nome antigo', scheduledFor: quando, modality: 'Musculação', status: 'agendada',
  professorId: 'p1', professorName: 'Rafael', freepassId: null, ...extra,
});
const passe = (id, leadId, extra = {}) => ctx.banco.semear(A('stronix_freepass', id), {
  leadId, typeId: 't', typeName: 'Passe de 3 aulas', modalidadeName: 'Musculação', kind: 'aulas', total: 3,
  startsAt: br(SEG), endsAt: br('2027-01-02'), status: 'correndo', contractAtStart: null, ...extra,
});

beforeEach(() => {
  ctx.banco.limpar();
  esquecerContratos();
  ctx.limite = { ok: true, chamadas: [] };
  ctx.banco.semear('tenants/acad', {
    status: 'active', modules: ['faltosos'], integrations: { coach: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } },
  });
  ctx.banco.semear(A('stronix_modalities', 'pil'), { name: 'Pilates' });
  ctx.banco.semear(A('stronix_planos', 'pl'), { name: 'Pilates 2x', modalityIds: ['pil'], agenda: { pil: { aulasSemana: 2 } } });
  ctx.banco.semear(A('stronix_grades', 'g1'), {
    name: 'Pilates', modalidadeId: 'pil', ativo: true, professorId: 'p1', professorName: 'Rafael',
    horarios: [{ id: 'h1', diaSemana: 1, inicio: '17:00', duracaoMin: 60, vagas: 4 }, { id: 'h2', diaSemana: 3, inicio: '08:00', duracaoMin: 60, vagas: 4 }],
  });
  ctx.banco.semear(A('stronix_grades', 'gx'), {
    name: 'Horários de experimental', tipo: 'experimental', modalidadeId: 'pil', ativo: true,
    horarios: [{ id: 'hx', diaSemana: 2, inicio: '15:00', duracaoMin: 60, vagas: 2 }],
  });
  const fixo = (leadId, nome) => ({ leadId, nome, desde: '2026-11-01', porUid: 'u0' });
  for (const h of ['h1', 'h2']) {
    ctx.banco.semear(A('stronix_agenda_fixos', `g1_${h}`), { gradeId: 'g1', horarioId: h, alunos: [fixo('ana', 'Ana Souza'), fixo('bia', 'Bia Lima')], alunoIds: ['ana', 'bia'] });
  }
  // A Ana tem contrato valendo; o da Bia já acabou.
  const contrato = (id, leadId, fim) => ctx.banco.semear(A('stronix_contratos', id), { leadId, planId: 'pl', status: 'ativo', startsAt: br('2026-01-05'), endsAt: fim });
  contrato('ca', 'ana', br('2027-06-01'));
  contrato('cb', 'bia', br('2026-12-20'));
  ctx.banco.semear(A('stronix_presencas', 'ana_2026-12'), { leadId: 'ana', mes: '2026-12', dias: { [SEG]: { hora: '16:52', horas: ['16:52'] } } });
  ctx.banco.semear(A('stronix_leads', 'julia'), {
    name: 'Júlia Ramos', whatsapp: '51999990000', cpf: '12345678909', dor: 'Emagrecer', observation: 'Joelho direito', consultantName: 'Marina', status: 'Agendado', currentContractId: null,
  });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(br(SEG, '17:30'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('coach-semana', () => {
  it('chave errada, limite e semana fora do alcance são recusados', async () => {
    expect((await chamar({}, { chave: generateCoachKey().key })).status).toBe(401);
    expect((await chamar({ segunda: '2026-12-29' })).corpo).toMatchObject({ error: 'dados_invalidos', field: 'segunda' });
    expect((await chamar({ segunda: '2027-06-07' })).status).toBe(400);
    ctx.limite.ok = false;
    expect((await chamar()).status).toBe(429);
  });

  it('devolve as turmas da semana, com a chegada de hoje e quem não ocupa vaga na aula futura', async () => {
    const { status, corpo } = await chamar();
    expect(status).toBe(200);
    expect(corpo).toMatchObject({ hoje: SEG, segunda: SEG });
    expect(corpo.aulas.map((a) => `${a.dia} ${a.inicio}`)).toEqual([`${SEG} 17:00`, '2026-12-30 08:00']);
    const [hoje, quarta] = corpo.aulas;
    expect(hoje.professor).toEqual({ id: 'p1', nome: 'Rafael' });
    expect(hoje.alunos.map((a) => [a.nome, a.chegou])).toEqual([['Ana Souza', '16:52'], ['Bia Lima', null]]);
    expect(quarta).toMatchObject({ ocupadas: 1, vagas: 4 });
    expect(quarta.alunos.map((a) => a.fora)).toEqual([null, 'sem-contrato']);
  });

  it('a experimental traz o passe por aulas: qual aula é, quantas faltam e as marcadas', async () => {
    passe('f1', 'julia');
    experimental('r1', 'julia', br(SEG, '18:00'), { freepassId: 'f1' });
    experimental('r2', 'julia', br('2026-12-30', '18:00'), { freepassId: 'f1' });
    experimental('r3', 'julia', br('2027-01-04', '10:00'), { freepassId: 'f1' });
    experimental('r4', 'julia', br('2026-12-29', '10:00'), { freepassId: 'f1', status: 'cancelled' });
    const { corpo } = await chamar();
    expect(corpo.experimentais.map((e) => e.id)).toEqual(['r1', 'r2']);
    expect(corpo.experimentais[0]).toMatchObject({
      nome: 'Júlia Ramos', dia: SEG, inicio: '18:00', duracaoMin: 60, modalidade: 'Musculação', procura: 'Emagrecer', observacao: 'Joelho direito', consultor: 'Marina',
      professores: [{ id: 'p1', nome: 'Rafael' }], sozinho: false,
      passe: { nome: 'Passe de 3 aulas', tipo: 'aulas', total: 3, aula: 1, faltam: 2, ate: '2027-01-02', corre: true },
    });
    expect(corpo.experimentais[0].passe.aulas.map((a) => a.dia)).toEqual([SEG, '2026-12-30', '2027-01-04']);
  });

  it('a avulsa mostra o passe por dias que corre na modalidade, e fica sem passe nas outras', async () => {
    passe('f2', 'julia', { typeName: '7 dias', kind: 'dias', total: 7, endsAt: br('2027-01-01') });
    experimental('r1', 'julia', br(SEG, '20:30'));
    experimental('r2', 'julia', br('2026-12-29', '09:00'), { modality: 'Pilates' });
    const [mus, pil] = (await chamar()).corpo.experimentais;
    expect(mus).toMatchObject({ dia: SEG, inicio: '20:30', passe: { tipo: 'dias', total: 7, faltam: 4, corre: true } });
    expect(pil.passe).toBeNull();
  });

  it('o passe de quem já se matriculou não corre', async () => {
    passe('f2', 'julia', { kind: 'dias', total: 7, contractAtStart: 'outro' });
    experimental('r1', 'julia', br(SEG, '18:00'));
    expect((await chamar()).corpo.experimentais[0].passe).toBeNull();
  });

  it('visita e cancelada ficam fora, domingo à noite entra, e vários professores vão com o nome', async () => {
    experimental('v', 'julia', br(SEG, '10:00'), { type: 'visita' });
    experimental('c', 'julia', br(SEG, '11:00'), { status: 'cancelled' });
    experimental('d', 'julia', br('2027-01-03', '22:00'), { professorIds: ['p1', 'p2'], professorNames: ['Rafael', 'Camila'] });
    experimental('s', 'julia', br('2027-01-02', '09:00'), { professorId: null, professorName: null, soloTraining: true });
    const { experimentais } = (await chamar()).corpo;
    expect(experimentais.map((e) => e.id)).toEqual(['s', 'd']);
    expect(experimentais[0].sozinho).toBe(true);
    expect(experimentais[1].professores.map((p) => p.nome)).toEqual(['Rafael', 'Camila']);
  });

  it('telefone e CPF nunca saem', async () => {
    experimental('r1', 'julia', br(SEG, '18:00'));
    const texto = JSON.stringify((await chamar()).corpo);
    expect(texto).not.toMatch(/51999990000|12345678909/);
  });
});

it('semanaValida: só segunda-feira, de 8 semanas atrás a 8 à frente', () => {
  expect(semanaValida('2027-02-22', SEG)).toBe(true);
  expect(semanaValida('2027-03-01', SEG)).toBe(false);
  expect(semanaValida('2026-12-30', SEG)).toBe(false);
  expect(semanaValida(20261228, SEG)).toBe(false);
});
