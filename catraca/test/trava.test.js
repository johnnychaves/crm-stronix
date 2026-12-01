import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pegarTrava, pidVivo } from '../src/trava.js';

let pasta;
let caminho;
beforeEach(() => { pasta = mkdtempSync(join(tmpdir(), 'trava-')); caminho = join(pasta, 'catraca.lock'); });
afterEach(() => { rmSync(pasta, { recursive: true, force: true }); });

describe('pegarTrava', () => {
  it('cria com o pid e apaga ao soltar (soltar duas vezes não quebra)', () => {
    const t = pegarTrava(caminho, { pid: 4242 });
    expect(t.ok).toBe(true);
    expect(readFileSync(caminho, 'utf8')).toBe('4242');
    t.soltar();
    t.soltar();
    expect(existsSync(caminho)).toBe(false);
  });

  it('com o outro programa vivo, recusa e não mexe na trava', () => {
    writeFileSync(caminho, '777');
    expect(pegarTrava(caminho, { pid: 1, vivo: (p) => p === 777 }).ok).toBe(false);
    expect(readFileSync(caminho, 'utf8')).toBe('777');
  });

  it('trava de um programa que morreu (ou com lixo) é trocada', () => {
    writeFileSync(caminho, '777');
    expect(pegarTrava(caminho, { pid: 5, vivo: () => false }).ok).toBe(true);
    expect(readFileSync(caminho, 'utf8')).toBe('5');
    writeFileSync(caminho, 'lixo');
    expect(pegarTrava(caminho, { pid: 6, vivo: () => true }).ok).toBe(true);
  });

  it('pidVivo: este processo vive, um pid impossível não', () => {
    expect(pidVivo(process.pid)).toBe(true);
    expect(pidVivo(2 ** 31 - 2)).toBe(false);
  });
});
