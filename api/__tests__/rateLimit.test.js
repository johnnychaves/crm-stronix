import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// O limitador de taxa falha aberto por padrão (o resto do app depende disso) e
// falha fechado só quando a rota pede (failClosed), como a chave do CPF do
// link universal de indicação.

vi.mock('../_firebaseAdmin.js', () => ({
  adminDb: {
    collection: () => ({ doc: () => ({}) }),
    runTransaction: async () => { throw new Error('firestore fora do ar'); },
  },
}));

const { checkRateLimit } = await import('../_rateLimit.js');

describe('checkRateLimit quando a transação falha', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('sem opção, deixa passar (fail-open)', async () => {
    expect(await checkRateLimit('chave', { limit: 1, windowMs: 1000 })).toEqual({ ok: true });
  });

  it('com failClosed, barra e diz que foi erro', async () => {
    expect(await checkRateLimit('chave', { limit: 1, windowMs: 1000, failClosed: true })).toEqual({
      ok: false, retryAfterMs: 1000, error: true,
    });
  });

  it('sem chave, deixa passar mesmo com failClosed', async () => {
    expect(await checkRateLimit('', { limit: 1, windowMs: 1000, failClosed: true })).toEqual({ ok: true });
  });
});
