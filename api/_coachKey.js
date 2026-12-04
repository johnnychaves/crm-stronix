// A chave da ponte com o STRONIX Coach: sck_ mais 48 hexadecimais, gerada
// quando o gestor liga o Coach e entregue ao Coach de servidor para servidor.
// O Stronilead guarda só o hash, em tenants/{id}.integrations.coach.
// Spec: coach-app docs/superpowers/specs/2026-12-03-ponte-stronilead-design.md.
import { randomBytes } from 'node:crypto';
import { hashZapKey, verifyZapKey } from './_zapAuth.js';

export const COACH_KEY_RE = /^sck_[0-9a-f]{48}$/;

export function generateCoachKey() {
  const key = `sck_${randomBytes(24).toString('hex')}`;
  return { key, keyPrefix: key.slice(0, 12), keyHash: hashZapKey(key) };
}

export const verifyCoachKey = (key, hash) => COACH_KEY_RE.test(String(key ?? '')) && verifyZapKey(key, hash);
