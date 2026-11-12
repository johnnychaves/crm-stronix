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

const sign = (key, corpo) => crypto.createHmac('sha256', key).update(corpo).digest();

// HMAC-SHA256 em base64url sem padding: 32 bytes, 43 caracteres. O decodificador
// do Buffer é frouxo (aceita "=", quebra de linha, lixo no meio e 4 grafias do
// último caractere), então o formato é conferido antes de decodificar. O 43º
// caractere só tem 4 bits úteis: os 2 últimos são folga e valem 0 na grafia
// canônica, o que deixa só estes 16 caracteres (índice múltiplo de 4).
const SIGNATURE_RE = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

// A carga leva só o id da ficha de quem indica (aleatório), a academia e a
// validade. Nada de nome, CPF ou telefone.
export function signReferralPass(secret, { tenant, leadId }, nowMs = Date.now()) {
  const chave = passKey(secret);
  if (typeof tenant !== 'string' || !tenant || typeof leadId !== 'string' || !leadId) {
    throw new Error('link-universal: o passe precisa de academia e de id da ficha');
  }
  const expiraEm = Math.floor(nowMs / 1000) + PASS_TTL_SEC;
  const corpo = Buffer.from(JSON.stringify({ v: VERSION, t: tenant, r: leadId, e: expiraEm })).toString('base64url');
  return `${corpo}.${sign(chave, corpo).toString('base64url')}`;
}

// { leadId, expiresAtSec } (validade em segundos) quando o passe é deste
// servidor, desta academia e ainda vale. Sem segredo lança sempre, até com passe
// lixo, para o erro de configuração não se esconder atrás de um null. Fora isso,
// null em qualquer caso, sem dizer por quê.
export function verifyReferralPass(secret, token, tenant, nowMs = Date.now()) {
  const chave = passKey(secret);
  if (typeof token !== 'string' || token.length === 0 || token.length > MAX_LENGTH) return null;
  const partes = token.split('.');
  if (partes.length !== 2) return null;
  const [corpo, assinatura] = partes;
  if (!SIGNATURE_RE.test(assinatura)) return null;
  const dada = Buffer.from(assinatura, 'base64url');
  const esperada = sign(chave, corpo);
  if (dada.length !== esperada.length || !crypto.timingSafeEqual(dada, esperada)) return null;
  let carga;
  try {
    carga = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (carga?.v !== VERSION || typeof carga.t !== 'string' || carga.t !== tenant) return null;
  if (typeof carga.r !== 'string' || !carga.r) return null;
  if (!Number.isFinite(carga.e) || carga.e * 1000 <= nowMs) return null;
  return { leadId: carga.r, expiresAtSec: carga.e };
}
