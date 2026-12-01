import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { lerArgumentos } from '../src/main.js';
import { criarLog } from '../src/log.js';

describe('lerArgumentos', () => {
  it('sem argumento roda; os outros modos', () => {
    expect(lerArgumentos([])).toEqual({ modo: 'rodar' });
    expect(lerArgumentos(['--simular'])).toEqual({ modo: 'simular' });
    expect(lerArgumentos(['--versao'])).toEqual({ modo: 'versao' });
    expect(lerArgumentos(['--reprocessar', '2026-11-01', '2026-11-30'])).toEqual({ modo: 'reprocessar', de: '2026-11-01', ate: '2026-11-30' });
  });

  it('reprocessar sem as duas datas, ou com elas invertidas, é erro', () => {
    expect(lerArgumentos(['--reprocessar', '2026-11-01']).erro).toBeTruthy();
    expect(lerArgumentos(['--reprocessar', '2026-11-30', '2026-11-01']).erro).toBeTruthy();
    expect(lerArgumentos(['--reprocessar', '30/11/2026', '2026-11-30']).erro).toBeTruthy();
    expect(lerArgumentos(['--outra']).erro).toBeTruthy();
  });
});

describe('criarLog', () => {
  let pasta;
  beforeEach(() => { pasta = mkdtempSync(join(tmpdir(), 'log-')); });
  afterEach(() => { rmSync(pasta, { recursive: true, force: true }); });

  it('mascara a chave e guarda uma cópia antiga quando passa do tamanho', () => {
    const caminho = join(pasta, 'catraca.log');
    const log = criarLog(caminho, { maximo: 200, eco: false });
    log(`chave errada ctk_${'a'.repeat(48)}`);
    expect(readFileSync(caminho, 'utf8')).toContain('ctk_***');
    expect(readFileSync(caminho, 'utf8')).not.toContain('a'.repeat(48));
    for (let i = 0; i < 10; i += 1) log('linha de teste com algum tamanho');
    expect(existsSync(`${caminho}.1`)).toBe(true);
    expect(statSync(caminho).size).toBeLessThan(400);
  });

  it('o registro nunca derruba o programa', () => {
    writeFileSync(join(pasta, 'x'), '');
    const log = criarLog(join(pasta, 'x', 'nao-da.log'), { eco: false });
    expect(() => log('oi')).not.toThrow();
  });

  it('escreve no horário de Brasília', () => {
    const caminho = join(pasta, 'hora.log');
    criarLog(caminho, { eco: false, agora: () => new Date('2026-12-01T19:11:02Z') })('oi');
    expect(readFileSync(caminho, 'utf8')).toBe('2026-12-01 16:11:02 oi\n');
  });
});
