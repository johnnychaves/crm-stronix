import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { VERSAO } from '../src/versao.js';

describe('versão', () => {
  it('é a mesma do package.json', () => {
    const pacote = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(VERSAO).toBe(pacote.version);
  });
});
