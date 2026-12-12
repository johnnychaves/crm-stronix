import { describe, it, expect, vi, beforeEach } from 'vitest';

// A troca do professor de um aluno feita no STRONIX Coach (coach-aluno-professor),
// com o Firestore trocado pelo banco em memória da catraca.
const ctx = vi.hoisted(() => ({ banco: null, limite: { ok: true, chamadas: [] } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => null };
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
const { PROFESSOR_MENSAGENS, lerTrocaDeProfessor } = await import('../_coachProfessor.js');

const ACAD = 'acad';
const DATA = `artifacts/${ACAD}/public/data`;
const LEAD = (id) => `${DATA}/stronix_leads/${id}`;
const PROF = (id) => `${DATA}/stronix_professores/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
const tenant = (extra = {}) => ({
  status: 'active', modules: ['faltosos'], integrations: { coach: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } }, ...extra,
});

async function trocar(corpo, { chave = CHAVE } = {}) {
  const req = { method: 'POST', headers: chave ? { 'x-coach-key': chave } : {}, body: { action: 'coach-aluno-professor', tenant: ACAD, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCoach(req, res);
  return saida;
}

beforeEach(() => {
  ctx.banco.limpar();
  ctx.limite = { ok: true, chamadas: [] };
  ctx.banco.semear('tenants/acad', tenant());
  ctx.banco.semear(PROF('prof-a'), { nome: 'Ana Prof' });
  ctx.banco.semear(PROF('prof-b'), { nome: 'Bruno Prof' });
  ctx.banco.semear(PROF('prof-x'), { nome: 'Xavier', ativo: false });
  ctx.banco.semear(`${DATA}/stronix_users/u-b`, { authUid: 'u-b', email: 'Bruno@Academia.com', role: 'professor', professorId: 'prof-b' });
  ctx.banco.semear(LEAD('l1'), { name: 'Aluno', lifecycleBucket: 'cliente', professorId: 'prof-a', professorName: 'Ana Prof' });
  ctx.banco.semear(LEAD('lead'), { name: 'Lead', lifecycleBucket: 'lead' });
});

describe('lerTrocaDeProfessor', () => {
  it('aceita ids simples e null para sem professor', () => {
    expect(lerTrocaDeProfessor({ leadId: 'l1', professorId: 'p' })).toEqual({ leadId: 'l1', professorId: 'p' });
    expect(lerTrocaDeProfessor({ leadId: 'l1' })).toEqual({ leadId: 'l1', professorId: null });
    expect(lerTrocaDeProfessor({ leadId: 'a/b', professorId: 'p' })).toBeNull();
    expect(lerTrocaDeProfessor({ leadId: 'l1', professorId: 3 })).toBeNull();
    expect(lerTrocaDeProfessor({})).toBeNull();
  });
});

describe('coach-aluno-professor', () => {
  it('troca o professor, grava o histórico e devolve o professor com o e-mail do login', async () => {
    const r = await trocar({ leadId: 'l1', professorId: 'prof-b' });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ ok: true, mudou: true, professor: { id: 'prof-b', nome: 'Bruno Prof', email: 'bruno@academia.com' } });
    const lead = ctx.banco.ler(LEAD('l1'));
    expect(lead.professorId).toBe('prof-b');
    expect(lead.professorName).toBe('Bruno Prof');
    expect(lead.professorHistory.map((h) => h.professorId)).toEqual(['prof-a', 'prof-b']);
    expect(lead.professorHistory[0].since).toBeNull();
    expect(ctx.limite.chamadas).toEqual(['coach-aluno-professor:acad']);
  });

  it('escolher o mesmo professor não grava nada', async () => {
    const r = await trocar({ leadId: 'l1', professorId: 'prof-a' });
    expect(r.corpo).toMatchObject({ ok: true, mudou: false, professor: { id: 'prof-a', email: null } });
    expect(ctx.banco.ler(LEAD('l1')).professorHistory).toBeUndefined();
  });

  it('sem professor tira o professor do aluno', async () => {
    const r = await trocar({ leadId: 'l1', professorId: null });
    expect(r.corpo).toEqual({ ok: true, mudou: true, professor: null });
    expect(ctx.banco.ler(LEAD('l1')).professorId).toBeNull();
  });

  it('professor inativo ou que não existe: 409 sem gravar', async () => {
    for (const professorId of ['prof-x', 'nao-existe']) {
      const r = await trocar({ leadId: 'l1', professorId });
      expect(r.status).toBe(409);
      expect(r.corpo).toMatchObject({ error: 'professor_inativo', message: PROFESSOR_MENSAGENS.professor });
    }
    expect(ctx.banco.ler(LEAD('l1')).professorId).toBe('prof-a');
  });

  it('lead que não é cliente ou que não existe: 404', async () => {
    expect((await trocar({ leadId: 'lead', professorId: 'prof-b' })).status).toBe(404);
    expect((await trocar({ leadId: 'nao-existe', professorId: 'prof-b' })).corpo.error).toBe('aluno_nao_achado');
    expect(ctx.banco.ler(LEAD('lead')).professorId).toBeUndefined();
  });

  it('pedido malformado: 400', async () => {
    expect((await trocar({ leadId: 'x/y', professorId: 'prof-b' })).status).toBe(400);
  });

  it('sem a chave certa: 401 sem gravar', async () => {
    const r = await trocar({ leadId: 'l1', professorId: 'prof-b' }, { chave: generateCoachKey().key });
    expect(r.status).toBe(401);
    expect(ctx.banco.ler(LEAD('l1')).professorId).toBe('prof-a');
  });

  it('academia suspensa: 403', async () => {
    ctx.banco.semear('tenants/acad', tenant({ status: 'suspended' }));
    expect((await trocar({ leadId: 'l1', professorId: 'prof-b' })).corpo.error).toBe('academia_bloqueada');
  });

  it('passou do limite: 429 sem gravar', async () => {
    ctx.limite.ok = false;
    expect((await trocar({ leadId: 'l1', professorId: 'prof-b' })).status).toBe(429);
    expect(ctx.banco.ler(LEAD('l1')).professorId).toBe('prof-a');
  });
});

// A troca em lote do Coach (Transferir carteira, PR 2): uma chamada com até
// 500 alunos, cada um com o próprio resultado, num limite próprio.
async function trocarVarios(trocas, opcoes) {
  const req = { method: 'POST', headers: { 'x-coach-key': opcoes?.chave ?? CHAVE }, body: { action: 'coach-alunos-professor', tenant: ACAD, trocas } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCoach(req, res);
  return saida;
}

describe('coach-alunos-professor', () => {
  it('troca vários de uma vez e diz o resultado de cada um', async () => {
    ctx.banco.semear(LEAD('l2'), { name: 'Aluno 2', lifecycleBucket: 'cliente', professorId: 'prof-a', professorName: 'Ana Prof' });
    const r = await trocarVarios([
      { leadId: 'l1', professorId: 'prof-b' }, { leadId: 'l2', professorId: 'prof-b' },
      { leadId: 'lead', professorId: 'prof-b' }, { leadId: 'nao-existe', professorId: 'prof-x' },
    ]);
    expect(r.status).toBe(200);
    expect(r.corpo.resultados).toEqual([
      { leadId: 'l1', mudou: true, professorId: 'prof-b' }, { leadId: 'l2', mudou: true, professorId: 'prof-b' },
      { leadId: 'lead', erro: 'aluno' }, { leadId: 'nao-existe', erro: expect.any(String) },
    ]);
    expect(r.corpo.professores).toEqual({ 'prof-b': { id: 'prof-b', nome: 'Bruno Prof', email: 'bruno@academia.com' } });
    expect(ctx.banco.ler(LEAD('l2')).professorHistory.map((h) => h.professorId)).toEqual(['prof-a', 'prof-b']);
    expect(ctx.limite.chamadas).toEqual(['coach-alunos-professor:acad']);
  });

  it('lista vazia, repetida ou grande demais: 400 sem gravar', async () => {
    expect((await trocarVarios([])).status).toBe(400);
    expect((await trocarVarios([{ leadId: 'l1', professorId: 'prof-b' }, { leadId: 'l1', professorId: null }])).status).toBe(400);
    expect((await trocarVarios(Array.from({ length: 501 }, (_, i) => ({ leadId: `x${i}`, professorId: null })))).status).toBe(400);
    expect(ctx.banco.ler(LEAD('l1')).professorId).toBe('prof-a');
  });

  it('sem a chave certa ou academia suspensa: recusa', async () => {
    expect((await trocarVarios([{ leadId: 'l1', professorId: 'prof-b' }], { chave: generateCoachKey().key })).status).toBe(401);
    ctx.banco.semear('tenants/acad', tenant({ status: 'suspended' }));
    expect((await trocarVarios([{ leadId: 'l1', professorId: 'prof-b' }])).status).toBe(403);
    expect(ctx.banco.ler(LEAD('l1')).professorId).toBe('prof-a');
  });
});
