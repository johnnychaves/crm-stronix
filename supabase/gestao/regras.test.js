// Confere as regras de acesso (RLS) da Gestão: toda tabela tem regra de leitura e
// a migration gravada é a que o gerador escreve hoje (mudou regras.js, rode
// node scripts/gerar-regras-gestao.js). O teste com banco é o gestao/testar.sh.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REGRAS, embrulhar, gerarRegras } from './regras.js';
import { TABELAS } from './tabelas.js';

const MIGRATION = new URL('../migrations/20261213000000_gestao_regras.sql', import.meta.url);

describe('regras da Gestão', () => {
  it('a migration gravada é a que o gerador escreve', () => {
    expect(readFileSync(MIGRATION, 'utf8')).toBe(gerarRegras(REGRAS));
  });

  it('toda tabela da Gestão tem regra, e nenhuma regra sobra', () => {
    const tabelas = [...TABELAS.map((t) => t.tabela), 'presenca_dias'].sort();
    expect(Object.keys(REGRAS).sort()).toEqual(tabelas);
  });

  it('a migration só dá leitura ao navegador', () => {
    const sql = readFileSync(MIGRATION, 'utf8').toLowerCase();
    expect(sql).not.toMatch(/grant\s+(insert|update|delete|all)/);
    expect(sql).not.toMatch(/\bto\s+anon\b/);
    expect(sql).not.toMatch(/for\s+(insert|update|delete|all)\b/);
  });

  it('as chamadas a privado vão entre parênteses, lidas uma vez por consulta', () => {
    expect(embrulhar("privado.pode(array['a'])")).toBe("(select privado.pode(array['a']))");
    expect(embrulhar('privado.uid()')).toBe('(select privado.uid())');
  });
});
