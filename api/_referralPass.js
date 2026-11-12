import crypto from 'node:crypto';

// O passe do link universal de indicação (docs/superpowers/specs/
// 2026-11-11-link-universal-de-indicacao-design.md). Quem se identifica com CPF
// e nascimento recebe este passe, e o envio da indicação o devolve no lugar do
// ref. Sem estado no banco: o passe é a carga assinada por HMAC-SHA256.
//
// A chave sai da chave privada do Admin (que já é obrigatória), com um rótulo só
// deste uso, no molde do "Esqueci a senha". Trocar a chave privada invalida os
// passes pendentes, e tudo bem: eles duram 30 minutos. Sem segredo lança erro,
// porque com chave vazia qualquer um forjaria um passe.

export const PASS_TTL_SEC = 30 * 60;
const VERSION = 1;
const MAX_LENGTH = 600;

function passKey(secret) {
  if (typeof secret !== 'string' || !secret) throw new Error('link-universal: falta o segredo do passe');
  return crypto.createHmac('sha256', secret).update('stronilead:referral-pass').digest();
}

const sign = (secret, corpo) => crypto.createHmac('sha256', passKey(secret)).update(corpo).digest();

// A carga leva só o id da ficha de quem indica (aleatório), a academia e a
// validade. Nada de nome, CPF ou telefone.
export function signReferralPass(secret, { tenant, leadId }, nowMs = Date.now()) {
  const expiraEm = Math.floor(nowMs / 1000) + PASS_TTL_SEC;
  const corpo = Buffer.from(JSON.stringify({ v: VERSION, t: tenant, r: leadId, e: expiraEm })).toString('base64url');
  return `${corpo}.${sign(secret, corpo).toString('base64url')}`;
}

// { leadId, expiresAt } quando o passe é deste servidor, desta academia e ainda
// vale. null em qualquer outro caso, sem dizer por quê.
export function verifyReferralPass(secret, token, tenant, nowMs = Date.now()) {
  if (typeof token !== 'string' || token.length === 0 || token.length > MAX_LENGTH) return null;
  const partes = token.split('.');
  if (partes.length !== 2) return null;
  const [corpo, assinatura] = partes;
  const dada = Buffer.from(assinatura, 'base64url');
  const esperada = sign(secret, corpo);
  if (dada.length !== esperada.length || !crypto.timingSafeEqual(dada, esperada)) return null;
  let carga;
  try {
    carga = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (carga?.v !== VERSION || carga.t !== tenant) return null;
  if (typeof carga.r !== 'string' || !carga.r) return null;
  if (!Number.isFinite(carga.e) || carga.e * 1000 <= nowMs) return null;
  return { leadId: carga.r, expiresAt: carga.e };
}
