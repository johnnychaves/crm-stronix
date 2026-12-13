// A academia de ensaio: só dados inventados, só na academia de ensaio.
import { describe, expect, it } from 'vitest';
import { ACADEMIA_DE_ENSAIO, linkDoConvite, opsDoEnsaio, sqlDoEnsaio, sqlParaDesfazer } from './ensaio.js';

const BASE = { email: 'Ensaio@Exemplo.com', token: '0b8f5c2e-1d3a-4f6b-9c7d-2e4f6a8b0c1d', agoraMs: Date.UTC(2026, 11, 13, 18) };

describe('academia de ensaio', () => {
  it('grava só na academia de ensaio', () => {
    for (const op of opsDoEnsaio(BASE)) {
      expect(op.tipo).toBe('set');
      expect(op.caminho === `tenants/${ACADEMIA_DE_ENSAIO}` || op.caminho.startsWith(`tenants/${ACADEMIA_DE_ENSAIO}/`)
        || op.caminho.startsWith(`artifacts/${ACADEMIA_DE_ENSAIO}/public/data/`)).toBe(true);
    }
  });

  it('a academia é da Gestão e o gestor entra por um convite de 7 dias', () => {
    const ops = opsDoEnsaio(BASE);
    expect(ops[0].dados.modules).toEqual(['faltosos']);
    const convite = ops.find((o) => o.caminho.includes('/invites/'));
    expect(convite.dados).toMatchObject({ role: 'gestor', status: 'pending', email: 'ensaio@exemplo.com', token: BASE.token });
    expect(convite.dados.expiresAt).toBe('2026-12-20T18:00:00.000000000Z');
    expect(ops.some((o) => o.caminho.includes('/stronix_users/'))).toBe(false);
  });

  it('recusa e-mail e token fora do formato (nada de SQL injetado)', () => {
    expect(() => opsDoEnsaio({ ...BASE, email: "a'@b.co" })).toThrow();
    expect(() => opsDoEnsaio({ ...BASE, email: 'sem-arroba' })).toThrow();
    expect(() => opsDoEnsaio({ ...BASE, token: "x'; drop table" })).toThrow();
  });

  it('o link do convite leva a academia de ensaio', () => {
    expect(linkDoConvite('https://x.vercel.app', BASE.token)).toBe(`https://x.vercel.app/?invite=${BASE.token}&t=ensaio-gestao`);
  });

  it('entra na lista de ensaio antes de gravar, na mesma transação', () => {
    const sql = sqlDoEnsaio(BASE);
    expect(sql.indexOf('academias_de_ensaio')).toBeLessThan(sql.indexOf('acoes.lote'));
    expect(sql.startsWith('begin;')).toBe(true);
    expect(sql.trim().endsWith('commit;')).toBe(true);
  });

  it('o desfazer só mexe na academia de ensaio', () => {
    expect(sqlParaDesfazer().match(/'ensaio-gestao'/g).length).toBeGreaterThanOrEqual(3);
  });
});
