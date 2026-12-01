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
