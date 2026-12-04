import { describe, it, expect } from 'vitest';
import { criarFirestore, segDoNome } from './firestore.js';

const RAIZ = 'projects/p/databases/(default)/documents';
const resposta = (corpo, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => corpo });

function falso(respostas) {
  const pedidos = [];
  const f = async (url, init) => {
    pedidos.push({ url, init, corpo: init.body ? JSON.parse(init.body) : undefined });
    const r = respostas.shift();
    return typeof r === 'function' ? r(url, init) : r;
  };
  const fs = criarFirestore({ projectId: 'p', obterToken: async () => 'tk', fetch: f, esperar: async () => {} });
  return { fs, pedidos };
}

describe('segDoNome', () => {
  it('tira o prefixo do projeto', () => {
    expect(segDoNome(`${RAIZ}/artifacts/t1/public/data/stronix_leads/a`)).toEqual([
      'artifacts', 't1', 'public', 'data', 'stronix_leads', 'a',
    ]);
  });
});

describe('criarFirestore', () => {
  it('lista coleções em páginas e ordena', async () => {
    const { fs, pedidos } = falso([
      resposta({ collectionIds: ['b'], nextPageToken: 'x' }),
      resposta({ collectionIds: ['a'] }),
    ]);
    expect(await fs.listarColecoes('artifacts/t1/public/data')).toEqual(['a', 'b']);
    expect(pedidos[0].url).toBe(`https://firestore.googleapis.com/v1/${RAIZ}/artifacts/t1/public/data:listCollectionIds`);
    expect(pedidos[1].corpo.pageToken).toBe('x');
    expect(pedidos[0].init.headers.authorization).toBe('Bearer tk');
  });

  it('lista as coleções da raiz sem barra a mais', async () => {
    const { fs, pedidos } = falso([resposta({ collectionIds: ['tenants'] })]);
    await fs.listarColecoes(null);
    expect(pedidos[0].url).toBe(`https://firestore.googleapis.com/v1/${RAIZ}:listCollectionIds`);
  });

  it('pagina em ordem de nome a partir do último documento', async () => {
    const { fs, pedidos } = falso([
      resposta([
        { document: { name: `${RAIZ}/tenants/t2`, fields: { a: { integerValue: '1' } }, createTime: 'c', updateTime: 'u' } },
        { readTime: 'x' },
      ]),
    ]);
    const docs = await fs.pagina(null, 'tenants', 't1', 300);
    expect(docs).toEqual([{ seg: ['tenants', 't2'], fields: { a: { integerValue: '1' } }, createTime: 'c', updateTime: 'u' }]);
    const q = pedidos[0].corpo.structuredQuery;
    expect(q.limit).toBe(300);
    expect(q.startAt).toEqual({ values: [{ referenceValue: `${RAIZ}/tenants/t1` }], before: false });
  });

  it('pagina por data com o desempate pelo nome', async () => {
    const { fs, pedidos } = falso([resposta([])]);
    await fs.paginaDesde('artifacts/t1/public/data', 'stronix_interactions', 'createdAt', '2026-12-04T00:00:00Z', { valor: '2026-12-04T01:00:00Z', docId: 'z' }, 500);
    const q = pedidos[0].corpo.structuredQuery;
    expect(q.where.fieldFilter.op).toBe('GREATER_THAN_OR_EQUAL');
    expect(q.startAt.values[1].referenceValue).toBe(`${RAIZ}/artifacts/t1/public/data/stronix_interactions/z`);
  });

  it('conta pela agregação', async () => {
    const { fs } = falso([resposta([{ result: { aggregateFields: { n: { integerValue: '42' } } } }])]);
    expect(await fs.contar('artifacts/t1/public/data', 'stronix_leads')).toBe(42);
  });

  it('tenta de novo no 429 e no 5xx, e desiste depois de três vezes', async () => {
    const um = falso([resposta({}, 503), resposta({ collectionIds: ['x'] })]);
    expect(await um.fs.listarColecoes(null)).toEqual(['x']);
    const dois = falso([resposta({}, 429), resposta({}, 500), resposta({}, 500)]);
    await expect(dois.fs.listarColecoes(null)).rejects.toThrow('Firestore respondeu 500');
  });

  it('documento que não existe volta null', async () => {
    const { fs } = falso([resposta({}, 404)]);
    expect(await fs.lerDocumento('tenants/zz')).toBeNull();
  });
});
