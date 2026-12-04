// Cliente REST do Firestore, só de leitura. O fetch e o token vêm de fora,
// para os testes trocarem os dois por falsos.

import { caminhoDaColecao } from './caminhos.js';

const PREFIXO = /^projects\/[^/]+\/databases\/[^/]+\/documents\/?/;

export function segDoNome(nome) {
  return nome.replace(PREFIXO, '').split('/');
}

export function criarFirestore({ projectId, obterToken, fetch: f = fetch, esperar = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const raiz = `projects/${projectId}/databases/(default)/documents`;
  const base = `https://firestore.googleapis.com/v1/${raiz}`;
  const url = (pai, acao) => (pai ? `${base}/${pai}${acao}` : `${base}${acao}`);
  const nomeCompleto = (caminho) => `${raiz}/${caminho}`;

  async function pedir(endereco, corpo, metodo = 'POST') {
    for (let tentativa = 0; ; tentativa++) {
      const token = await obterToken();
      const resp = await f(endereco, {
        method: metodo,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
      });
      if (resp.status === 404 && metodo === 'GET') return null;
      if (resp.ok) return resp.json();
      if ((resp.status === 429 || resp.status >= 500) && tentativa < 2) {
        await esperar(1000 * (tentativa + 1));
        continue;
      }
      throw new Error(`Firestore respondeu ${resp.status}`);
    }
  }

  const doc = (d) => ({
    seg: segDoNome(d.name),
    fields: d.fields || {},
    createTime: d.createTime,
    updateTime: d.updateTime,
  });

  async function listarColecoes(paiDoc) {
    const ids = [];
    let pageToken;
    do {
      const corpo = await pedir(url(paiDoc, ':listCollectionIds'), { pageSize: 300, ...(pageToken ? { pageToken } : {}) });
      ids.push(...(corpo?.collectionIds || []));
      pageToken = corpo?.nextPageToken;
    } while (pageToken);
    return ids.sort();
  }

  // Uma página da coleção, em ordem de nome, depois do documento `depoisDe` (doc_id).
  async function pagina(pai, colecao, depoisDe, limite) {
    const structuredQuery = {
      from: [{ collectionId: colecao }],
      orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
      limit: limite,
    };
    if (depoisDe) {
      structuredQuery.startAt = {
        values: [{ referenceValue: nomeCompleto(`${caminhoDaColecao(pai, colecao)}/${depoisDe}`) }],
        before: false,
      };
    }
    const linhas = await pedir(url(pai, ':runQuery'), { structuredQuery });
    return (linhas || []).filter((l) => l.document).map((l) => doc(l.document));
  }

  // Página dos documentos com `campo` (timestamp) a partir de `desdeIso`,
  // em ordem de campo e nome. `depoisDe` = { valor, docId } do último lido.
  async function paginaDesde(pai, colecao, campo, desdeIso, depoisDe, limite) {
    const structuredQuery = {
      from: [{ collectionId: colecao }],
      where: {
        fieldFilter: {
          field: { fieldPath: campo },
          op: 'GREATER_THAN_OR_EQUAL',
          value: { timestampValue: desdeIso },
        },
      },
      orderBy: [
        { field: { fieldPath: campo }, direction: 'ASCENDING' },
        { field: { fieldPath: '__name__' }, direction: 'ASCENDING' },
      ],
      limit: limite,
    };
    if (depoisDe) {
      structuredQuery.startAt = {
        values: [
          { timestampValue: depoisDe.valor },
          { referenceValue: nomeCompleto(`${caminhoDaColecao(pai, colecao)}/${depoisDe.docId}`) },
        ],
        before: false,
      };
    }
    const linhas = await pedir(url(pai, ':runQuery'), { structuredQuery });
    return (linhas || []).filter((l) => l.document).map((l) => doc(l.document));
  }

  async function contar(pai, colecao) {
    const linhas = await pedir(url(pai, ':runAggregationQuery'), {
      structuredAggregationQuery: {
        structuredQuery: { from: [{ collectionId: colecao }] },
        aggregations: [{ alias: 'n', count: {} }],
      },
    });
    const v = linhas?.[0]?.result?.aggregateFields?.n?.integerValue;
    return Number(v ?? 0);
  }

  async function lerDocumento(caminho) {
    const d = await pedir(`${base}/${caminho}`, undefined, 'GET');
    return d ? doc(d) : null;
  }

  return { listarColecoes, pagina, paginaDesde, contar, lerDocumento };
}
