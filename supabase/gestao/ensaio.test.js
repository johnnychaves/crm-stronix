// A academia de ensaio: só dados inventados, só na academia de ensaio.
import { describe, expect, it } from 'vitest';
import { ACADEMIA_DE_ENSAIO, opsDoEnsaio, sqlDoEnsaio, sqlParaDesfazer } from './ensaio.js';

const UID = 'AbCdEfGhIjKlMnOpQrStUvWx1234';

describe('academia de ensaio', () => {
  it('grava só na academia de ensaio', () => {
    for (const op of opsDoEnsaio({ uid: UID, email: 'ensaio@exemplo.com' })) {
      expect(op.tipo).toBe('set');
      expect(op.caminho === `tenants/${ACADEMIA_DE_ENSAIO}` || op.caminho.startsWith(`artifacts/${ACADEMIA_DE_ENSAIO}/public/data/`)).toBe(true);
    }
  });

  it('a academia é da Gestão e o gestor é o login do ensaio', () => {
    const ops = opsDoEnsaio({ uid: UID, email: 'ensaio@exemplo.com' });
    expect(ops[0].dados.modules).toEqual(['faltosos']);
    const gestor = ops.find((o) => o.caminho.includes('/stronix_users/'));
    expect(gestor.caminho.endsWith(`/${UID}`)).toBe(true);
    expect(gestor.dados).toMatchObject({ role: 'gestor', authUid: UID });
  });

  it('recusa uid e e-mail fora do formato (nada de SQL injetado)', () => {
    expect(() => opsDoEnsaio({ uid: "x'; drop", email: 'a@b.co' })).toThrow();
    expect(() => opsDoEnsaio({ uid: UID, email: 'sem-arroba' })).toThrow();
  });

  it('entra na lista de ensaio antes de gravar, na mesma transação', () => {
    const sql = sqlDoEnsaio({ uid: UID, email: 'ensaio@exemplo.com' });
    expect(sql.indexOf('academias_de_ensaio')).toBeLessThan(sql.indexOf('acoes.lote'));
    expect(sql.startsWith('begin;')).toBe(true);
    expect(sql.trim().endsWith('commit;')).toBe(true);
  });

  it('o desfazer só mexe na academia de ensaio', () => {
    expect(sqlParaDesfazer().match(/'ensaio-gestao'/g).length).toBeGreaterThanOrEqual(3);
  });
});
