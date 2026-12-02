import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../firebase.js', () => ({ auth: { currentUser: { getIdToken: async () => 'tk' } } }));
import { salvarPerfil, apagarPerfil, atribuirPerfil } from '../perfisApi.js';

describe('perfisApi', () => {
  beforeEach(() => { globalThis.fetch = vi.fn(); });

  it('salvar manda a ação e devolve os dados', async () => {
    fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true, perfilId: 'p1', pessoas: 2 }) });
    const r = await salvarPerfil({ nome: 'E', tipo: 'vende', permissoes: [], alcance: {} });
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ action: 'perfil-salvar', perfil: { nome: 'E' } });
    expect(r).toEqual({ ok: true, perfilId: 'p1', pessoas: 2 });
  });

  it('a recusa volta como erro com o texto do servidor', async () => {
    fetch.mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: 'Esse perfil tem 1 pessoa.' }) });
    expect(await apagarPerfil('p1')).toEqual({ erro: 'Esse perfil tem 1 pessoa.' });
  });

  it('a falha de rede vira erro e não lança', async () => {
    fetch.mockRejectedValue(new Error('rede'));
    expect((await atribuirPerfil({ userDocId: 'u', perfilId: 'p' })).erro).toBe('Não deu para falar com o servidor. Tente de novo.');
  });

  it('o consultor extra pede confirmação', async () => {
    fetch.mockResolvedValue({ ok: false, status: 409, json: async () => ({ requiresExtraConfirmation: true, extraUserPrice: 49 }) });
    expect(await atribuirPerfil({ userDocId: 'u', perfilId: 'consultor' })).toEqual({ extra: 49 });
  });
});
