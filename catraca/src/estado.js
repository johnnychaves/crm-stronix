// O estado.json: o que já foi lido de cada log, quem já foi enviado em cada dia
// e quando foi o último envio de vínculos. É gravado inteiro num arquivo
// temporário e trocado de nome, para uma queda de energia nunca deixar o arquivo
// pela metade. O arquivo corrompido é guardado ao lado e o programa recomeça:
// relê os logs e reenvia, e o servidor ignora o que já tem.
import { closeSync, fsyncSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs';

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
  semVinculo: [],
  rotulosEm: null,
  lidoAte: null,
  diasBlocos: {},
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

const RENAME_TENTATIVAS = 5;
const RENAME_ESPERA_MS = 50;
const esperar = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Grava num .tmp, força o disco (fsync) e troca de nome. No Windows o antivírus
// às vezes segura o arquivo na hora do rename (EPERM, EBUSY, EACCES): tenta de
// novo até 5 vezes, com uma espera curta.
export function gravarAtomico(caminho, texto, { renomear = renameSync } = {}) {
  const tmp = `${caminho}.tmp`;
  const fd = openSync(tmp, 'w');
  try {
    writeSync(fd, texto);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  for (let t = 1; ; t += 1) {
    try {
      renomear(tmp, caminho);
      return;
    } catch (e) {
      if (t >= RENAME_TENTATIVAS || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      esperar(RENAME_ESPERA_MS);
    }
  }
}

export const gravarJson = (caminho, valor) => gravarAtomico(caminho, JSON.stringify(valor));

export const carregarEstado = (caminho) => ({ ...structuredClone(ESTADO_INICIAL), ...lerJson(caminho, {}) });
export const salvarEstado = (caminho, estado) => gravarJson(caminho, estado);
