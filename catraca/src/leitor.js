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
