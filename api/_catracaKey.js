// Chave de integração do programa da catraca. Mesmo molde da chave do Zap
// (api/_zapAuth.js): emitida pelo Stronilead, guardada só como hash, e o valor em
// claro aparece uma vez na tela. O prefixo próprio (ctk_) deixa o Sentry e o
// log reconhecerem e mascararem a chave.
import { randomBytes } from 'node:crypto';
import { hashZapKey, verifyZapKey } from './_zapAuth.js';

const PREFIX = 'ctk_';
export const CATRACA_KEY_RE = /^ctk_[0-9a-f]{48}$/;

export function generateCatracaKey() {
  const key = `${PREFIX}${randomBytes(24).toString('hex')}`;
  return { key, keyPrefix: key.slice(0, 12), keyHash: hashZapKey(key) };
}

// O formato é conferido antes do hash: a chave do Zap nunca vale aqui.
export const verifyCatracaKey = (key, storedHash) => CATRACA_KEY_RE.test(String(key ?? '')) && verifyZapKey(key, storedHash);
