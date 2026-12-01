import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { diaDoLog, lerNovidades, listarLogs } from '../src/leitor.js';
import { bloco, loop } from './ajudantes.js';

let pasta;
beforeEach(() => { pasta = mkdtempSync(join(tmpdir(), 'leitor-')); });
afterEach(() => { rmSync(pasta, { recursive: true, force: true }); });

describe('listarLogs', () => {
  it('acha os Log_ddMMaaaa.txt em ordem de dia e ignora o resto', () => {
    for (const n of ['Log_01122026.txt', 'Log_30112026.txt', 'outro.txt', 'Log_3011.txt']) writeFileSync(join(pasta, n), '');
    expect(listarLogs(pasta).map((l) => [l.nome, l.dia])).toEqual([
      ['Log_30112026.txt', '2026-11-30'],
      ['Log_01122026.txt', '2026-12-01'],
    ]);
    expect(diaDoLog('LOG_30112026.TXT')).toBe('2026-11-30');
  });
});

describe('lerNovidades', () => {
  const caminho = () => join(pasta, 'Log_30112026.txt');

  it('lê do começo, guarda a posição e na volta só lê o que é novo', () => {
    writeFileSync(caminho(), loop('30/11/2026 05:58:00.000') + bloco({ quando: '30/11/2026 05:58:26.975', idCliente: 1 }) + loop('30/11/2026 05:58:27.000'));
    const a = lerNovidades(caminho(), 0, { completo: false });
    expect(a.passagens.map((p) => p.idCliente)).toEqual([1]);

    appendFileSync(caminho(), bloco({ quando: '30/11/2026 06:10:00.000', idCliente: 2 }) + loop('30/11/2026 06:10:01.000'));
    const b = lerNovidades(caminho(), a.novaPosicao, { completo: false });
    expect(b.passagens.map((p) => p.idCliente)).toEqual([2]);

    const c = lerNovidades(caminho(), b.novaPosicao, { completo: false });
    expect(c.passagens).toEqual([]);
    expect(c.novaPosicao).toBe(b.novaPosicao);
  });

  it('pula o BOM do começo, e o primeiro registro não se perde', () => {
    writeFileSync(caminho(), Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from(bloco({ quando: '30/11/2026 05:58:26.975', idCliente: 5 }) + loop('30/11/2026 05:58:27.000')),
    ]));
    expect(lerNovidades(caminho(), 0, { completo: true }).passagens.map((p) => p.idCliente)).toEqual([5]);
  });

  it('bytes fora de UTF-8 não atrapalham, e a posição é em bytes', () => {
    const texto = Buffer.concat([
      Buffer.from('30/11/2026 05:00:00.000 Mensagem com acento '), Buffer.from([0xe3, 0xc7, 0xff]), Buffer.from('\r\n'),
      Buffer.from(bloco({ quando: '30/11/2026 05:58:26.975', idCliente: 6 }) + loop('30/11/2026 05:58:27.000')),
    ]);
    writeFileSync(caminho(), texto);
    const r = lerNovidades(caminho(), 0, { completo: true });
    expect(r.passagens.map((p) => p.idCliente)).toEqual([6]);
    expect(r.novaPosicao).toBe(texto.length);
  });

  it('arquivo recriado menor do que a posição guardada é lido de novo do começo', () => {
    writeFileSync(caminho(), bloco({ quando: '30/11/2026 05:58:26.975', idCliente: 9 }) + loop('30/11/2026 05:58:27.000'));
    expect(lerNovidades(caminho(), 999999, { completo: true }).passagens.map((p) => p.idCliente)).toEqual([9]);
  });
});
