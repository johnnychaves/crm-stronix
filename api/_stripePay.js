// O cliente da Stripe do STRONIX Pay: o link de pagamento de cada parcela
// (Payment Link de um uso só), a leitura da sessão paga e o webhook que avisa
// o pagamento. Johnny, 24/12/2026: o STRONIX Pay sai pela Stripe (antes Asaas;
// o Pagar.me não liberou a API na conta Stone).
//
// A chave mora só na Vercel (PAY_STRIPE_SECRET_KEY) e nunca volta ao
// navegador, a log nem ao Sentry (src/lib/sentryScrub.js mascara sk_ e rk_).
// A chave de teste (sk_test_ ou rk_test_) fala com o modo de teste da Stripe;
// a de produção (sk_live_ ou rk_live_), com o de verdade. A API da Stripe
// recebe o corpo em formulário (a=1&b[c]=2), não em JSON.
const BASE = 'https://api.stripe.com/v1';
// A versão fica fixa: sem ela, vale a padrão da conta, que muda sozinha. A
// endive tirou o payment_method_types da sessão e do pagamento (24/12/2026);
// no Payment Link ele continua.
const VERSAO = '2026-12-16.endive';
const PRAZO_MS = 15000;

export const ID_LINK_RE = /^plink_[A-Za-z0-9]{6,64}$/;
export const ID_SESSAO_RE = /^cs_(test|live)_[A-Za-z0-9]{6,200}$/;
const ID_WEBHOOK_RE = /^we_[A-Za-z0-9]{6,64}$/;
const CHAVE_RE = /^(sk|rk)_(test|live)_[A-Za-z0-9]{10,250}$/;
const CHAVE_NO_TEXTO_RE = /\b(sk|rk|whsec)_[A-Za-z0-9_]{8,}/g;

// A configuração lida do ambiente, ou null sem a chave. `ambiente` vai para a
// tela (o selo "Teste") e para o link gravado.
export function configDaStripe(env = process.env) {
  const chave = String(env.PAY_STRIPE_SECRET_KEY || '').trim();
  if (!CHAVE_RE.test(chave)) return null;
  return { chave, ambiente: /^(sk|rk)_test_/.test(chave) ? 'teste' : 'producao' };
}

// O objeto em formulário da Stripe: objetos viram a[b], listas a[0].
// null e undefined ficam de fora.
export function formulario(obj, prefixo = '', saida = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === null || v === undefined) continue;
    const nome = prefixo ? `${prefixo}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => (item !== null && typeof item === 'object' ? formulario(item, `${nome}[${i}]`, saida) : saida.append(`${nome}[${i}]`, String(item))));
    else if (typeof v === 'object') formulario(v, nome, saida);
    else saida.append(nome, String(v));
  }
  return saida;
}

// Um pedido à Stripe. Devolve { ok, status, dados } e nunca lança: falta de
// chave é status 0 com erro 'sem_chave'; rede e prazo são status 0.
export async function chamarStripe(metodo, caminho, corpo = null, { env = process.env, fetchImpl = fetch, idempotencia = null } = {}) {
  const cfg = configDaStripe(env);
  if (!cfg) return { ok: false, status: 0, erro: 'sem_chave', dados: null };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PRAZO_MS);
  try {
    const r = await fetchImpl(`${BASE}${caminho}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${cfg.chave}`,
        Accept: 'application/json',
        'Stripe-Version': VERSAO,
        ...(corpo ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...(idempotencia ? { 'Idempotency-Key': idempotencia } : {}),
      },
      body: corpo ? formulario(corpo).toString() : undefined,
      signal: ctrl.signal,
    });
    let dados = null;
    try { dados = await r.json(); } catch { dados = null; }
    return { ok: r.ok, status: r.status, erro: r.ok ? null : 'stripe', dados };
  } catch (err) {
    return { ok: false, status: 0, erro: err?.name === 'AbortError' ? 'prazo' : 'rede', dados: null };
  } finally {
    clearTimeout(timer);
  }
}

// A frase que a Stripe devolveu numa recusa, curta e sem nada com cara de chave.
export function motivoDaStripe(dados) {
  const e = dados?.error;
  const msg = [e?.code, e?.message].filter(Boolean).join(': ');
  return msg.replace(CHAVE_NO_TEXTO_RE, '[chave]').slice(0, 200) || null;
}

// Verdadeiro quando a Stripe recusou a forma do pedido (campo que não existe
// mais, que falta ou inválido), e não o cartão.
export const pedidoErrado = (r) => r?.status === 400
  && /^parameter_|_no_longer_supported$|^idempotency/.test(String(r.dados?.error?.code || r.dados?.error?.type || ''));

// Confere a chave sem criar nada.
export const testarChaveNaStripe = (opts) => chamarStripe('GET', '/payment_links?limit=1', null, opts);

// Devolve a cobrança inteira ao aluno (api/_payDevolver.js).
export const devolverNaStripe = (corpo, opts) => chamarStripe('POST', '/refunds', corpo, opts);

export const criarLinkNaStripe = (corpo, opts) => chamarStripe('POST', '/payment_links', corpo, opts);
// Desativa o link que ainda não foi pago (ele deixa de abrir).
export const desativarLinkNaStripe = (id, opts) => (ID_LINK_RE.test(id || '')
  ? chamarStripe('POST', `/payment_links/${id}`, { active: false }, opts)
  : Promise.resolve({ ok: false, status: 400, erro: 'id', dados: null }));
// A sessão paga, com o pagamento, a cobrança e a taxa (balance_transaction).
export const lerSessaoNaStripe = (id, opts) => (ID_SESSAO_RE.test(id || '')
  ? chamarStripe('GET', `/checkout/sessions/${id}?expand[]=payment_intent.latest_charge.balance_transaction`, null, opts)
  : Promise.resolve({ ok: false, status: 400, erro: 'id', dados: null }));

// --- O cartão guardado (plano com recorrência) -------------------------------

export const ID_CLIENTE_RE = /^cus_[A-Za-z0-9]{1,200}$/;
export const ID_METODO_RE = /^(pm|card)_[A-Za-z0-9]{1,200}$/;
// A página da Stripe que cobra a parcela e guarda o cartão, ou só o guarda.
export const criarSessaoNaStripe = (corpo, opts) => chamarStripe('POST', '/checkout/sessions', corpo, opts);
// Fecha a página aberta antes, para o aluno não pagar duas.
export const expirarSessaoNaStripe = (id, opts) => (ID_SESSAO_RE.test(id || '')
  ? chamarStripe('POST', `/checkout/sessions/${id}/expire`, null, opts)
  : Promise.resolve({ ok: false, status: 400, erro: 'id', dados: null }));
export const lerSessaoDoCartao = (id, opts) => (ID_SESSAO_RE.test(id || '')
  ? chamarStripe('GET', `/checkout/sessions/${id}?expand[]=payment_intent.latest_charge.balance_transaction&expand[]=setup_intent.payment_method`, null, opts)
  : Promise.resolve({ ok: false, status: 400, erro: 'id', dados: null }));
// A cobrança do mês, sem o aluno na tela. A recusa do banco volta com 402.
export const cobrarNaStripe = (corpo, opts) => chamarStripe('POST', '/payment_intents', corpo, opts);
// Os pagamentos mais novos do cliente, para achar a cobrança que ficou sem resposta.
export const pagamentosDoCliente = (clienteId, opts) => (ID_CLIENTE_RE.test(clienteId || '')
  ? chamarStripe('GET', `/payment_intents?customer=${clienteId}&limit=30&expand[]=data.latest_charge.balance_transaction`, null, opts)
  : Promise.resolve({ ok: false, status: 400, erro: 'id', dados: null }));
// Tira o cartão da Stripe (trocado ou plano encerrado).
export const soltarCartaoNaStripe = (id, opts) => (ID_METODO_RE.test(id || '')
  ? chamarStripe('POST', `/payment_methods/${id}/detach`, null, opts)
  : Promise.resolve({ ok: false, status: 400, erro: 'id', dados: null }));

export const criarWebhookNaStripe = (corpo, opts) => chamarStripe('POST', '/webhook_endpoints', corpo, opts);
export const removerWebhookNaStripe = (id, opts) => (ID_WEBHOOK_RE.test(id || '')
  ? chamarStripe('DELETE', `/webhook_endpoints/${id}`, null, opts)
  : Promise.resolve({ ok: false, status: 400, erro: 'id', dados: null }));

// O link criado, do jeito que a Gestão grava: o id e o endereço.
export function linkDaResposta(dados) {
  const id = String(dados?.id || '');
  const url = String(dados?.url || '');
  if (!ID_LINK_RE.test(id) || !/^https:\/\//.test(url)) return null;
  return { id, url };
}

// Os eventos que dão baixa: a sessão concluída (cartão aprovado ou Pix pago) e
// o pagamento que confirma depois (async_payment_succeeded). Os dois podem
// chegar para a mesma sessão; o segundo não grava nada.
export const EVENTOS_DO_AVISO = Object.freeze(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);

// O id da sessão que o aviso diz ter sido paga. O corpo do aviso não é
// confiável: o servidor só usa esse id e lê a sessão na Stripe com a própria
// chave antes de dar baixa.
export function sessaoDoAviso(corpo) {
  if (!EVENTOS_DO_AVISO.includes(String(corpo?.type || ''))) return null;
  const id = corpo?.data?.object?.id;
  return ID_SESSAO_RE.test(id || '') ? id : null;
}
