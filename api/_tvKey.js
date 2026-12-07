// Chave da STRONIX TV. Mesmo molde da chave da catraca (api/_catracaKey.js):
// emitida pelo Stronilead, guardada só como hash, e o valor em claro aparece
// uma vez na tela. O prefixo próprio (tvk_) deixa o Sentry e o log
// reconhecerem e mascararem a chave.
import { randomBytes } from 'node:crypto';
import { hashZapKey, verifyZapKey } from './_zapAuth.js';

const PREFIX = 'tvk_';
export const TV_KEY_RE = /^tvk_[0-9a-f]{48}$/;

export function generateTvKey() {
  const key = `${PREFIX}${randomBytes(24).toString('hex')}`;
  return { key, keyPrefix: key.slice(0, 12), keyHash: hashZapKey(key) };
}

// O formato é conferido antes do hash: a chave da catraca e a do Zap nunca valem aqui.
export const verifyTvKey = (key, storedHash) => TV_KEY_RE.test(String(key ?? '')) && verifyZapKey(key, storedHash);
