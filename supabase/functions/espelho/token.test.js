import { describe, it, expect } from 'vitest';
import { Buffer } from 'node:buffer';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { assinarJwt, criarObterToken } from './token.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const conta = {
  client_email: 'leitura@exemplo.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  project_id: 'projeto-teste',
};
const contaJson = JSON.stringify(conta);

const decodifica = (parte) => JSON.parse(Buffer.from(parte, 'base64url').toString());

describe('assinarJwt', () => {
  it('assina com RS256 e o escopo do Firestore', async () => {
    const jwt = await assinarJwt(conta, 1000);
    const [cab, carga, assinatura] = jwt.split('.');
    expect(decodifica(cab)).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(decodifica(carga)).toMatchObject({
      iss: conta.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      iat: 1000,
      exp: 4600,
    });
    const v = createVerify('RSA-SHA256');
    v.update(`${cab}.${carga}`);
    expect(v.verify(publicKey, Buffer.from(assinatura, 'base64url'))).toBe(true);
  });
});

describe('criarObterToken', () => {
  it('recusa JSON inválido ou incompleto', () => {
    expect(() => criarObterToken({ contaJson: '{' })).toThrow('não é um JSON válido');
    expect(() => criarObterToken({ contaJson: '{"client_email":"x"}' })).toThrow('sem client_email');
  });

  it('guarda o token até 5 minutos antes de vencer', async () => {
    let agora = 0;
    let pedidos = 0;
    const f = async () => {
      pedidos++;
      return { ok: true, json: async () => ({ access_token: `t${pedidos}`, expires_in: 3600 }) };
    };
    const obter = criarObterToken({ contaJson, fetch: f, agora: () => agora });
    expect(obter.projectId).toBe('projeto-teste');
    expect(await obter()).toBe('t1');
    agora = 3_000_000;
    expect(await obter()).toBe('t1');
    agora = 3_400_000;
    expect(await obter()).toBe('t2');
    expect(pedidos).toBe(2);
  });

  it('diz o status quando o Google recusa', async () => {
    const obter = criarObterToken({ contaJson, fetch: async () => ({ ok: false, status: 400 }) });
    await expect(obter()).rejects.toThrow('token do Google recusado (400)');
  });
});
