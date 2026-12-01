import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { escolherFoto, fotosParaEnviar, esquecerFaciais } from '../src/fotos.js';
import { criarAgente } from '../src/agente.js';
import { carregarEstado, salvarEstado, ESTADO_INICIAL } from '../src/estado.js';

const CHAVE = `ctk_${'ab'.repeat(24)}`;
// A marca da chave no estado: com ela igual, o agente não reenvia os vínculos.
const MARCA = createHash('sha256').update(CHAVE).digest('hex').slice(0, 16);

describe('escolherFoto', () => {
  it('a de perfil primeiro; a facial só com a chave ligada', () => {
    expect(escolherFoto({ perfil: 'p', facial: 'f' }, true)).toEqual({ url: 'p', origem: 'perfil' });
    expect(escolherFoto({ perfil: null, facial: 'f' }, true)).toEqual({ url: 'f', origem: 'facial' });
    expect(escolherFoto({ perfil: null, facial: 'f' }, false)).toBeNull();
    expect(escolherFoto(undefined, true)).toBeNull();
  });
});

describe('fotosParaEnviar e esquecerFaciais', () => {
  const fotos = new Map([[1, { perfil: 'p1', facial: null }], [2, { perfil: null, facial: 'f2' }], [3, { perfil: 'p3', facial: null }]]);

  it('só de quem está ligado e só o que mudou', () => {
    expect(fotosParaEnviar({ fotos, vinculados: [1, 2, 9], enviadas: { 1: { url: 'p1', origem: 'perfil' } }, usarFotoFacial: true }))
      .toEqual([{ idCliente: 2, url: 'f2', origem: 'facial' }]);
  });

  it('esquecerFaciais tira só as faciais já enviadas', () => {
    expect(esquecerFaciais({ 1: { url: 'p1', origem: 'perfil' }, 2: { url: 'f2', origem: 'facial' } })).toEqual({ 1: { url: 'p1', origem: 'perfil' } });
  });
});

describe('o agente e as fotos', () => {
  const muitas = (n) => new Map(Array.from({ length: n }, (_, i) => [i + 1, { perfil: `p${i + 1}`, facial: null }]));
  let pasta;
  let chamadas;
  let relogio;
  const FOTOS = new Map(Array.from({ length: 25 }, (_, i) => [i + 1, { perfil: `p${i + 1}`, facial: null }]));

  const novoAgente = ({ usarFotoFacial = true } = {}) => criarAgente({
    config: { chave: CHAVE, pastaLog: join(pasta, 'logs') },
    pasta,
    api: async (acao, corpo) => {
      chamadas.push({ acao, corpo });
      if (acao === 'catraca-fotos') {
        return { ok: true, status: 200, corpo: { ok: true, resultados: corpo.fotos.map((f) => ({ idCliente: f.idCliente, resultado: f.idCliente === 3 ? 'falhou' : 'gravada' })) } };
      }
      if (acao === 'catraca-status') return { ok: true, status: 200, corpo: { ok: true, usarFotoFacial } };
      return { ok: true, status: 200, corpo: { ok: true } };
    },
    lerClientes: () => [],
    lerFotos: () => FOTOS,
    dormir: async () => {},
    agora: () => relogio,
    log: () => {},
  });
  const lotesDeFoto = () => chamadas.filter((c) => c.acao === 'catraca-fotos');

  beforeEach(() => {
    pasta = mkdtempSync(join(tmpdir(), 'fotos-'));
    mkdirSync(join(pasta, 'logs'));
    chamadas = [];
    relogio = new Date('2026-11-30T15:00:00Z');
    salvarEstado(join(pasta, 'estado.json'), {
      ...structuredClone(ESTADO_INICIAL), primeiraLeitura: false, vinculosEm: '2026-11-30', chaveMarca: MARCA,
      vinculados: Array.from({ length: 25 }, (_, i) => i + 1),
    });
  });
  afterEach(() => { rmSync(pasta, { recursive: true, force: true }); });

  it('manda em lotes de 10, guarda o que foi enviado e tenta de novo só o que falhou', async () => {
    const agente = novoAgente();
    await agente.ciclo();
    expect(lotesDeFoto().map((l) => l.corpo.fotos.length)).toEqual([10, 10, 5]);
    const enviadas = carregarEstado(join(pasta, 'estado.json')).fotos;
    expect(Object.keys(enviadas)).toHaveLength(24);
    expect(enviadas[3]).toBeUndefined();

    chamadas = [];
    relogio = new Date(relogio.getTime() + 31 * 60_000);
    await agente.ciclo();
    expect(lotesDeFoto().flatMap((c) => c.corpo.fotos.map((f) => f.idCliente))).toEqual([3]);
  });

  it('130 fotos saem ao longo de ciclos, no máximo 6 lotes por ciclo, sem pausa e sem travar o resto', async () => {
    const estado = carregarEstado(join(pasta, 'estado.json'));
    salvarEstado(join(pasta, 'estado.json'), { ...estado, vinculados: Array.from({ length: 130 }, (_, i) => i + 1) });
    const dormidas = [];
    const agente = criarAgente({
      config: { chave: CHAVE, pastaLog: join(pasta, 'logs') },
      pasta,
      api: async (acao, corpo) => {
        chamadas.push({ acao, corpo });
        if (acao === 'catraca-fotos') return { ok: true, status: 200, corpo: { ok: true, resultados: corpo.fotos.map((f) => ({ idCliente: f.idCliente, resultado: 'gravada' })) } };
        if (acao === 'catraca-status') return { ok: true, status: 200, corpo: { ok: true, usarFotoFacial: true } };
        return { ok: true, status: 200, corpo: { ok: true } };
      },
      lerClientes: () => [],
      lerFotos: () => muitas(130),
      dormir: async (ms) => { dormidas.push(ms); },
      agora: () => relogio,
      log: () => {},
    });
    const porCiclo = [];
    for (let i = 0; i < 4; i += 1) {
      chamadas = [];
      await agente.ciclo();
      porCiclo.push(lotesDeFoto().length);
      if (i === 0) expect(chamadas[0].acao).toBe('catraca-status');
      relogio = new Date(relogio.getTime() + 30_000);
    }
    expect(porCiclo).toEqual([6, 6, 1, 0]);
    expect(dormidas).toEqual([]);
    expect(Object.keys(carregarEstado(join(pasta, 'estado.json')).fotos)).toHaveLength(130);
  });

  it('o que falhou só volta na rodada de 30 minutos, não no ciclo seguinte', async () => {
    const agente = novoAgente();
    await agente.ciclo();
    chamadas = [];
    relogio = new Date(relogio.getTime() + 30_000);
    await agente.ciclo();
    expect(lotesDeFoto()).toEqual([]);
  });

  it('entre duas rodadas, espera 30 minutos', async () => {
    const agente = novoAgente();
    await agente.ciclo();
    chamadas = [];
    relogio = new Date(relogio.getTime() + 60_000);
    await agente.ciclo();
    expect(lotesDeFoto()).toEqual([]);
  });

  it('quando a foto facial é desligada, as faciais enviadas são esquecidas e a de perfil vai', async () => {
    const estado = carregarEstado(join(pasta, 'estado.json'));
    salvarEstado(join(pasta, 'estado.json'), { ...estado, usarFotoFacial: true, fotos: { 1: { url: 'f1', origem: 'facial' }, 2: { url: 'p2', origem: 'perfil' } } });
    await novoAgente({ usarFotoFacial: false }).ciclo();
    const depois = carregarEstado(join(pasta, 'estado.json'));
    expect(depois.usarFotoFacial).toBe(false);
    expect(depois.fotos[1]).toEqual({ url: 'p1', origem: 'perfil' });
    expect(lotesDeFoto().flatMap((c) => c.corpo.fotos.map((f) => f.idCliente))).not.toContain(2);
  });

  it('sem nenhum aluno ligado, não manda foto nenhuma', async () => {
    const estado = carregarEstado(join(pasta, 'estado.json'));
    salvarEstado(join(pasta, 'estado.json'), { ...estado, vinculados: [] });
    await novoAgente().ciclo();
    expect(lotesDeFoto()).toEqual([]);
  });
});
