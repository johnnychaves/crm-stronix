// Cliente mínimo da API REST do Firestore, só leitura, com a conta de serviço
// do segredo FIREBASE_LEITURA_JSON (papel Cloud Datastore Viewer).
// Usa só fetch e WebCrypto: roda no Deno e no Node. `fetch` é injetável nos testes.

const ESCOPO = 'https://www.googleapis.com/auth/datastore';
const API = 'https://firestore.googleapis.com/v1';

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const b64urlTexto = (s) => b64url(new TextEncoder().encode(s));

async function assinar(pem, dados) {
  const corpo = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(corpo), (c) => c.charCodeAt(0));
  const chave = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(dados)));
}

export function clienteFirestore(conta, { fetch: f = fetch, agora = () => Date.now() } = {}) {
  if (!conta?.client_email || !conta?.private_key || !conta?.project_id) {
    throw new Error('FIREBASE_LEITURA_JSON sem client_email, private_key ou project_id');
  }
  const raiz = `projects/${conta.project_id}/databases/(default)/documents`;
  const tokenUri = conta.token_uri || 'https://oauth2.googleapis.com/token';
  let token = null;
  let expira = 0;

  async function pegarToken() {
    if (token && agora() < expira - 60_000) return token;
    const s = Math.floor(agora() / 1000);
    const cab = b64urlTexto(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const carga = b64urlTexto(JSON.stringify({ iss: conta.client_email, scope: ESCOPO, aud: tokenUri, iat: s, exp: s + 3600 }));
    const jwt = `${cab}.${carga}.${await assinar(conta.private_key, `${cab}.${carga}`)}`;
    const r = await f(tokenUri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${jwt}`,
    });
    if (!r.ok) throw new Error(`token do Google recusado (${r.status})`);
    const j = await r.json();
    token = j.access_token;
    expira = agora() + (j.expires_in || 3600) * 1000;
    return token;
  }

  // Nunca põe corpo de resposta no erro: pode trazer dado de aluno.
  async function post(caminho, corpo) {
    const r = await f(`${API}/${caminho}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await pegarToken()}`, 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    if (!r.ok) throw new Error(`Firestore ${caminho.split(':').pop()} falhou (${r.status})`);
    return r.json();
  }

  return {
    raiz,

    // Ids das subcoleções de um documento ('' é a raiz).
    async colecoesDe(docPath = '') {
      const ids = [];
      let pageToken;
      do {
        const alvo = docPath ? `${raiz}/${docPath}` : raiz;
        const j = await post(`${alvo}:listCollectionIds`, { pageSize: 300, ...(pageToken ? { pageToken } : {}) });
        ids.push(...(j.collectionIds || []));
        pageToken = j.nextPageToken;
      } while (pageToken);
      return ids;
    },

    // Uma página do grupo de coleções, em ordem de caminho, depois de `depois`
    // (caminho relativo do último documento lido). Devolve os documentos crus.
    async pagina(colecao, depois, limite) {
      const q = {
        from: [{ collectionId: colecao, allDescendants: true }],
        orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
        limit: limite,
      };
      if (depois) q.startAt = { values: [{ referenceValue: `${raiz}/${depois}` }], before: false };
      const j = await post(`${raiz}:runQuery`, { structuredQuery: q });
      return (Array.isArray(j) ? j : []).filter((x) => x.document).map((x) => x.document);
    },

    // Quantos documentos tem a coleção `pai/colecao` (contagem do servidor).
    async contar(pai, colecao) {
      const alvo = pai ? `${raiz}/${pai}` : raiz;
      const j = await post(`${alvo}:runAggregationQuery`, {
        structuredAggregationQuery: {
          structuredQuery: { from: [{ collectionId: colecao }] },
          aggregations: [{ alias: 'n', count: {} }],
        },
      });
      const v = (Array.isArray(j) ? j : []).find((x) => x.result)?.result?.aggregateFields?.n?.integerValue;
      if (v == null) throw new Error('Firestore count sem resultado');
      return Number(v);
    },
  };
}
