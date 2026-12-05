// Lista as coleções a copiar: as da raiz, as de cada academia e as que o
// espelho já conhece (para notar a coleção que sumiu do Firestore).

import { colecaoEntra } from './caminhos.js';

export const COM_SUBCOLECOES = ['stronix_comissao_fechamentos'];

async function todosOsDocs(fs, pai, colecao, pagina) {
  const docs = [];
  let depois = null;
  for (;;) {
    const lote = await fs.pagina(pai, colecao, depois, pagina);
    docs.push(...lote);
    if (lote.length < pagina) return docs;
    depois = lote.at(-1).seg.at(-1);
  }
}

export async function descobrir(fs, banco, { pagina = 300 } = {}) {
  const pares = new Map();
  const add = (pai, colecao) => {
    if (colecaoEntra(pai, colecao)) pares.set(`${pai ?? ''}|${colecao}`, { pai, colecao });
  };

  for (const c of await fs.listarColecoes(null)) add(null, c);

  const tenants = new Set(await banco.tenantsNoEspelho());
  for (const d of await todosOsDocs(fs, null, 'tenants', pagina)) tenants.add(d.seg[1]);

  for (const t of [...tenants].sort()) {
    const dados = `artifacts/${t}/public/data`;
    for (const c of await fs.listarColecoes(dados)) add(dados, c);
    const raiz = `tenants/${t}`;
    for (const c of await fs.listarColecoes(raiz)) add(raiz, c);
  }

  for (const p of await banco.paresNoEspelho()) add(p.pai, p.colecao);

  for (const p of [...pares.values()]) {
    if (!COM_SUBCOLECOES.includes(p.colecao)) continue;
    for (const d of await todosOsDocs(fs, p.pai, p.colecao, pagina)) {
      const paiDoc = d.seg.join('/');
      for (const c of await fs.listarColecoes(paiDoc)) add(paiDoc, c);
    }
  }

  return [...pares.values()].sort((a, b) =>
    `${a.pai ?? ''}|${a.colecao}`.localeCompare(`${b.pai ?? ''}|${b.colecao}`));
}
