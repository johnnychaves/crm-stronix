import { describe, it, expect } from 'vitest';
import { linhaDoDocumento, valor, isoNove } from '../valores.js';
import { motivoDeExclusao, colecoesDaPassada } from '../regras.js';

const R = 'projects/p/databases/(default)/documents';

describe('valores do Firestore', () => {
  it('converte cada tipo como a carga inicial', () => {
    expect(valor({ timestampValue: '2026-12-03T10:00:00.12Z' })).toBe('2026-12-03T10:00:00.120000000Z');
    expect(valor({ timestampValue: '2026-12-03T10:00:00Z' })).toBe('2026-12-03T10:00:00.000000000Z');
    expect(valor({ integerValue: '42' })).toBe(42);
    expect(valor({ integerValue: '9007199254740993' })).toBe('9007199254740993');
    expect(valor({ doubleValue: 1.5 })).toBe(1.5);
    expect(valor({ referenceValue: `${R}/plans/a` })).toBe('plans/a');
    expect(valor({ geoPointValue: { latitude: -23.5 } })).toEqual({ latitude: -23.5, longitude: 0 });
    expect(valor({ stringValue: 'a\u0000b' })).toBe('ab');
    expect(valor({ nullValue: null })).toBe(null);
    expect(valor({ arrayValue: {} })).toEqual([]);
    expect(valor({ mapValue: { fields: { x: { booleanValue: true }, y: { arrayValue: { values: [{ integerValue: '1' }] } } } } }))
      .toEqual({ x: true, y: [1] });
  });

  it('isoNove aceita fuso e devolve em UTC', () => {
    expect(isoNove('2026-12-03T07:00:00-03:00')).toBe('2026-12-03T10:00:00.000000000Z');
  });

  it('monta as colunas pelo caminho', () => {
    const r = linhaDoDocumento({ name: `${R}/artifacts/stx/public/data/stronix_leads/L1`, fields: { nome: { stringValue: 'A' } }, createTime: '2026-01-01T00:00:00Z', updateTime: '2026-02-01T00:00:00.5Z' });
    expect(r.linha).toEqual({
      caminho: 'artifacts/stx/public/data/stronix_leads/L1', colecao: 'stronix_leads', tenant_id: 'stx', doc_id: 'L1',
      pai: 'artifacts/stx/public/data', dados: { nome: 'A' },
      criado_em: '2026-01-01T00:00:00.000000000Z', atualizado_em: '2026-02-01T00:00:00.500000000Z',
    });
  });

  it('deixa de fora segredo e sobra da raiz', () => {
    expect(linhaDoDocumento({ name: `${R}/tenants/stx/private/k` }).excluido).toBe('tenants/*/private');
    expect(linhaDoDocumento({ name: `${R}/stronix_users/u` }).excluido).toMatch(/raiz/);
    expect(motivoDeExclusao(['artifacts', 'x', '_ratelimit', 'y'])).toBe('_ratelimit');
    expect(linhaDoDocumento({ name: `${R}/so-colecao` }).erro).toBe('caminho');
  });

  it('nunca lê as coleções de segredo', () => {
    expect(colecoesDaPassada(['tenants', 'private', 'invites'], ['_password_reset', 'plans', 'tenants']))
      .toEqual(['plans', 'tenants']);
  });
});
