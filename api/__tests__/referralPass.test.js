import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { signReferralPass, verifyReferralPass, PASS_TTL_SEC } from '../_referralPass.js';

const SEGREDO = 'segredo-de-teste-do-passe';
const AGORA = Date.UTC(2026, 10, 11, 15, 0, 0);
const ACADEMIA = 'academia-teste';

// Monta um passe do jeito do servidor, para testar versão e carga que o
// signReferralPass nunca produz.
const forjar = (carga, segredo = SEGREDO) => {
  const chave = crypto.createHmac('sha256', segredo).update('stronilead:referral-pass').digest();
  const corpo = Buffer.from(JSON.stringify(carga)).toString('base64url');
  return `${corpo}.${crypto.createHmac('sha256', chave).update(corpo).digest('base64url')}`;
};

describe('passe de indicação', () => {
  it('um passe novo confere e devolve o id da ficha', () => {
    const passe = signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA)).toEqual({
      leadId: 'aluna-1',
      expiresAt: AGORA / 1000 + PASS_TTL_SEC,
    });
  });

  it('vale 30 minutos', () => {
    expect(PASS_TTL_SEC).toBe(1800);
    const passe = signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA + 1799 * 1000)).not.toBeNull();
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA + 1800 * 1000)).toBeNull();
  });

  it('o passe só leva o id da ficha: sem nome, CPF ou telefone', () => {
    const passe = signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    const carga = JSON.parse(Buffer.from(passe.split('.')[0], 'base64url').toString('utf8'));
    expect(Object.keys(carga).sort()).toEqual(['e', 'r', 't', 'v']);
  });

  it('carga adulterada não confere', () => {
    const passe = signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    const [corpo, assinatura] = passe.split('.');
    const carga = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8'));
    const outro = Buffer.from(JSON.stringify({ ...carga, r: 'aluna-2' })).toString('base64url');
    expect(verifyReferralPass(SEGREDO, `${outro}.${assinatura}`, ACADEMIA, AGORA)).toBeNull();
  });

  it('assinatura adulterada não confere', () => {
    const passe = signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    const adulterado = `${passe.slice(0, -2)}${passe.endsWith('AA') ? 'BB' : 'AA'}`;
    expect(verifyReferralPass(SEGREDO, adulterado, ACADEMIA, AGORA)).toBeNull();
  });

  it('passe de outra academia não vale', () => {
    const passe = signReferralPass(SEGREDO, { tenant: 'outra', leadId: 'aluna-1' }, AGORA);
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA)).toBeNull();
  });

  it('passe assinado com outro segredo não vale', () => {
    const passe = signReferralPass('outro-segredo', { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA)).toBeNull();
  });

  it('versão desconhecida não vale, mesmo bem assinada', () => {
    const passe = forjar({ v: 2, t: ACADEMIA, r: 'aluna-1', e: AGORA / 1000 + 60 });
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA)).toBeNull();
  });

  it('carga sem id da ficha ou sem validade não vale', () => {
    expect(verifyReferralPass(SEGREDO, forjar({ v: 1, t: ACADEMIA, r: '', e: AGORA / 1000 + 60 }), ACADEMIA, AGORA)).toBeNull();
    expect(verifyReferralPass(SEGREDO, forjar({ v: 1, t: ACADEMIA, r: 'aluna-1' }), ACADEMIA, AGORA)).toBeNull();
  });

  it('lixo no lugar do passe nunca confere nem lança', () => {
    for (const lixo of [undefined, null, '', 'x', 'a.b.c', 'a.', '.b', 42, {}, 'a'.repeat(700)]) {
      expect(verifyReferralPass(SEGREDO, lixo, ACADEMIA, AGORA), String(lixo)).toBeNull();
    }
  });

  it('sem segredo, não assina', () => {
    expect(() => signReferralPass('', { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA)).toThrow();
    expect(() => signReferralPass(undefined, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA)).toThrow();
  });
});
