import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A ponte com o STRONIX Coach inteira, com o Firestore trocado pelo banco em
// memória da catraca (ver _catracaBanco.js) e o fetch do Coach trocado por um
// falso.
const ctx = vi.hoisted(() => ({ banco: null, auth: null, admin: false, permissoes: [], limite: { ok: true, chamadas: [] } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return {
    adminDb: ctx.banco.adminDb,
    admin: ctx.banco.admin,
    adminAuth: { getUser: async () => ({ email: 'Gestor@Academia.com' }) },
    verifyRequest: async () => ctx.auth,
  };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => ctx.admin }));
vi.mock('../_perfis.js', () => ({
  podeNoServidor: async (_t, _uid, p) => ({ pode: ctx.admin || ctx.permissoes.includes(p), gestor: ctx.admin, membro: null }),
}));
vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (chave) => {
    ctx.limite.chamadas.push(chave);
    return ctx.limite.ok ? { ok: true } : { ok: false, retryAfterMs: 1000 };
  },
}));

const { handleCoach, COACH_MENSAGENS } = await import('../_coach.js');
const { generateCoachKey, verifyCoachKey } = await import('../_coachKey.js');
const { COACH_PAGINA } = await import('../_coachAlunos.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();

const tenant = (coach = { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null }, extra = {}) => ({
  status: 'active', modules: ['faltosos'], displayName: 'Academia Teste', integrations: { coach }, ...extra,
});

async function chamar(action, corpo = {}, { chave = CHAVE, tenantId = ACAD } = {}) {
  const req = { method: 'POST', headers: chave ? { 'x-coach-key': chave } : {}, body: { action, tenant: tenantId, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCoach(req, res);
  return saida;
}

const CPF = '52998224725';

function semearAluno() {
  ctx.banco.semear(A('stronix_leads', 'lead1'), {
    lifecycleBucket: 'cliente', name: ' Ana Souza ', cpf: '529.982.247-25', email: 'ANA@x.com',
    whatsapp: '(41) 99876-5432', birthDate: '1990-05-10', sexo: 'Feminino', endereco: 'Rua X',
    currentContractId: 'c1', currentContractStatus: 'ativo', currentContractValue: 1200,
    currentContractStartsAt: new Date('2026-06-01T03:00:00Z'), currentContractEndsAt: new Date('2027-06-01T03:00:00Z'),
    professorId: 'p1',
    photoUrl: 'https://firebasestorage.googleapis.com/v0/b/b/o/tenants%2Ft%2Fleads%2Flead1%2Favatar.jpg?alt=media&token=t',
    photoPath: 'tenants/t/leads/lead1/avatar.jpg', photoSource: 'nextfit-facial', photoSourceUrl: 'https://nextfit/x.jpg',
  });
  ctx.banco.semear(A('stronix_contratos', 'c1'), { planId: 'pl1', value: 1200 });
  ctx.banco.semear(A('stronix_planos', 'pl1'), { name: 'Clube+ Start', modalityIds: ['m1'] });
  ctx.banco.semear(A('stronix_modalities', 'm1'), { name: 'Musculação' });
  ctx.banco.semear(A('stronix_professores', 'p1'), { nome: 'Heloísa', ativo: true });
  ctx.banco.semear(A('stronix_users', 'u1'), { professorId: 'p1', email: 'Helo@Academia.com', role: 'professor' });
}

beforeEach(() => {
  ctx.banco.limpar();
  ctx.auth = null;
  ctx.admin = false;
  ctx.permissoes = [];
  ctx.limite = { ok: true, chamadas: [] };
  ctx.banco.semear('tenants/acad', tenant());
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-30T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('coach-alunos: autenticação', () => {
  it('sem chave ou sem academia: 401 credencial_ausente', async () => {
    expect((await chamar('coach-alunos', {}, { chave: null })).corpo.error).toBe('credencial_ausente');
    expect((await chamar('coach-alunos', {}, { tenantId: null })).corpo.error).toBe('credencial_ausente');
  });

  it('chave errada, revogada, academia inexistente e módulo desligado respondem igual', async () => {
    const outra = generateCoachKey().key;
    const r1 = await chamar('coach-alunos', {}, { chave: outra });
    const r2 = await chamar('coach-alunos', {}, { tenantId: 'outra' });
    const r3 = await chamar('coach-alunos', {}, { tenantId: '../x' });
    ctx.banco.semear('tenants/acad', tenant({ keyHash, revokedAt: new Date() }));
    const r4 = await chamar('coach-alunos');
    ctx.banco.semear('tenants/acad', tenant(undefined, { modules: [] }));
    const r5 = await chamar('coach-alunos');
    for (const r of [r1, r2, r3, r4, r5]) {
      expect(r.status).toBe(401);
      expect(r.corpo).toEqual(r1.corpo);
    }
    expect(r1.corpo.error).toBe('credencial_invalida');
  });

  it('academia bloqueada continua lendo', async () => {
    ctx.banco.semear('tenants/acad', tenant(undefined, { status: 'suspended' }));
    expect((await chamar('coach-alunos')).status).toBe(200);
  });

  it('passou do limite: 429, com a chave da academia', async () => {
    ctx.limite.ok = false;
    const r = await chamar('coach-alunos');
    expect(r.status).toBe(429);
    expect(r.corpo.message).toBe(COACH_MENSAGENS.limite);
    expect(ctx.limite.chamadas).toEqual(['coach-alunos:acad']);
  });

  it('cursor com barra: 400 no campo cursor', async () => {
    const r = await chamar('coach-alunos', { cursor: 'a/b' });
    expect(r.status).toBe(400);
    expect(r.corpo.field).toBe('cursor');
  });

  it('ação desconhecida: 400', async () => {
    expect((await chamar('coach-outra')).status).toBe(400);
  });
});

describe('coach-alunos: a lista', () => {
  it('devolve só a lista fechada de campos', async () => {
    semearAluno();
    const r = await chamar('coach-alunos');
    expect(r.status).toBe(200);
    expect(r.corpo.proximo).toBeNull();
    expect(r.corpo.alunos).toEqual([{
      id: 'lead1', nome: 'Ana Souza', cpf: CPF, email: 'ana@x.com', telefone: '41998765432',
      nascimento: '1990-05-10', sexo: 'Feminino',
      foto: 'https://firebasestorage.googleapis.com/v0/b/b/o/tenants%2Ft%2Fleads%2Flead1%2Favatar.jpg?alt=media&token=t',
      situacao: 'ativo',
      contrato: { plano: 'Clube+ Start', modalidades: ['Musculação'], fim: '2027-06-01' },
      professor: { id: 'p1', nome: 'Heloísa', email: 'helo@academia.com' },
    }]);
    const texto = JSON.stringify(r.corpo);
    expect(texto).not.toMatch(/1200|Rua X|endereco|nextfit|photoPath/);
  });

  it('só clientes, e sem contrato não chama o getAll', async () => {
    ctx.banco.semear(A('stronix_leads', 'l1'), { lifecycleBucket: 'cliente', name: 'Sem Contrato' });
    ctx.banco.semear(A('stronix_leads', 'l2'), { lifecycleBucket: 'lead', name: 'Lead' });
    const r = await chamar('coach-alunos');
    expect(r.status).toBe(200);
    expect(r.corpo.alunos.map((a) => a.id)).toEqual(['l1']);
    expect(r.corpo.alunos[0]).toMatchObject({ situacao: 'inativo', contrato: null, professor: null, cpf: null, foto: null });
  });

  it('pagina pelo id, com o cursor', async () => {
    for (let i = 0; i <= COACH_PAGINA; i += 1) {
      ctx.banco.semear(A('stronix_leads', `l${String(i).padStart(4, '0')}`), { lifecycleBucket: 'cliente', name: `A${i}` });
    }
    const p1 = await chamar('coach-alunos');
    expect(p1.corpo.alunos).toHaveLength(COACH_PAGINA);
    expect(p1.corpo.proximo).toBe(`l${String(COACH_PAGINA - 1).padStart(4, '0')}`);
    const p2 = await chamar('coach-alunos', { cursor: p1.corpo.proximo });
    expect(p2.corpo.alunos.map((a) => a.id)).toEqual([`l${String(COACH_PAGINA).padStart(4, '0')}`]);
    expect(p2.corpo.proximo).toBeNull();
  });
});

describe('coach-aluno: um aluno só, depois do aviso', () => {
  it('devolve o mesmo aluno da lista inteira, com a hora do dado', async () => {
    semearAluno();
    const lista = await chamar('coach-alunos');
    const r = await chamar('coach-aluno', { leadId: 'lead1' });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ geradoEm: '2026-11-30T15:00:00.000Z', aluno: lista.corpo.alunos[0] });
    expect(JSON.stringify(r.corpo)).not.toMatch(/1200|Rua X|endereco|nextfit|photoPath/);
  });

  it('lead que não é cliente ou não existe mais: aluno null, para o Coach inativar', async () => {
    ctx.banco.semear(A('stronix_leads', 'l2'), { lifecycleBucket: 'lead', name: 'Lead' });
    expect((await chamar('coach-aluno', { leadId: 'l2' })).corpo.aluno).toBeNull();
    const r = await chamar('coach-aluno', { leadId: 'sumiu' });
    expect(r.status).toBe(200);
    expect(r.corpo.aluno).toBeNull();
  });

  it('cliente sem contrato nem professor também vem', async () => {
    ctx.banco.semear(A('stronix_leads', 'l1'), { lifecycleBucket: 'cliente', name: 'Sem Contrato' });
    const r = await chamar('coach-aluno', { leadId: 'l1' });
    expect(r.corpo.aluno).toMatchObject({ id: 'l1', situacao: 'inativo', contrato: null, professor: null });
  });

  it('pela mesma chave: chave errada responde igual ao coach-alunos', async () => {
    const outra = generateCoachKey().key;
    const r = await chamar('coach-aluno', { leadId: 'lead1' }, { chave: outra });
    expect(r.status).toBe(401);
    expect(r.corpo.error).toBe('credencial_invalida');
  });

  it('id que não é de documento: 400 no campo leadId', async () => {
    for (const leadId of [undefined, '', 'a/b', 7]) {
      const r = await chamar('coach-aluno', { leadId });
      expect(r.status).toBe(400);
      expect(r.corpo.field).toBe('leadId');
    }
  });

  it('limite próprio por academia', async () => {
    ctx.limite.ok = false;
    const r = await chamar('coach-aluno', { leadId: 'lead1' });
    expect(r.status).toBe(429);
    expect(ctx.limite.chamadas).toEqual(['coach-aluno:acad']);
  });
});

describe('coach-ligar e coach-desligar', () => {
  const ligarComo = (gestor = true) => {
    ctx.auth = { uid: 'g1', tenantId: ACAD };
    ctx.admin = gestor;
  };
  const env = () => {
    vi.stubEnv('COACH_PONTE_URL', 'https://coach.exemplo/functions/v1/ponte-stronilead');
    vi.stubEnv('COACH_PONTE_SEGREDO', 'segredo-de-teste');
  };

  it('sem a configuração da ponte: 503, sem gravar chave', async () => {
    ligarComo();
    ctx.banco.semear('tenants/acad', tenant(null));
    const r = await chamar('coach-ligar', {}, { chave: null });
    expect(r.status).toBe(503);
    expect(ctx.banco.ler('tenants/acad').integrations.coach).toBeNull();
  });

  it('quem não cuida das conexões: 403', async () => {
    ligarComo(false);
    env();
    expect((await chamar('coach-ligar', {}, { chave: null })).status).toBe(403);
  });

  it('liga: manda a chave ao Coach e nunca a devolve ao navegador', async () => {
    ligarComo();
    env();
    const pedidos = [];
    vi.stubGlobal('fetch', async (url, opcoes) => { pedidos.push({ url, opcoes }); return { ok: true }; });
    const r = await chamar('coach-ligar', {}, { chave: null });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ ok: true, estado: 'ligado' });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].opcoes.headers['x-ponte-segredo']).toBe('segredo-de-teste');
    const enviado = JSON.parse(pedidos[0].opcoes.body);
    expect(enviado).toMatchObject({ acao: 'ligar', tenant: ACAD, nome: 'Academia Teste', gestorEmail: 'gestor@academia.com' });
    expect(JSON.stringify(r.corpo)).not.toContain(enviado.chave);
    const coach = ctx.banco.ler('tenants/acad').integrations.coach;
    expect(coach.estado).toBe('ligado');
    expect(coach.revokedAt).toBeNull();
    expect(verifyCoachKey(enviado.chave, coach.keyHash)).toBe(true);
    expect(JSON.stringify(coach)).not.toContain(enviado.chave);
  });

  it('o Coach fora do ar: 502 e a chave nova já nasce revogada', async () => {
    ligarComo();
    env();
    vi.stubGlobal('fetch', async () => { throw new Error('rede'); });
    const r = await chamar('coach-ligar', {}, { chave: null });
    expect(r.status).toBe(502);
    expect(r.corpo.message).toBe(COACH_MENSAGENS.naoLigou);
    const coach = ctx.banco.ler('tenants/acad').integrations.coach;
    expect(coach.estado).toBe('erro');
    expect(coach.revokedAt).not.toBeNull();
  });

  it('o Coach responde erro: 502', async () => {
    ligarComo();
    env();
    vi.stubGlobal('fetch', async () => ({ ok: false }));
    expect((await chamar('coach-ligar', {}, { chave: null })).status).toBe(502);
  });

  it('desliga: revoga a chave mesmo com o Coach fora do ar', async () => {
    ligarComo();
    env();
    vi.stubGlobal('fetch', async () => { throw new Error('rede'); });
    const r = await chamar('coach-desligar', {}, { chave: null });
    expect(r.status).toBe(200);
    const coach = ctx.banco.ler('tenants/acad').integrations.coach;
    expect(coach.estado).toBe('desligado');
    expect(coach.revokedAt).not.toBeNull();
    expect((await chamar('coach-alunos')).status).toBe(401);
  });
});

describe('coach-alunos: a foto', () => {
  it('vai só o link do Storage do Firebase', async () => {
    const { fotoDe } = await import('../_coachAlunos.js');
    expect(fotoDe({ photoUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/y?alt=media&token=1' })).toMatch(/^https:\/\/firebasestorage/);
    expect(fotoDe({ photoUrl: 'http://firebasestorage.googleapis.com/v0/b/x' })).toBeNull();
    expect(fotoDe({ photoUrl: 'https://outro.com/foto.jpg' })).toBeNull();
    expect(fotoDe({ photoUrl: 'https://firebasestorage.googleapis.com.evil.com/x' })).toBeNull();
    expect(fotoDe({})).toBeNull();
  });
});
