// Confere a lista das tabelas da Gestão e que a migration gravada é a que o
// gerador escreve hoje (mudou tabelas.js, rode node scripts/gerar-tabelas-gestao.js).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TABELAS } from './tabelas.js';
import { TIPOS, gerarMigration } from './gerar.js';

const MIGRATION = new URL('../migrations/20261212000000_gestao_tabelas.sql', import.meta.url);
const NOME = /^[a-z][a-z0-9_]*$/;
const RESERVADAS = ['academia_id', 'id', 'outros', 'doc_criado_em', 'doc_atualizado_em'];

describe('tabelas da Gestão', () => {
  it('a migration gravada é a que o gerador escreve', () => {
    expect(readFileSync(MIGRATION, 'utf8')).toBe(gerarMigration(TABELAS));
  });

  it('nomes de tabela e coleção não se repetem', () => {
    const tabelas = TABELAS.map((t) => t.tabela);
    expect(new Set(tabelas).size).toBe(tabelas.length);
    const colecoes = TABELAS.map((t) => `${t.pai || ''}/${t.colecao}`);
    expect(new Set(colecoes).size).toBe(colecoes.length);
    for (const t of tabelas) expect(t).toMatch(NOME);
  });

  it('cada coluna tem nome válido, tipo conhecido e campo único', () => {
    for (const t of TABELAS) {
      const nomes = t.colunas.map(([n]) => n);
      const campos = t.colunas.map(([, c]) => c);
      expect(new Set(nomes).size, t.tabela).toBe(nomes.length);
      expect(new Set(campos).size, t.tabela).toBe(campos.length);
      for (const [nome, campo, tipo] of t.colunas) {
        expect(nome, `${t.tabela}.${nome}`).toMatch(NOME);
        expect(RESERVADAS, `${t.tabela}.${nome}`).not.toContain(nome);
        if (t.chavePai) expect(nome).not.toBe(t.chavePai);
        expect(typeof campo).toBe('string');
        expect(Object.keys(TIPOS), `${t.tabela}.${nome}`).toContain(tipo);
      }
    }
  });

  it('subcoleção diz o pai e o nome da coluna do pai', () => {
    for (const t of TABELAS.filter((x) => x.pai)) {
      expect(TABELAS.some((x) => x.colecao === t.pai), t.tabela).toBe(true);
      expect(t.chavePai, t.tabela).toMatch(NOME);
    }
  });
});
