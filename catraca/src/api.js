// Os pedidos ao Stronilead: POST <endereco>/api/zap, com a chave no cabeçalho
// x-catraca-key. Nunca lança: sem rede ou com recusa, devolve { ok: false, tipo },
// e quem chama decide quanto esperar.
const TEMPO_MAXIMO_MS = 20_000;

function tipoDaRecusa(status) {
  if (status === 429) return 'limite';
  if (status === 401 || status === 403) return 'acesso';
  if (status >= 500) return 'servidor';
  return 'pedido';
}

export function criarApi({ endereco, tenant, chave, fetch = globalThis.fetch }) {
  const url = new URL('/api/zap', endereco);
  return async function chamar(action, corpo) {
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-catraca-key': chave },
        body: JSON.stringify({ action, tenant, ...corpo }),
        signal: AbortSignal.timeout(TEMPO_MAXIMO_MS),
      });
    } catch {
      return { ok: false, tipo: 'rede', status: 0, erro: null, campo: null };
    }
    const json = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, status: res.status, corpo: json };
    return { ok: false, tipo: tipoDaRecusa(res.status), status: res.status, erro: json?.error ?? null, campo: json?.field ?? null };
  };
}

// Quanto esperar antes de tentar de novo. Rede e servidor: 30 s, dobrando a cada
// tentativa, até 15 min. Limite por hora: 10 min. Chave ou academia recusada:
// 30 min (a fila fica guardada até o Johnny resolver na tela).
export function esperaDepois(tipo, tentativas) {
  if (tipo === 'limite') return 600_000;
  if (tipo === 'acesso') return 1_800_000;
  return Math.min(30_000 * 2 ** tentativas, 900_000);
}
