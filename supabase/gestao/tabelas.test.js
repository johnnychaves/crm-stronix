// Confere a lista das tabelas da Gestão e que a migration gravada é a que o
// gerador escreve hoje (mudou tabelas.js, rode node scripts/gerar-tabelas-gestao.js).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TABELAS, TABELAS_NOVAS, TABELAS_SERVIDOR } from './tabelas.js';
import { TIPOS, gerarMigration, gerarMigrationEnsaio, gerarMigrationNovas, gerarMigrationServidor } from './gerar.js';

const MIGRATION = new URL('../migrations/20261212000000_gestao_tabelas.sql', import.meta.url);
const MIGRATION_SERVIDOR = new URL('../migrations/20261213050000_gestao_tabelas_servidor.sql', import.meta.url);
const MIGRATION_ENSAIO = new URL('../migrations/20261213080000_gestao_ensaio.sql', import.meta.url);
const MIGRATION_NOVAS = new URL('../migrations/20270102000000_gestao_tabelas_novas.sql', import.meta.url);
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

  describe('só do servidor', () => {
    it('a migration gravada é a que o gerador escreve', () => {
      expect(readFileSync(MIGRATION_SERVIDOR, 'utf8')).toBe(gerarMigrationServidor(TABELAS_SERVIDOR));
    });

    it('não repete nome de tabela nem coleção das de cima', () => {
      const todas = [...TABELAS, ...TABELAS_SERVIDOR];
      const tabelas = todas.map((t) => t.tabela);
      expect(new Set(tabelas).size).toBe(tabelas.length);
      const colecoes = todas.map((t) => `${t.raiz ? '' : t.pai || 'artifacts'}/${t.colecao}`);
      expect(new Set(colecoes).size).toBe(colecoes.length);
    });

    it('cada uma é da academia, subcoleção da academia ou do topo, sem chave de pai', () => {
      for (const t of TABELAS_SERVIDOR) {
        expect(t.tabela, t.tabela).toMatch(NOME);
        expect(t.chavePai, t.tabela).toBeUndefined();
        expect(t.global, t.tabela).toBeUndefined();
        if (t.raiz) expect(t.pai, t.tabela).toBeUndefined();
        if (t.pai) expect(t.pai, t.tabela).toBe('tenants');
        const nomes = t.colunas.map(([n]) => n);
        const campos = t.colunas.map(([, c]) => c);
        expect(new Set(nomes).size, t.tabela).toBe(nomes.length);
        expect(new Set(campos).size, t.tabela).toBe(campos.length);
        for (const [nome, , tipo] of t.colunas) {
          expect(nome, `${t.tabela}.${nome}`).toMatch(NOME);
          expect(RESERVADAS, `${t.tabela}.${nome}`).not.toContain(nome);
          expect(Object.keys(TIPOS), `${t.tabela}.${nome}`).toContain(tipo);
        }
        for (const i of t.indices || []) for (const c of i) expect(nomes, `${t.tabela} índice ${c}`).toContain(c);
      }
    });

    it('o preenchimento e a conferência pulam as tabelas do servidor', () => {
      const sql = gerarMigrationServidor(TABELAS_SERVIDOR);
      expect(sql.match(/from espelho\.gestao_tabelas where espelho order by ordem loop/g)).toHaveLength(2);
      expect(sql).not.toMatch(/from espelho\.gestao_tabelas order by ordem loop/);
    });
  });

  describe('academias de ensaio', () => {
    it('a migration gravada é a que o gerador escreve', () => {
      expect(readFileSync(MIGRATION_ENSAIO, 'utf8')).toBe(gerarMigrationEnsaio());
    });

    it('o preenchimento só pula a academia de ensaio na hora de apagar', () => {
      const sql = gerarMigrationEnsaio();
      expect(sql.match(/delete from gestao\.%I x where %s and not exists/g)).toHaveLength(1);
      expect(sql).toMatch(/e\.id <> all\(v_academias\)/);
      expect(sql).toMatch(/from espelho\.gestao_tabelas where espelho order by ordem loop/);
    });
  });
  describe('as que nasceram depois de 14/12', () => {
    it('a migration gravada é a que o gerador escreve', () => {
      expect(readFileSync(MIGRATION_NOVAS, 'utf8')).toBe(gerarMigrationNovas(TABELAS_NOVAS));
    });

    it('não repete nome de tabela nem coleção das outras listas', () => {
      const todas = [...TABELAS, ...TABELAS_SERVIDOR, ...TABELAS_NOVAS];
      const tabelas = todas.map((t) => t.tabela);
      expect(new Set(tabelas).size).toBe(tabelas.length);
      const colecoes = todas.map((t) => `${t.raiz ? '' : t.pai || 'artifacts'}/${t.colecao}`);
      expect(new Set(colecoes).size).toBe(colecoes.length);
    });

    it('cada coluna tem nome válido, tipo conhecido e campo único; índice só de coluna que existe', () => {
      for (const t of TABELAS_NOVAS) {
        expect(t.tabela).toMatch(NOME);
        expect(t.chavePai, t.tabela).toBeUndefined();
        if (t.espelho === false) expect(t.raiz, t.tabela).toBe(true);
        else expect(t.colecao, t.tabela).toMatch(/^stronix_/);
        const nomes = t.colunas.map(([n]) => n);
        const campos = t.colunas.map(([, c]) => c);
        expect(new Set(nomes).size, t.tabela).toBe(nomes.length);
        expect(new Set(campos).size, t.tabela).toBe(campos.length);
        for (const [nome, , tipo] of t.colunas) {
          expect(nome, `${t.tabela}.${nome}`).toMatch(NOME);
          expect(RESERVADAS, `${t.tabela}.${nome}`).not.toContain(nome);
          expect(Object.keys(TIPOS), `${t.tabela}.${nome}`).toContain(tipo);
        }
        for (const i of t.indices || []) for (const c of i) expect(nomes, `${t.tabela} índice ${c}`).toContain(c);
      }
    });

    it('o preenchimento pula as do servidor e não apaga a academia de ensaio', () => {
      const sql = gerarMigrationNovas(TABELAS_NOVAS);
      expect(sql.match(/from espelho\.gestao_tabelas where espelho order by ordem loop/g)).toHaveLength(2);
      expect(sql).toMatch(/e\.id <> all\(v_academias\)/);
      expect(sql).toMatch(/'mensagens_emails', 'mensagens_emails', true, null, null, .*, false\)/);
    });
  });
});
