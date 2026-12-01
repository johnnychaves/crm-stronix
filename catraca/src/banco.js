// O banco.db3 do Controle de acesso, só para leitura, pelo node:sqlite que vem
// dentro do Node (sem módulo nativo). Se o arquivo estiver travado, copia o
// banco (e o -wal, se houver) para uma pasta temporária e lê a cópia.
import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const MAIOR_ID = 2147483647;
const TRAVADO = /SQLITE_BUSY|SQLITE_LOCKED|SQLITE_CANTOPEN|database is locked|unable to open/i;

function rodar(caminho, fn) {
  const db = new DatabaseSync(caminho, { readOnly: true });
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

export function comBanco(caminho, fn) {
  try {
    return rodar(caminho, fn);
  } catch (e) {
    if (!TRAVADO.test(`${e.code ?? ''} ${e.message ?? ''}`)) throw e;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'stronilead-catraca-'));
  try {
    const copia = join(pasta, 'banco.db3');
    copyFileSync(caminho, copia);
    if (existsSync(`${caminho}-wal`)) copyFileSync(`${caminho}-wal`, `${copia}-wal`);
    return rodar(copia, fn);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}

// Todos os clientes, com `ativo` verdadeiro quando há contrato com validade de
// hoje em diante. Os status 1, 4 e 5 de CONTRATOCLIENTE ainda não foram
// entendidos (pergunta em aberto da spec), então só a validade conta.
export function lerClientesDoBanco(db, hoje) {
  const ativos = new Set(
    db.prepare('select distinct IDCLIENTE as id from CONTRATOCLIENTE where substr(DATAVALIDADE, 1, 10) >= ?').all(hoje).map((r) => Number(r.id)),
  );
  return db.prepare('select IDCLIENTE as id, NOME as nome, CPF as cpf from CLIENTES order by IDCLIENTE').all()
    .map((r) => ({ idCliente: Number(r.id), nome: r.nome ?? '', cpf: r.cpf ?? '', ativo: ativos.has(Number(r.id)) }))
    .filter((c) => Number.isInteger(c.idCliente) && c.idCliente >= 1 && c.idCliente <= MAIOR_ID);
}

// Os endereços das fotos: a de perfil (CLIENTES.URLIMAGEM) e a do cadastro
// facial ativa mais recente (a de maior rowid em CLIENTEFACIAL). Só quem tem
// alguma das duas entra no mapa.
export function lerFotosDoBanco(db) {
  const fotos = new Map();
  const de = (id) => {
    if (!fotos.has(id)) fotos.set(id, { perfil: null, facial: null });
    return fotos.get(id);
  };
  for (const r of db.prepare("select IDCLIENTE as id, URLIMAGEM as url from CLIENTES where coalesce(URLIMAGEM, '') <> ''").all()) {
    de(Number(r.id)).perfil = r.url;
  }
  const faciais = "select IDCLIENTE as id, URLIMAGEM as url from CLIENTEFACIAL where INATIVO = 0 and coalesce(URLIMAGEM, '') <> '' order by rowid";
  for (const r of db.prepare(faciais).all()) de(Number(r.id)).facial = r.url;
  return fotos;
}
