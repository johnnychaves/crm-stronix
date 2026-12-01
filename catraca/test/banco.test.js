import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { comBanco, lerClientesDoBanco, lerFotosDoBanco } from '../src/banco.js';

let pasta;
let caminho;
beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'banco-'));
  caminho = join(pasta, 'banco.db3');
  const db = new DatabaseSync(caminho);
  db.exec(`
    create table CLIENTES (IDCLIENTE integer primary key, NOME text, CPF text, INATIVO integer, URLIMAGEM text);
    create table CONTRATOCLIENTE (IDCONTRATO integer primary key, IDCLIENTE integer, STATUS integer, DATAVALIDADE text);
    create table CLIENTEFACIAL (IDCLIENTEFACIAL integer primary key, IDCLIENTE integer, INATIVO integer, URLIMAGEM text);
    insert into CLIENTES values (10, 'Ana Teste', '529.982.247-25', 0, null), (11, 'Bia Teste', null, 1, null), (12, null, '', 0, null);
    insert into CONTRATOCLIENTE values (1, 10, 1, '2026-12-31 00:00:00'), (2, 11, 1, '2026-11-29 00:00:00'), (3, 10, 1, '2025-01-01 00:00:00');
    update CLIENTES set URLIMAGEM = 'https://x/perfil-10.jpg' where IDCLIENTE = 10;
    insert into CLIENTEFACIAL values (1, 10, 0, 'https://x/facial-10.jpg'), (2, 11, 0, 'https://x/facial-11-velha.jpg'), (3, 11, 0, 'https://x/facial-11.jpg'), (4, 12, 1, 'https://x/facial-12.jpg');
  `);
  db.close();
});
afterEach(() => { rmSync(pasta, { recursive: true, force: true }); });

describe('lerClientesDoBanco', () => {
  it('lê os clientes, com ativo pela validade do contrato a partir de hoje', () => {
    expect(comBanco(caminho, (db) => lerClientesDoBanco(db, '2026-11-30'))).toEqual([
      { idCliente: 10, nome: 'Ana Teste', cpf: '529.982.247-25', ativo: true },
      { idCliente: 11, nome: 'Bia Teste', cpf: '', ativo: false },
      { idCliente: 12, nome: '', cpf: '', ativo: false },
    ]);
  });

  it('o contrato que vence hoje ainda vale', () => {
    const r = comBanco(caminho, (db) => lerClientesDoBanco(db, '2026-11-29'));
    expect(r.find((c) => c.idCliente === 11).ativo).toBe(true);
  });

  it('abre só para leitura: gravar falha', () => {
    expect(() => comBanco(caminho, (db) => db.exec("insert into CLIENTES values (99, 'X', null, 0, null)"))).toThrow();
  });
});

describe('lerFotosDoBanco', () => {
  it('a de perfil do cadastro e a facial ativa mais recente', () => {
    const fotos = comBanco(caminho, lerFotosDoBanco);
    expect(fotos.get(10)).toEqual({ perfil: 'https://x/perfil-10.jpg', facial: 'https://x/facial-10.jpg' });
    expect(fotos.get(11)).toEqual({ perfil: null, facial: 'https://x/facial-11.jpg' });
    expect(fotos.has(12)).toBe(false);
  });
});
