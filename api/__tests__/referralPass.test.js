import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { signReferralPass, verifyReferralPass, PASS_TTL_SEC } from '../_referralPass.js';

const SEGREDO = 'segredo-de-teste-do-passe';
const AGORA = Date.UTC(2026, 10, 11, 15, 0, 0);
const ACADEMIA = 'academia-teste';

// Monta um passe do jeito do servidor, para testar versão e carga que o
// signReferralPass nunca produz.
const assinarCorpo = (corpo, segredo = SEGREDO) => {
  const chave = crypto.createHmac('sha256', segredo).update('stronilead:referral-pass').digest();
  return `${corpo}.${crypto.createHmac('sha256', chave).update(corpo).digest('base64url')}`;
};
const forjar = (carga, segredo = SEGREDO) =>
  assinarCorpo(Buffer.from(JSON.stringify(carga)).toString('base64url'), segredo);
const VALE_ATE = AGORA / 1000 + 60;
const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

describe('passe de indicação', () => {
  it('um passe novo confere e devolve o id da ficha', () => {
    const passe = signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA)).toEqual({
      leadId: 'aluna-1',
      expiresAtSec: AGORA / 1000 + PASS_TTL_SEC,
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
    const meio = passe.indexOf('.') + 1 + 20;
    const adulterado = `${passe.slice(0, meio)}${passe[meio] === 'A' ? 'B' : 'A'}${passe.slice(meio + 1)}`;
    expect(verifyReferralPass(SEGREDO, adulterado, ACADEMIA, AGORA)).toBeNull();
  });

  it('assinatura fora do formato exato não confere, mesmo decodificando para os mesmos bytes', () => {
    const passe = signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    const ponto = passe.indexOf('.');
    const corpo = passe.slice(0, ponto);
    const assinatura = passe.slice(ponto + 1);
    const bytes = Buffer.from(assinatura, 'base64url');
    // Os 2 últimos bits do 43º caractere são folga: 4 grafias dão os mesmos bytes.
    const outraGrafia = assinatura.slice(0, -1) + ALFABETO[ALFABETO.indexOf(assinatura.slice(-1)) ^ 1];
    const variantes = {
      'com "=" no fim': `${assinatura}=`,
      'com quebra de linha no fim': `${assinatura}\n`,
      'com "!" no meio': `${assinatura.slice(0, 20)}!${assinatura.slice(20)}`,
      'com a última letra em outra grafia': outraGrafia,
    };
    for (const [nome, variante] of Object.entries(variantes)) {
      // Prova que a variante enganaria um decodificador frouxo.
      expect(Buffer.from(variante, 'base64url').equals(bytes), nome).toBe(true);
      expect(verifyReferralPass(SEGREDO, `${corpo}.${variante}`, ACADEMIA, AGORA), nome).toBeNull();
    }
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA)).not.toBeNull();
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

  it('controle: o forjar do teste fala a mesma língua do módulo', () => {
    expect(verifyReferralPass(SEGREDO, forjar({ v: 1, t: ACADEMIA, r: 'x', e: VALE_ATE }), ACADEMIA, AGORA))
      .toEqual({ leadId: 'x', expiresAtSec: VALE_ATE });
  });

  it('carga sem id da ficha ou sem validade não vale', () => {
    expect(verifyReferralPass(SEGREDO, forjar({ v: 1, t: ACADEMIA, r: '', e: VALE_ATE }), ACADEMIA, AGORA)).toBeNull();
    expect(verifyReferralPass(SEGREDO, forjar({ v: 1, t: ACADEMIA, r: 'aluna-1' }), ACADEMIA, AGORA)).toBeNull();
  });

  it('o id da ficha precisa ser texto', () => {
    expect(verifyReferralPass(SEGREDO, forjar({ v: 1, t: ACADEMIA, r: 123, e: VALE_ATE }), ACADEMIA, AGORA)).toBeNull();
  });

  it('passe sem academia na carga não vale, nem para quem confere sem academia', () => {
    const semAcademia = forjar({ v: 1, r: 'aluna-1', e: VALE_ATE });
    expect(verifyReferralPass(SEGREDO, semAcademia, undefined, AGORA)).toBeNull();
    expect(verifyReferralPass(SEGREDO, semAcademia, ACADEMIA, AGORA)).toBeNull();
  });

  it('passe bem assinado, mas com mais de 600 caracteres, não vale', () => {
    const grande = forjar({ v: 1, t: ACADEMIA, r: 'x'.repeat(600), e: VALE_ATE });
    expect(grande.length).toBeGreaterThan(600);
    expect(verifyReferralPass(SEGREDO, grande, ACADEMIA, AGORA)).toBeNull();
  });

  it('carga que não é um objeto não vale, mesmo bem assinada', () => {
    for (const carga of [null, 'x', [], 42]) {
      expect(verifyReferralPass(SEGREDO, forjar(carga), ACADEMIA, AGORA), JSON.stringify(carga)).toBeNull();
    }
  });

  it('corpo que não é JSON não vale e não lança, mesmo bem assinado', () => {
    const corpo = Buffer.from('isto não é json').toString('base64url');
    expect(verifyReferralPass(SEGREDO, assinarCorpo(corpo), ACADEMIA, AGORA)).toBeNull();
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

  it('sem segredo, a conferência lança sempre, até com passe lixo', () => {
    for (const lixo of ['x', '', undefined, 'a.b']) {
      expect(() => verifyReferralPass('', lixo, ACADEMIA, AGORA), String(lixo)).toThrow();
      expect(() => verifyReferralPass(undefined, lixo, ACADEMIA, AGORA), String(lixo)).toThrow();
    }
  });

  it('não assina passe sem academia ou sem id da ficha', () => {
    for (const par of [
      { tenant: '', leadId: 'aluna-1' }, { tenant: undefined, leadId: 'aluna-1' }, { tenant: 7, leadId: 'aluna-1' },
      { tenant: ACADEMIA, leadId: '' }, { tenant: ACADEMIA, leadId: undefined }, { tenant: ACADEMIA, leadId: 7 },
    ]) {
      expect(() => signReferralPass(SEGREDO, par, AGORA), JSON.stringify(par)).toThrow();
    }
  });
});
