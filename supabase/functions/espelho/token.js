// Token de acesso do Google para a conta de serviço só de leitura.
// A conta vem do segredo FIREBASE_LEITURA_JSON (nunca é gravada nem registrada).
// Funciona no Deno e no Node 20+, pelo WebCrypto.

const ESCOPO = 'https://www.googleapis.com/auth/datastore';
const URL_TOKEN = 'https://oauth2.googleapis.com/token';

function base64url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const texto = (obj) => base64url(new TextEncoder().encode(JSON.stringify(obj)));

function pemParaBytes(pem) {
  const corpo = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(corpo);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function assinarJwt(conta, agoraSeg) {
  const chave = await crypto.subtle.importKey(
    'pkcs8',
    pemParaBytes(conta.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const cabecalho = texto({ alg: 'RS256', typ: 'JWT' });
  const carga = texto({
    iss: conta.client_email,
    scope: ESCOPO,
    aud: conta.token_uri || URL_TOKEN,
    iat: agoraSeg,
    exp: agoraSeg + 3600,
  });
  const dados = `${cabecalho}.${carga}`;
  const assinatura = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(dados));
  return `${dados}.${base64url(new Uint8Array(assinatura))}`;
}

// Devolve uma função que entrega o token, guardado até 5 minutos antes de vencer.
export function criarObterToken({ contaJson, fetch: f = fetch, agora = () => Date.now() }) {
  let conta;
  try {
    conta = JSON.parse(contaJson);
  } catch {
    throw new Error('FIREBASE_LEITURA_JSON não é um JSON válido');
  }
  if (!conta?.client_email || !conta?.private_key || !conta?.project_id) {
    throw new Error('FIREBASE_LEITURA_JSON sem client_email, private_key ou project_id');
  }
  let guardado = null;
  const obter = async () => {
    const ms = agora();
    if (guardado && guardado.vence - 300_000 > ms) return guardado.token;
    const jwt = await assinarJwt(conta, Math.floor(ms / 1000));
    const resp = await f(conta.token_uri || URL_TOKEN, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${jwt}`,
    });
    if (!resp.ok) throw new Error(`token do Google recusado (${resp.status})`);
    const corpo = await resp.json();
    guardado = { token: corpo.access_token, vence: ms + (corpo.expires_in || 3600) * 1000 };
    return guardado.token;
  };
  obter.projectId = conta.project_id;
  return obter;
}
