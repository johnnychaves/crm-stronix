import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A rota inteira, com o Firestore trocado por um banco em memória (ver
// _catracaBanco.js, que lista o que ele imita e o que não).
const ctx = vi.hoisted(() => ({ banco: null, auth: null, admin: false, limite: { ok: true, chamadas: [] } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, verifyRequest: async () => ctx.auth };
});
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => ctx.admin }));
vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (chave) => {
    ctx.limite.chamadas.push(chave);
    return ctx.limite.ok ? { ok: true } : { ok: false, retryAfterMs: 1000 };
  },
}));

const { handleCatraca } = await import('../_catraca.js');
const { generateCatracaKey } = await import('../_catracaKey.js');
const { generateZapKey } = await import('../_zapAuth.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCatracaKey();

const tenant = (extra = {}) => ({
  status: 'active', modules: ['faltosos'],
  integrations: { catraca: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } },
  ...extra,
});

// Chama o roteador como a Vercel chamaria, e devolve { status, corpo }.
async function chamar(action, corpo = {}, { chave = CHAVE, tenantId = ACAD } = {}) {
  const req = { method: 'POST', headers: chave ? { 'x-catraca-key': chave } : {}, body: { action, tenant: tenantId, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCatraca(req, res);
  return saida;
}

beforeEach(() => {
  ctx.banco.limpar();
  ctx.auth = null;
  ctx.admin = false;
  ctx.limite = { ok: true, chamadas: [] };
  ctx.banco.semear('tenants/acad', tenant());
  // Segunda, 30/11/2026, meio-dia em Brasília.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-30T15:00:00Z'));
});
afterEach(() => { vi.useRealTimers(); });

describe('autenticação pela chave', () => {
  const corpoStatus = { versao: '0.1.0' };

  it('sem chave ou sem academia: 401', async () => {
    expect((await chamar('catraca-status', corpoStatus, { chave: null })).status).toBe(401);
    expect((await chamar('catraca-status', corpoStatus, { tenantId: null })).status).toBe(401);
  });

  it('chave errada, chave do Zap e academia que não existe respondem igual: 401', async () => {
    const errada = await chamar('catraca-status', corpoStatus, { chave: generateCatracaKey().key });
    const doZap = await chamar('catraca-status', corpoStatus, { chave: generateZapKey().key });
    const semAcademia = await chamar('catraca-status', corpoStatus, { tenantId: 'outra' });
    for (const r of [errada, doZap, semAcademia]) expect(r).toEqual({ status: 401, corpo: { error: 'credencial_invalida', message: 'Credencial inválida.' } });
  });

  it('identificador fora do formato nem chega ao banco', async () => {
    const r = await chamar('catraca-status', corpoStatus, { tenantId: 'a/b' });
    expect(r.status).toBe(401);
    expect(ctx.banco.gravacoes).toHaveLength(0);
  });

  it('chave revogada: 401', async () => {
    ctx.banco.semear('tenants/acad', tenant({ integrations: { catraca: { keyHash, revokedAt: new Date() } } }));
    expect((await chamar('catraca-status', corpoStatus)).status).toBe(401);
  });

  it('academia suspensa: 403 academia_bloqueada', async () => {
    ctx.banco.semear('tenants/acad', tenant({ status: 'suspended' }));
    const r = await chamar('catraca-status', corpoStatus);
    expect(r.status).toBe(403);
    expect(r.corpo.error).toBe('academia_bloqueada');
  });

  it('sem o Stronix 2.0 ligado: 403 modulo_desligado', async () => {
    ctx.banco.semear('tenants/acad', tenant({ modules: [] }));
    const r = await chamar('catraca-status', corpoStatus);
    expect(r.status).toBe(403);
    expect(r.corpo.error).toBe('modulo_desligado');
  });

  it('ação desconhecida: 400', async () => {
    const r = await chamar('catraca-xyz');
    expect(r.status).toBe(400);
  });
});

describe('catraca-status', () => {
  const sinal = (extra = {}) => ({ versao: '0.1.0', ultimaPassagem: '2026-11-30T14:55:00.000Z', naoEntendidas: 2, formatoMudou: false, ...extra });

  it('grava o sinal do programa e devolve a chave da foto facial', async () => {
    const r = await chamar('catraca-status', sinal());
    expect(r).toEqual({ status: 200, corpo: { ok: true, usarFotoFacial: true } });
    const c = ctx.banco.ler('tenants/acad').integrations.catraca;
    expect(c).toMatchObject({ version: '0.1.0', unparsed: 2, formatChanged: false, keyHash });
    expect(c.lastSeenAt).toBeInstanceOf(Date);
    expect(c.lastPassAt).toEqual(new Date('2026-11-30T14:55:00.000Z'));
  });

  it('sem última passagem, não apaga a que já estava', async () => {
    await chamar('catraca-status', sinal());
    await chamar('catraca-status', sinal({ ultimaPassagem: null }));
    expect(ctx.banco.ler('tenants/acad').integrations.catraca.lastPassAt).toEqual(new Date('2026-11-30T14:55:00.000Z'));
  });

  it('formatoMudou verdadeiro fica gravado, e passagem no futuro é ignorada', async () => {
    await chamar('catraca-status', sinal({ formatoMudou: true, ultimaPassagem: '2030-01-01T00:00:00.000Z' }));
    const c = ctx.banco.ler('tenants/acad').integrations.catraca;
    expect(c.formatChanged).toBe(true);
    expect(c.lastPassAt).toBeUndefined();
  });

  it('devolve usarFotoFacial falso quando a academia desligou', async () => {
    ctx.banco.semear('tenants/acad', tenant({ integrations: { catraca: { keyHash, revokedAt: null, usarFotoFacial: false } } }));
    expect((await chamar('catraca-status', sinal())).corpo.usarFotoFacial).toBe(false);
  });

  it('versão e contagem fora do formato viram valores seguros', async () => {
    await chamar('catraca-status', { versao: 12, naoEntendidas: -3 });
    const c = ctx.banco.ler('tenants/acad').integrations.catraca;
    expect(c.version).toBeNull();
    expect(c.unparsed).toBe(0);
  });

  it('conta no limite por academia e responde 429 quando estoura', async () => {
    await chamar('catraca-status', sinal());
    expect(ctx.limite.chamadas).toContain('catraca-status:acad');
    ctx.limite.ok = false;
    expect((await chamar('catraca-status', sinal())).status).toBe(429);
  });
});
