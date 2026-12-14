// O leitor facial Intelbras na rede da academia. Os modelos de linha alta
// (SS 3530, SS 5530 e irmãos) respondem a uma API HTTP com autenticação
// Digest: o pedido sem senha volta 401 com o desafio, e o segundo leva a
// resposta calculada. Abrir a porta é o openDoor do accessControl.cgi; o nome
// do aparelho vem do magicBox.cgi. Isto ainda precisa do teste de bancada na
// academia: sem leitor configurado, ou se ele recusar, a liberação à mão só
// fica registrada e a recepção libera pela Next Fit, como hoje.
import { createHash, randomBytes } from 'node:crypto';

const TEMPO_MS = 4000;
const md5 = (t) => createHash('md5').update(t).digest('hex');

// Lê o cabeçalho WWW-Authenticate: Digest realm="...", nonce="...", qop="auth".
export function lerDesafio(cabecalho) {
  const texto = String(cabecalho ?? '');
  if (!/^\s*Digest\s/i.test(texto)) return null;
  const campos = {};
  for (const m of texto.replace(/^\s*Digest\s+/i, '').matchAll(/(\w+)=(?:"([^"]*)"|([^\s,]+))/g)) {
    campos[m[1].toLowerCase()] = m[2] ?? m[3];
  }
  if (!campos.realm || !campos.nonce) return null;
  const qop = (campos.qop || '').split(',').map((q) => q.trim()).includes('auth') ? 'auth' : null;
  return { realm: campos.realm, nonce: campos.nonce, opaque: campos.opaque ?? null, qop, algoritmo: (campos.algorithm || 'MD5').toUpperCase() };
}

// O cabeçalho Authorization da segunda tentativa (RFC 7616, MD5, qop=auth).
export function montarDigest({ usuario, senha, metodo, uri, desafio, cnonce, nc = '00000001' }) {
  const ha1 = md5(`${usuario}:${desafio.realm}:${senha}`);
  const ha2 = md5(`${metodo}:${uri}`);
  const resposta = desafio.qop
    ? md5(`${ha1}:${desafio.nonce}:${nc}:${cnonce}:${desafio.qop}:${ha2}`)
    : md5(`${ha1}:${desafio.nonce}:${ha2}`);
  const partes = [
    `username="${usuario}"`, `realm="${desafio.realm}"`, `nonce="${desafio.nonce}"`, `uri="${uri}"`, `response="${resposta}"`, 'algorithm=MD5',
  ];
  if (desafio.qop) partes.push(`qop=${desafio.qop}`, `nc=${nc}`, `cnonce="${cnonce}"`);
  if (desafio.opaque) partes.push(`opaque="${desafio.opaque}"`);
  return `Digest ${partes.join(', ')}`;
}

export const CAMINHO_ABRIR = '/cgi-bin/accessControl.cgi?action=openDoor&channel=1&Type=Remote';
export const CAMINHO_INFO = '/cgi-bin/magicBox.cgi?action=getDeviceType';

// Nunca lança. Devolve { ok, status, texto } ou { ok: false, erro }.
export function criarLeitor({ ip, porta = 80, usuario, senha, fetch = globalThis.fetch, cnonce = () => randomBytes(8).toString('hex') }) {
  const base = `http://${ip}${porta === 80 ? '' : `:${porta}`}`;
  async function pedir(caminho) {
    if (!ip) return { ok: false, erro: 'sem_leitor' };
    try {
      const primeiro = await fetch(base + caminho, { signal: AbortSignal.timeout(TEMPO_MS) });
      let res = primeiro;
      if (primeiro.status === 401) {
        const desafio = lerDesafio(primeiro.headers.get('www-authenticate'));
        if (!desafio) return { ok: false, erro: 'acesso', status: 401 };
        const authorization = montarDigest({ usuario, senha: senha ?? '', metodo: 'GET', uri: caminho, desafio, cnonce: cnonce() });
        res = await fetch(base + caminho, { headers: { authorization }, signal: AbortSignal.timeout(TEMPO_MS) });
      }
      const texto = (await res.text().catch(() => '')).slice(0, 500);
      if (res.status === 401) return { ok: false, erro: 'acesso', status: 401 };
      if (!res.ok) return { ok: false, erro: 'recusou', status: res.status };
      return { ok: true, status: res.status, texto };
    } catch {
      return { ok: false, erro: 'rede' };
    }
  }
  return {
    async abrir() {
      const r = await pedir(CAMINHO_ABRIR);
      return r.ok && /\bOK\b/i.test(r.texto) ? { ok: true } : { ok: false, erro: r.ok ? 'recusou' : r.erro };
    },
    async info() {
      const r = await pedir(CAMINHO_INFO);
      if (!r.ok) return { ok: false, erro: r.erro };
      const modelo = /type=(.+)/i.exec(r.texto)?.[1]?.trim() || null;
      return { ok: true, modelo };
    },
  };
}

// O texto para a tela de cada falha.
export const FALHAS_DO_LEITOR = {
  sem_leitor: 'O leitor facial ainda não foi configurado neste computador.',
  rede: 'Não achei o leitor facial na rede. Confira se ele está ligado e o endereço.',
  acesso: 'O leitor recusou o usuário ou a senha.',
  recusou: 'O leitor não aceitou o comando de abrir.',
};
