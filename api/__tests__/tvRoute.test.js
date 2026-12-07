import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A rota da TV com o Firestore trocado pelo banco em memória da catraca.
const ctx = vi.hoisted(() => ({ banco: null, auth: null, admin: false, limite: { ok: true, chamadas: [] } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminBucket: () => null, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ pode: ctx.admin, gestor: ctx.admin, membro: null }) }));
vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (chave) => {
    ctx.limite.chamadas.push(chave);
    return ctx.limite.ok ? { ok: true } : { ok: false, retryAfterMs: 1000 };
  },
}));

const { handleTv } = await import('../_tv.js');
const { generateTvKey, verifyTvKey } = await import('../_tvKey.js');
const { generateCatracaKey } = await import('../_catracaKey.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateTvKey();
const CPF = '52998224725';
const TELEFONE = '5551987654321';

const tenant = (extra = {}) => ({
  status: 'active', modules: ['faltosos'],
  integrations: {
    tv: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null },
    catraca: { lastSeenAt: new Date('2026-12-03T14:50:00Z'), lastPassAt: new Date('2026-12-03T14:40:00Z') },
  },
  ...extra,
});

async function chamar(action, { chave = CHAVE, tenantId = ACAD } = {}) {
  const req = { method: 'POST', headers: chave ? { 'x-tv-key': chave } : {}, body: { action, tenant: tenantId } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleTv(req, res);
  return saida;
}

beforeEach(() => {
  ctx.banco.limpar();
  ctx.auth = null;
  ctx.admin = false;
  ctx.limite = { ok: true, chamadas: [] };
  ctx.banco.semear('tenants/acad', tenant());
  ctx.banco.semear(A('stronix_leads', 'l1'), {
    name: 'Ana Souza', cpfDigits: CPF, phone: TELEFONE, email: 'ana@exemplo.com', birthMonthDay: '12-05',
    currentPlanName: 'Clube + Flow', currentContractStatus: 'ativo',
    currentContractStartsAt: new Date('2027-01-11T03:00:00Z'), currentContractEndsAt: new Date('2028-01-11T03:00:00Z'),
    inUseContractId: 'k0', inUseContractStatus: 'ativo', inUseContractEndsAt: new Date('2027-01-10T03:00:00Z'),
  });
  ctx.banco.semear(A('stronix_contratos', 'k0'), { leadId: 'l1', planName: 'Clube + Start', status: 'ativo' });
  ctx.banco.semear(A('stronix_presencas', 'l1_2026-12'), { leadId: 'l1', mes: '2026-12', dias: { '2026-12-02': { hora: '07:10', origens: ['catraca'] } } });
  ctx.banco.semear(A('stronix_presencas', 'l1_2026-07'), { leadId: 'l1', mes: '2026-07', dias: { '2026-07-20': { hora: '07:10' } } });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-03T15:00:00Z'));
});
afterEach(() => { vi.useRealTimers(); });

describe('tv-reconhecimento', () => {
  it('sem chave, chave errada, chave da catraca e academia que não existe: 401', async () => {
    expect((await chamar('tv-reconhecimento', { chave: null })).status).toBe(401);
    expect((await chamar('tv-reconhecimento', { chave: generateTvKey().key })).status).toBe(401);
    expect((await chamar('tv-reconhecimento', { chave: generateCatracaKey().key })).status).toBe(401);
    expect((await chamar('tv-reconhecimento', { tenantId: 'outra' })).status).toBe(401);
    expect((await chamar('tv-reconhecimento', { tenantId: 'a/b' })).status).toBe(401);
  });

  it('chave revogada: 401; sem o Stronix 2.0: 403', async () => {
    ctx.banco.semear('tenants/acad', tenant({ integrations: { tv: { keyHash, revokedAt: new Date() } } }));
    expect((await chamar('tv-reconhecimento')).status).toBe(401);
    ctx.banco.semear('tenants/acad', tenant({ modules: [] }));
    expect((await chamar('tv-reconhecimento')).status).toBe(403);
  });

  it('devolve acessos da janela, aniversariantes e o sinal da catraca', async () => {
    const r = await chamar('tv-reconhecimento');
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({
      acessos: [{ cliente: 'Ana Souza', contrato: 'Clube + Start', quando: '2026-12-02 07:10' }],
      aniversariantes: [{ nome: 'Ana Souza', dia: '05/12' }],
      catraca: { ultimoSinal: '2026-12-03T14:50:00.000Z', ultimaPassagem: '2026-12-03T14:40:00.000Z' },
    });
  });

  it('nunca devolve CPF, telefone, e-mail nem id', async () => {
    const texto = JSON.stringify((await chamar('tv-reconhecimento')).corpo);
    for (const proibido of [CPF, TELEFONE, 'ana@exemplo.com', 'l1', 'k0']) expect(texto).not.toContain(proibido);
  });

  it('grava só o lastSeenAt da TV e respeita o limite por hora', async () => {
    await chamar('tv-reconhecimento');
    expect(ctx.banco.ler('tenants/acad').integrations.tv.lastSeenAt).toBeInstanceOf(Date);
    expect(ctx.limite.chamadas).toEqual(['tv-reconhecimento:acad']);
    ctx.limite.ok = false;
    expect((await chamar('tv-reconhecimento')).status).toBe(429);
  });
});

describe('chave pelo gestor', () => {
  it('sem login ou sem permissão: recusa', async () => {
    expect((await chamar('tv-generate')).status).toBe(401);
    ctx.auth = { tenantId: ACAD, uid: 'u1' };
    expect((await chamar('tv-generate')).status).toBe(403);
  });

  it('gerar troca o hash e zera o último pedido; revogar marca revokedAt', async () => {
    ctx.auth = { tenantId: ACAD, uid: 'u1' };
    ctx.admin = true;
    const r = await chamar('tv-generate');
    expect(r.status).toBe(200);
    const tv = ctx.banco.ler('tenants/acad').integrations.tv;
    expect(verifyTvKey(r.corpo.key, tv.keyHash)).toBe(true);
    expect(verifyTvKey(CHAVE, tv.keyHash)).toBe(false);
    expect(tv).toMatchObject({ keyPrefix: r.corpo.key.slice(0, 12), revokedAt: null, lastSeenAt: null, createdBy: 'u1' });
    await chamar('tv-revoke');
    expect(ctx.banco.ler('tenants/acad').integrations.tv.revokedAt).toBeInstanceOf(Date);
  });

  it('ação tv- desconhecida: 400', async () => {
    expect((await chamar('tv-outra')).status).toBe(400);
  });
});
