// O cliente do Pagar.me (API v5) do STRONIX Pay: link de pagamento da parcela
// e a leitura do pedido pago. Levantamento:
// https://claude.ai/artifact/AQ1FBEyL8nJXx18dJQC69Q ; proposta:
// https://claude.ai/artifact/DtJCTn6Nv4ntQtc9QQiWcU .
//
// A chave secreta mora só na Vercel (PAGARME_SECRET_KEY) e nunca volta ao
// navegador, a log nem ao Sentry (api/_sentry.js e src/lib/sentryScrub.js
// mascaram o sk_). A chave de teste (sk_test_) fala com o ambiente de testes do
// Pagar.me; a de produção, com o de verdade.
const BASES = Object.freeze({
  teste: 'https://sdx-api.pagar.me/core/v5',
  producao: 'https://api.pagar.me/core/v5',
});
const PRAZO_MS = 15000;

export const ID_LINK_RE = /^pl_[A-Za-z0-9]{8,64}$/;
export const ID_PEDIDO_RE = /^or_[A-Za-z0-9]{8,64}$/;

// A configuração lida do ambiente, ou null sem a chave. `ambiente` vai para a
// tela (o selo "Teste") e para o link gravado.
export function configDoPagarme(env = process.env) {
  const chave = String(env.PAGARME_SECRET_KEY || '').trim();
  if (!/^sk_[A-Za-z0-9_]{8,200}$/.test(chave)) return null;
  const ambiente = chave.startsWith('sk_test_') ? 'teste' : 'producao';
  return { chave, ambiente, base: BASES[ambiente] };
}

// Um pedido ao Pagar.me. Devolve { ok, status, dados } e nunca lança: falta de
// chave é status 0 com erro 'sem_chave'; rede e prazo são status 0.
export async function chamarPagarme(metodo, caminho, corpo = null, { env = process.env, fetchImpl = fetch } = {}) {
  const cfg = configDoPagarme(env);
  if (!cfg) return { ok: false, status: 0, erro: 'sem_chave', dados: null };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PRAZO_MS);
  try {
    const r = await fetchImpl(`${cfg.base}${caminho}`, {
      method: metodo,
      headers: {
        Authorization: `Basic ${Buffer.from(`${cfg.chave}:`).toString('base64')}`,
        Accept: 'application/json',
        ...(corpo ? { 'Content-Type': 'application/json' } : {}),
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: ctrl.signal,
    });
    let dados = null;
    try { dados = await r.json(); } catch { dados = null; }
    return { ok: r.ok, status: r.status, erro: r.ok ? null : 'pagarme', dados };
  } catch (err) {
    return { ok: false, status: 0, erro: err?.name === 'AbortError' ? 'prazo' : 'rede', dados: null };
  } finally {
    clearTimeout(timer);
  }
}

export const criarLinkNoPagarme = (corpo, opts) => chamarPagarme('POST', '/paymentlinks', corpo, opts);
export const lerPedidoNoPagarme = (id, opts) => (ID_PEDIDO_RE.test(id || '')
  ? chamarPagarme('GET', `/orders/${id}`, null, opts)
  : Promise.resolve({ ok: false, status: 400, erro: 'id', dados: null }));
export const cancelarLinkNoPagarme = (id, opts) => (ID_LINK_RE.test(id || '')
  ? chamarPagarme('PATCH', `/paymentlinks/${id}/cancel`, null, opts)
  : Promise.resolve({ ok: false, status: 400, erro: 'id', dados: null }));
// Confere a chave sem criar nada: a lista de pedidos, um por página.
export const testarChaveNoPagarme = (opts) => chamarPagarme('GET', '/orders?page=1&size=1', null, opts);

// O link criado, do jeito que a Gestão grava: o id e o endereço de pagar.
export function linkDaResposta(dados) {
  const id = String(dados?.id || '');
  const url = String(dados?.url || '');
  if (!ID_LINK_RE.test(id) || !/^https:\/\//.test(url)) return null;
  return { id, url };
}

// O pedido do aviso (webhook): o id do pedido que o aviso diz ter sido pago.
// O corpo do aviso não é confiável: o servidor só usa esse id e lê o pedido no
// Pagar.me com a própria chave antes de dar baixa.
export function pedidoDoAviso(corpo) {
  const tipo = String(corpo?.type || '');
  if (tipo !== 'order.paid' && tipo !== 'charge.paid') return null;
  const id = tipo === 'order.paid' ? corpo?.data?.id : corpo?.data?.order?.id;
  return ID_PEDIDO_RE.test(String(id || '')) ? String(id) : null;
}
