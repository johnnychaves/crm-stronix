// O token que vai ao Supabase: renova uma vez quando falta a marca.
import { describe, it, expect, vi } from 'vitest';
import { leitorDoToken } from '../transporteSupabase.js';

const conta = (uid, marcas) => {
  let n = 0;
  return {
    uid,
    getIdTokenResult: vi.fn(async (forcar) => {
      if (forcar) n += 1;
      return { token: `${uid}-${n}`, claims: marcas[n] ?? {} };
    }),
  };
};

describe('leitorDoToken', () => {
  it('sem login, sem token', async () => {
    expect(await leitorDoToken(() => null)()).toBeNull();
  });

  it('com a marca, usa o token guardado', async () => {
    const c = conta('u1', [{ role: 'authenticated' }]);
    const ler = leitorDoToken(() => c);
    expect(await ler()).toBe('u1-0');
    expect(await ler()).toBe('u1-0');
    expect(c.getIdTokenResult).not.toHaveBeenCalledWith(true);
  });

  it('sem a marca, renova uma vez e pega a nova', async () => {
    const c = conta('u1', [{}, { role: 'authenticated' }]);
    const ler = leitorDoToken(() => c);
    expect(await ler()).toBe('u1-1');
    expect(await ler()).toBe('u1-1');
    expect(c.getIdTokenResult.mock.calls.filter(([f]) => f === true)).toHaveLength(1);
  });

  it('quem segue sem a marca não renova a cada chamada', async () => {
    const c = conta('u1', [{}, {}]);
    const ler = leitorDoToken(() => c);
    await ler(); await ler(); await ler();
    expect(c.getIdTokenResult.mock.calls.filter(([f]) => f === true)).toHaveLength(1);
  });

  it('outra conta na mesma aba renova de novo', async () => {
    const a = conta('a', [{}, {}]);
    const b = conta('b', [{}, { role: 'authenticated' }]);
    let atual = a;
    const ler = leitorDoToken(() => atual);
    await ler();
    atual = b;
    expect(await ler()).toBe('b-1');
  });
});
