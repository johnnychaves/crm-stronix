# Presenças pela catraca, PR 2: o programa Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Um `stronilead-catraca.exe` que roda no computador da catraca, lê o log diário do Controle de acesso da Next Fit e o `banco.db3`, e manda ao Stronilead o vínculo dos clientes, as passagens e o sinal de vida, sem escrever nada na Next Fit.

**Architecture:** Pasta `catraca/` com `package.json` próprio, em ESM, só com módulos do Node (o `node:sqlite` lê o banco). Cada peça é um arquivo pequeno e testável: `parser.js` entende o texto do log, `leitor.js` lê o arquivo a partir da última posição, `banco.js` lê os clientes, `vinculo.js` embaralha o CPF e o nome, `api.js` fala com o `POST /api/zap`, `estado.js` e `fila.js` guardam o que foi lido e o que falta entregar, e `agente.js` junta tudo num ciclo. O `main.js` é a linha de comando. O `.exe` é um Node SEA montado no Mac sobre o `node.exe` oficial, com o código empacotado pelo esbuild.

**Tech Stack:** Node 22.13 ou mais novo (o `node:sqlite` sem flag), Vitest (os testes rodam no `npm test` da raiz), esbuild e postject (só no `build:exe`).

**Spec:** `docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md`. **Visão geral:** `2026-11-30-catraca-00-visao-geral.md`. **Servidor:** `2026-11-30-catraca-01-servidor.md` (precisa estar no ar antes de o programa rodar de verdade).

**Contrato com o servidor (do PR 1):** todo pedido é `POST <endereco>/api/zap` com o cabeçalho `x-catraca-key` e o corpo `{ action, tenant, ... }`.

| Ação | Corpo | Resposta 200 |
|---|---|---|
| `catraca-status` | `versao`, `ultimaPassagem` (ISO ou null), `naoEntendidas`, `formatoMudou` | `{ ok, usarFotoFacial }` |
| `catraca-vinculos` | `clientes`: até 5.000 `{ idCliente, cpf, nome, ativo }`, CPF e nome em HMAC | `{ ok, vinculados, semVinculo, conflitos, gravados }` |
| `catraca-rotulos` | `rotulos`: até 500 `{ idCliente, nome }` | `{ ok, guardados }` |
| `catraca-presencas` | `passagens`: até 500 `{ idCliente, dia, hora }` | `{ ok, gravadas, jaExistiam, voltaram, semVinculo }` |

Recusas: 400 com `error` e `field`, 401 `credencial_invalida`, 403 `academia_bloqueada` ou `modulo_desligado`, 429 `limite`.

---

## Tarefa 0: Branch e linha de base

- [ ] **Passo 1: Criar a branch a partir da main (com o PR 1 já mergeado)**

```bash
git fetch origin main
git switch -c claude/catraca-programa origin/main
npm ci
```

- [ ] **Passo 2: Confirmar a linha de base**

Run: `npx vitest run api/__tests__/catracaVinculo.test.js`
Expected: PASS. Se o arquivo não existir, o PR 1 ainda não entrou na `main`: pare e avise o Johnny.

- [ ] **Passo 3: Conferir o Node da máquina que vai montar o `.exe`**

Run: `node -p "process.versions.node"`
Expected: 22.13 ou mais novo. O `.exe` sai com exatamente esta versão do Node (o blob do SEA só roda no mesmo Node que o gerou).

---

## Tarefa 1: A pasta, o empacotamento e a prova no Windows

Esta tarefa vem primeiro de propósito. Se o `.exe` não abrir o banco ou não ler o log na máquina da catraca, o desenho muda: entra o plano B da spec, com o Node e o script numa pasta, rodando pela mesma tarefa agendada. Nada das tarefas seguintes avança sem o resultado do Passo 9.

**Files:**
- Create: `catraca/package.json`
- Create: `catraca/.gitignore`
- Create: `catraca/src/versao.js`
- Create: `catraca/src/spike.cjs`
- Create: `catraca/build/build-exe.js`
- Create: `catraca/test/versao.test.js`
- Modify: `eslint.config.js`

- [ ] **Passo 1: O `package.json`**

`catraca/package.json`:

```json
{
  "name": "stronilead-catraca",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "Lê as passagens da catraca da Next Fit e envia ao Stronilead.",
  "engines": { "node": ">=22.13" },
  "scripts": {
    "build:exe": "node build/build-exe.js",
    "build:spike": "node build/build-exe.js --spike"
  }
}
```

- [ ] **Passo 2: Instalar as duas ferramentas de montagem**

```bash
npm --prefix catraca install --save-dev esbuild postject
```

Expected: `catraca/package-lock.json` criado, `devDependencies` com `esbuild` e `postject`. Confira que o `package-lock.json` da raiz não mudou (`git status`).

- [ ] **Passo 3: O `.gitignore` da pasta**

`catraca/.gitignore`:

```
node_modules/
dist/
.cache/
config.json
estado.json
estado.json.*
fila.jsonl
fila.jsonl.*
catraca.log*
```

- [ ] **Passo 4: A versão, com o teste que a amarra ao `package.json`**

`catraca/src/versao.js`:

```js
// A versão que o programa manda no catraca-status e mostra no --versao. Mudou o
// package.json, muda aqui: o teste confere.
export const VERSAO = '0.1.0';
```

`catraca/test/versao.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { VERSAO } from '../src/versao.js';

describe('versão', () => {
  it('é a mesma do package.json', () => {
    const pacote = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(VERSAO).toBe(pacote.version);
  });
});
```

Run: `npx vitest run catraca`
Expected: PASS (1 teste). O `npm test` da raiz acha os testes de `catraca/` sozinho: não há `test.include` no `vite.config.js`, e `catraca/node_modules` e `catraca/dist` ficam de fora pelo padrão do Vitest. Por isso o CI não precisa de um passo novo.

- [ ] **Passo 5: O lint enxerga a pasta como Node**

Em `eslint.config.js`, troque `globalIgnores(['dist', 'docs']),` por:

```js
  globalIgnores(['dist', 'docs', 'catraca/dist', 'catraca/.cache']),
```

e, no bloco do Node, troque `files: ['api/**/*.js', 'scripts/**/*.js'],` por:

```js
    files: ['api/**/*.js', 'scripts/**/*.js', 'catraca/**/*.js'],
```

Run: `npm run lint`
Expected: sem erro.

- [ ] **Passo 6: A prova (`spike.cjs`)**

`catraca/src/spike.cjs` (CommonJS de propósito: vai direto para o SEA, que no Node 22 só aceita CommonJS, sem passar pelo esbuild):

```js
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
```

- [ ] **Passo 7: O montador do `.exe`**

`catraca/build/build-exe.js`:

```js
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
```

- [ ] **Passo 8: Montar a prova (pede o OK do Johnny para baixar o `node.exe`)**

Antes de rodar, diga ao Johnny: "vou baixar o node.exe oficial da versão X de nodejs.org (uns 80 MB), conferir o SHA-256 e montar o `stronilead-catraca-spike.exe`". Só siga com o OK dele.

Run: `npm --prefix catraca run build:spike`
Expected: `Pronto: .../catraca/dist/stronilead-catraca-spike.exe`.

- [ ] **Passo 9: Rodar a prova na máquina da catraca (com o Johnny)**

O Johnny copia o `stronilead-catraca-spike.exe` para a máquina da catraca (ou autoriza o acesso pelo AnyDesk), libera o arquivo no antivírus se for preciso e roda num Prompt de Comando, com a academia aberta e o Controle de acesso rodando:

```
stronilead-catraca-spike.exe "<caminho do banco.db3>"
```

Anote no PR a versão do Node, se a leitura direta funcionou ou só a cópia, quantos clientes, quantos logs e quantos blocos no último. Anote também o caminho do `banco.db3`, que a spec registra como não anotado em 30/11.

Expected: as quatro linhas com números. Se o `.exe` não abrir, se o `node:sqlite` falhar nas duas leituras ou se o log não abrir com o Controle de acesso escrevendo nele, pare e leve o erro ao Johnny com o plano B da spec.

- [ ] **Passo 10: Commit**

```bash
git add catraca/package.json catraca/package-lock.json catraca/.gitignore catraca/src/versao.js catraca/src/spike.cjs catraca/build/build-exe.js catraca/test/versao.test.js eslint.config.js
git commit -m "feat: pasta do programa da catraca e montagem do .exe"
```

---

## Tarefa 2: A hora de Brasília e o texto do log

**Files:**
- Create: `catraca/src/brasilia.js`
- Create: `catraca/src/parser.js`
- Create: `catraca/test/ajudantes.js`
- Create: `catraca/test/parser.test.js`

O log tem uma linha datada por mensagem (`30/11/2026 05:58:26.981 Loop: ESTADO_POLLING`). A notificação do leitor facial ocupa várias linhas: a linha datada termina em `Intelbras.Notification = {`, e o resto é um objeto no estilo do jsoncpp (`"Chave" : valor`, três espaços de recuo) até a próxima linha datada. Os testes usam um log montado pelo `ajudantes.js`, no mesmo desenho do log real de 30/11/2026, com nomes e caminhos falsos. O log real só passa pelo programa no `--simular` da máquina da catraca (tarefa 11), sem sair de lá.

- [ ] **Passo 1: Os ajudantes de teste**

`catraca/test/ajudantes.js`:

```js
// Monta trechos de log no desenho do Controle de acesso da Next Fit, com
// CRLF, como no Windows. Nenhum dado é real.
export const userIdDe = (idCliente) => (10n ** 29n + BigInt(idCliente)).toString();

// userId: undefined = o do idCliente; null = sem UserID (como o ErrorCode 16);
// texto = esse texto como UserID.
export function bloco({ quando, idCliente = 18726562, utc = 1796029106, errorCode = 0, status = 1, userId } = {}) {
  const uid = userId === undefined ? userIdDe(idCliente) : userId;
  const linhas = [
    `${quando} Intelbras.Notification = {`,
    '   "Channel" : 0,',
    '   "Events" : [',
    '      {',
    '         "Action" : "Pulse",',
    '         "Code" : "AccessControl",',
    '         "Data" : {',
    '            "CardName" : "PESSOA TESTE",',
    '            "CardNo" : "00000000",',
    '            "CardStatus" : 0,',
    '            "DoorAction" : true,',
    `            "ErrorCode" : ${errorCode},`,
    '            "ImageInfo" : [',
    '               {',
    '                  "Height" : 480,',
    '                  "Length" : 1024,',
    '                  "Offset" : 0,',
    '                  "Type" : 0,',
    '                  "Width" : 640',
    '               }',
    '            ],',
    '            "Method" : 15,',
    '            "OpenDoorType" : "Face",',
    '            "ReaderID" : "1",',
    `            "RealUTC" : ${utc},`,
    '            "Similarity" : 99,',
    '            "SnapPath" : "/mnt/teste.jpg",',
    `            "Status" : ${status},`,
    ...(uid === null
      ? [`            "UTC" : ${utc}`]
      : [`            "UTC" : ${utc},`, `            "UserID" : "${uid}",`, '            "UserType" : 0']),
    '         },',
    '         "Index" : 0',
    '      }',
    '   ],',
    '   "Time" : "30-11-2026 05:58:26"',
    '}',
    '',
  ];
  return `${linhas.join('\r\n')}\r\n`;
}

export const loop = (quando) => `${quando} Loop: ESTADO_POLLING\r\n`;
export const linhaUserId = (quando, idCliente) => `${quando} Intelbras.Notification.AccessControl.UserID=${userIdDe(idCliente)}\r\n`;
```

- [ ] **Passo 2: Escrever o teste que falha**

`catraca/test/parser.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { diaEHora, hojeEmBrasilia, somarDias } from '../src/brasilia.js';
import { idDoCliente, lerBloco, lerTexto } from '../src/parser.js';
import { bloco, loop, linhaUserId } from './ajudantes.js';

// 1796029106 = 30/11/2026 08:58:26 UTC = 05:58:26 em Brasília.
const UTC_0558 = 1796029106;

describe('brasilia', () => {
  it('converte segundos UTC para o dia e a hora de Brasília', () => {
    expect(diaEHora(UTC_0558)).toEqual({ dia: '2026-11-30', hora: '05:58' });
    // 02:30 UTC do dia 1º ainda é dia 30 em Brasília.
    expect(diaEHora(Date.UTC(2026, 11, 1, 2, 30) / 1000)).toEqual({ dia: '2026-11-30', hora: '23:30' });
  });

  it('hoje e a conta de dias', () => {
    expect(hojeEmBrasilia(new Date('2026-12-01T02:00:00Z'))).toBe('2026-11-30');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('idDoCliente', () => {
  it('tira 10^29 do UserID, com BigInt', () => {
    expect(idDoCliente('100000000000000000000018726562')).toBe(18726562);
    expect(idDoCliente(' 100000000000000000000000000001 ')).toBe(1);
  });

  it('fora da faixa ou do formato é null', () => {
    expect(idDoCliente('100000000000000000000000000000')).toBeNull();
    expect(idDoCliente((10n ** 29n + 2147483648n).toString())).toBeNull();
    expect(idDoCliente('18726562')).toBeNull();
    expect(idDoCliente('abc')).toBeNull();
    expect(idDoCliente(undefined)).toBeNull();
  });
});

describe('lerBloco', () => {
  it('passagem: ErrorCode 0 e Status 1', () => {
    expect(lerBloco(bloco({ quando: '30/11/2026 05:58:26.975', idCliente: 42 }))).toEqual([
      { entendido: true, passagem: { idCliente: 42, utc: UTC_0558 } },
    ]);
  });

  it('rosto reconhecido sem abrir (ErrorCode 96) é entendido e não é passagem', () => {
    expect(lerBloco(bloco({ quando: 'x', errorCode: 96, status: 0 }))).toEqual([{ entendido: true, passagem: null }]);
  });

  it('evento sem UserID (ErrorCode 16) é entendido e não é passagem', () => {
    expect(lerBloco(bloco({ quando: 'x', errorCode: 16, status: 0, userId: null }))).toEqual([{ entendido: true, passagem: null }]);
  });

  it('passagem com UserID fora do formato não é entendida', () => {
    expect(lerBloco(bloco({ quando: 'x', userId: 'abc' }))).toEqual([{ entendido: false }]);
  });

  it('um Status de dentro do ImageInfo não confunde: o JSON é lido pelo caminho Events[].Data', () => {
    const texto = bloco({ quando: 'x', status: 1 }).replace('"Type" : 0,', '"Status" : 0,\r\n                  "Type" : 0,');
    expect(lerBloco(texto)[0].passagem).not.toBeNull();
  });

  it('bloco cortado (JSON inválido) cai na leitura por expressão regular', () => {
    const cortado = bloco({ quando: 'x', idCliente: 7 }).split('"Index"')[0];
    expect(lerBloco(cortado)).toEqual([{ entendido: true, passagem: { idCliente: 7, utc: UTC_0558 } }]);
  });

  it('sem ErrorCode ou sem UTC não é entendido', () => {
    expect(lerBloco('{ "Events" : "mudou" }')).toEqual([{ entendido: false }]);
  });
});

describe('lerTexto', () => {
  const LOG = [
    loop('30/11/2026 05:58:22.001'),
    bloco({ quando: '30/11/2026 05:58:26.975', idCliente: 42 }),
    linhaUserId('30/11/2026 05:58:26.981', 42),
    loop('30/11/2026 05:58:27.876'),
    bloco({ quando: '30/11/2026 05:59:10.100', errorCode: 96, status: 0 }),
    loop('30/11/2026 05:59:12.000'),
  ].join('');

  it('acha as passagens e conta blocos e entendidos', () => {
    const r = lerTexto(LOG, { completo: true });
    expect(r.passagens).toEqual([{ idCliente: 42, utc: UTC_0558 }]);
    expect(r).toMatchObject({ blocos: 2, entendidos: 2, naoEntendidas: 0, consumido: LOG.length });
  });

  it('com o arquivo ainda sendo escrito, o último registro espera', () => {
    expect(lerTexto(LOG, { completo: false }).consumido).toBe(LOG.lastIndexOf('30/11/2026 05:59:12.000'));
  });

  it('o bloco que está no fim e ainda não terminou não é lido', () => {
    const aberto = LOG + bloco({ quando: '30/11/2026 06:00:00.000', idCliente: 43 }).slice(0, 300);
    const r = lerTexto(aberto, { completo: false });
    expect(r.passagens.map((p) => p.idCliente)).toEqual([42]);
    expect(r.consumido).toBe(aberto.lastIndexOf('30/11/2026 06:00:00.000'));
  });

  it('texto sem nenhuma linha datada só anda quando o arquivo terminou', () => {
    expect(lerTexto('lixo sem data', { completo: false }).consumido).toBe(0);
    expect(lerTexto('lixo sem data', { completo: true }).consumido).toBe(13);
  });
});
```

- [ ] **Passo 3: Rodar e ver falhar**

Run: `npx vitest run catraca/test/parser.test.js`
Expected: FAIL, módulos `../src/brasilia.js` e `../src/parser.js` não encontrados.

- [ ] **Passo 4: Implementar a hora de Brasília**

`catraca/src/brasilia.js`:

```js
// Dia e hora no calendário de Brasília, seja qual for o fuso do Windows da
// recepção. O node.exe oficial vem com o ICU completo, então o Intl conhece
// America/Sao_Paulo.
const FORMATO = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

// segundos desde 1970 (o campo UTC do leitor) -> { dia: 'AAAA-MM-DD', hora: 'HH:MM' }
export function diaEHora(segundos) {
  const p = Object.fromEntries(FORMATO.formatToParts(new Date(segundos * 1000)).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

export const hojeEmBrasilia = (agora = new Date()) => diaEHora(Math.floor(agora.getTime() / 1000)).dia;

// O dia `n` dias depois (ou antes) de 'AAAA-MM-DD', contado sobre o texto.
export function somarDias(dia, n) {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}
```

- [ ] **Passo 5: Implementar o parser**

`catraca/src/parser.js`:

```js
// O texto do log do Controle de acesso da Next Fit. Cada mensagem começa numa
// linha datada ("30/11/2026 05:58:26.981 ..."). A notificação do leitor facial
// começa com "Intelbras.Notification = {", e o resto é um objeto no estilo do
// jsoncpp até a próxima linha datada. O programa tenta ler o objeto como JSON,
// pelo caminho Events[].Data, o que evita pegar um "Status" de dentro do
// ImageInfo. Se não der, cai em expressões regulares.
//
// Passagem = ErrorCode 0 e Status 1. O código do cliente na Next Fit é o
// UserID menos 10^29, e só vale entre 1 e 2^31 - 1.
export const BASE_USERID = 10n ** 29n;
const MAIOR_ID = 2147483647n;
const INICIO_BLOCO = 'Intelbras.Notification = {';
const LINHA_DATADA = /^\d\d\/\d\d\/\d{4} \d\d:\d\d:\d\d\.\d+ /gm;
const CAMPOS = ['ErrorCode', 'Status', 'UTC', 'UserID'];
const REGEX = Object.fromEntries(CAMPOS.map((c) => [c, new RegExp(`"${c}"\\s*:\\s*"?([^",\\r\\n}]*)`)]));

export function idDoCliente(userId) {
  const texto = String(userId ?? '').trim();
  if (!/^\d{1,40}$/.test(texto)) return null;
  const n = BigInt(texto) - BASE_USERID;
  return n >= 1n && n <= MAIOR_ID ? Number(n) : null;
}

const inteiro = (v) => {
  if (typeof v === 'number') return Number.isInteger(v) ? v : null;
  const t = typeof v === 'string' ? v.trim() : '';
  return /^-?\d+$/.test(t) ? Number(t) : null;
};

function evento(dados) {
  const errorCode = inteiro(dados.ErrorCode);
  const utc = inteiro(dados.UTC);
  if (errorCode === null || utc === null) return { entendido: false };
  if (errorCode !== 0 || inteiro(dados.Status) !== 1) return { entendido: true, passagem: null };
  const idCliente = idDoCliente(dados.UserID);
  return idCliente ? { entendido: true, passagem: { idCliente, utc } } : { entendido: false };
}

// Os eventos de um bloco de notificação (o texto do registro inteiro).
export function lerBloco(texto) {
  const a = texto.indexOf('{');
  const b = texto.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try {
      const objeto = JSON.parse(texto.slice(a, b + 1));
      const lista = Array.isArray(objeto?.Events) ? objeto.Events.filter((e) => e?.Data && typeof e.Data === 'object') : [];
      if (lista.length) return lista.map((e) => evento(e.Data));
    } catch {
      // o bloco não é JSON válido: segue pela expressão regular
    }
  }
  return [evento(Object.fromEntries(CAMPOS.map((c) => [c, REGEX[c].exec(texto)?.[1]])))];
}

// Lê os registros do texto. Com `completo` falso (o log de hoje, ainda sendo
// escrito), o último registro fica para a próxima leitura e `consumido` para no
// começo dele. Texto sem nenhuma linha datada só anda quando o arquivo terminou.
export function lerTexto(texto, { completo }) {
  const inicios = [];
  LINHA_DATADA.lastIndex = 0;
  for (let m = LINHA_DATADA.exec(texto); m; m = LINHA_DATADA.exec(texto)) inicios.push(m.index);
  const ate = completo ? inicios.length : Math.max(0, inicios.length - 1);
  const r = { passagens: [], blocos: 0, entendidos: 0, naoEntendidas: 0, consumido: 0 };
  for (let i = 0; i < ate; i += 1) {
    const registro = texto.slice(inicios[i], i + 1 < inicios.length ? inicios[i + 1] : texto.length);
    const quebra = registro.indexOf('\n');
    const cabecalho = quebra < 0 ? registro : registro.slice(0, quebra);
    if (!cabecalho.includes(INICIO_BLOCO)) continue;
    r.blocos += 1;
    for (const ev of lerBloco(registro)) {
      if (ev.entendido) r.entendidos += 1;
      else r.naoEntendidas += 1;
      if (ev.passagem) r.passagens.push(ev.passagem);
    }
  }
  if (completo) r.consumido = texto.length;
  else r.consumido = inicios.length ? inicios[inicios.length - 1] : 0;
  return r;
}
```

- [ ] **Passo 6: Rodar e ver passar**

Run: `npx vitest run catraca/test/parser.test.js`
Expected: PASS em todos.

- [ ] **Passo 7: Commit**

```bash
git add catraca/src/brasilia.js catraca/src/parser.js catraca/test/ajudantes.js catraca/test/parser.test.js
git commit -m "feat: leitura do log da catraca"
```

---

## Tarefa 3: O leitor de arquivo

**Files:**
- Create: `catraca/src/leitor.js`
- Create: `catraca/test/leitor.test.js`

O leitor decodifica os bytes como `latin1`. Assim um caractere é um byte, a posição no texto é a posição no arquivo, e acento em UTF-8 ou em Windows-1252 não quebra nada: os campos que importam são números.

- [ ] **Passo 1: Escrever o teste que falha**

`catraca/test/leitor.test.js`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { diaDoLog, lerNovidades, listarLogs } from '../src/leitor.js';
import { bloco, loop } from './ajudantes.js';

let pasta;
beforeEach(() => { pasta = mkdtempSync(join(tmpdir(), 'leitor-')); });
afterEach(() => { rmSync(pasta, { recursive: true, force: true }); });

describe('listarLogs', () => {
  it('acha os Log_ddMMaaaa.txt em ordem de dia e ignora o resto', () => {
    for (const n of ['Log_01122026.txt', 'Log_30112026.txt', 'outro.txt', 'Log_3011.txt']) writeFileSync(join(pasta, n), '');
    expect(listarLogs(pasta).map((l) => [l.nome, l.dia])).toEqual([
      ['Log_30112026.txt', '2026-11-30'],
      ['Log_01122026.txt', '2026-12-01'],
    ]);
    expect(diaDoLog('LOG_30112026.TXT')).toBe('2026-11-30');
  });
});

describe('lerNovidades', () => {
  const caminho = () => join(pasta, 'Log_30112026.txt');

  it('lê do começo, guarda a posição e na volta só lê o que é novo', () => {
    writeFileSync(caminho(), loop('30/11/2026 05:58:00.000') + bloco({ quando: '30/11/2026 05:58:26.975', idCliente: 1 }) + loop('30/11/2026 05:58:27.000'));
    const a = lerNovidades(caminho(), 0, { completo: false });
    expect(a.passagens.map((p) => p.idCliente)).toEqual([1]);

    appendFileSync(caminho(), bloco({ quando: '30/11/2026 06:10:00.000', idCliente: 2 }) + loop('30/11/2026 06:10:01.000'));
    const b = lerNovidades(caminho(), a.novaPosicao, { completo: false });
    expect(b.passagens.map((p) => p.idCliente)).toEqual([2]);

    const c = lerNovidades(caminho(), b.novaPosicao, { completo: false });
    expect(c.passagens).toEqual([]);
    expect(c.novaPosicao).toBe(b.novaPosicao);
  });

  it('pula o BOM do começo, e o primeiro registro não se perde', () => {
    writeFileSync(caminho(), Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from(bloco({ quando: '30/11/2026 05:58:26.975', idCliente: 5 }) + loop('30/11/2026 05:58:27.000')),
    ]));
    expect(lerNovidades(caminho(), 0, { completo: true }).passagens.map((p) => p.idCliente)).toEqual([5]);
  });

  it('bytes fora de UTF-8 não atrapalham, e a posição é em bytes', () => {
    const texto = Buffer.concat([
      Buffer.from('30/11/2026 05:00:00.000 Mensagem com acento '), Buffer.from([0xe3, 0xc7, 0xff]), Buffer.from('\r\n'),
      Buffer.from(bloco({ quando: '30/11/2026 05:58:26.975', idCliente: 6 }) + loop('30/11/2026 05:58:27.000')),
    ]);
    writeFileSync(caminho(), texto);
    const r = lerNovidades(caminho(), 0, { completo: true });
    expect(r.passagens.map((p) => p.idCliente)).toEqual([6]);
    expect(r.novaPosicao).toBe(texto.length);
  });

  it('arquivo recriado menor do que a posição guardada é lido de novo do começo', () => {
    writeFileSync(caminho(), bloco({ quando: '30/11/2026 05:58:26.975', idCliente: 9 }) + loop('30/11/2026 05:58:27.000'));
    expect(lerNovidades(caminho(), 999999, { completo: true }).passagens.map((p) => p.idCliente)).toEqual([9]);
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run catraca/test/leitor.test.js`
Expected: FAIL, módulo `../src/leitor.js` não encontrado.

- [ ] **Passo 3: Implementar**

`catraca/src/leitor.js`:

```js
// Lê o log a partir da posição guardada. Os bytes viram texto em latin1 (um
// caractere por byte), então a posição no texto é a posição no arquivo. O
// arquivo é aberto só para leitura enquanto o Controle de acesso escreve nele.
import { closeSync, fstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { lerTexto } from './parser.js';

const NOME_LOG = /^Log_(\d\d)(\d\d)(\d{4})\.txt$/i;
const BOM = '\xef\xbb\xbf';

export function diaDoLog(nome) {
  const m = NOME_LOG.exec(nome);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export function listarLogs(pasta) {
  return readdirSync(pasta)
    .map((nome) => ({ nome, dia: diaDoLog(nome), caminho: join(pasta, nome) }))
    .filter((a) => a.dia)
    .sort((a, b) => a.dia.localeCompare(b.dia));
}

// shortcut: lê do ponto guardado até o fim de uma vez (um dia de log tem uns
// 2 MB); se um dia passar de dezenas de MB, ler em pedaços.
export function lerNovidades(caminho, posicao, { completo }) {
  const fd = openSync(caminho, 'r');
  try {
    const tamanho = fstatSync(fd).size;
    const inicio = posicao > tamanho ? 0 : posicao;
    const buf = Buffer.alloc(tamanho - inicio);
    let lidos = 0;
    while (lidos < buf.length) {
      const n = readSync(fd, buf, lidos, buf.length - lidos, inicio + lidos);
      if (n === 0) break;
      lidos += n;
    }
    let texto = buf.subarray(0, lidos).toString('latin1');
    let pulo = 0;
    if (inicio === 0 && texto.startsWith(BOM)) {
      texto = texto.slice(BOM.length);
      pulo = BOM.length;
    }
    const r = lerTexto(texto, { completo });
    return { ...r, novaPosicao: inicio + pulo + r.consumido };
  } finally {
    closeSync(fd);
  }
}
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run catraca/test/leitor.test.js`
Expected: PASS em todos.

- [ ] **Passo 5: Commit**

```bash
git add catraca/src/leitor.js catraca/test/leitor.test.js
git commit -m "feat: leitura do log a partir da última posição"
```

---

## Tarefa 4: Configuração, estado e fila

**Files:**
- Create: `catraca/src/config.js`
- Create: `catraca/src/estado.js`
- Create: `catraca/src/fila.js`
- Create: `catraca/test/estado.test.js`

- [ ] **Passo 1: Escrever o teste que falha**

`catraca/test/estado.test.js`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { lerConfig, PASTA_LOG_PADRAO } from '../src/config.js';
import { carregarEstado, salvarEstado, ESTADO_INICIAL } from '../src/estado.js';
import { juntarPassagens, lerFila, gravarFila } from '../src/fila.js';

let pasta;
beforeEach(() => { pasta = mkdtempSync(join(tmpdir(), 'estado-')); });
afterEach(() => { rmSync(pasta, { recursive: true, force: true }); });

const CHAVE = `ctk_${'ab'.repeat(24)}`;
const base = { endereco: 'https://stronilead.com.br', tenant: 'stronix-crm-app', chave: CHAVE, banco: 'C:\\Next\\banco.db3' };

describe('lerConfig', () => {
  it('aceita a configuração certa e põe a pasta do log padrão', () => {
    expect(lerConfig(JSON.stringify(base))).toEqual({ config: { ...base, pastaLog: PASTA_LOG_PADRAO } });
  });

  it('recusa cada campo errado com um texto que diz qual', () => {
    const erro = (extra) => lerConfig(JSON.stringify({ ...base, ...extra })).erro;
    expect(lerConfig('{').erro).toMatch(/config\.json/);
    expect(erro({ endereco: 'http://stronilead.com.br' })).toMatch(/endereco/);
    expect(erro({ tenant: 'A/B' })).toMatch(/tenant/);
    expect(erro({ chave: 'szk_123' })).toMatch(/chave/);
    expect(erro({ banco: '' })).toMatch(/banco/);
  });

  it('http só vale para o computador local, nos testes', () => {
    expect(lerConfig(JSON.stringify({ ...base, endereco: 'http://localhost:3000' })).config).toBeTruthy();
  });
});

describe('estado', () => {
  it('sem arquivo, começa do zero', () => {
    expect(carregarEstado(join(pasta, 'estado.json'))).toEqual(ESTADO_INICIAL);
  });

  it('grava sem deixar arquivo temporário e lê de volta', () => {
    const caminho = join(pasta, 'estado.json');
    salvarEstado(caminho, { ...ESTADO_INICIAL, posicoes: { 'Log_30112026.txt': 10 } });
    expect(carregarEstado(caminho).posicoes).toEqual({ 'Log_30112026.txt': 10 });
    expect(readdirSync(pasta)).toEqual(['estado.json']);
  });

  it('arquivo corrompido é guardado ao lado e o estado recomeça', () => {
    const caminho = join(pasta, 'estado.json');
    writeFileSync(caminho, '{ quebrado');
    expect(carregarEstado(caminho)).toEqual(ESTADO_INICIAL);
    expect(readdirSync(pasta).some((n) => n.startsWith('estado.json.corrompido-'))).toBe(true);
    expect(existsSync(caminho)).toBe(false);
  });
});

describe('fila', () => {
  it('junta pelo par cliente e dia, com a hora menor', () => {
    const fila = juntarPassagens(
      [{ idCliente: 1, dia: '2026-11-30', hora: '07:00' }],
      [{ idCliente: 1, dia: '2026-11-30', hora: '06:10' }, { idCliente: 1, dia: '2026-11-29', hora: '18:00' }, { idCliente: 2, dia: '2026-11-30', hora: '09:00' }],
    );
    expect(fila).toEqual([
      { idCliente: 1, dia: '2026-11-29', hora: '18:00' },
      { idCliente: 1, dia: '2026-11-30', hora: '06:10' },
      { idCliente: 2, dia: '2026-11-30', hora: '09:00' },
    ]);
  });

  it('grava uma linha por passagem e pula linha quebrada na leitura', () => {
    const caminho = join(pasta, 'fila.jsonl');
    gravarFila(caminho, [{ idCliente: 1, dia: '2026-11-30', hora: '07:00' }]);
    writeFileSync(caminho, '{ quebrada\n{"idCliente":2,"dia":"2026-11-30","hora":"08:00"}\n', { flag: 'a' });
    expect(lerFila(caminho)).toEqual([
      { idCliente: 1, dia: '2026-11-30', hora: '07:00' },
      { idCliente: 2, dia: '2026-11-30', hora: '08:00' },
    ]);
    expect(lerFila(join(pasta, 'nao-existe.jsonl'))).toEqual([]);
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run catraca/test/estado.test.js`
Expected: FAIL, módulos não encontrados.

- [ ] **Passo 3: Implementar a configuração**

`catraca/src/config.js`:

```js
// O config.json que fica ao lado do .exe. A chave é a mesma da tela
// Configurações → Conexões → Catraca, e o arquivo só pode ser lido pelo usuário
// do Windows que roda a tarefa (ver INSTALAR.md).
export const PASTA_LOG_PADRAO = 'C:\\Program Files (x86)\\Next Fit\\Controle de acesso\\Logs';
const TENANT_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const CHAVE_RE = /^ctk_[0-9a-f]{48}$/;
const LOCAL = new Set(['localhost', '127.0.0.1']);

function enderecoValido(texto) {
  try {
    const url = new URL(texto);
    return url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL.has(url.hostname));
  } catch {
    return false;
  }
}

// Devolve { config } ou { erro } com o texto para o catraca.log.
export function lerConfig(texto) {
  let c;
  try {
    c = JSON.parse(texto);
  } catch {
    return { erro: 'O config.json não é um JSON válido.' };
  }
  if (!c || typeof c !== 'object') return { erro: 'O config.json precisa ser um objeto.' };
  if (!enderecoValido(c.endereco)) return { erro: 'config.json: endereco precisa ser https (por exemplo https://stronilead.com.br).' };
  if (typeof c.tenant !== 'string' || !TENANT_RE.test(c.tenant)) return { erro: 'config.json: tenant é o identificador da academia, como aparece na tela da catraca.' };
  if (typeof c.chave !== 'string' || !CHAVE_RE.test(c.chave)) return { erro: 'config.json: chave precisa ser a chave ctk_ gerada na tela da catraca.' };
  if (typeof c.banco !== 'string' || !c.banco.trim()) return { erro: 'config.json: banco é o caminho do banco.db3 do Controle de acesso.' };
  const pastaLog = typeof c.pastaLog === 'string' && c.pastaLog.trim() ? c.pastaLog : PASTA_LOG_PADRAO;
  return { config: { endereco: c.endereco, tenant: c.tenant, chave: c.chave, banco: c.banco, pastaLog } };
}
```

- [ ] **Passo 4: Implementar o estado**

`catraca/src/estado.js`:

```js
// O estado.json: o que já foi lido de cada log, quem já foi enviado em cada dia
// e quando foi o último envio de vínculos. É gravado inteiro num arquivo
// temporário e trocado de nome, para uma queda de energia nunca deixar o arquivo
// pela metade. O arquivo corrompido é guardado ao lado e o programa recomeça:
// relê os logs e reenvia, e o servidor ignora o que já tem.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

export const ESTADO_INICIAL = Object.freeze({
  versao: 1,
  primeiraLeitura: true,
  posicoes: {},
  vistos: {},
  ultimaPassagem: null,
  naoEntendidas: { dia: null, n: 0 },
  formatoMudou: false,
  vinculosEm: null,
  chaveMarca: null,
  vinculados: [],
  usarFotoFacial: true,
  fotos: {},
});

export function lerJson(caminho, padrao) {
  try {
    return JSON.parse(readFileSync(caminho, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return padrao;
    if (e instanceof SyntaxError) {
      renameSync(caminho, `${caminho}.corrompido-${Date.now()}`);
      return padrao;
    }
    throw e;
  }
}

export function gravarJson(caminho, valor) {
  const tmp = `${caminho}.tmp`;
  writeFileSync(tmp, JSON.stringify(valor));
  renameSync(tmp, caminho);
}

export const carregarEstado = (caminho) => ({ ...structuredClone(ESTADO_INICIAL), ...lerJson(caminho, {}) });
export const salvarEstado = (caminho, estado) => gravarJson(caminho, estado);
```

`vinculados`, `usarFotoFacial` e `fotos` só passam a ser usados no PR 3. Eles nascem aqui para o formato do arquivo não mudar entre os dois PRs.

- [ ] **Passo 5: Implementar a fila**

`catraca/src/fila.js`:

```js
// O fila.jsonl: as passagens lidas que ainda não foram entregues, uma por linha.
// Sem internet a fila cresce, e esvazia quando o servidor volta a responder.
// O arquivo é regravado inteiro a cada mudança (é pequeno: uma passagem por
// aluno por dia), pelo mesmo caminho seguro do estado.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

export function lerFila(caminho) {
  let texto;
  try {
    texto = readFileSync(caminho, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  const itens = [];
  for (const linha of texto.split('\n')) {
    if (!linha.trim()) continue;
    try {
      const p = JSON.parse(linha);
      if (Number.isInteger(p?.idCliente) && typeof p.dia === 'string' && typeof p.hora === 'string') itens.push(p);
    } catch {
      // linha quebrada por uma queda no meio da gravação: fica de fora
    }
  }
  return itens;
}

export function gravarFila(caminho, itens) {
  const tmp = `${caminho}.tmp`;
  writeFileSync(tmp, itens.map((p) => JSON.stringify(p)).join('\n') + (itens.length ? '\n' : ''));
  renameSync(tmp, caminho);
}

// Junta as passagens novas às da fila, uma por cliente e dia, com a hora menor,
// em ordem de dia e de cliente.
export function juntarPassagens(fila, novas) {
  const mapa = new Map();
  for (const p of [...fila, ...novas]) {
    const k = `${p.idCliente}|${p.dia}`;
    const atual = mapa.get(k);
    if (!atual || p.hora < atual.hora) mapa.set(k, { idCliente: p.idCliente, dia: p.dia, hora: p.hora });
  }
  return [...mapa.values()].sort((a, b) => a.dia.localeCompare(b.dia) || a.idCliente - b.idCliente);
}
```

- [ ] **Passo 6: Rodar e ver passar**

Run: `npx vitest run catraca/test/estado.test.js`
Expected: PASS em todos.

- [ ] **Passo 7: Commit**

```bash
git add catraca/src/config.js catraca/src/estado.js catraca/src/fila.js catraca/test/estado.test.js
git commit -m "feat: configuração, estado e fila do programa da catraca"
```

---

## Tarefa 5: O embaralhamento e o teste de espelho

**Files:**
- Create: `catraca/src/vinculo.js`
- Create: `src/lib/__tests__/catracaEspelho.test.js`

O programa não pode importar de `api/` nem de `src/`, porque o `.exe` leva só a pasta `catraca/`. Por isso ele tem uma cópia de `cpfDigitos`, `nomeChave` e `embaralhar`, e um teste confere que as duas dão o mesmo resultado.

- [ ] **Passo 1: Escrever o teste que falha**

`src/lib/__tests__/catracaEspelho.test.js`:

```js
import { describe, it, expect } from 'vitest';
import * as programa from '../../../catraca/src/vinculo.js';
import * as servidor from '../../../api/_catracaVinculo.js';
import { nomeChave } from '../faltosos/nextfitArquivos.js';

// O programa da catraca embaralha o CPF e o nome do cliente com a chave, e o
// servidor embaralha os dos alunos do mesmo jeito para comparar. Se as duas
// cópias divergirem, nenhum cliente casa. Mudou um lado, mude o outro.
const CHAVES = [`ctk_${'ab'.repeat(24)}`, `ctk_${'0'.repeat(48)}`];
const CPFS = ['529.982.247-25', '52998224725', '1234567890', '', null, undefined, ' 111.444.777-35 '];
const NOMES = ['  JOÃO  da Silva ', 'Ana-Souza', 'Çécília Ñúñez', "D'Ávila", 'ana souza', '', null, '0', 'Zoë  O’Brien'];

describe('espelho do embaralhamento', () => {
  it('nomeChave é a mesma da importação da Next Fit', () => {
    for (const n of NOMES) expect(programa.nomeChave(n)).toBe(nomeChave(n));
  });

  it('cpfDigitos é o mesmo', () => {
    for (const c of CPFS) expect(programa.cpfDigitos(c)).toBe(servidor.cpfDigitos(c));
  });

  it('hashDoCpf e hashDoNome dão o mesmo resultado nos dois lados', () => {
    for (const chave of CHAVES) {
      for (const c of CPFS) expect(programa.hashDoCpf(chave, c)).toBe(servidor.hashDoCpf(chave, c));
      for (const n of NOMES) expect(programa.hashDoNome(chave, n)).toBe(servidor.hashDoNome(chave, n));
    }
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/catracaEspelho.test.js`
Expected: FAIL, módulo `catraca/src/vinculo.js` não encontrado.

- [ ] **Passo 3: Implementar**

`catraca/src/vinculo.js`:

```js
// Cópia do embaralhamento de api/_catracaVinculo.js (e da nomeChave de
// src/lib/faltosos/nextfitArquivos.js). O CPF e o nome saem do computador da
// recepção só embaralhados com a chave da integração. O
// src/lib/__tests__/catracaEspelho.test.js compara as duas cópias.
import { createHmac } from 'node:crypto';

export const nomeChave = (texto) => String(texto ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

export const cpfDigitos = (valor) => {
  const digitos = String(valor ?? '').replace(/\D/g, '');
  return digitos.length === 11 ? digitos : null;
};

export const embaralhar = (chave, tipo, valor) => createHmac('sha256', String(chave)).update(`${tipo}:${valor}`, 'utf8').digest('hex');

export const hashDoCpf = (chave, cpf) => {
  const digitos = cpfDigitos(cpf);
  return digitos ? embaralhar(chave, 'cpf', digitos) : null;
};

export const hashDoNome = (chave, nome) => {
  const k = nomeChave(nome);
  return k ? embaralhar(chave, 'nome', k) : null;
};
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/catracaEspelho.test.js`
Expected: PASS. Se a `nomeChave` divergir num caso, corrija só a cópia do programa até bater com a de `nextfitArquivos.js`.

- [ ] **Passo 5: Commit**

```bash
git add catraca/src/vinculo.js src/lib/__tests__/catracaEspelho.test.js
git commit -m "feat: embaralhamento do CPF e do nome no programa da catraca"
```

---

## Tarefa 6: O banco da Next Fit

**Files:**
- Create: `catraca/src/banco.js`
- Create: `catraca/test/banco.test.js`

As colunas usadas foram conferidas no `banco.db3` de 30/11/2026: `CLIENTES` (`IDCLIENTE`, `NOME`, `CPF`, `INATIVO`, `URLIMAGEM`) e `CONTRATOCLIENTE` (`IDCLIENTE`, `DATAVALIDADE`, texto que começa em `AAAA-MM-DD`). As fotos (`URLIMAGEM` e `CLIENTEFACIAL`) entram no PR 3.

- [ ] **Passo 1: Escrever o teste que falha**

`catraca/test/banco.test.js`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { comBanco, lerClientesDoBanco } from '../src/banco.js';

let pasta;
let caminho;
beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'banco-'));
  caminho = join(pasta, 'banco.db3');
  const db = new DatabaseSync(caminho);
  db.exec(`
    create table CLIENTES (IDCLIENTE integer primary key, NOME text, CPF text, INATIVO integer, URLIMAGEM text);
    create table CONTRATOCLIENTE (IDCONTRATO integer primary key, IDCLIENTE integer, STATUS integer, DATAVALIDADE text);
    insert into CLIENTES values (10, 'Ana Teste', '529.982.247-25', 0, null), (11, 'Bia Teste', null, 1, null), (12, null, '', 0, null);
    insert into CONTRATOCLIENTE values (1, 10, 1, '2026-12-31 00:00:00'), (2, 11, 1, '2026-11-29 00:00:00'), (3, 10, 1, '2025-01-01 00:00:00');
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
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run catraca/test/banco.test.js`
Expected: FAIL, módulo `../src/banco.js` não encontrado.

- [ ] **Passo 3: Implementar**

`catraca/src/banco.js`:

```js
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
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run catraca/test/banco.test.js`
Expected: PASS em todos. O Node pode avisar que o SQLite é experimental. O aviso não é falha.

- [ ] **Passo 5: Commit**

```bash
git add catraca/src/banco.js catraca/test/banco.test.js
git commit -m "feat: leitura dos clientes no banco da Next Fit"
```

---

## Tarefa 7: A conversa com o servidor

**Files:**
- Create: `catraca/src/api.js`
- Create: `catraca/test/api.test.js`

- [ ] **Passo 1: Escrever o teste que falha**

`catraca/test/api.test.js`:

```js
import { describe, it, expect, vi } from 'vitest';
import { criarApi, esperaDepois } from '../src/api.js';

const CHAVE = `ctk_${'ab'.repeat(24)}`;
const config = { endereco: 'https://stronilead.com.br', tenant: 'acad', chave: CHAVE };
const resposta = (status, corpo) => ({ ok: status >= 200 && status < 300, status, json: async () => corpo });

describe('criarApi', () => {
  it('manda a ação, a academia e a chave no cabeçalho', async () => {
    const fetch = vi.fn(async () => resposta(200, { ok: true, usarFotoFacial: true }));
    const r = await criarApi({ ...config, fetch })('catraca-status', { versao: '0.1.0' });
    expect(r).toEqual({ ok: true, status: 200, corpo: { ok: true, usarFotoFacial: true } });
    const [url, opcoes] = fetch.mock.calls[0];
    expect(String(url)).toBe('https://stronilead.com.br/api/zap');
    expect(opcoes.method).toBe('POST');
    expect(opcoes.headers['x-catraca-key']).toBe(CHAVE);
    expect(JSON.parse(opcoes.body)).toEqual({ action: 'catraca-status', tenant: 'acad', versao: '0.1.0' });
  });

  it('classifica as recusas', async () => {
    const chamar = (status, corpo = {}) => criarApi({ ...config, fetch: async () => resposta(status, corpo) })('catraca-presencas', {});
    expect(await chamar(400, { error: 'dados_invalidos', field: 'dia' })).toMatchObject({ ok: false, tipo: 'pedido', campo: 'dia' });
    expect(await chamar(401)).toMatchObject({ ok: false, tipo: 'acesso' });
    expect(await chamar(403, { error: 'academia_bloqueada' })).toMatchObject({ ok: false, tipo: 'acesso', erro: 'academia_bloqueada' });
    expect(await chamar(429)).toMatchObject({ ok: false, tipo: 'limite' });
    expect(await chamar(503)).toMatchObject({ ok: false, tipo: 'servidor' });
  });

  it('sem rede, não lança: devolve tipo rede', async () => {
    const r = await criarApi({ ...config, fetch: async () => { throw new TypeError('fetch failed'); } })('catraca-status', {});
    expect(r).toEqual({ ok: false, tipo: 'rede', status: 0, erro: null, campo: null });
  });
});

describe('esperaDepois', () => {
  it('cresce com as tentativas até 15 minutos, e limite e acesso têm espera própria', () => {
    expect(esperaDepois('rede', 0)).toBe(30_000);
    expect(esperaDepois('servidor', 3)).toBe(240_000);
    expect(esperaDepois('rede', 20)).toBe(900_000);
    expect(esperaDepois('limite', 0)).toBe(600_000);
    expect(esperaDepois('acesso', 0)).toBe(1_800_000);
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run catraca/test/api.test.js`
Expected: FAIL, módulo `../src/api.js` não encontrado.

- [ ] **Passo 3: Implementar**

`catraca/src/api.js`:

```js
// Os pedidos ao Stronilead: POST <endereco>/api/zap, com a chave no cabeçalho
// x-catraca-key. Nunca lança: sem rede ou com recusa, devolve { ok: false, tipo },
// e quem chama decide quanto esperar.
const TEMPO_MAXIMO_MS = 20_000;

function tipoDaRecusa(status) {
  if (status === 429) return 'limite';
  if (status === 401 || status === 403) return 'acesso';
  if (status >= 500) return 'servidor';
  return 'pedido';
}

export function criarApi({ endereco, tenant, chave, fetch = globalThis.fetch }) {
  const url = new URL('/api/zap', endereco);
  return async function chamar(action, corpo) {
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-catraca-key': chave },
        body: JSON.stringify({ action, tenant, ...corpo }),
        signal: AbortSignal.timeout(TEMPO_MAXIMO_MS),
      });
    } catch {
      return { ok: false, tipo: 'rede', status: 0, erro: null, campo: null };
    }
    const json = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, status: res.status, corpo: json };
    return { ok: false, tipo: tipoDaRecusa(res.status), status: res.status, erro: json?.error ?? null, campo: json?.field ?? null };
  };
}

// Quanto esperar antes de tentar de novo. Rede e servidor: 30 s, dobrando a cada
// tentativa, até 15 min. Limite por hora: 10 min. Chave ou academia recusada:
// 30 min (a fila fica guardada até o Johnny resolver na tela).
export function esperaDepois(tipo, tentativas) {
  if (tipo === 'limite') return 600_000;
  if (tipo === 'acesso') return 1_800_000;
  return Math.min(30_000 * 2 ** tentativas, 900_000);
}
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run catraca/test/api.test.js`
Expected: PASS em todos.

- [ ] **Passo 5: Commit**

```bash
git add catraca/src/api.js catraca/test/api.test.js
git commit -m "feat: pedidos do programa da catraca ao Stronilead"
```

---

## Tarefa 8: O agente (leitura, vínculos, envio e sinal de vida)

**Files:**
- Create: `catraca/src/agente.js`
- Create: `catraca/test/agente.test.js`

O ciclo roda a cada 30 segundos. Ele lê o que é novo nos logs de hoje e de ontem (na primeira execução, de todos os logs da pasta) e junta as passagens na fila. Manda os vínculos na primeira vez do dia ou quando a chave muda. Manda a fila, mas só depois do primeiro envio de vínculos, senão o servidor descartaria tudo como sem vínculo. E manda o sinal de vida a cada 5 minutos.

- [ ] **Passo 1: Escrever o teste que falha**

`catraca/test/agente.test.js`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { criarAgente } from '../src/agente.js';
import { carregarEstado } from '../src/estado.js';
import { lerFila } from '../src/fila.js';
import { bloco, loop } from './ajudantes.js';

const CHAVE = `ctk_${'ab'.repeat(24)}`;
let relogio;
let pasta;
let pastaLog;
let chamadas;
let respostas;

const utcDe = (iso) => Math.floor(new Date(iso).getTime() / 1000);
const blocoEm = (quando, iso, idCliente) => bloco({ quando, idCliente, utc: utcDe(iso) });

function apiFalsa() {
  return async (acao, corpo) => {
    chamadas.push({ acao, corpo });
    const r = respostas[acao];
    if (r) return r;
    if (acao === 'catraca-vinculos') {
      return { ok: true, status: 200, corpo: { ok: true, vinculados: corpo.clientes.map((c) => c.idCliente), semVinculo: [], conflitos: [], gravados: 0 } };
    }
    if (acao === 'catraca-status') return { ok: true, status: 200, corpo: { ok: true, usarFotoFacial: true } };
    return { ok: true, status: 200, corpo: { ok: true, gravadas: corpo.passagens?.length ?? 0, guardados: corpo.rotulos?.length ?? 0 } };
  };
}

const CLIENTES = [
  { idCliente: 1, nome: 'Ana Teste', cpf: '52998224725', ativo: true },
  { idCliente: 2, nome: 'Bia Teste', cpf: '', ativo: true },
  { idCliente: 3, nome: 'Caio Teste', cpf: '11144477735', ativo: false },
];

function novoAgente(extra = {}) {
  return criarAgente({
    config: { chave: CHAVE, pastaLog },
    pasta,
    api: apiFalsa(),
    lerClientes: () => CLIENTES,
    agora: () => relogio,
    log: () => {},
    ...extra,
  });
}

const logDe = (nome, texto) => writeFileSync(join(pastaLog, nome), texto);
const presencas = () => chamadas.filter((c) => c.acao === 'catraca-presencas').flatMap((c) => c.corpo.passagens);
const acoes = () => chamadas.map((c) => c.acao);

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'agente-'));
  pastaLog = join(pasta, 'logs');
  mkdirSync(pastaLog);
  relogio = new Date('2026-11-30T15:00:00Z'); // meio-dia em Brasília
  chamadas = [];
  respostas = {};
});
afterEach(() => { rmSync(pasta, { recursive: true, force: true }); });

describe('primeira execução', () => {
  it('lê todos os logs, manda os vínculos antes das passagens e uma passagem por cliente e dia', async () => {
    logDe('Log_27112026.txt', blocoEm('27/11/2026 07:00:00.000', '2026-11-27T10:00:00Z', 1) + loop('27/11/2026 07:00:05.000'));
    logDe('Log_30112026.txt', [
      blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1),
      blocoEm('30/11/2026 18:00:00.000', '2026-11-30T21:00:00Z', 1),
      blocoEm('30/11/2026 07:30:00.000', '2026-11-30T10:30:00Z', 2),
      loop('30/11/2026 07:30:05.000'),
    ].join(''));

    await novoAgente().ciclo();

    expect(acoes()).toEqual(['catraca-vinculos', 'catraca-presencas', 'catraca-status']);
    expect(presencas()).toEqual([
      { idCliente: 1, dia: '2026-11-27', hora: '07:00' },
      { idCliente: 1, dia: '2026-11-30', hora: '06:00' },
      { idCliente: 2, dia: '2026-11-30', hora: '07:30' },
    ]);
    expect(lerFila(join(pasta, 'fila.jsonl'))).toEqual([]);
  });

  it('os vínculos vão embaralhados, sem CPF nem nome em claro', async () => {
    await novoAgente().ciclo();
    const { clientes } = chamadas.find((c) => c.acao === 'catraca-vinculos').corpo;
    expect(clientes).toHaveLength(3);
    expect(clientes[0]).toEqual({ idCliente: 1, cpf: expect.stringMatching(/^[0-9a-f]{64}$/), nome: expect.stringMatching(/^[0-9a-f]{64}$/), ativo: true });
    expect(clientes[1].cpf).toBeNull();
    expect(JSON.stringify(clientes)).not.toMatch(/Ana|52998224725/);
  });

  it('quem ficou sem vínculo recebe o nome em claro pelo catraca-rotulos, e só ele', async () => {
    respostas['catraca-vinculos'] = { ok: true, status: 200, corpo: { ok: true, vinculados: [1], semVinculo: [2], conflitos: [], gravados: 2 } };
    await novoAgente().ciclo();
    expect(chamadas.find((c) => c.acao === 'catraca-rotulos').corpo).toEqual({ rotulos: [{ idCliente: 2, nome: 'Bia Teste' }] });
    expect(carregarEstado(join(pasta, 'estado.json')).vinculados).toEqual([1]);
  });
});

describe('execução contínua', () => {
  it('na volta, lê só o que é novo e não reenvia quem já foi enviado no dia', async () => {
    const caminho = join(pastaLog, 'Log_30112026.txt');
    writeFileSync(caminho, blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    await novoAgente().ciclo();
    chamadas = [];

    appendFileSync(caminho, [
      blocoEm('30/11/2026 18:00:00.000', '2026-11-30T21:00:00Z', 1),
      blocoEm('30/11/2026 18:05:00.000', '2026-11-30T21:05:00Z', 2),
      loop('30/11/2026 18:05:05.000'),
    ].join(''));
    relogio = new Date('2026-11-30T21:06:00Z');
    await novoAgente().ciclo();

    expect(acoes()).not.toContain('catraca-vinculos');
    expect(presencas()).toEqual([{ idCliente: 2, dia: '2026-11-30', hora: '18:05' }]);
  });

  it('os vínculos voltam no dia seguinte e quando a chave muda', async () => {
    const outraChave = { config: { chave: `ctk_${'cd'.repeat(24)}`, pastaLog } };
    await novoAgente().ciclo();
    chamadas = [];
    await novoAgente().ciclo();
    expect(acoes()).not.toContain('catraca-vinculos');

    await novoAgente(outraChave).ciclo();
    expect(acoes()).toContain('catraca-vinculos');

    chamadas = [];
    relogio = new Date('2026-12-01T15:00:00Z');
    await novoAgente(outraChave).ciclo();
    expect(acoes()).toContain('catraca-vinculos');
  });

  it('o sinal de vida vai a cada 5 minutos, com a última passagem e o formato', async () => {
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    const agente = novoAgente();
    await agente.ciclo();
    expect(chamadas.find((c) => c.acao === 'catraca-status').corpo).toEqual({
      versao: '0.1.0', ultimaPassagem: '2026-11-30T09:00:00.000Z', naoEntendidas: 0, formatoMudou: false,
    });

    chamadas = [];
    relogio = new Date(relogio.getTime() + 60_000);
    await agente.ciclo();
    expect(acoes()).not.toContain('catraca-status');
    relogio = new Date(relogio.getTime() + 5 * 60_000);
    await agente.ciclo();
    expect(acoes()).toContain('catraca-status');
  });

  it('bloco que não entende vira formatoMudou e contagem, sem enviar lixo', async () => {
    logDe('Log_30112026.txt', `30/11/2026 06:00:00.000 Intelbras.Notification = {\r\n "Novo" : 1\r\n}\r\n${loop('30/11/2026 06:00:05.000')}`);
    await novoAgente().ciclo();
    expect(chamadas.find((c) => c.acao === 'catraca-status').corpo).toMatchObject({ naoEntendidas: 1, formatoMudou: true });
    expect(presencas()).toEqual([]);
  });
});

describe('falhas', () => {
  it('sem rede, as passagens ficam na fila e saem quando a espera passa', async () => {
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    respostas['catraca-presencas'] = { ok: false, tipo: 'rede', status: 0 };
    const agente = novoAgente();
    await agente.ciclo();
    expect(lerFila(join(pasta, 'fila.jsonl'))).toHaveLength(1);

    delete respostas['catraca-presencas'];
    await agente.ciclo();
    expect(presencas()).toHaveLength(1); // a espera de 30 s ainda não passou
    relogio = new Date(relogio.getTime() + 31_000);
    await agente.ciclo();
    expect(presencas()).toHaveLength(2);
    expect(lerFila(join(pasta, 'fila.jsonl'))).toEqual([]);
  });

  it('lote recusado por campo (400) sai da fila e não trava o resto', async () => {
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    respostas['catraca-presencas'] = { ok: false, tipo: 'pedido', status: 400, campo: 'dia' };
    await novoAgente().ciclo();
    expect(lerFila(join(pasta, 'fila.jsonl'))).toEqual([]);
  });

  it('sem conseguir mandar os vínculos, as passagens esperam na fila', async () => {
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    respostas['catraca-vinculos'] = { ok: false, tipo: 'servidor', status: 503 };
    await novoAgente().ciclo();
    expect(presencas()).toEqual([]);
    expect(lerFila(join(pasta, 'fila.jsonl'))).toHaveLength(1);
  });

  it('banco ilegível não derruba o ciclo', async () => {
    await novoAgente({ lerClientes: () => { throw new Error('SQLITE_CORRUPT'); } }).ciclo();
    expect(acoes()).toEqual(['catraca-status']);
  });

  it('banco sem cliente nenhum não manda lista vazia', async () => {
    await novoAgente({ lerClientes: () => [] }).ciclo();
    expect(acoes()).toEqual(['catraca-status']);
  });

  it('passagem de mais de 400 dias atrás ou do futuro nem entra na fila', async () => {
    logDe('Log_01012025.txt', blocoEm('01/01/2025 07:00:00.000', '2025-01-01T10:00:00Z', 1) + loop('01/01/2025 07:00:05.000'));
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-12-05T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    await novoAgente().ciclo();
    expect(presencas()).toEqual([]);
  });
});

describe('simular e reprocessar', () => {
  it('simular não chama o servidor nem grava estado ou fila', () => {
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 1) + loop('30/11/2026 06:00:05.000'));
    const resumo = novoAgente().simular();
    expect(chamadas).toEqual([]);
    expect(existsSync(join(pasta, 'estado.json'))).toBe(false);
    expect(existsSync(join(pasta, 'fila.jsonl'))).toBe(false);
    expect(resumo).toMatchObject({
      arquivos: 1, blocos: 1, naoEntendidas: 0, formatoMudou: false, passagens: 1,
      porDia: { '2026-11-30': 1 },
      clientes: { total: 3, ativos: 2, comCpf: 2 },
    });
  });

  it('reprocessar reenvia os dias pedidos, mesmo já enviados, sem mexer nas posições', async () => {
    logDe('Log_29112026.txt', blocoEm('29/11/2026 06:00:00.000', '2026-11-29T09:00:00Z', 1) + loop('29/11/2026 06:00:05.000'));
    logDe('Log_30112026.txt', blocoEm('30/11/2026 06:00:00.000', '2026-11-30T09:00:00Z', 2) + loop('30/11/2026 06:00:05.000'));
    await novoAgente().ciclo();
    const posicoes = carregarEstado(join(pasta, 'estado.json')).posicoes;
    chamadas = [];

    await novoAgente().reprocessar('2026-11-29', '2026-11-29');
    expect(presencas()).toEqual([{ idCliente: 1, dia: '2026-11-29', hora: '06:00' }]);
    expect(carregarEstado(join(pasta, 'estado.json')).posicoes).toEqual(posicoes);
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run catraca/test/agente.test.js`
Expected: FAIL, módulo `../src/agente.js` não encontrado.

- [ ] **Passo 3: Implementar**

`catraca/src/agente.js`:

```js
// O programa da catraca por dentro. Cada ciclo:
// 1. lê o que é novo nos logs (hoje e ontem; na primeira execução, todos);
// 2. junta as passagens na fila (uma por cliente e dia, a hora menor), gravada
//    antes do estado, para uma queda no meio só repetir envio;
// 3. manda os vínculos na primeira vez do dia ou quando a chave muda, e os nomes
//    de quem ficou sem vínculo;
// 4. manda a fila em lotes de 500, só depois do primeiro envio de vínculos (sem
//    eles, o servidor descartaria tudo como sem vínculo);
// 5. a cada 5 minutos, o sinal de vida.
// Nunca guarda nem registra nome ou CPF em claro: o nome só sai para o servidor
// no catraca-rotulos, de quem tem contrato valendo e ficou sem vínculo.
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { diaDoLog, listarLogs, lerNovidades } from './leitor.js';
import { diaEHora, hojeEmBrasilia, somarDias } from './brasilia.js';
import { carregarEstado, salvarEstado } from './estado.js';
import { gravarFila, juntarPassagens, lerFila } from './fila.js';
import { hashDoCpf, hashDoNome } from './vinculo.js';
import { esperaDepois } from './api.js';
import { VERSAO } from './versao.js';

export const LOTE_PASSAGENS = 500;
export const LOTE_ROTULOS = 500;
export const MAX_CLIENTES = 5000;
export const DIAS_PARA_TRAS = 400;
export const STATUS_MS = 5 * 60_000;
const BANCO_DE_NOVO_MS = 60 * 60_000;

const marcaDaChave = (chave) => createHash('sha256').update(chave).digest('hex').slice(0, 16);

export function criarAgente({ config, pasta, api, lerClientes, agora = () => new Date(), log = () => {} }) {
  const caminhos = { estado: join(pasta, 'estado.json'), fila: join(pasta, 'fila.jsonl') };
  const espera = { ate: 0, tentativas: 0 };
  let statusEm = 0;
  let bancoFalhouEm = 0;

  // Lê os logs e devolve o estado novo, as passagens novas e o resumo.
  // - normal: hoje e ontem (todos na primeira leitura), a partir das posições,
  //   pulando quem já foi visto no dia com hora igual ou menor;
  // - { todos: true }: todos os logs do começo, sem olhar o visto (simular);
  // - { de, ate }: os logs do intervalo do começo, sem olhar o visto (reprocessar).
  // Só o modo normal muda posições, vistos e contadores.
  function coletar(estado, { de = null, ate = null, todos = false } = {}) {
    const hoje = hojeEmBrasilia(agora());
    const ontem = somarDias(hoje, -1);
    const limite = somarDias(hoje, -DIAS_PARA_TRAS);
    const normal = !de && !todos;
    const novo = structuredClone(estado);
    const resumo = { arquivos: 0, blocos: 0, entendidos: 0, naoEntendidas: 0, porDia: {} };
    const passagens = [];
    let maiorUtc = null;

    const arquivos = listarLogs(config.pastaLog).filter((a) => {
      if (de) return a.dia >= de && a.dia <= ate;
      return todos || novo.primeiraLeitura || a.dia >= ontem;
    });
    for (const a of arquivos) {
      const r = lerNovidades(a.caminho, normal ? novo.posicoes[a.nome] ?? 0 : 0, { completo: a.dia < hoje });
      if (normal) novo.posicoes[a.nome] = r.novaPosicao;
      resumo.arquivos += 1;
      resumo.blocos += r.blocos;
      resumo.entendidos += r.entendidos;
      resumo.naoEntendidas += r.naoEntendidas;
      for (const p of r.passagens) {
        const { dia, hora } = diaEHora(p.utc);
        if (dia > hoje || dia < limite) continue;
        if (normal) {
          const visto = novo.vistos[dia]?.[p.idCliente];
          if (visto && visto <= hora) continue;
          novo.vistos[dia] = { ...(novo.vistos[dia] || {}), [p.idCliente]: hora };
        }
        passagens.push({ idCliente: p.idCliente, dia, hora });
        resumo.porDia[dia] = (resumo.porDia[dia] || 0) + 1;
        if (maiorUtc === null || p.utc > maiorUtc) maiorUtc = p.utc;
      }
    }

    if (normal) {
      // Logs de anteontem para trás não são mais lidos no ciclo normal (só no
      // reprocessar, que lê do começo), então as posições e os vistos saem.
      for (const nome of Object.keys(novo.posicoes)) {
        const dia = diaDoLog(nome);
        if (!dia || dia < somarDias(hoje, -2)) delete novo.posicoes[nome];
      }
      for (const dia of Object.keys(novo.vistos)) if (dia < ontem) delete novo.vistos[dia];
      novo.primeiraLeitura = false;
      if (novo.naoEntendidas.dia !== hoje) novo.naoEntendidas = { dia: hoje, n: 0 };
      novo.naoEntendidas.n += resumo.naoEntendidas;
      if (resumo.blocos > 0) novo.formatoMudou = resumo.entendidos === 0;
      if (maiorUtc !== null) {
        const iso = new Date(maiorUtc * 1000).toISOString();
        if (!novo.ultimaPassagem || iso > novo.ultimaPassagem) novo.ultimaPassagem = iso;
      }
    }
    return { estado: novo, passagens: juntarPassagens([], passagens), resumo };
  }

  const emEspera = () => agora().getTime() < espera.ate;

  function falhou(r) {
    espera.ate = agora().getTime() + esperaDepois(r.tipo, espera.tentativas);
    espera.tentativas += 1;
    log(`pedido recusado (${r.tipo}, ${r.status}${r.erro ? `, ${r.erro}` : ''}); nova tentativa em ${Math.round((espera.ate - agora().getTime()) / 1000)} s`);
  }

  function deuCerto() {
    espera.ate = 0;
    espera.tentativas = 0;
  }

  async function sincronizarVinculos(estado) {
    const hoje = hojeEmBrasilia(agora());
    const marca = marcaDaChave(config.chave);
    if (estado.vinculosEm === hoje && estado.chaveMarca === marca) return estado;
    if (emEspera() || agora().getTime() - bancoFalhouEm < BANCO_DE_NOVO_MS) return estado;

    let clientes;
    try {
      clientes = lerClientes(hoje);
    } catch (e) {
      bancoFalhouEm = agora().getTime();
      log(`não deu para ler o banco da Next Fit (${e.code || e.message}); nova tentativa em 1 hora`);
      return estado;
    }
    const ordenados = [...clientes].sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.idCliente - b.idCliente);
    if (ordenados.length > MAX_CLIENTES) log(`${ordenados.length} clientes no banco; só os ${MAX_CLIENTES} primeiros vão (os com contrato valendo primeiro)`);
    const lote = ordenados.slice(0, MAX_CLIENTES);
    // O servidor recusa lista vazia; banco sem cliente é cópia errada ou vazia.
    if (lote.length === 0) {
      bancoFalhouEm = agora().getTime();
      log('o banco da Next Fit não tem nenhum cliente; nova tentativa em 1 hora');
      return estado;
    }
    const r = await api('catraca-vinculos', {
      clientes: lote.map((c) => ({ idCliente: c.idCliente, cpf: hashDoCpf(config.chave, c.cpf), nome: hashDoNome(config.chave, c.nome), ativo: c.ativo })),
    });
    if (!r.ok) {
      falhou(r);
      return estado;
    }
    deuCerto();
    const { vinculados = [], semVinculo = [], conflitos = [] } = r.corpo;
    log(`vínculos: ${vinculados.length} ligados, ${semVinculo.length} sem vínculo, ${conflitos.length} em conflito`);

    const nomes = new Map(lote.map((c) => [c.idCliente, c.nome]));
    const rotulos = semVinculo.map((id) => ({ idCliente: id, nome: String(nomes.get(id) ?? '').trim() })).filter((x) => x.nome);
    for (let i = 0; i < rotulos.length; i += LOTE_ROTULOS) {
      const rr = await api('catraca-rotulos', { rotulos: rotulos.slice(i, i + LOTE_ROTULOS) });
      if (!rr.ok) {
        falhou(rr);
        return estado;
      }
    }
    return { ...estado, vinculosEm: hoje, chaveMarca: marca, vinculados };
  }

  async function enviarFila(fila) {
    let resto = fila;
    while (resto.length && !emEspera()) {
      const lote = resto.slice(0, LOTE_PASSAGENS);
      const r = await api('catraca-presencas', { passagens: lote });
      if (r.ok) {
        deuCerto();
        const { gravadas = 0, jaExistiam = 0, voltaram = 0, semVinculo = 0 } = r.corpo;
        log(`passagens: ${gravadas} gravadas, ${jaExistiam} já existiam, ${voltaram} voltaram a treinar, ${semVinculo} sem vínculo`);
      } else if (r.tipo === 'pedido') {
        log(`lote de ${lote.length} passagens recusado (campo ${r.campo ?? '?'}); descartado`);
      } else {
        falhou(r);
        break;
      }
      resto = resto.slice(lote.length);
      gravarFila(caminhos.fila, resto);
    }
    return resto;
  }

  async function enviarStatus(estado) {
    const agoraMs = agora().getTime();
    if (agoraMs - statusEm < STATUS_MS) return estado;
    statusEm = agoraMs;
    const r = await api('catraca-status', {
      versao: VERSAO, ultimaPassagem: estado.ultimaPassagem, naoEntendidas: estado.naoEntendidas.n, formatoMudou: estado.formatoMudou,
    });
    if (!r.ok) {
      log(`sinal de vida recusado (${r.tipo}, ${r.status})`);
      return estado;
    }
    return { ...estado, usarFotoFacial: r.corpo.usarFotoFacial !== false };
  }

  async function ciclo() {
    let estado = carregarEstado(caminhos.estado);
    const lido = coletar(estado);
    const fila = juntarPassagens(lerFila(caminhos.fila), lido.passagens);
    gravarFila(caminhos.fila, fila);
    estado = lido.estado;
    salvarEstado(caminhos.estado, estado);

    estado = await sincronizarVinculos(estado);
    salvarEstado(caminhos.estado, estado);
    if (estado.vinculosEm) await enviarFila(fila);
    estado = await enviarStatus(estado);
    salvarEstado(caminhos.estado, estado);
    return lido.resumo;
  }

  // Lê e conta, sem enviar e sem gravar nada. Para conferir na máquina da catraca.
  function simular() {
    const estado = carregarEstado(caminhos.estado);
    const lido = coletar(estado, { todos: estado.primeiraLeitura });
    let clientes;
    try {
      const lista = lerClientes(hojeEmBrasilia(agora()));
      clientes = { total: lista.length, ativos: lista.filter((c) => c.ativo).length, comCpf: lista.filter((c) => hashDoCpf(config.chave, c.cpf)).length };
    } catch (e) {
      clientes = { erro: e.code || e.message };
    }
    return {
      arquivos: lido.resumo.arquivos,
      blocos: lido.resumo.blocos,
      naoEntendidas: lido.resumo.naoEntendidas,
      formatoMudou: lido.resumo.blocos > 0 && lido.resumo.entendidos === 0,
      passagens: lido.passagens.length,
      porDia: lido.resumo.porDia,
      clientes,
      pedidos: Math.ceil(lido.passagens.length / LOTE_PASSAGENS),
    };
  }

  // Relê os logs do intervalo do começo e reenvia tudo (o servidor ignora o
  // que já tem). Não mexe nas posições nem no que já foi visto.
  async function reprocessar(de, ate) {
    let estado = carregarEstado(caminhos.estado);
    const lido = coletar(estado, { de, ate });
    let fila = juntarPassagens(lerFila(caminhos.fila), lido.passagens);
    gravarFila(caminhos.fila, fila);
    log(`reprocessar ${de} a ${ate}: ${lido.resumo.arquivos} logs, ${lido.passagens.length} passagens`);
    estado = await sincronizarVinculos(estado);
    salvarEstado(caminhos.estado, estado);
    if (estado.vinculosEm) fila = await enviarFila(fila);
    return { ...lido.resumo, passagens: lido.passagens.length, faltam: fila.length };
  }

  return { ciclo, simular, reprocessar };
}
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run catraca/test/agente.test.js`
Expected: PASS em todos. Se o teste "sem rede" falhar porque o segundo ciclo mandou antes da espera, confira que `enviarFila` olha `emEspera()` antes do primeiro lote.

- [ ] **Passo 5: Rodar tudo da pasta**

Run: `npx vitest run catraca src/lib/__tests__/catracaEspelho.test.js`
Expected: PASS em todos.

- [ ] **Passo 6: Commit**

```bash
git add catraca/src/agente.js catraca/test/agente.test.js
git commit -m "feat: ciclo do programa da catraca (leitura, vínculos, envio e sinal de vida)"
```

---

## Tarefa 9: O registro do programa e a linha de comando

**Files:**
- Create: `catraca/src/log.js`
- Create: `catraca/src/main.js`
- Create: `catraca/test/main.test.js`

- [ ] **Passo 1: Escrever o teste que falha**

`catraca/test/main.test.js`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { lerArgumentos } from '../src/main.js';
import { criarLog } from '../src/log.js';

describe('lerArgumentos', () => {
  it('sem argumento roda; os outros modos', () => {
    expect(lerArgumentos([])).toEqual({ modo: 'rodar' });
    expect(lerArgumentos(['--simular'])).toEqual({ modo: 'simular' });
    expect(lerArgumentos(['--versao'])).toEqual({ modo: 'versao' });
    expect(lerArgumentos(['--reprocessar', '2026-11-01', '2026-11-30'])).toEqual({ modo: 'reprocessar', de: '2026-11-01', ate: '2026-11-30' });
  });

  it('reprocessar sem as duas datas, ou com elas invertidas, é erro', () => {
    expect(lerArgumentos(['--reprocessar', '2026-11-01']).erro).toBeTruthy();
    expect(lerArgumentos(['--reprocessar', '2026-11-30', '2026-11-01']).erro).toBeTruthy();
    expect(lerArgumentos(['--reprocessar', '30/11/2026', '2026-11-30']).erro).toBeTruthy();
    expect(lerArgumentos(['--outra']).erro).toBeTruthy();
  });
});

describe('criarLog', () => {
  let pasta;
  beforeEach(() => { pasta = mkdtempSync(join(tmpdir(), 'log-')); });
  afterEach(() => { rmSync(pasta, { recursive: true, force: true }); });

  it('mascara a chave e guarda uma cópia antiga quando passa do tamanho', () => {
    const caminho = join(pasta, 'catraca.log');
    const log = criarLog(caminho, { maximo: 200, eco: false });
    log(`chave errada ctk_${'a'.repeat(48)}`);
    expect(readFileSync(caminho, 'utf8')).toContain('ctk_***');
    expect(readFileSync(caminho, 'utf8')).not.toContain('a'.repeat(48));
    for (let i = 0; i < 10; i += 1) log('linha de teste com algum tamanho');
    expect(existsSync(`${caminho}.1`)).toBe(true);
    expect(statSync(caminho).size).toBeLessThan(400);
  });

  it('o registro nunca derruba o programa', () => {
    writeFileSync(join(pasta, 'x'), '');
    const log = criarLog(join(pasta, 'x', 'nao-da.log'), { eco: false });
    expect(() => log('oi')).not.toThrow();
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run catraca/test/main.test.js`
Expected: FAIL, módulos não encontrados.

- [ ] **Passo 3: Implementar o registro**

`catraca/src/log.js`:

```js
// O catraca.log ao lado do .exe, com uma cópia antiga (.1) quando passa de 1 MB.
// Nunca leva nome nem CPF (quem chama só escreve contagens e códigos), e a chave
// ctk_ é mascarada por garantia. Uma falha ao escrever nunca derruba o programa.
import { appendFileSync, renameSync, statSync } from 'node:fs';

const CHAVE_RE = /ctk_[0-9a-f]{48}/gi;

export function criarLog(caminho, { maximo = 1_000_000, eco = true } = {}) {
  return (mensagem) => {
    const linha = `${new Date().toISOString()} ${String(mensagem).replace(CHAVE_RE, 'ctk_***')}\n`;
    try {
      if ((statSync(caminho, { throwIfNoEntry: false })?.size ?? 0) > maximo) renameSync(caminho, `${caminho}.1`);
      appendFileSync(caminho, linha);
    } catch {
      // sem onde escrever, segue sem registro
    }
    if (eco) process.stdout.write(linha);
  };
}
```

- [ ] **Passo 4: Implementar a linha de comando**

`catraca/src/main.js`:

```js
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
import { comBanco, lerClientesDoBanco } from './banco.js';
import { criarAgente } from './agente.js';
import { criarLog } from './log.js';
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
  process.on('SIGINT', () => { parar = true; });
  process.on('SIGTERM', () => { parar = true; });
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

// Só roda quando é o programa (no .exe ou pelo node), não quando o teste importa.
if (isSea() || process.argv[1]?.endsWith('main.js')) {
  executar(process.argv.slice(2)).then(
    (codigo) => { process.exitCode = codigo; },
    (e) => { console.error(e?.message || e); process.exitCode = 1; },
  );
}
```

- [ ] **Passo 5: Rodar e ver passar**

Run: `npx vitest run catraca/test/main.test.js`
Expected: PASS em todos.

- [ ] **Passo 6: Rodar o programa pelo node, sem servidor**

Monte uma pasta de teste no scratchpad da sessão (nunca dentro do repositório) com:

- `config.json`, com `endereco` `http://localhost:9`, `tenant` `teste`, uma chave `ctk_` de 48 hexadecimais qualquer, `banco` apontando para um `banco.db3` criado como no `banco.test.js` e `pastaLog` apontando para uma subpasta `logs`;
- em `logs/`, um `Log_<hoje>.txt` montado com os ajudantes dos testes.

De dentro dessa pasta:

Run: `node <caminho do repositório>/catraca/src/main.js --simular`
Expected: o resumo em JSON com as contagens, sem nome nem CPF.

Run: `node <caminho do repositório>/catraca/src/main.js --versao`
Expected: `0.1.0`.

Apague a pasta de teste no fim.

- [ ] **Passo 7: Commit**

```bash
git add catraca/src/log.js catraca/src/main.js catraca/test/main.test.js
git commit -m "feat: linha de comando e registro do programa da catraca"
```

---

## Tarefa 10: Montar o `.exe` de verdade e o guia de instalação

**Files:**
- Create: `catraca/INSTALAR.md`
- Create: `catraca/config.exemplo.json`

- [ ] **Passo 1: Montar**

Run: `npm --prefix catraca run build:exe`
Expected: `Pronto: .../catraca/dist/stronilead-catraca.exe`. O `node.exe` está em `catraca/.cache/` desde a tarefa 1, então não baixa de novo. Se o esbuild avisar de `import.meta` ou de await no topo em algum arquivo de `src/`, corrija o código, porque o SEA é CommonJS.

- [ ] **Passo 2: O exemplo de configuração**

`catraca/config.exemplo.json`:

```json
{
  "endereco": "https://stronilead.com.br",
  "tenant": "identificador-da-academia",
  "chave": "ctk_cole_aqui_a_chave_gerada_na_tela_da_catraca",
  "banco": "C:\\caminho\\do\\banco.db3",
  "pastaLog": "C:\\Program Files (x86)\\Next Fit\\Controle de acesso\\Logs"
}
```

- [ ] **Passo 3: O guia de instalação**

`catraca/INSTALAR.md`:

````markdown
# Programa da catraca: instalação

O programa lê o log do Controle de acesso da Next Fit e o `banco.db3`, só para leitura, e manda as passagens ao Stronilead. Ele não muda nada na Next Fit.

## Antes de começar

1. Leia o contrato da Next Fit. A leitura do log pode estar fora do que eles permitem.
2. No Stronilead, abra Configurações → Conexões → Catraca e gere a chave. Copie na hora, porque ela não aparece de novo.
3. O Windows pode barrar o `.exe` (antivírus ou SmartScreen), porque ele não tem assinatura digital. Libere o arquivo na máquina da catraca.

## Instalar

1. Crie a pasta `C:\Stronilead\catraca` e copie para ela o `stronilead-catraca.exe`.
2. Crie ali o `config.json`, a partir do `config.exemplo.json`, com o identificador da academia, a chave e o caminho do `banco.db3`.
3. Deixe a pasta legível só pelo usuário que vai rodar o programa, pelo sistema e pelos administradores. Num Prompt de Comando como administrador:

   ```
   icacls C:\Stronilead\catraca /inheritance:r /grant:r "%USERNAME%:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F"
   ```

   Os dois códigos são o sistema e o grupo dos administradores, e valem em Windows de qualquer idioma.

4. Teste sem enviar nada:

   ```
   C:\Stronilead\catraca\stronilead-catraca.exe --simular
   ```

   Ele mostra quantos logs leu, quantas passagens achou por dia e quantos clientes há no banco. Nenhum nome aparece.

## Deixar rodando

Num PowerShell como administrador, logado com o usuário da recepção:

```powershell
$acao = New-ScheduledTaskAction -Execute 'C:\Stronilead\catraca\stronilead-catraca.exe' -WorkingDirectory 'C:\Stronilead\catraca'
$gatilho = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$config = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'Stronilead Catraca' -Action $acao -Trigger $gatilho -Settings $config -User $env:USERNAME -RunLevel Limited
Start-ScheduledTask -TaskName 'Stronilead Catraca'
```

O programa começa quando o usuário entra no Windows e volta sozinho se cair. Na primeira vez, ele lê todos os logs que estiverem na pasta da Next Fit e manda as passagens antigas.

## Conferir

- Na tela da catraca no Stronilead, a situação passa a "Conectada" em até 5 minutos.
- O `C:\Stronilead\catraca\catraca.log` mostra o que o programa fez, sem nomes.

## Recuperar dias

Para reenviar as passagens de um intervalo (por exemplo, depois de ligar um aluno à mão):

```
C:\Stronilead\catraca\stronilead-catraca.exe --reprocessar 2026-11-01 2026-11-30
```

## Trocar a chave

Gere a chave nova na tela, troque no `config.json` e reinicie a tarefa:

```powershell
Stop-ScheduledTask -TaskName 'Stronilead Catraca'
Start-ScheduledTask -TaskName 'Stronilead Catraca'
```

O programa reenvia os vínculos sozinho.

## Desinstalar

```powershell
Unregister-ScheduledTask -TaskName 'Stronilead Catraca' -Confirm:$false
```

Depois apague a pasta `C:\Stronilead\catraca`.
````

- [ ] **Passo 4: Commit**

```bash
git add catraca/INSTALAR.md catraca/config.exemplo.json
git commit -m "docs: guia de instalação do programa da catraca"
```

---

## Tarefa 11: O teste na máquina da catraca (com o Johnny)

Nenhum passo aqui é feito sem o OK do Johnny. Pelo AnyDesk, só com o acesso que ele der.

- [ ] **Passo 1: `--simular` com o log e o banco de verdade**

Instale como no `INSTALAR.md`, até o passo 4 ("Teste sem enviar nada"). Anote no PR o resumo: logs lidos, blocos, `naoEntendidas`, `formatoMudou`, passagens por dia e clientes (total, ativos, com CPF).

Expected: `formatoMudou` falso, `naoEntendidas` perto de zero e as passagens por dia na ordem de grandeza da academia (algumas centenas por dia útil).

- [ ] **Passo 2: Medir a cobertura contra o relatório da Next Fit**

Com o Johnny, baixe o relatório de Presenças da Next Fit de cinco dias úteis que estejam nos logs. Compare, dia a dia, o número de pessoas com "Acesso" no relatório com o número de passagens do `--simular`. A conta é feita na máquina dele ou no Mac, os arquivos são apagados no fim, e só os números vão para o PR.

Expected: o `--simular` tem pelo menos tantas pessoas por dia quanto o relatório. Se faltar gente (por exemplo, quem entra por teclado ou cartão), anote quantos e leve ao Johnny antes de ligar: é a pergunta em aberto da spec.

- [ ] **Passo 3: Ligar**

Com o PR 1 em produção e o OK do Johnny, crie a tarefa agendada e espere 5 minutos.

Expected: a tela da catraca mostra "Conectada", a lista "Clientes sem vínculo" aparece e as contagens do dia sobem. Na ficha de um aluno que passou hoje, a aba Presenças mostra o dia com "catraca".

---

## Tarefa 12: Limpeza, documentação e PR

**Files:**
- Delete: `catraca/src/spike.cjs`
- Modify: `catraca/build/build-exe.js`
- Modify: `catraca/package.json`
- Modify: `CLAUDE.md` (seção "Catraca")

- [ ] **Passo 1: Tirar a prova**

Apague `catraca/src/spike.cjs` e o script `build:spike` do `package.json`. No `build-exe.js`, tire a constante `SPIKE` e os ramos que a usam: o código passa a ser sempre o do esbuild, e o `.exe` sempre `stronilead-catraca.exe`.

- [ ] **Passo 2: Documentar no `CLAUDE.md`**

Na seção "Catraca" do `CLAUDE.md` (criada no PR 1), troque a frase "O programa (PR 2) e as fotos (PR 3) entram depois." por:

```markdown
**O programa** mora em `catraca/`, com `package.json` próprio e só módulos do Node:
- `parser.js`: o texto do log. A linha datada abre cada registro, e o bloco `Intelbras.Notification = {` é lido como JSON pelo caminho `Events[].Data`, com expressão regular de reserva. Passagem é `ErrorCode` 0 e `Status` 1, e o código do cliente é o `UserID` menos 10²⁹.
- `leitor.js`: lê a partir da posição em bytes, em `latin1`. No log de hoje, o último registro espera a próxima leitura.
- `banco.js`: o `banco.db3` só para leitura pelo `node:sqlite`, com cópia temporária se estiver travado.
- `vinculo.js`: cópia do embaralhamento de `api/_catracaVinculo.js`, que o `src/lib/__tests__/catracaEspelho.test.js` compara.
- `agente.js`: o ciclo de 30 s. Lê hoje e ontem, junta na fila, manda os vínculos uma vez por dia e antes de qualquer passagem, manda a fila em lotes de 500 e o sinal de vida a cada 5 min.

Os testes rodam no `npm test` da raiz. O `.exe` sai de `npm --prefix catraca run build:exe`: um Node SEA montado no Mac sobre o `node.exe` oficial da mesma versão do Node que monta, com o SHA-256 conferido. A assinatura digital do `node.exe` deixa de valer no `.exe` montado, e quem libera o arquivo no Windows é o Johnny. A instalação está em `catraca/INSTALAR.md`. O programa nunca grava nome nem CPF em claro: o nome só sai no `catraca-rotulos`, de quem tem contrato valendo e ficou sem vínculo.
```

- [ ] **Passo 3: Verificação completa**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build && npm --prefix catraca run build:exe`
Expected: tudo verde e o `.exe` montado.

- [ ] **Passo 4: Commit**

```bash
git add -A catraca CLAUDE.md
git commit -m "chore: tira a prova do .exe e documenta o programa da catraca"
```

- [ ] **Passo 5: Abrir o PR (com o OK do Johnny para o push)**

```bash
git push -u origin claude/catraca-programa
gh pr create --title "feat: programa da catraca (PR 2 de 3)" --body-file -
```

Corpo do PR:

```markdown
## O que muda

O programa que roda no computador da catraca, em `catraca/`. Ele lê o log do Controle de acesso da Next Fit e o `banco.db3`, só para leitura, e manda ao Stronilead os vínculos, as passagens e o sinal de vida. Vem como um `.exe` (Node SEA) com guia de instalação.

## O que foi conferido na máquina da catraca

- Prova do `.exe` (tarefa 1): <versão do Node, leitura direta ou pela cópia, contagens>.
- `--simular` com o log de verdade (tarefa 11): <resumo>.
- Cobertura contra o relatório de Presenças, cinco dias: <números>.

## Antes de ligar

- O PR 1 em produção.
- A chave gerada na tela e colada no `config.json`.
- O `.exe` liberado no antivírus da máquina.

## Testes

`npx vitest run catraca src/lib/__tests__/catracaEspelho.test.js`

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```
