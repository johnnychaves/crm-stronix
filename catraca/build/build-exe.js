// Monta o stronilead-catraca.exe no Mac (ou no Linux), sem precisar de Windows:
// 1. o esbuild junta o programa num arquivo CommonJS (o SEA do Node 22 só aceita
//    CommonJS e um arquivo só);
// 2. o Node desta máquina gera o blob do SEA (o blob só roda no mesmo Node que o
//    gerou, por isso o node.exe baixado é desta mesma versão);
// 3. baixa o node.exe oficial de nodejs.org, confere o SHA-256 contra o
//    SHASUMS256.txt da mesma versão e guarda em .cache/;
// 4. o postject injeta o blob numa cópia do node.exe.
// A assinatura digital da Node.js Foundation deixa de valer no .exe montado, e o
// Windows pode avisar (SmartScreen). Quem libera é o Johnny, na máquina dele.
//
// Uso: npm --prefix catraca run build:exe   (ou build:spike, para a prova)
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(RAIZ, 'dist');
const CACHE = join(RAIZ, '.cache');
const VERSAO_NODE = process.version;
const SPIKE = process.argv.includes('--spike');
const FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

const [maior, menor] = process.versions.node.split('.').map(Number);
if (maior < 22 || (maior === 22 && menor < 13)) {
  throw new Error(`Monte o .exe com Node 22.13 ou mais novo (este é ${VERSAO_NODE}).`);
}

async function baixarNodeExe() {
  const destino = join(CACHE, `node-${VERSAO_NODE}-win-x64.exe`);
  if (existsSync(destino)) return destino;
  const base = `https://nodejs.org/dist/${VERSAO_NODE}`;
  const somas = await (await fetch(`${base}/SHASUMS256.txt`)).text();
  const esperado = somas.split('\n').find((l) => l.trim().endsWith(' win-x64/node.exe'))?.trim().split(/\s+/)[0];
  if (!esperado) throw new Error(`O SHASUMS256.txt de ${VERSAO_NODE} não tem o win-x64/node.exe.`);
  const resposta = await fetch(`${base}/win-x64/node.exe`);
  if (!resposta.ok) throw new Error(`Não deu para baixar o node.exe (${resposta.status}).`);
  const binario = Buffer.from(await resposta.arrayBuffer());
  const obtido = createHash('sha256').update(binario).digest('hex');
  if (obtido !== esperado) throw new Error('O node.exe baixado não confere com o SHA-256 oficial. Nada foi montado.');
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(destino, binario);
  return destino;
}

mkdirSync(DIST, { recursive: true });
const codigo = join(DIST, SPIKE ? 'spike.cjs' : 'catraca.cjs');
if (SPIKE) {
  copyFileSync(join(RAIZ, 'src', 'spike.cjs'), codigo);
} else {
  await build({
    entryPoints: [join(RAIZ, 'src', 'main.js')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    outfile: codigo,
    logLevel: 'warning',
  });
}

const configSea = join(DIST, 'sea-config.json');
const blob = join(DIST, 'sea-prep.blob');
// Cache de código e snapshot são da plataforma que monta, e aqui o Mac monta
// para o Windows.
writeFileSync(configSea, JSON.stringify({
  main: codigo, output: blob, disableExperimentalSEAWarning: true, useSnapshot: false, useCodeCache: false,
}));
execFileSync(process.execPath, ['--experimental-sea-config', configSea], { stdio: 'inherit' });

const exe = join(DIST, SPIKE ? 'stronilead-catraca-spike.exe' : 'stronilead-catraca.exe');
copyFileSync(await baixarNodeExe(), exe);
execFileSync(join(RAIZ, 'node_modules', '.bin', 'postject'), [exe, 'NODE_SEA_BLOB', blob, '--sentinel-fuse', FUSE], { stdio: 'inherit' });
console.log(`Pronto: ${exe}`);
