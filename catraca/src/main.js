// stronilead-catraca.exe
//   (sem argumento)                     roda sem parar: um ciclo a cada 30 s
//   --simular                           lê e mostra o que enviaria, sem enviar
//   --reprocessar AAAA-MM-DD AAAA-MM-DD relê os logs do intervalo e reenvia
//   --versao
// O config.json, o estado.json, a fila.jsonl e o catraca.log ficam na pasta do
// .exe (ou na pasta atual, quando roda pelo node durante o desenvolvimento).
// Sem import.meta e sem await no topo: o esbuild transforma isto em CommonJS
// para o SEA.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isSea } from 'node:sea';
import { lerConfig } from './config.js';
import { criarApi } from './api.js';
import { comBanco, lerClientesDoBanco, lerFotosDoBanco } from './banco.js';
import { criarAgente } from './agente.js';
import { criarLog } from './log.js';
import { pegarTrava } from './trava.js';
import { VERSAO } from './versao.js';

const DIA_RE = /^\d{4}-\d{2}-\d{2}$/;
const CICLO_MS = 30_000;

export function lerArgumentos(argv) {
  if (argv.length === 0) return { modo: 'rodar' };
  if (argv[0] === '--simular' && argv.length === 1) return { modo: 'simular' };
  if (argv[0] === '--versao' && argv.length === 1) return { modo: 'versao' };
  if (argv[0] === '--reprocessar') {
    const [, de, ate] = argv;
    if (argv.length !== 3 || !DIA_RE.test(de) || !DIA_RE.test(ate) || de > ate) {
      return { erro: 'Use --reprocessar AAAA-MM-DD AAAA-MM-DD, com a primeira data antes da segunda.' };
    }
    return { modo: 'reprocessar', de, ate };
  }
  return { erro: 'Argumentos: nenhum, --simular, --reprocessar AAAA-MM-DD AAAA-MM-DD ou --versao.' };
}

const dormir = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

async function executar(argv) {
  const args = lerArgumentos(argv);
  if (args.erro) {
    console.error(args.erro);
    return 2;
  }
  if (args.modo === 'versao') {
    console.log(VERSAO);
    return 0;
  }

  const pasta = isSea() ? dirname(process.execPath) : process.cwd();
  const log = criarLog(join(pasta, 'catraca.log'));
  const trava = pegarTrava(join(pasta, 'catraca.lock'));
  if (!trava.ok) {
    log('Outro programa da catraca já está rodando nesta pasta.');
    return 3;
  }
  process.on('exit', trava.soltar);
  try {
    return await rodarComTrava(args, pasta, log);
  } finally {
    trava.soltar();
  }
}

async function rodarComTrava(args, pasta, log) {
  let texto;
  try {
    texto = readFileSync(join(pasta, 'config.json'), 'utf8');
  } catch {
    log(`não achei o config.json em ${pasta}`);
    return 1;
  }
  const { config, erro } = lerConfig(texto);
  if (erro) {
    log(erro);
    return 1;
  }

  const agente = criarAgente({
    config,
    pasta,
    api: criarApi(config),
    lerClientes: (hoje) => comBanco(config.banco, (db) => lerClientesDoBanco(db, hoje)),
    lerFotos: () => comBanco(config.banco, lerFotosDoBanco),
    log,
  });

  if (args.modo === 'simular') {
    console.log(JSON.stringify(agente.simular(), null, 2));
    return 0;
  }
  if (args.modo === 'reprocessar') {
    console.log(JSON.stringify(await agente.reprocessar(args.de, args.ate), null, 2));
    return 0;
  }

  log(`programa da catraca ${VERSAO} começou`);
  let parar = false;
  // O primeiro Ctrl+C termina o ciclo e sai; o segundo sai na hora.
  const sinal = () => {
    if (parar) process.exit(130);
    parar = true;
  };
  process.on('SIGINT', sinal);
  process.on('SIGTERM', sinal);
  while (!parar) {
    try {
      await agente.ciclo();
    } catch (e) {
      log(`ciclo falhou: ${e.code || e.message}`);
    }
    await dormir(CICLO_MS);
  }
  log('programa da catraca parou');
  return 0;
}

// Só roda quando é o programa (o .exe, ou o catraca.cjs pelo node), não quando
// o teste importa.
if (!process.env.VITEST) {
  executar(process.argv.slice(2)).then(
    (codigo) => { process.exitCode = codigo; },
    (e) => { console.error(e?.message || e); process.exitCode = 1; },
  );
}
