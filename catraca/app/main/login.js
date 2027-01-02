// O login do gestor no próprio programa (Johnny, 14/12/2026: "Será o login de
// gestor"). Usa o mesmo login do Gestão: e-mail e senha conferidos no Firebase
// Auth pela API REST, que devolve o ID token. A senha nunca é guardada; o token
// só vive durante a ligação ou a abertura das Configurações.
// A apiKey de Firebase Web não é segredo (é a mesma que vai no site).
export const FIREBASE_API_KEY = 'AIzaSyC641_wb--R8B4SklAIQjXWSLp8egz9U-E';
const TEMPO_MS = 20_000;

const FALHAS_DO_LOGIN = {
  INVALID_LOGIN_CREDENTIALS: 'E-mail ou senha não conferem.',
  INVALID_PASSWORD: 'E-mail ou senha não conferem.',
  EMAIL_NOT_FOUND: 'E-mail ou senha não conferem.',
  INVALID_EMAIL: 'Esse e-mail não parece certo.',
  USER_DISABLED: 'Esse acesso está desligado.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Muitas tentativas. Espere alguns minutos e tente de novo.',
};

// { idToken } ou { erro }.
export async function entrarComoGestor({ email, senha, fetch = globalThis.fetch, apiKey = FIREBASE_API_KEY }) {
  const e = typeof email === 'string' ? email.trim() : '';
  if (!e || typeof senha !== 'string' || !senha) return { erro: 'Digite o e-mail e a senha do Gestão.' };
  let res;
  try {
    res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: e, password: senha, returnSecureToken: true }),
      signal: AbortSignal.timeout(TEMPO_MS),
    });
  } catch {
    return { erro: 'Sem internet. Para ligar o computador, a internet precisa estar funcionando.' };
  }
  const json = await res.json().catch(() => null);
  if (res.ok && typeof json?.idToken === 'string') return { idToken: json.idToken };
  const codigo = String(json?.error?.message || '').split(' ')[0];
  return { erro: FALHAS_DO_LOGIN[codigo] || 'Não deu para entrar agora. Tente de novo.' };
}

// Chama uma ação do gestor no Gestão com o ID token. { ok, corpo } ou { erro }.
export async function pedirComoGestor({ endereco, idToken, action, corpo = {}, fetch = globalThis.fetch }) {
  let res;
  try {
    res = await fetch(new URL('/api/zap', endereco), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ action, ...corpo }),
      signal: AbortSignal.timeout(TEMPO_MS),
    });
  } catch {
    return { erro: 'Sem internet agora. Tente de novo.' };
  }
  const json = await res.json().catch(() => null);
  if (res.ok && json?.ok === true) return { ok: true, corpo: json };
  if (res.status === 401 || res.status === 403) {
    return { erro: json?.error === 'modulo_desligado' ? 'O STRONIX Gestão não está ligado nesta academia.' : 'Esse login não pode ligar a catraca. Entre com o login do gestor.' };
  }
  return { erro: typeof json?.message === 'string' ? json.message : 'Não deu para falar com o Gestão agora. Tente de novo.' };
}

// Liga este computador à academia. { ligacao: { tenant, academia, aparelhoId, chave, nome, modo } } ou { erro }.
export async function ligarComputador({ endereco, email, senha, nome, modo, fetch = globalThis.fetch }) {
  const login = await entrarComoGestor({ email, senha, fetch });
  if (login.erro) return login;
  const r = await pedirComoGestor({ endereco, idToken: login.idToken, action: 'catraca-aparelho-ligar', corpo: { nome, modo }, fetch });
  if (r.erro) return r;
  const { tenant, academia, aparelhoId, chave } = r.corpo;
  return { ligacao: { tenant, academia, aparelhoId, chave, nome: r.corpo.nome, modo: r.corpo.modo } };
}

// Confere que quem quer mexer nas Configurações é o gestor desta academia: o
// servidor só responde ao gestor, e a lista dele precisa ter este computador.
export async function conferirGestor({ endereco, aparelhoId, email, senha, fetch = globalThis.fetch }) {
  const login = await entrarComoGestor({ email, senha, fetch });
  if (login.erro) return login;
  const r = await pedirComoGestor({ endereco, idToken: login.idToken, action: 'catraca-aparelhos', fetch });
  if (r.erro) return r;
  const este = (r.corpo.aparelhos || []).find((a) => a.id === aparelhoId);
  if (!este) return { erro: 'Esse login é de outra academia.' };
  if (este.revogado) return { erro: 'Este computador foi desligado no Gestão. Ligue de novo.' };
  return { ok: true };
}
