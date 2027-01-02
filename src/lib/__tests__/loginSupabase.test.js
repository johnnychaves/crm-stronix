// A marca do Supabase nos logins da Gestão (etapa 4, passo 4).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { claimsDaAcademia, mudancaDaMarca, temAcessoAoSupabase, PAPEL_NO_SUPABASE } from '../loginSupabase.js';

const ler = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

describe('claimsDaAcademia', () => {
  it('na Gestão põe a marca junto do tenantId', () => {
    expect(claimsDaAcademia('a1', ['faltosos'])).toEqual({ tenantId: 'a1', role: PAPEL_NO_SUPABASE });
    expect(claimsDaAcademia('a1', { modules: ['faltosos'] })).toEqual({ tenantId: 'a1', role: 'authenticated' });
  });

  it('no Stronilead não põe, e tira a que existia', () => {
    expect(claimsDaAcademia('a1', [])).toEqual({ tenantId: 'a1' });
    expect(claimsDaAcademia('a1', null, { tenantId: 'a1', role: 'authenticated' })).toEqual({ tenantId: 'a1' });
  });

  it('guarda os outros claims', () => {
    expect(claimsDaAcademia('a1', ['faltosos'], { tenantId: 'a1', superAdmin: true }))
      .toEqual({ tenantId: 'a1', superAdmin: true, role: 'authenticated' });
  });
});

describe('mudancaDaMarca', () => {
  it('diz se põe, tira ou não mexe', () => {
    expect(mudancaDaMarca({}, { role: 'authenticated' })).toBe('por');
    expect(mudancaDaMarca({ role: 'authenticated' }, {})).toBe('tirar');
    expect(mudancaDaMarca({ role: 'authenticated' }, { role: 'authenticated' })).toBe('nada');
    expect(mudancaDaMarca(null, {})).toBe('nada');
  });

  it('só o valor certo vale', () => {
    expect(temAcessoAoSupabase({ role: 'admin' })).toBe(false);
    expect(temAcessoAoSupabase(undefined)).toBe(false);
  });
});

describe('quem cria login usa a conta da marca', () => {
  it('loginSupabase.js só importa o produto.js (a api/ o lê)', () => {
    const imports = [...ler('../loginSupabase.js').matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    expect(imports).toEqual(['./produto.js']);
  });

  it.each([
    ['admin-users.js', 'claimsDaAcademia(auth.tenantId, seats)'],
    ['invite-accept.js', 'claimsDaAcademia(slug, seats)'],
    ['provision-tenant.js', 'claimsDaAcademia(slug, modules)'],
  ])('%s grava os claims pela claimsDaAcademia', (arquivo, chamada) => {
    const texto = ler(`../../../api/${arquivo}`);
    expect(texto).toContain(`setCustomUserClaims(userRecord.uid, ${chamada})`);
    expect(texto).not.toMatch(/setCustomUserClaims\([^)]*\{ tenantId/);
  });

  it('o Acessar como leva a marca na Gestão', () => {
    expect(ler('../../../api/impersonate.js')).toContain('...(ehGestao(tenant) ? { role: PAPEL_NO_SUPABASE } : {})');
  });
});
