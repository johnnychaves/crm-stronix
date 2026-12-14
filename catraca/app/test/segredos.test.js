import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { criarSegredos } from '../main/segredos.js';

const cifra = {
  cifrar: (t) => Buffer.from([...Buffer.from(t)].map((b) => b ^ 0x5a)),
  decifrar: (b) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString(),
};

describe('segredos', () => {
  it('guarda cifrado e lê de volta só os campos conhecidos', () => {
    const caminho = join(mkdtempSync(join(tmpdir(), 'seg-')), 'segredos.json');
    const s = criarSegredos(caminho, cifra);
    s.gravar({ chave: 'cta_0123456789abcdef_' + 'a'.repeat(48), outro: 'x' });
    s.gravar({ senhaLeitor: 'segredo' });
    expect(readFileSync(caminho, 'utf8')).not.toContain('cta_');
    expect(s.ler()).toEqual({ chave: 'cta_0123456789abcdef_' + 'a'.repeat(48), senhaLeitor: 'segredo' });
  });

  it('de outro computador, lê vazio', () => {
    const caminho = join(mkdtempSync(join(tmpdir(), 'seg-')), 'segredos.json');
    criarSegredos(caminho, cifra).gravar({ chave: 'x' });
    expect(criarSegredos(caminho, { ...cifra, decifrar: () => { throw new Error('dpapi'); } }).ler()).toEqual({});
  });
});
