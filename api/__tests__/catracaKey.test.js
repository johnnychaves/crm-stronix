import { describe, it, expect } from 'vitest';
import { generateCatracaKey, verifyCatracaKey, CATRACA_KEY_RE } from '../_catracaKey.js';

describe('chave da catraca', () => {
  it('tem o formato ctk_ mais 48 hexadecimais e guarda só o hash', () => {
    const { key, keyPrefix, keyHash } = generateCatracaKey();
    expect(key).toMatch(CATRACA_KEY_RE);
    expect(key).toHaveLength(52);
    expect(keyPrefix).toBe(key.slice(0, 12));
    expect(keyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(keyHash).not.toContain(key);
  });

  it('confere a chave certa e recusa a errada, a do Zap e o vazio', () => {
    const { key, keyHash } = generateCatracaKey();
    expect(verifyCatracaKey(key, keyHash)).toBe(true);
    expect(verifyCatracaKey(generateCatracaKey().key, keyHash)).toBe(false);
    expect(verifyCatracaKey(`szk_${'a'.repeat(48)}`, keyHash)).toBe(false);
    expect(verifyCatracaKey('', keyHash)).toBe(false);
    expect(verifyCatracaKey(undefined, keyHash)).toBe(false);
  });
});
