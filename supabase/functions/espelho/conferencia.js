// Conferência diária de contagens: quantos documentos cada coleção tem por
// academia, no Firestore (count() do servidor) e no espelho (vivos).

export function diaDeBrasilia(data) {
  return new Date(data.getTime() - 3 * 3600_000).toISOString().slice(0, 10);
}

async function emLotes(itens, tamanho, fn) {
  const out = [];
  for (let i = 0; i < itens.length; i += tamanho) {
    out.push(...await Promise.all(itens.slice(i, i + tamanho).map(fn)));
  }
  return out;
}

// Soma por (academia, coleção) as contagens de cada caminho de coleção.
export function juntar(caminhos, firestore) {
  const mapa = new Map();
  caminhos.forEach((c, i) => {
    const k = `${c.tenant_id ?? ''}\u0001${c.colecao}`;
    const m = mapa.get(k) || { tenant_id: c.tenant_id ?? null, colecao: c.colecao, firestore: 0, espelho: 0 };
    m.firestore += firestore[i];
    m.espelho += c.n;
    mapa.set(k, m);
  });
  return [...mapa.values()];
}

export async function conferir({ fs, db, agora }) {
  const caminhos = await db.contagens();
  const firestore = await emLotes(caminhos, 8, (c) => fs.contar(c.pai, c.colecao));
  const linhas = juntar(caminhos, firestore);
  const dia = diaDeBrasilia(agora());
  await db.gravarConferencia(dia, linhas);
  return { dia, colecoes: linhas.length, diferencas: linhas.filter((l) => l.firestore !== l.espelho).length };
}
