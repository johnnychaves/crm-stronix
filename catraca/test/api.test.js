import { describe, it, expect, vi } from 'vitest';
import { criarApi, esperaDepois } from '../src/api.js';

const CHAVE = `ctk_${'ab'.repeat(24)}`;
const config = { endereco: 'https://stronilead.com.br', tenant: 'acad', chave: CHAVE };
const resposta = (status, corpo) => ({ ok: status >= 200 && status < 300, status, json: async () => corpo });

describe('criarApi', () => {
  it('manda a ação, a academia e a chave no cabeçalho', async () => {
    const fetch = vi.fn(async () => resposta(200, { ok: true, usarFotoFacial: true }));
    const r = await criarApi({ ...config, fetch })('catraca-status', { versao: '0.1.0' });
    expect(r).toEqual({ ok: true, status: 200, corpo: { ok: true, usarFotoFacial: true } });
    const [url, opcoes] = fetch.mock.calls[0];
    expect(String(url)).toBe('https://stronilead.com.br/api/zap');
    expect(opcoes.method).toBe('POST');
    expect(opcoes.headers['x-catraca-key']).toBe(CHAVE);
    expect(JSON.parse(opcoes.body)).toEqual({ action: 'catraca-status', tenant: 'acad', versao: '0.1.0' });
  });

  it('classifica as recusas', async () => {
    const chamar = (status, corpo = {}) => criarApi({ ...config, fetch: async () => resposta(status, corpo) })('catraca-presencas', {});
    expect(await chamar(400, { error: 'dados_invalidos', field: 'dia' })).toMatchObject({ ok: false, tipo: 'pedido', campo: 'dia' });
    expect(await chamar(401)).toMatchObject({ ok: false, tipo: 'acesso' });
    expect(await chamar(403, { error: 'academia_bloqueada' })).toMatchObject({ ok: false, tipo: 'acesso', erro: 'academia_bloqueada' });
    expect(await chamar(429)).toMatchObject({ ok: false, tipo: 'limite' });
    expect(await chamar(503)).toMatchObject({ ok: false, tipo: 'servidor' });
  });

  it('só vale como entregue com 200 e ok true; o resto vira servidor, e só dados_invalidos é pedido', async () => {
    const chamar = (res) => criarApi({ ...config, fetch: async () => res })('catraca-presencas', {});
    expect(await chamar({ ok: true, status: 200, json: async () => { throw new SyntaxError('html'); } })).toMatchObject({ ok: false, tipo: 'servidor' });
    expect(await chamar(resposta(200, { ok: false }))).toMatchObject({ ok: false, tipo: 'servidor' });
    expect(await chamar(resposta(200, {}))).toMatchObject({ ok: false, tipo: 'servidor' });
    expect(await chamar(resposta(404, {}))).toMatchObject({ ok: false, tipo: 'servidor' });
    expect(await chamar(resposta(405, {}))).toMatchObject({ ok: false, tipo: 'servidor' });
    expect(await chamar(resposta(400, { error: 'outro' }))).toMatchObject({ ok: false, tipo: 'servidor' });
    expect(await chamar(resposta(422, { error: 'dados_invalidos' }))).toMatchObject({ ok: false, tipo: 'servidor' });
  });

  it('sem rede, não lança: devolve tipo rede', async () => {
    const r = await criarApi({ ...config, fetch: async () => { throw new TypeError('fetch failed'); } })('catraca-status', {});
    expect(r).toEqual({ ok: false, tipo: 'rede', status: 0, erro: null, campo: null });
  });
});

describe('esperaDepois', () => {
  it('cresce com as tentativas até 15 minutos, e limite e acesso têm espera própria', () => {
    expect(esperaDepois('rede', 0)).toBe(30_000);
    expect(esperaDepois('servidor', 3)).toBe(240_000);
    expect(esperaDepois('rede', 20)).toBe(900_000);
    expect(esperaDepois('limite', 0)).toBe(600_000);
    expect(esperaDepois('acesso', 0)).toBe(1_800_000);
  });
});
