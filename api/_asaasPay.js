// O cliente do Asaas (API v3) do STRONIX Pay: a cobrança de cada parcela (o
// link que o aluno abre), o cliente que paga, a leitura da cobrança paga e o
// webhook que avisa o pagamento. Johnny, 22/12/2026: o STRONIX Pay sai pelo
// Asaas (o Pagar.me não liberou a API na conta Stone).
//
// A chave mora só na Vercel (PAY_ASAAS_API_KEY), separada da ASAAS_API_KEY que
// cobra a mensalidade das academias (api/_asaas.js), e nunca volta ao
// navegador, a log nem ao Sentry (src/lib/sentryScrub.js mascara o $aact_). A
// chave do sandbox ($aact_hmlg_) fala com o ambiente de testes do Asaas; a de
// produção ($aact_prod_), com o de verdade.
const BASES = Object.freeze({
  teste: 'https://api-sandbox.asaas.com/v3',
  producao: 'https://api.asaas.com/v3',
});
const PRAZO_MS = 15000;
const USER_AGENT = 'stronix-pay';

export const ID_COBRANCA_RE = /^pay_[A-Za-z0-9]{6,64}$/;
export const ID_CLIENTE_RE = /^cus_[A-Za-z0-9]{6,64}$/;
const ID_WEBHOOK_RE = /^[A-Za-z0-9_-]{6,64}$/;

// A configuração lida do ambiente, ou null sem a chave. `ambiente` vai para a
// tela (o selo "Teste") e para o link gravado.
export function configDoAsaas(env = process.env) {
  const chave = String(env.PAY_ASAAS_API_KEY || '').trim();
  if (!/^\$aact_[A-Za-z0-9_+/=:$-]{16,400}$/.test(chave)) return null;
  const ambiente = chave.startsWith('$aact_hmlg_') ? 'teste' : 'producao';
  return { chave, ambiente, base: BASES[ambiente] };
}

// Um pedido ao Asaas. Devolve { ok, status, dados } e nunca lança: falta de
// chave é status 0 com erro 'sem_chave'; rede e prazo são status 0.
export async function chamarAsaas(metodo, caminho, corpo = null, { env = process.env, fetchImpl = fetch } = {}) {
  const cfg = configDoAsaas(env);
  if (!cfg) return { ok: false, status: 0, erro: 'sem_chave', dados: null };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PRAZO_MS);
  try {
    const r = await fetchImpl(`${cfg.base}${caminho}`, {
      method: metodo,
      headers: {
        access_token: cfg.chave,
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        ...(corpo ? { 'Content-Type': 'application/json' } : {}),
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: ctrl.signal,
    });
    let dados = null;
    try { dados = await r.json(); } catch { dados = null; }
    return { ok: r.ok, status: r.status, erro: r.ok ? null : 'asaas', dados };
  } catch (err) {
    return { ok: false, status: 0, erro: err?.name === 'AbortError' ? 'prazo' : 'rede', dados: null };
  } finally {
    clearTimeout(timer);
  }
}

// A frase que o Asaas devolveu numa recusa, curta e sem nada com cara de chave.
export function motivoDoAsaas(dados) {
  const lista = Array.isArray(dados?.errors) ? dados.errors : [];
  const msg = lista.map((e) => [e?.code, e?.description].filter(Boolean).join(': ')).filter(Boolean).join(' | ');
  return msg.replace(/\$aact_[A-Za-z0-9_+/=:$-]+/g, '[chave]').slice(0, 200) || null;
}

// Confere a chave sem criar nada: um cliente, uma página.
export const testarChaveNoAsaas = (opts) => chamarAsaas('GET', '/customers?limit=1', null, opts);

// O cliente que paga, achado pelo CPF ou criado. Um cliente por CPF: o
// responsável de dois irmãos é um cliente só. Devolve { id } ou { erro }.
export async function clienteNoAsaas(dados, opts) {
  const busca = await chamarAsaas('GET', `/customers?cpfCnpj=${encodeURIComponent(dados.cpfCnpj)}&limit=1`, null, opts);
  if (!busca.ok) return { erro: busca };
  const achado = Array.isArray(busca.dados?.data) ? busca.dados.data.find((c) => c && !c.deleted && ID_CLIENTE_RE.test(c.id || '')) : null;
  if (achado) return { id: achado.id };
  const criado = await chamarAsaas('POST', '/customers', dados, opts);
  if (!criado.ok || !ID_CLIENTE_RE.test(criado.dados?.id || '')) return { erro: criado };
  return { id: criado.dados.id };
}

export const criarCobrancaNoAsaas = (corpo, opts) => chamarAsaas('POST', '/payments', corpo, opts);
export const lerCobrancaNoAsaas = (id, opts) => (ID_COBRANCA_RE.test(id || '')
  ? chamarAsaas('GET', `/payments/${id}`, null, opts)
  : Promise.resolve({ ok: false, status: 400, erro: 'id', dados: null }));
// Remove a cobrança que ainda não foi paga (o link deixa de abrir).
export const cancelarCobrancaNoAsaas = (id, opts) => (ID_COBRANCA_RE.test(id || '')
  ? chamarAsaas('DELETE', `/payments/${id}`, null, opts)
  : Promise.resolve({ ok: false, status: 400, erro: 'id', dados: null }));

export const criarWebhookNoAsaas = (corpo, opts) => chamarAsaas('POST', '/webhooks', corpo, opts);
export const removerWebhookNoAsaas = (id, opts) => (ID_WEBHOOK_RE.test(id || '')
  ? chamarAsaas('DELETE', `/webhooks/${id}`, null, opts)
  : Promise.resolve({ ok: false, status: 400, erro: 'id', dados: null }));

// A cobrança criada, do jeito que a Gestão grava: o id e o endereço da fatura.
export function linkDaResposta(dados) {
  const id = String(dados?.id || '');
  const url = String(dados?.invoiceUrl || '');
  if (!ID_COBRANCA_RE.test(id) || !/^https:\/\//.test(url)) return null;
  return { id, url };
}

// Os eventos que dão baixa: o pagamento confirmado (o cartão aprovado, antes
// de o dinheiro cair) e o recebido (Pix, boleto e o cartão quando cai). Os dois
// chegam para o mesmo cartão; o segundo não grava nada.
export const EVENTOS_DO_AVISO = Object.freeze(['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED']);

// O id da cobrança que o aviso diz ter sido paga. O corpo do aviso não é
// confiável: o servidor só usa esse id e lê a cobrança no Asaas com a própria
// chave antes de dar baixa.
export function cobrancaDoAviso(corpo) {
  if (!EVENTOS_DO_AVISO.includes(String(corpo?.event || ''))) return null;
  const id = corpo?.payment?.id;
  return ID_COBRANCA_RE.test(id || '') ? id : null;
}
