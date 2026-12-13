import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

// As funções da api/ leem e gravam no Firestore, que fica em São Paulo
// (southamerica-east1, a mesma região do gatilho em functions/index.js).
// Sem "regions", a Vercel roda as funções em Washington (iad1), e cada
// leitura do banco cruza o continente. No plano Hobby cabe uma região só.
describe('região das funções da Vercel', () => {
  const config = JSON.parse(fs.readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));

  it('roda em São Paulo, perto do Firestore', () => {
    expect(config.regions).toEqual(['gru1']);
  });

  it('o Firestore continua em southamerica-east1', () => {
    const gatilho = fs.readFileSync(new URL('../../functions/index.js', import.meta.url), 'utf8');
    expect(gatilho).toMatch(/const REGIAO = 'southamerica-east1';/);
  });
});
