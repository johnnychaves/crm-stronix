import { describe, expect, it, vi } from 'vitest';
import { conferirGestor, entrarComoGestor, ligarComputador } from '../main/login.js';

const json = (status, corpo) => ({ ok: status < 300, status, json: async () => corpo });

describe('login do gestor', () => {
  it('traduz as recusas do Firebase', async () => {
    const fetch = vi.fn().mockResolvedValue(json(400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } }));
    expect(await entrarComoGestor({ email: 'a@b.com', senha: 'x', fetch })).toEqual({ erro: 'E-mail ou senha não conferem.' });
    expect((await entrarComoGestor({ email: '', senha: 'x', fetch })).erro).toMatch(/Digite/);
    expect((await entrarComoGestor({ email: 'a@b.com', senha: 'x', fetch: vi.fn().mockRejectedValue(new Error()) })).erro).toMatch(/Sem internet/);
  });

  it('liga o computador com o token e devolve a chave', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(json(200, { idToken: 'tok' }))
      .mockResolvedValueOnce(json(200, { ok: true, tenant: 'stronix-crm-app', academia: 'STRONIX', aparelhoId: '0123456789abcdef', chave: 'cta_x', nome: 'Recepção', modo: 'recepcao' }));
    const r = await ligarComputador({ endereco: 'https://gestaostronix.com.br', email: 'g@x.com', senha: 's', nome: 'Recepção', modo: 'recepcao', fetch });
    expect(r.ligacao).toMatchObject({ tenant: 'stronix-crm-app', chave: 'cta_x', modo: 'recepcao' });
    const [url, init] = fetch.mock.calls[1];
    expect(String(url)).toBe('https://gestaostronix.com.br/api/zap');
    expect(init.headers.authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual({ action: 'catraca-aparelho-ligar', nome: 'Recepção', modo: 'recepcao' });
  });

  it('recusa quem não é gestor', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(json(200, { idToken: 'tok' })).mockResolvedValueOnce(json(403, { error: 'x' }));
    expect((await ligarComputador({ endereco: 'https://x.com', email: 'c@x.com', senha: 's', nome: 'R', modo: 'recepcao', fetch })).erro).toMatch(/login do gestor/);
  });

  it('as Configurações só abrem com o gestor desta academia', async () => {
    const aparelhos = [{ id: '0123456789abcdef', revogado: false }];
    const f = () => vi.fn().mockResolvedValueOnce(json(200, { idToken: 't' })).mockResolvedValueOnce(json(200, { ok: true, aparelhos }));
    expect(await conferirGestor({ endereco: 'https://x.com', aparelhoId: '0123456789abcdef', email: 'g', senha: 's', fetch: f() })).toEqual({ ok: true });
    expect((await conferirGestor({ endereco: 'https://x.com', aparelhoId: 'ffffffffffffffff', email: 'g', senha: 's', fetch: f() })).erro).toMatch(/outra academia/);
  });
});
