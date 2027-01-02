// A chave de cada computador com o STRONIX Catraca (recepção ou só impressão).
// Cada computador tem a sua, para um ser desligado sem derrubar os outros. A
// chave leva o id do aparelho, para o servidor achar o documento sem procurar:
// cta_<16 hex do id>_<48 hex do segredo>. Guardada só como hash, como a ctk_.
import { randomBytes } from 'node:crypto';
import { hashZapKey, verifyZapKey } from './_zapAuth.js';

export const APARELHO_KEY_RE = /^cta_([0-9a-f]{16})_[0-9a-f]{48}$/;

export function generateAparelhoKey() {
  const id = randomBytes(8).toString('hex');
  const key = `cta_${id}_${randomBytes(24).toString('hex')}`;
  return { id, key, keyHash: hashZapKey(key) };
}

// O id do aparelho que a chave diz ser, ou null se o formato não confere.
export const aparelhoDaChave = (key) => APARELHO_KEY_RE.exec(String(key ?? ''))?.[1] ?? null;

export const verifyAparelhoKey = (key, storedHash) => APARELHO_KEY_RE.test(String(key ?? '')) && verifyZapKey(key, storedHash);
