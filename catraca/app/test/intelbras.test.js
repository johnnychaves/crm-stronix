import { describe, expect, it, vi } from 'vitest';
import { CAMINHO_ABRIR, criarLeitor, lerDesafio, montarDigest } from '../main/intelbras.js';

describe('Digest do leitor facial', () => {
  it('lê o desafio do cabeçalho', () => {
    expect(lerDesafio('Digest realm="Login to 3K02", qop="auth,auth-int", nonce="abc", opaque="xyz"')).toEqual({
      realm: 'Login to 3K02', nonce: 'abc', opaque: 'xyz', qop: 'auth', algoritmo: 'MD5',
    });
    expect(lerDesafio('Basic realm="x"')).toBeNull();
    expect(lerDesafio(null)).toBeNull();
  });

  it('calcula a resposta do exemplo da RFC 2617', () => {
    const h = montarDigest({
      usuario: 'Mufasa', senha: 'Circle Of Life', metodo: 'GET', uri: '/dir/index.html', cnonce: '0a4f113b',
      desafio: { realm: 'testrealm@host.com', nonce: 'dcd98b7102dd2f0e8b11d0f600bfb0c093', qop: 'auth', opaque: '5ccc069c403ebaf9f0171e9517f40e41' },
    });
    expect(h).toContain('response="6629fae49393a05397450978507c4ef1"');
    expect(h).toContain('opaque="5ccc069c403ebaf9f0171e9517f40e41"');
  });
});

const resposta = (status, texto = '', headers = {}) => ({ status, ok: status >= 200 && status < 300, text: async () => texto, headers: { get: (k) => headers[k.toLowerCase()] ?? null } });

describe('criarLeitor', () => {
  it('abre a porta depois do desafio', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(resposta(401, '', { 'www-authenticate': 'Digest realm="r", nonce="n", qop="auth"' }))
      .mockResolvedValueOnce(resposta(200, 'OK\r\n'));
    const r = await criarLeitor({ ip: '192.168.0.40', usuario: 'admin', senha: 's', fetch, cnonce: () => 'c' }).abrir();
    expect(r).toEqual({ ok: true });
    expect(fetch.mock.calls[0][0]).toBe(`http://192.168.0.40${CAMINHO_ABRIR}`);
    expect(fetch.mock.calls[1][1].headers.authorization).toMatch(/^Digest username="admin"/);
  });

  it('diz o motivo quando não abre', async () => {
    const semRede = await criarLeitor({ ip: '192.168.0.40', usuario: 'a', senha: 'b', fetch: vi.fn().mockRejectedValue(new Error('x')) }).abrir();
    expect(semRede).toEqual({ ok: false, erro: 'rede' });
    const senhaErrada = vi.fn()
      .mockResolvedValueOnce(resposta(401, '', { 'www-authenticate': 'Digest realm="r", nonce="n"' }))
      .mockResolvedValueOnce(resposta(401));
    expect(await criarLeitor({ ip: '10.0.0.5', usuario: 'a', senha: 'b', fetch: senhaErrada }).abrir()).toEqual({ ok: false, erro: 'acesso' });
    expect(await criarLeitor({ ip: null, usuario: 'a', senha: 'b' }).abrir()).toEqual({ ok: false, erro: 'sem_leitor' });
  });

  it('lê o modelo', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(resposta(200, 'type=SS 5530 MF FACE\r\n'));
    expect(await criarLeitor({ ip: '10.0.0.5', usuario: 'a', senha: 'b', fetch }).info()).toEqual({ ok: true, modelo: 'SS 5530 MF FACE' });
  });
});
