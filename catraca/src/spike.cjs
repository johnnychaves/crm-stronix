// Prova de que o .exe roda na máquina da catraca: abre o banco.db3 só para
// leitura pelo node:sqlite embutido e lê o log do dia enquanto o Controle de
// acesso escreve nele. Imprime só contagens, nunca nome nem CPF. Sai no fim do
// PR 2 (tarefa 12), quando o --simular do programa faz o mesmo.
//
// Uso: stronilead-catraca-spike.exe "<caminho do banco.db3>" ["<pasta dos logs>"]
const { DatabaseSync } = require('node:sqlite');
const { closeSync, copyFileSync, mkdtempSync, openSync, readdirSync, readSync, rmSync, statSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

const PASTA_LOG_PADRAO = 'C:\\Program Files (x86)\\Next Fit\\Controle de acesso\\Logs';
const [banco, pastaLog = PASTA_LOG_PADRAO] = process.argv.slice(2);

function contarClientes(caminho) {
  const db = new DatabaseSync(caminho, { readOnly: true });
  try {
    return db.prepare('select count(*) as n from CLIENTES').get().n;
  } finally {
    db.close();
  }
}

console.log(`Node ${process.version}`);
if (!banco) {
  console.log('Informe o caminho do banco.db3.');
  process.exit(1);
}
try {
  console.log(`Clientes no banco (leitura direta): ${contarClientes(banco)}`);
} catch (e) {
  console.log(`Leitura direta falhou (${e.code || e.message}). Tentando pela cópia.`);
  const pasta = mkdtempSync(join(tmpdir(), 'catraca-'));
  try {
    copyFileSync(banco, join(pasta, 'banco.db3'));
    console.log(`Clientes no banco (cópia): ${contarClientes(join(pasta, 'banco.db3'))}`);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}

const logs = readdirSync(pastaLog).filter((n) => /^Log_\d{8}\.txt$/i.test(n)).sort();
console.log(`Logs na pasta: ${logs.length}`);
if (logs.length) {
  const caminho = join(pastaLog, logs[logs.length - 1]);
  const fd = openSync(caminho, 'r');
  try {
    const tamanho = statSync(caminho).size;
    const buf = Buffer.alloc(tamanho);
    readSync(fd, buf, 0, tamanho, 0);
    const blocos = (buf.toString('latin1').match(/Intelbras\.Notification = \{/g) || []).length;
    console.log(`Último log: ${tamanho} bytes, ${blocos} blocos de notificação`);
  } finally {
    closeSync(fd);
  }
}
