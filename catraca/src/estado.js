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
