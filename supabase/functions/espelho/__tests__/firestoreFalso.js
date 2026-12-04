// Firestore falso para os testes: responde às mesmas rotas REST que a
// função usa (token, listCollectionIds, runQuery em grupo, runAggregationQuery).
// `docs` é um Map de caminho relativo → { fields, createTime, updateTime }.

export const PROJETO = 'teste-espelho';
const RAIZ = `projects/${PROJETO}/databases/(default)/documents`;

export async function contaDeTeste() {
  const par = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify']);
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', par.privateKey));
  const b64 = btoa(String.fromCharCode(...der)).replace(/(.{64})/g, '$1\n');
  return { project_id: PROJETO, client_email: 'leitura@teste.iam', private_key: `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----\n` };
}

export function firestoreFalso(docs, { falhar = () => false } = {}) {
  const chamadas = [];
  const doc = (p) => ({ name: `${RAIZ}/${p}`, ...docs.get(p) });
  const fetch = async (url, init) => {
    const rota = url.includes('oauth2') ? 'token' : url.split(':').pop();
    chamadas.push(rota);
    if (falhar(rota)) return new Response('{"erro":"dado de aluno aqui"}', { status: 503 });
    if (rota === 'token') return Response.json({ access_token: 'tok', expires_in: 3600 });
    const corpo = JSON.parse(init.body);
    const alvo = url.split('/documents')[1].split(':')[0].replace(/^\//, '');
    const seg = [...docs.keys()].map((p) => p.split('/'));
    if (rota === 'listCollectionIds') {
      const n = alvo ? alvo.split('/').length : 0;
      const ids = new Set(seg.filter((s) => s.length > n && s.slice(0, n).join('/') === alvo).map((s) => s[n]));
      return Response.json({ collectionIds: [...ids] });
    }
    if (rota === 'runQuery') {
      const q = corpo.structuredQuery;
      const depois = q.startAt?.values[0].referenceValue.slice(RAIZ.length + 1);
      const nomes = [...docs.keys()].filter((p) => p.split('/').at(-2) === q.from[0].collectionId).sort();
      const fatia = nomes.filter((p) => !depois || p > depois).slice(0, q.limit);
      return Response.json(fatia.length ? fatia.map((p) => ({ document: doc(p) })) : [{ readTime: 'x' }]);
    }
    if (rota === 'runAggregationQuery') {
      const id = corpo.structuredAggregationQuery.structuredQuery.from[0].collectionId;
      const pai = alvo ? `${alvo}/` : '';
      const n = [...docs.keys()].filter((p) => p.startsWith(pai) && p.slice(pai.length).split('/').length === 2
        && p.slice(pai.length).split('/')[0] === id).length;
      return Response.json([{ result: { aggregateFields: { n: { integerValue: String(n) } } } }]);
    }
    return new Response('rota', { status: 404 });
  };
  return { fetch, chamadas };
}

// Documento simples no formato REST.
export function d(campos, updateTime = '2026-12-04T06:00:00.5Z') {
  const fields = {};
  for (const [k, v] of Object.entries(campos)) {
    fields[k] = typeof v === 'number' ? { integerValue: String(v) } : { stringValue: String(v) };
  }
  return { fields, createTime: '2026-01-01T00:00:00Z', updateTime };
}
