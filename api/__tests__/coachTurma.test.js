import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// O modo turma do STRONIX Coach (coach-aulas-do-dia), com o Firestore trocado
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

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
// Segunda, 07/12/2026, 09:00 em Brasília.
const SEG = '2026-12-07';
const br = (dia, hora = '00:00') => new Date(`${dia}T${hora}:00-03:00`);

async function chamar(corpo = {}, { chave = CHAVE } = {}) {
  const req = { method: 'POST', headers: chave ? { 'x-coach-key': chave } : {}, body: { action: 'coach-aulas-do-dia', tenant: ACAD, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCoach(req, res);
  return saida;
}

const reserva = (leadId, nome, extra = {}) => ({ leadId, nome, contractId: `c-${leadId}`, origem: 'checkin', status: 'marcada', marcadaEm: 'x', porUid: 'u0', ...extra });

beforeEach(() => {
  ctx.banco.limpar();
  ctx.limite = { ok: true, chamadas: [] };
  ctx.banco.semear('tenants/acad', {
    status: 'active', modules: ['faltosos'], integrations: { coach: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } },
  });
  ctx.banco.semear(A('stronix_modalities', 'func'), { name: 'Funcional' });
  ctx.banco.semear(A('stronix_grades', 'g1'), {
    name: 'Funcional manhã', modalidadeId: 'func', ativo: true, professorId: 'p1', professorName: 'Heloísa',
    horarios: [{ id: 'h1', diaSemana: 1, inicio: '07:00', duracaoMin: 60, vagas: 10 }, { id: 'h2', diaSemana: 1, inicio: '18:00', duracaoMin: 60, vagas: 10 },
      { id: 'h3', diaSemana: 2, inicio: '07:00', duracaoMin: 60, vagas: 10 }],
  });
  ctx.banco.semear(A('stronix_grades', 'g2'), {
    name: 'Desligada', modalidadeId: 'func', ativo: false, horarios: [{ id: 'hx', diaSemana: 1, inicio: '08:00', duracaoMin: 60, vagas: 4 }],
  });
  ctx.banco.semear(A('stronix_agenda_fixos', 'g1_h1'), {
    gradeId: 'g1', horarioId: 'h1', alunos: [{ leadId: 'ana', nome: 'Ana Souza', desde: '2026-11-01', porUid: 'u0' }], alunoIds: ['ana'],
  });
  ctx.banco.semear(A('stronix_agenda_aulas', `g1_${SEG}_1800`), {
    tenantId: ACAD, gradeId: 'g1', horarioId: 'h2', modalidadeId: 'func', unitId: null, professorId: 'p1', professorName: 'Heloísa',
    dia: SEG, inicio: '18:00', duracaoMin: 60, vagas: 10, status: 'aberta',
    reservas: [reserva('bia', 'Beatriz Lima'), reserva('caio', 'Caio', { status: 'cancelada' }), reserva('dani', 'Daniela', { origem: 'reposicao' })],
    ocupadas: 2, fila: [{ leadId: 'edu', nome: 'Eduardo', entrouEm: 'x' }], alunoIds: ['bia', 'caio', 'dani', 'edu'],
  });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(br(SEG, '09:00'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('coach-aulas-do-dia', () => {
  it('chave errada responde como as outras ações da ponte', async () => {
    const r = await chamar({}, { chave: generateCoachKey().key });
    expect(r).toMatchObject({ status: 401, corpo: { error: 'credencial_invalida' } });
  });

  it('limite por academia responde 429', async () => {
    ctx.limite.ok = false;
    expect((await chamar()).status).toBe(429);
    expect(ctx.limite.chamadas).toEqual(['coach-turma:acad']);
  });

  it('só aceita de ontem a amanhã', async () => {
    expect((await chamar({ dia: '2026-12-09' })).corpo).toMatchObject({ error: 'dados_invalidos', field: 'dia' });
    expect((await chamar({ dia: 'amanha' })).corpo).toMatchObject({ field: 'dia' });
    expect((await chamar({ dia: '2026-12-08' })).status).toBe(200);
  });

  it('devolve as aulas de hoje com professor, alunos na aula e a fila', async () => {
    const r = await chamar();
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ hoje: SEG, dia: SEG });
    expect(r.corpo.aulas.map((a) => a.chave)).toEqual([`g1_${SEG}_0700`, `g1_${SEG}_1800`]);
    const [manha, noite] = r.corpo.aulas;
    expect(manha).toMatchObject({
      gradeNome: 'Funcional manhã', modalidade: { id: 'func', nome: 'Funcional' }, inicio: '07:00', duracaoMin: 60, vagas: 10,
      status: 'aberta', professor: { id: 'p1', nome: 'Heloísa' },
      alunos: [{ leadId: 'ana', nome: 'Ana Souza', origem: 'fixo', status: 'marcada', chegou: null }], fila: [],
    });
    // A reserva cancelada sai; a reposição fica com a origem.
    expect(noite.alunos).toEqual([
      { leadId: 'bia', nome: 'Beatriz Lima', origem: 'checkin', status: 'marcada', chegou: null },
      { leadId: 'dani', nome: 'Daniela', origem: 'reposicao', status: 'marcada', chegou: null },
    ]);
    expect(noite.fila).toEqual([{ leadId: 'edu', nome: 'Eduardo' }]);
  });

  it('não leva nada além do id e do nome do aluno', async () => {
    const { aulas } = (await chamar()).corpo;
    for (const a of aulas) {
      for (const al of a.alunos) expect(Object.keys(al).sort()).toEqual(['chegou', 'leadId', 'nome', 'origem', 'status']);
      for (const f of a.fila) expect(Object.keys(f).sort()).toEqual(['leadId', 'nome']);
    }
  });

  it('amanhã traz as aulas de amanhã', async () => {
    const r = await chamar({ dia: '2026-12-08' });
    expect(r.corpo.aulas.map((a) => a.chave)).toEqual(['g1_2026-12-08_0700']);
  });
});

describe('a catraca na lista da aula', () => {
  const passou = (leadId, horas) => ctx.banco.semear(A('stronix_presencas', `${leadId}_2026-12`), { leadId, mes: '2026-12', dias: { [SEG]: { hora: horas[0], horas, origens: ['catraca'], modalidades: [] } } });

  it('quem treinou de manhã e voltou para a aula da noite aparece com a hora da volta', async () => {
    passou('bia', ['06:10', '17:52']);
    passou('dani', ['06:10']);
    vi.setSystemTime(br(SEG, '18:05'));
    const noite = (await chamar()).corpo.aulas[1];
    expect(noite.alunos.map((a) => [a.leadId, a.chegou])).toEqual([['bia', '17:52'], ['dani', null]]);
    expect(noite).toMatchObject({ confirmada: null, podeConfirmar: true, catraca: { ligada: false, emDia: false } });
  });

  it('a aula que não começou ainda não se confirma', async () => {
    expect((await chamar()).corpo.aulas.map((a) => a.podeConfirmar)).toEqual([true, false]);
  });
});

describe('coach-aula-confirmar', () => {
  const NOITE = `g1_${SEG}_1800`;
  const confirmar = (corpo) => chamar({ action: 'coach-aula-confirmar', chave: NOITE, professor: 'Heloísa', ...corpo });
  const doc = () => ctx.banco.ler(A('stronix_agenda_aulas', NOITE));
  beforeEach(() => {
    ctx.banco.semear(A('stronix_presencas', 'dani_2026-12'), { leadId: 'dani', mes: '2026-12', dias: { [SEG]: { hora: '17:40', horas: ['17:40'], origens: ['catraca'], modalidades: [] } } });
    vi.setSystemTime(br(SEG, '18:20'));
  });

  it('grava quem fez a aula e separa quem só veio à academia de quem não veio', async () => {
    const r = await confirmar({ presentes: ['bia'], faltas: ['dani'] });
    expect(r).toMatchObject({ status: 200, corpo: { ok: true, presentes: 1, faltas: 1, confirmada: { por: 'Heloísa' } } });
    const { reservas, ...aula } = doc();
    expect(aula).toMatchObject({ status: 'aberta', ocupadas: 2, atualizadoPorId: 'coach-tablet', concluidaPor: { nome: 'Heloísa', via: 'tablet' }, concluidaEm: br(SEG, '18:20').toISOString() });
    expect(reservas.map((x) => [x.leadId, x.status, x.chegou, x.veioNaAcademia])).toEqual([
      ['bia', 'presente', undefined, undefined], ['caio', 'cancelada', undefined, undefined], ['dani', 'faltou', '17:40', true],
    ]);
  });

  it('corrigir no mesmo dia troca o resultado e não deixa sobra', async () => {
    await confirmar({ presentes: ['bia'], faltas: ['dani'] });
    expect((await confirmar({ presentes: ['bia', 'dani'], faltas: [] })).status).toBe(200);
    const dani = doc().reservas.find((x) => x.leadId === 'dani');
    expect(dani).toMatchObject({ status: 'presente', chegou: '17:40' });
    expect(dani).not.toHaveProperty('veioNaAcademia');
  });

  it('aluno que a tela não mostrou não leva falta sem ninguém ver', async () => {
    const r = await confirmar({ presentes: ['bia'], faltas: [] });
    expect(r).toMatchObject({ status: 409, corpo: { error: 'lista_mudou' } });
    expect(doc().concluidaEm).toBeUndefined();
  });

  it('recusa antes do início, em outro dia e com pedido fora do formato', async () => {
    vi.setSystemTime(br(SEG, '17:59'));
    expect((await confirmar({ presentes: ['bia'], faltas: ['dani'] })).corpo.error).toBe('aula_nao_comecou');
    vi.setSystemTime(br('2026-12-08', '08:00'));
    expect((await confirmar({ presentes: ['bia'], faltas: ['dani'] })).corpo).toMatchObject({ error: 'dados_invalidos', field: 'chave' });
    expect((await confirmar({ presentes: 'bia' })).corpo).toMatchObject({ field: 'presentes' });
    expect((await confirmar({ chave: 'x/y' })).corpo).toMatchObject({ field: 'chave' });
  });

  it('quem apareceu sem marcar entra com contrato da modalidade, e sem contrato é recusado pelo nome', async () => {
    ctx.banco.semear(A('stronix_leads', 'gui'), { name: 'Guilherme' });
    const sem = await confirmar({ presentes: ['bia', 'dani'], faltas: [], extras: ['gui'] });
    expect(sem.status).toBe(409);
    expect(sem.corpo).toMatchObject({ error: 'nao_pode_entrar', leadId: 'gui' });
    expect(sem.corpo.message).toMatch(/^Guilherme: /);

    ctx.banco.semear(A('stronix_planos', 'pl'), { name: 'Funcional 2x', modalidadeIds: ['func'], agenda: { func: { aulasSemana: 2, noApp: true } } });
    ctx.banco.semear(A('stronix_contratos', 'c-gui'), {
      leadId: 'gui', planId: 'pl', status: 'ativo', startsAt: br('2026-11-01'), endsAt: br('2027-02-01'), agendaRegra: { func: { aulasSemana: 2, noApp: true } },
    });
    const com = await confirmar({ presentes: ['bia', 'dani'], faltas: [], extras: ['gui'] });
    expect(com).toMatchObject({ status: 200, corpo: { presentes: 3 } });
    expect(doc().reservas.find((x) => x.leadId === 'gui')).toMatchObject({ status: 'presente', naHora: true, contractId: 'c-gui', origem: 'checkin' });
    expect(doc().alunoIds).toContain('gui');
  });
});
