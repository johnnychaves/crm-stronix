import { describe, it, expect } from 'vitest';
import { generateTvKey, verifyTvKey, TV_KEY_RE } from '../_tvKey.js';
import { generateCatracaKey } from '../_catracaKey.js';

describe('chave da STRONIX TV', () => {
  it('tem o formato tvk_ mais 48 hexadecimais e guarda só o hash', () => {
    const { key, keyPrefix, keyHash } = generateTvKey();
    expect(key).toMatch(TV_KEY_RE);
    expect(key).toHaveLength(52);
    expect(keyPrefix).toBe(key.slice(0, 12));
    expect(keyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(keyHash).not.toContain(key);
  });

  it('confere a chave certa e recusa a errada, a da catraca, a do Zap e o vazio', () => {
    const { key, keyHash } = generateTvKey();
    expect(verifyTvKey(key, keyHash)).toBe(true);
    expect(verifyTvKey(generateTvKey().key, keyHash)).toBe(false);
    expect(verifyTvKey(generateCatracaKey().key, keyHash)).toBe(false);
    expect(verifyTvKey(`szk_${'a'.repeat(48)}`, keyHash)).toBe(false);
    expect(verifyTvKey('', keyHash)).toBe(false);
    expect(verifyTvKey(undefined, keyHash)).toBe(false);
  });
});
