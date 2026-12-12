import { describe, it, expect, vi, beforeEach } from 'vitest';

// O login da equipe do STRONIX 2.0 no STRONIX Coach (coach-equipe-entrar) e a
// lista da equipe para a sincronização (coach-equipe), com o Firestore trocado
// pelo banco em memória da catraca e o verifyIdToken trocado por um falso.
const ctx = vi.hoisted(() => ({ banco: null, tokens: new Map(), verificados: [], limite: { ok: true, chamadas: [] } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return {
    adminDb: ctx.banco.adminDb,
    admin: ctx.banco.admin,
    adminAuth: {
      getUser: async () => ({ email: 'gestor@academia.com' }),
      verifyIdToken: async (token, checkRevoked) => {
        ctx.verificados.push(checkRevoked);
        const t = ctx.tokens.get(token);
        if (!t) throw new Error('auth/argument-error');
        return t;
      },
    },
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
const { EQUIPE_MENSAGENS, papelNoCoach, pessoaDoCoach, recusaDoToken } = await import('../_coachEquipe.js');

const ACAD = 'acad';
const USERS = (id) => `artifacts/${ACAD}/public/data/stronix_users/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
const tenant = (extra = {}) => ({
  status: 'active', modules: ['faltosos'], integrations: { coach: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } }, ...extra,
});

async function chamar(action, corpo = {}, { chave = CHAVE } = {}) {
  const req = { method: 'POST', headers: chave ? { 'x-coach-key': chave } : {}, body: { action, tenant: ACAD, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCoach(req, res);
  return saida;
}
const entrar = (idToken) => chamar('coach-equipe-entrar', { idToken });

beforeEach(() => {
  ctx.banco.limpar();
  ctx.tokens.clear();
  ctx.verificados = [];
  ctx.limite = { ok: true, chamadas: [] };
  ctx.banco.semear('tenants/acad', tenant());
  ctx.banco.semear(USERS('g1'), { authUid: 'g1', email: 'gestor@academia.com', name: 'Gil Gestor', role: 'admin' });
  ctx.banco.semear(USERS('p1'), { authUid: 'p1', email: 'helo@academia.com', name: 'Heloísa', role: 'professor', professorId: 'prof-h' });
  ctx.banco.semear(USERS('c1'), { authUid: 'c1', email: 'caio@academia.com', name: 'Caio', role: 'consultant' });
  ctx.banco.semear(USERS('semlogin'), { email: 'novo@academia.com', name: 'Novo', role: 'professor', professorId: 'prof-n' });
  ctx.tokens.set('tok-gestor', { uid: 'g1', email: 'Gestor@Academia.com', tenantId: ACAD });
  ctx.tokens.set('tok-prof', { uid: 'p1', email: 'helo@academia.com', tenantId: ACAD });
  ctx.tokens.set('tok-consultor', { uid: 'c1', email: 'caio@academia.com', tenantId: ACAD });
});

describe('papel no Coach', () => {
  it('Gestor é Dono, Professor é Professor e Consultor fica sem acesso', () => {
    expect(papelNoCoach({ role: 'admin' })).toBe('dono');
    expect(papelNoCoach({ role: 'professor' })).toBe('professor');
    expect(papelNoCoach({ role: 'consultant' })).toBeNull();
    expect(papelNoCoach({})).toBeNull();
    expect(papelNoCoach(null)).toBeNull();
  });

  it('com a cópia do perfil, vale o papel no STRONIX Coach do perfil; o Gestor continua Dono', () => {
    expect(papelNoCoach({ role: 'consultant', acesso: { coach: 'coordenacao' } })).toBe('coordenacao');
    expect(papelNoCoach({ role: 'consultant', acesso: { coach: 'professor' } })).toBe('professor');
    expect(papelNoCoach({ role: 'professor', acesso: { coach: 'off' } })).toBeNull();
    expect(papelNoCoach({ role: 'professor', acesso: { perfilId: 'professor' } })).toBe('professor');
    expect(papelNoCoach({ role: 'admin', acesso: { coach: 'off' } })).toBe('dono');
  });

  it('a coordenação que dá aula leva o professor ligado', () => {
    const p = pessoaDoCoach({ role: 'professor', name: 'Rui', professorId: 'prof-rui', acesso: { coach: 'coordenacao' } }, 'r1', 'rui@x.com');
    expect(p).toMatchObject({ papel: 'coordenacao', professorId: 'prof-rui' });
  });

  it('a pessoa leva só a lista fechada', () => {
    const p = pessoaDoCoach({ role: 'admin', name: ' Gil ', cpf: '1', phone: '2' }, 'g1', 'G@X.com');
    expect(p).toEqual({ uid: 'g1', email: 'g@x.com', nome: 'Gil', papel: 'dono', professorId: null });
    expect(pessoaDoCoach({ role: 'professor' }, 'p1', '')).toBeNull();
  });

  // Regressão do review de 10/12/2026: o Gestor que dá aula entrava no Coach
  // sem o professor ligado, e a troca de professor não achava os alunos dele.
  it('o Gestor que dá aula leva o professor ligado', () => {
    const p = pessoaDoCoach({ role: 'admin', name: 'Gil', professorId: ' prof-g ' }, 'g1', 'g@x.com');
    expect(p).toEqual({ uid: 'g1', email: 'g@x.com', nome: 'Gil', papel: 'dono', professorId: 'prof-g' });
  });

  it('o token de outra academia, do super-admin ou do Acessar como não entra', () => {
    expect(recusaDoToken({ tenantId: 'acad', email: 'a@b' }, 'acad')).toBeNull();
    expect(recusaDoToken({ tenantId: 'outra', email: 'a@b' }, 'acad')).toBe('login');
    expect(recusaDoToken({ tenantId: 'acad', email: 'a@b', superAdmin: true }, 'acad')).toBe('login');
    expect(recusaDoToken({ tenantId: 'acad', email: 'a@b', impersonatedTenant: 'acad' }, 'acad')).toBe('login');
    expect(recusaDoToken(null, 'acad')).toBe('login');
  });
});

describe('coach-equipe-entrar', () => {
  it('o gestor entra como dono, com o token conferido contra a revogação', async () => {
    const r = await entrar('tok-gestor');
    expect(r.status).toBe(200);
    expect(r.corpo.pessoa).toEqual({ uid: 'g1', email: 'gestor@academia.com', nome: 'Gil Gestor', papel: 'dono', professorId: null });
    expect(ctx.verificados).toEqual([true]);
    expect(ctx.limite.chamadas).toEqual(['coach-equipe-entrar:acad']);
  });

  it('o professor entra com o professor do cadastro', async () => {
    const r = await entrar('tok-prof');
    expect(r.corpo.pessoa).toMatchObject({ papel: 'professor', professorId: 'prof-h' });
  });

  it('o consultor é recusado com o aviso de sem acesso', async () => {
    const r = await entrar('tok-consultor');
    expect(r.status).toBe(403);
    expect(r.corpo).toMatchObject({ error: 'sem_acesso', message: EQUIPE_MENSAGENS.semAcesso });
  });

  it('token inválido, de outra academia ou de quem saiu da equipe respondem igual', async () => {
    ctx.tokens.set('tok-outra', { uid: 'g1', email: 'gestor@academia.com', tenantId: 'outra' });
    ctx.tokens.set('tok-saiu', { uid: 'zz', email: 'zz@academia.com', tenantId: ACAD });
    const respostas = [await entrar('nao-existe'), await entrar('tok-outra'), await entrar('tok-saiu'), await entrar(undefined)];
    for (const r of respostas) {
      expect(r.status).toBe(401);
      expect(r.corpo).toEqual(respostas[0].corpo);
    }
    expect(respostas[0].corpo.message).toBe(EQUIPE_MENSAGENS.login);
  });

  it('o cadastro legado sem authUid vale quando o id é o uid', async () => {
    ctx.banco.semear(USERS('l1'), { email: 'leg@academia.com', name: 'Leg', role: 'professor', professorId: 'prof-l' });
    ctx.tokens.set('tok-leg', { uid: 'l1', email: 'leg@academia.com', tenantId: ACAD });
    expect((await entrar('tok-leg')).corpo.pessoa).toMatchObject({ uid: 'l1', papel: 'professor' });
  });

  it('academia suspensa: 403 academia_bloqueada', async () => {
    ctx.banco.semear('tenants/acad', tenant({ status: 'suspended' }));
    expect((await entrar('tok-gestor')).corpo.error).toBe('academia_bloqueada');
  });

  it('sem a chave do Coach não confere token nenhum', async () => {
    const r = await chamar('coach-equipe-entrar', { idToken: 'tok-gestor' }, { chave: generateCoachKey().key });
    expect(r.status).toBe(401);
    expect(ctx.verificados).toEqual([]);
  });

  it('passou do limite: 429 antes de conferir o token', async () => {
    ctx.limite.ok = false;
    expect((await entrar('tok-gestor')).status).toBe(429);
    expect(ctx.verificados).toEqual([]);
  });
});

describe('coach-equipe', () => {
  it('devolve quem tem login e entra no Coach, sem o consultor', async () => {
    const r = await chamar('coach-equipe');
    expect(r.status).toBe(200);
    expect(r.corpo.bloqueada).toBe(false);
    expect(r.corpo.equipe).toEqual(expect.arrayContaining([
      { uid: 'g1', email: 'gestor@academia.com', nome: 'Gil Gestor', papel: 'dono', professorId: null },
      { uid: 'p1', email: 'helo@academia.com', nome: 'Heloísa', papel: 'professor', professorId: 'prof-h' },
    ]));
    expect(r.corpo.equipe).toHaveLength(2);
  });

  it('academia suspensa devolve a lista vazia', async () => {
    ctx.banco.semear('tenants/acad', tenant({ status: 'suspended' }));
    expect((await chamar('coach-equipe')).corpo).toEqual({ equipe: [], bloqueada: true });
  });
});
