import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { criarAgente } from '../src/agente.js';
import { criarApi } from '../src/api.js';
import { carregarEstado } from '../src/estado.js';
import { lerFila } from '../src/fila.js';
import { bloco, loop } from './ajudantes.js';

const CHAVE = `ctk_${'ab'.repeat(24)}`;
let relogio;
let pasta;
let pastaLog;
let chamadas;
let respostas;

const utcDe = (iso) => Math.floor(new Date(iso).getTime() / 1000);
const blocoEm = (quando, iso, idCliente) => bloco({ quando, idCliente, utc: utcDe(iso) });

function apiFalsa() {
  return async (acao, corpo) => {
    chamadas.push({ acao, corpo });
    const r = respostas[acao];
    if (r) return r;
    if (acao === 'catraca-vinculos') {
      return { ok: true, status: 200, corpo: { ok: true, vinculados: corpo.clientes.map((c) => c.idCliente), semVinculo: [], conflitos: [], gravados: 0 } };
    }
    if (acao === 'catraca-status') return { ok: true, status: 200, corpo: { ok: true, usarFotoFacial: true } };
    return { ok: true, status: 200, corpo: { ok: true, gravadas: corpo.passagens?.length ?? 0, guardados: corpo.rotulos?.length ?? 0 } };
  };
}

const CLIENTES = [
  { idCliente: 1, nome: 'Ana Teste', cpf: '52998224725', ativo: true },
  { idCliente: 2, nome: 'Bia Teste', cpf: '', ativo: true },
  { idCliente: 3, nome: 'Caio Teste', cpf: '11144477735', ativo: false },
];

function novoAgente(extra = {}) {
  return criarAgente({
    config: { chave: CHAVE, pastaLog },
    pasta,
    api: apiFalsa(),
    lerClientes: () => CLIENTES,
    agora: () => relogio,
    log: () => {},
    ...extra,
  });
}

const logDe = (nome, texto) => writeFileSync(join(pastaLog, nome), texto);
const presencas = () => chamadas.filter((c) => c.acao === 'catraca-presencas').flatMap((c) => c.corpo.passagens);
const acoes = () => chamadas.map((c) => c.acao);

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'agente-'));
  pastaLog = join(pasta, 'logs');
  mkdirSync(pastaLog);
  relogio = new Date('2026-11-30T15:00:00Z'); // meio-dia em Brasília
  chamadas = [];
  respostas = {};
});
afterEach(() => { rmSync(pasta, { recursive: true, force: true }); });

describe('primeira execução', () => {
  it('lê todos os logs, manda os vínculos antes das passagens e uma passagem por cliente e dia', async () => {
    logDe('Log_27112026.txt', blocoEm('27/11/2026 07:00:00.000', '2026-11-27T10:00:00Z', 1) + loop('27/11/2026 07:00:05.000'));
    logDe('Log_30112026.txt', [
      blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1),
      blocoEm('30/11/2026 18:00:00.000', '2026-11-30T21:00:00Z', 1),
      blocoEm('30/11/2026 07:30:00.000', '2026-11-30T10:30:00Z', 2),
      loop('30/11/2026 07:30:05.000'),
    ].join(''));

    await novoAgente().ciclo();

    expect(acoes()).toEqual(['catraca-status', 'catraca-vinculos', 'catraca-presencas']);
    expect(presencas()).toEqual([
      { idCliente: 1, dia: '2026-11-27', hora: '07:00' },
      { idCliente: 1, dia: '2026-11-30', hora: '06:00' },
      { idCliente: 2, dia: '2026-11-30', hora: '07:30' },
    ]);
    expect(lerFila(join(pasta, 'fila.jsonl'))).toEqual([]);
  });

  it('os vínculos vão embaralhados, sem CPF nem nome em claro', async () => {
    await novoAgente().ciclo();
    const { clientes } = chamadas.find((c) => c.acao === 'catraca-vinculos').corpo;
    expect(clientes).toHaveLength(3);
    expect(clientes[0]).toEqual({ idCliente: 1, cpf: expect.stringMatching(/^[0-9a-f]{64}$/), nome: expect.stringMatching(/^[0-9a-f]{64}$/), ativo: true });
    expect(clientes[1].cpf).toBeNull();
    expect(JSON.stringify(clientes)).not.toMatch(/Ana|52998224725/);
  });

  it('quem ficou sem vínculo recebe o nome em claro pelo catraca-rotulos, e só ele', async () => {
    respostas['catraca-vinculos'] = { ok: true, status: 200, corpo: { ok: true, vinculados: [1], semVinculo: [2], conflitos: [], gravados: 2 } };
    await novoAgente().ciclo();
    expect(chamadas.find((c) => c.acao === 'catraca-rotulos').corpo).toEqual({ rotulos: [{ idCliente: 2, nome: 'Bia Teste' }] });
    expect(carregarEstado(join(pasta, 'estado.json')).vinculados).toEqual([1]);
  });
});

describe('execução contínua', () => {
  it('na volta, lê só o que é novo e não reenvia quem já foi enviado no dia', async () => {
    const caminho = join(pastaLog, 'Log_30112026.txt');
    writeFileSync(caminho, blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    await novoAgente().ciclo();
    chamadas = [];

    appendFileSync(caminho, [
      blocoEm('30/11/2026 18:00:00.000', '2026-11-30T21:00:00Z', 1),
      blocoEm('30/11/2026 18:05:00.000', '2026-11-30T21:05:00Z', 2),
      loop('30/11/2026 18:05:05.000'),
    ].join(''));
    relogio = new Date('2026-11-30T21:06:00Z');
    await novoAgente().ciclo();

    expect(acoes()).not.toContain('catraca-vinculos');
    expect(presencas()).toEqual([{ idCliente: 2, dia: '2026-11-30', hora: '18:05' }]);
  });

  it('os vínculos voltam no dia seguinte e quando a chave muda', async () => {
    const outraChave = { config: { chave: `ctk_${'cd'.repeat(24)}`, pastaLog } };
    await novoAgente().ciclo();
    chamadas = [];
    await novoAgente().ciclo();
    expect(acoes()).not.toContain('catraca-vinculos');

    await novoAgente(outraChave).ciclo();
    expect(acoes()).toContain('catraca-vinculos');

    chamadas = [];
    relogio = new Date('2026-12-01T15:00:00Z');
    await novoAgente(outraChave).ciclo();
    expect(acoes()).toContain('catraca-vinculos');
  });

  it('o sinal de vida vai a cada 5 minutos, com a última passagem e o formato', async () => {
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    const agente = novoAgente();
    await agente.ciclo();
    expect(chamadas.find((c) => c.acao === 'catraca-status').corpo).toEqual({
      versao: '0.2.0', ultimaPassagem: '2026-11-30T09:00:00.000Z', naoEntendidas: 0, formatoMudou: false,
    });

    chamadas = [];
    relogio = new Date(relogio.getTime() + 60_000);
    await agente.ciclo();
    expect(acoes()).not.toContain('catraca-status');
    relogio = new Date(relogio.getTime() + 5 * 60_000);
    await agente.ciclo();
    expect(acoes()).toContain('catraca-status');
  });

  it('formatoMudou só com 5 blocos no dia e nenhum entendido', async () => {
    const ruim = '30/11/2026 06:00:00.000 Intelbras.Notification = {\r\n "Novo" : 1\r\n}\r\n';
    logDe('Log_30112026.txt', ruim.repeat(4) + loop('30/11/2026 06:00:05.000'));
    const agente = novoAgente();
    await agente.ciclo();
    expect(chamadas.find((c) => c.acao === 'catraca-status').corpo).toMatchObject({ naoEntendidas: 4, formatoMudou: false });

    appendFileSync(join(pastaLog, 'Log_30112026.txt'), ruim + loop('30/11/2026 06:01:00.000'));
    chamadas = [];
    relogio = new Date(relogio.getTime() + 6 * 60_000);
    await agente.ciclo();
    expect(chamadas.find((c) => c.acao === 'catraca-status').corpo).toMatchObject({ naoEntendidas: 5, formatoMudou: true });
    expect(presencas()).toEqual([]);
  });

  it('um bloco entendido no dia desliga o formatoMudou', async () => {
    const ruim = '30/11/2026 06:00:00.000 Intelbras.Notification = {\r\n "Novo" : 1\r\n}\r\n';
    logDe('Log_30112026.txt', ruim.repeat(5) + blocoEm('30/11/2026 06:02:00.000', '2026-11-30T09:02:00Z', 1) + loop('30/11/2026 06:02:05.000'));
    await novoAgente().ciclo();
    expect(chamadas.find((c) => c.acao === 'catraca-status').corpo.formatoMudou).toBe(false);
  });

  it('dias parados não se perdem: volta no dia 30 e lê os logs de 27, 28 e 29', async () => {
    relogio = new Date('2026-11-26T15:00:00Z');
    logDe('Log_26112026.txt', blocoEm('26/11/2026 07:00:00.000', '2026-11-26T10:00:00Z', 1) + loop('26/11/2026 07:00:05.000'));
    await novoAgente().ciclo();
    chamadas = [];

    for (const d of [27, 28, 29]) logDe(`Log_${d}112026.txt`, blocoEm(`${d}/11/2026 07:00:00.000`, `2026-11-${d}T10:00:00Z`, 2) + loop(`${d}/11/2026 07:00:05.000`));
    logDe('Log_30112026.txt', blocoEm('30/11/2026 07:00:00.000', '2026-11-30T10:00:00Z', 2) + loop('30/11/2026 07:00:05.000'));
    relogio = new Date('2026-11-30T15:00:00Z');
    await novoAgente().ciclo();
    expect(presencas().map((p) => p.dia)).toEqual(['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']);
    expect(lerFila(join(pasta, 'fila.jsonl'))).toEqual([]);
  });
});

describe('falhas', () => {
  it('sem rede, as passagens ficam na fila e saem quando a espera passa', async () => {
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    respostas['catraca-presencas'] = { ok: false, tipo: 'rede', status: 0 };
    const agente = novoAgente();
    await agente.ciclo();
    expect(lerFila(join(pasta, 'fila.jsonl'))).toHaveLength(1);

    delete respostas['catraca-presencas'];
    await agente.ciclo();
    expect(presencas()).toHaveLength(1); // a espera de 30 s ainda não passou
    relogio = new Date(relogio.getTime() + 31_000);
    await agente.ciclo();
    expect(presencas()).toHaveLength(2);
    expect(lerFila(join(pasta, 'fila.jsonl'))).toEqual([]);
  });

  it('lote recusado por campo (400) sai da fila e não trava o resto', async () => {
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    respostas['catraca-presencas'] = { ok: false, tipo: 'pedido', status: 400, campo: 'dia' };
    await novoAgente().ciclo();
    expect(lerFila(join(pasta, 'fila.jsonl'))).toEqual([]);
  });

  it('sem conseguir mandar os vínculos, as passagens esperam na fila', async () => {
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    respostas['catraca-vinculos'] = { ok: false, tipo: 'servidor', status: 503 };
    await novoAgente().ciclo();
    expect(presencas()).toEqual([]);
    expect(lerFila(join(pasta, 'fila.jsonl'))).toHaveLength(1);
  });

  it('banco ilegível não derruba o ciclo', async () => {
    await novoAgente({ lerClientes: () => { throw new Error('SQLITE_CORRUPT'); } }).ciclo();
    expect(acoes()).toEqual(['catraca-status']);
  });

  it('banco sem cliente nenhum não manda lista vazia', async () => {
    await novoAgente({ lerClientes: () => [] }).ciclo();
    expect(acoes()).toEqual(['catraca-status']);
  });

  it('passagem de mais de 400 dias atrás ou do futuro nem entra na fila', async () => {
    logDe('Log_01012025.txt', blocoEm('01/01/2025 07:00:00.000', '2025-01-01T10:00:00Z', 1) + loop('01/01/2025 07:00:05.000'));
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-12-05T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    await novoAgente().ciclo();
    expect(presencas()).toEqual([]);
  });
});

describe('o que a api não confirmou não conta', () => {
  const comFetch = (fetch) => criarAgente({
    config: { chave: CHAVE, pastaLog },
    pasta,
    api: criarApi({ endereco: 'https://x.test', tenant: 't', chave: CHAVE, fetch }),
    lerClientes: () => CLIENTES,
    agora: () => relogio,
    log: () => {},
  });
  const html = { ok: true, status: 200, json: async () => { throw new SyntaxError('<html>'); } };
  const naoEncontrado = { ok: false, status: 404, json: async () => ({}) };

  for (const [nome, res] of [['200 com HTML', html], ['404', naoEncontrado]]) {
    it(`${nome} deixa a fila como estava e não marca os vínculos`, async () => {
      logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
      await comFetch(async () => res).ciclo();
      expect(lerFila(join(pasta, 'fila.jsonl'))).toHaveLength(1);
      expect(carregarEstado(join(pasta, 'estado.json')).vinculosEm).toBeNull();
    });
  }

  it('com os vínculos confirmados, 200 com HTML nas passagens mantém a fila', async () => {
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    const fetch = async (url, op) => (JSON.parse(op.body).action === 'catraca-presencas'
      ? html
      : { ok: true, status: 200, json: async () => ({ ok: true, vinculados: [1, 2, 3], semVinculo: [], conflitos: [] }) });
    await comFetch(fetch).ciclo();
    expect(lerFila(join(pasta, 'fila.jsonl'))).toHaveLength(1);
  });
});

describe('rótulos', () => {
  const semVinculo2 = { ok: true, status: 200, corpo: { ok: true, vinculados: [1], semVinculo: [2], conflitos: [], gravados: 2 } };

  it('rótulo que falha não reenvia os vínculos, não trava as passagens e é tentado de novo', async () => {
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    respostas['catraca-vinculos'] = semVinculo2;
    respostas['catraca-rotulos'] = { ok: false, tipo: 'servidor', status: 503 };
    const agente = novoAgente();
    await agente.ciclo();
    expect(presencas()).toHaveLength(1);
    expect(lerFila(join(pasta, 'fila.jsonl'))).toEqual([]);
    expect(carregarEstado(join(pasta, 'estado.json'))).toMatchObject({ vinculosEm: '2026-11-30', vinculados: [1], semVinculo: [2], rotulosEm: null });

    chamadas = [];
    delete respostas['catraca-rotulos'];
    await agente.ciclo();
    expect(acoes()).toEqual(['catraca-rotulos']);
    expect(chamadas[0].corpo).toEqual({ rotulos: [{ idCliente: 2, nome: 'Bia Teste' }] });
    expect(carregarEstado(join(pasta, 'estado.json')).rotulosEm).toBe('2026-11-30');

    chamadas = [];
    await agente.ciclo();
    expect(acoes()).not.toContain('catraca-rotulos');
  });

  it('400 nos rótulos só vai para o log e o dia fica feito', async () => {
    const linhas = [];
    respostas['catraca-vinculos'] = semVinculo2;
    respostas['catraca-rotulos'] = { ok: false, tipo: 'pedido', status: 400, campo: 'rotulos' };
    await novoAgente({ log: (m) => linhas.push(m) }).ciclo();
    expect(linhas.join('\n')).toMatch(/rótulos recusados/);
    expect(carregarEstado(join(pasta, 'estado.json')).rotulosEm).toBe('2026-11-30');
  });

  it('o nome vai limpo como o servidor limpa, e nome que fica vazio é pulado', async () => {
    respostas['catraca-vinculos'] = { ok: true, status: 200, corpo: { ok: true, vinculados: [], semVinculo: [1, 2, 3], conflitos: [] } };
    const lista = [
      { idCliente: 1, nome: '  Ana\u202E  \u0007Souza\n\tTeste ', cpf: '', ativo: true },
      { idCliente: 2, nome: '\u202A\u2066 \u0001 ', cpf: '', ativo: true },
      { idCliente: 3, nome: 'x'.repeat(150), cpf: '', ativo: true },
    ];
    await novoAgente({ lerClientes: () => lista }).ciclo();
    const { rotulos } = chamadas.find((c) => c.acao === 'catraca-rotulos').corpo;
    expect(rotulos).toEqual([{ idCliente: 1, nome: 'Ana Souza Teste' }, { idCliente: 3, nome: 'x'.repeat(100) }]);
  });
});

describe('leitura e registro', () => {
  it('erro ao ler o log não para o ciclo e é registrado uma vez só', async () => {
    const linhas = [];
    const agente = novoAgente({ config: { chave: CHAVE, pastaLog: join(pasta, 'nao-existe') }, log: (m) => linhas.push(m) });
    await agente.ciclo();
    expect(acoes()).toEqual(['catraca-status', 'catraca-vinculos']);
    await agente.ciclo();
    await agente.ciclo();
    expect(linhas.filter((m) => /ler os logs/.test(m))).toHaveLength(1);
  });

  it('passagens ignoradas pelo servidor vão para o log só com os motivos', async () => {
    const linhas = [];
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    respostas['catraca-presencas'] = { ok: true, status: 200, corpo: { ok: true, gravadas: 0, ignoradas: [{ indice: 0, motivo: 'dia' }, { indice: 1, motivo: 'dia' }, { indice: 2, motivo: 'hora' }] } };
    await novoAgente({ log: (m) => linhas.push(m) }).ciclo();
    expect(linhas.join('\n')).toContain('3 passagens ignoradas pelo servidor (motivos: dia, hora)');
  });
});

describe('simular e reprocessar', () => {
  it('simular não chama o servidor nem grava estado ou fila', () => {
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    const resumo = novoAgente().simular();
    expect(chamadas).toEqual([]);
    expect(existsSync(join(pasta, 'estado.json'))).toBe(false);
    expect(existsSync(join(pasta, 'fila.jsonl'))).toBe(false);
    expect(resumo).toMatchObject({
      arquivos: 1, blocos: 1, naoEntendidas: 0, formatoMudou: false, passagens: 1,
      porDia: { '2026-11-30': 1 },
      clientes: { total: 3, ativos: 2, comCpf: 2 },
    });
  });

  it('reprocessar reenvia os dias pedidos, mesmo já enviados, sem mexer nas posições', async () => {
    logDe('Log_29112026.txt', blocoEm('29/11/2026 06:00:00.000', '2026-11-29T09:00:00Z', 1) + loop('29/11/2026 06:00:05.000'));
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 2) + loop('30/11/2026 06:00:05.000'));
    await novoAgente().ciclo();
    const posicoes = carregarEstado(join(pasta, 'estado.json')).posicoes;
    chamadas = [];

    await novoAgente().reprocessar('2026-11-29', '2026-11-29');
    expect(presencas()).toEqual([{ idCliente: 1, dia: '2026-11-29', hora: '06:00' }]);
    expect(carregarEstado(join(pasta, 'estado.json')).posicoes).toEqual(posicoes);
  });
});
