// Os pedidos da nota fiscal ao servidor: o token vai no cabeçalho, a frase do
// servidor vira o erro, e o pedido de depois do Receber nunca atrapalha o caixa.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const conta = vi.hoisted(() => ({ atual: null }));
vi.mock('../firebase.js', () => ({ auth: { get currentUser() { return conta.atual; } } }));
const { acertarNotasDoRecebimento, pedirNota, resultadoDaNota } = await import('../notaFiscalApi.js');

const responder = (status, corpo) => { globalThis.fetch = vi.fn(async () => ({ ok: status < 400, status, json: async () => corpo })); };
beforeEach(() => { conta.atual = { getIdToken: async () => 'tok' }; responder(200, { nota: { id: 'n1' } }); });
afterEach(() => vi.restoreAllMocks());

describe('pedirNota', () => {
  it('manda a ação com o token e devolve a resposta', async () => {
    expect(await pedirNota('nota-emitir', { notaId: 'n1' })).toEqual({ nota: { id: 'n1' } });
    const [url, req] = fetch.mock.calls[0];
    expect(url).toBe('/api/zap');
    expect(req.headers.authorization).toBe('Bearer tok');
    expect(JSON.parse(req.body)).toEqual({ action: 'nota-emitir', notaId: 'n1' });
  });
  it('a recusa vira um erro com a frase e o código do servidor', async () => {
    responder(409, { error: 'mudou', message: 'Essa nota mudou em outra aba.' });
    await expect(pedirNota('nota-emitir')).rejects.toMatchObject({ message: 'Essa nota mudou em outra aba.', codigo: 'mudou' });
  });
  it('sem internet, sem resposta em JSON e sem login têm frase própria', async () => {
    globalThis.fetch = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    await expect(pedirNota('x')).rejects.toThrow('Sem conexão agora.');
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 502, json: async () => { throw new Error('html'); } }));
    await expect(pedirNota('x')).rejects.toThrow('Não deu para falar com o emissor agora.');
    conta.atual = null;
    await expect(pedirNota('x')).rejects.toThrow('Entre de novo na Gestão.');
  });
});

describe('acertarNotasDoRecebimento', () => {
  const esperar = () => new Promise((r) => { setTimeout(r, 0); });
  it('com a emissão desligada ou sem parcela, nem sai pedido', async () => {
    acertarNotasDoRecebimento({ ligada: false }, 't1');
    acertarNotasDoRecebimento(null, 't1');
    acertarNotasDoRecebimento({ ligada: true }, []);
    await esperar();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('ligada, pede uma vez só pelo recebimento de várias parcelas, e a falha não sobe', async () => {
    responder(500, {});
    acertarNotasDoRecebimento({ ligada: true }, ['t1', 't2']);
    await esperar();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ action: 'nota-recebimento', tituloId: 't1' });
  });
});

it('resultadoDaNota diz o que aconteceu', () => {
  expect(resultadoDaNota({ status: 'autorizada', numero: '482' })).toEqual({ ok: true, texto: 'Nota nº 482 emitida.' });
  expect(resultadoDaNota({ status: 'erro', erro: 'Falta o CPF.' })).toEqual({ ok: false, texto: 'A nota não saiu. Falta o CPF.' });
  expect(resultadoDaNota({ status: 'processando' }).ok).toBe(true);
  expect(resultadoDaNota({ status: 'pendente' }).texto).toContain('na fila');
});
