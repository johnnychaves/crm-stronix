// A conta da Stripe para a tela do STRONIX Pay (Johnny, 25/12/2026): os
// pagamentos de um mês, o que está a caminho, os repasses ao banco e o que tem
// dentro de cada repasse. Só lê, e só o gestor (escolha 1 do desenho aprovado:
// o consultor continua em Links e Recorrentes). As ações vêm pelo handlePay:
// - pay-conta { mes }
// - pay-conta-repasse { repasseId }
//
// Quem converte é o src/lib/pay/conta.js. O nome do aluno não vem da Stripe:
// daqui sai só o leadId e o contratoId da parcela, e a tela põe o nome.
import { adminDb } from './_firebaseAdmin.js';
import { refusal } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { captureError } from './_sentry.js';
import { chamarStripe, configDaStripe, motivoDaStripe } from './_stripePay.js';
import { COLECOES, PAY_MSG, abrirPelaEquipe, col } from './_pay.js';
import { ACTIONS, isGestor } from '../src/lib/acesso.js';
import { hojeEmBrasilia } from '../src/lib/financeiro/titulos.js';
import { janelaDaConta, mesDaConta, movimentoDoSaldo, pagamentoDaCobranca, produtoDoCliente, repasseDaStripe, saldoDaStripe } from '../src/lib/pay/conta.js';

export const ACOES_DA_CONTA = Object.freeze(['pay-conta', 'pay-conta-repasse']);
export const CONTA_MSG = Object.freeze({
  soGestor: 'Só o gestor vê a conta do STRONIX Pay.',
  semAcesso: 'A chave da Stripe não deixa ler os pagamentos e os repasses. Confira a chave na Vercel.',
});
// 100 por página, a mais nova primeiro. Passou disso, a tela diz que cortou.
const PAGINAS_MAX = 10;
const ID_REPASSE_RE = /^po_[A-Za-z0-9]{6,64}$/;
const ID_COBRANCA_RE = /^(ch|py)_[A-Za-z0-9]{6,64}$/;
const ID_CLIENTE_RE = /^cus_[A-Za-z0-9]{1,64}$/;
const ID_TITULO_RE = /^[A-Za-z0-9_-]{1,128}$/;

class FalhaDaStripe extends Error {
  constructor(r) { super(`stripe ${r.status}`); this.resposta = r; }
}
async function ler(caminho, opts) {
  const r = await chamarStripe('GET', caminho, null, opts);
  if (!r.ok) throw new FalhaDaStripe(r);
  return r.dados;
}
async function listar(caminho, params, opts) {
  const itens = [];
  let depois = null;
  for (let n = 0; n < PAGINAS_MAX; n += 1) {
    const q = new URLSearchParams({ limit: '100', ...params });
    for (const [k, v] of Object.entries(params)) if (Array.isArray(v)) { q.delete(k); v.forEach((x) => q.append(`${k}[]`, x)); }
    if (depois) q.set('starting_after', depois);
    const pagina = await ler(`${caminho}?${q}`, opts);
    const lista = Array.isArray(pagina?.data) ? pagina.data : [];
    itens.push(...lista);
    if (!pagina?.has_more || !lista.length) return { itens, cortado: false };
    depois = lista.at(-1).id;
  }
  return { itens, cortado: true };
}

// De quem é cada parcela. O id gravado na Stripe pode ser de uma parcela que
// não existe mais: a linha fica sem dono, com a descrição da Stripe.
async function comAParcela(tenantId, linhas) {
  const ids = [...new Set(linhas.map((l) => l.tituloId).filter((id) => ID_TITULO_RE.test(id || '')))];
  const titulos = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const snaps = await adminDb.getAll(...ids.slice(i, i + 100).map((id) => col(tenantId, COLECOES.titulos).doc(id)));
    for (const s of snaps) if (s.exists) titulos.set(s.id, s.data());
  }
  return linhas.map((l) => {
    const t = titulos.get(l.tituloId);
    // Devolver este pagamento reabre a parcela? A que o Pay já devolveu e foi
    // paga de novo não deixa dizer pela linha, e o servidor confere na hora.
    const deixouPaga = l.tipo === 'pagamento' && t?.status === 'pago' && t.recebimento?.porId === 'stripe' && t.pagamentoLink?.status === 'pago'
      && !(l.devolvidoCentavos > 0 && (t.estornos || []).some((e) => e.recebimento?.porId === 'stripe'));
    return { ...l, deixouPaga, leadId: t?.leadId ?? null, contratoId: t?.contratoId ?? null, rotulo: t ? (t.contratoId ? t.rotulo : t.descricao || t.rotulo) ?? null : null };
  });
}

// A devolução e a contestação só dizem a cobrança: a parcela e a origem saem
// dela. `cobrancas` são as já lidas; as que faltam são buscadas uma a uma.
const BUSCAS_MAX = 20;
async function comACobranca(movimentos, cobrancas, opts) {
  const porId = new Map(cobrancas.map((c) => [c.id, c]));
  const faltam = [...new Set(movimentos.map((m) => m.cobrancaId).filter((id) => ID_COBRANCA_RE.test(id || '') && !porId.has(id)))].slice(0, BUSCAS_MAX);
  await Promise.all(faltam.map(async (id) => {
    const r = await chamarStripe('GET', `/charges/${id}?expand[]=customer&expand[]=balance_transaction`, null, opts);
    const p = r.ok ? pagamentoDaCobranca(r.dados) : null;
    if (p) porId.set(id, p);
  }));
  return movimentos.map((m) => {
    const c = porId.get(m.cobrancaId);
    return { ...m, tituloId: c?.tituloId ?? null, via: c?.via ?? null, forma: c?.forma ?? null, descricao: c?.descricao || m.descricao };
  });
}

export async function contaDoMes({ tenantId, mes: pedido, agora = new Date(), opts }) {
  const hoje = hojeEmBrasilia(agora);
  const mes = mesDaConta(pedido, hoje);
  const j = janelaDaConta(mes, hoje);
  const criado = { 'created[gte]': String(j.de), 'created[lt]': String(j.ate) };
  const [cobrancasQ, saldoQ, devolucoesQ, repassesQ, saldo] = await Promise.all([
    listar('/charges', { ...criado, expand: ['data.balance_transaction', 'data.customer'] }, opts),
    listar('/balance_transactions', criado, opts),
    listar('/refunds', criado, opts),
    listar('/payouts', { 'arrival_date[gte]': String(j.chegaDe), 'arrival_date[lt]': String(j.chegaAte), expand: ['data.destination'] }, opts),
    j.atual ? ler('/balance', opts) : null,
  ]);
  const pagamentos = cobrancasQ.itens.map((c) => pagamentoDaCobranca(c)).filter(Boolean);
  // O movimento diz a devolução (re_) ou a contestação (dp_); a cobrança delas
  // sai da lista de devoluções e da própria cobrança.
  const cobrancaDe = new Map([
    ...devolucoesQ.itens.map((r) => [r.id, typeof r.charge === 'string' ? r.charge : r.charge?.id]),
    ...cobrancasQ.itens.filter((c) => c.dispute).map((c) => [typeof c.dispute === 'string' ? c.dispute : c.dispute.id, c.id]),
  ]);
  const soltos = saldoQ.itens.map(movimentoDoSaldo).filter(Boolean).map((m) => ({ ...m, cobrancaId: m.cobrancaId || cobrancaDe.get(m.fonteId) || null }));
  const movimentos = await comACobranca(soltos, pagamentos, opts);
  const doMes = (l) => l.dia?.startsWith(mes);
  const querem = [...pagamentos, ...movimentos].filter((l) => doMes(l) || (j.atual && l.aCaminho));
  const linhas = await comAParcela(tenantId, querem);
  return {
    mes,
    hoje,
    atual: j.atual,
    ambiente: configDaStripe(opts?.env)?.ambiente ?? null,
    lidoEm: agora.toISOString(),
    pagamentos: linhas.filter((l) => l.tipo === 'pagamento' && doMes(l)),
    movimentos: linhas.filter((l) => l.tipo !== 'pagamento' && doMes(l)),
    aCaminho: j.atual ? linhas.filter((l) => l.aCaminho) : [],
    repasses: repassesQ.itens.map(repasseDaStripe).filter(Boolean),
    saldo: saldo ? saldoDaStripe(saldo) : null,
    cortado: cobrancasQ.cortado || saldoQ.cortado,
  };
}

// O que tem dentro de um repasse. A Stripe só separa os pagamentos do repasse
// automático, que é o único que existe no Brasil.
export async function dentroDoRepasse({ tenantId, repasseId, opts }) {
  const { itens, cortado } = await listar('/balance_transactions', { payout: repasseId, expand: ['data.source'] }, opts);
  const daGestao = (c) => Boolean(c?.metadata?.tituloId);
  const cobranca = (bt) => (bt.type === 'charge' || bt.type === 'payment') && bt.source && typeof bt.source === 'object';
  // A assinatura do app não tem parcela: o cliente na Stripe diz de qual é.
  const clientes = [...new Set(itens.filter((bt) => cobranca(bt) && !daGestao(bt.source)).map((bt) => bt.source.customer).filter((id) => ID_CLIENTE_RE.test(id || '')))].slice(0, BUSCAS_MAX);
  const produtos = new Map(await Promise.all(clientes.map(async (id) => {
    const r = await chamarStripe('GET', `/customers/${id}`, null, opts);
    return [id, r.ok ? produtoDoCliente(r.dados) : null];
  })));
  const pagamentos = itens.filter(cobranca).map((bt) => pagamentoDaCobranca(bt.source, { bt, produto: produtos.get(bt.source.customer) ?? null })).filter(Boolean);
  const movimentos = await comACobranca(itens.map(movimentoDoSaldo).filter(Boolean), pagamentos, opts);
  const linhas = await comAParcela(tenantId, [...pagamentos, ...movimentos]);
  return { repasseId, itens: linhas, cortado };
}

export async function handleConta(req, res, { opts, agora = new Date() } = {}) {
  const aberto = await abrirPelaEquipe(req, ACTIONS.TELA_FINANCEIRO);
  if (aberto.refusal) return responder(res, aberto.refusal);
  if (!isGestor(aberto.quem)) return responder(res, refusal(403, 'so_gestor', CONTA_MSG.soGestor));
  if (!configDaStripe(opts?.env)) return responder(res, refusal(503, 'sem_chave', PAY_MSG.semChave));
  const { tenantId } = aberto;
  res.setHeader?.('Cache-Control', 'no-store');
  try {
    if (req.body?.action === 'pay-conta') return res.status(200).json(await contaDoMes({ tenantId, mes: req.body?.mes, agora, opts }));
    const repasseId = String(req.body?.repasseId || '');
    if (!ID_REPASSE_RE.test(repasseId)) return responder(res, refusal(400, 'dados_invalidos', PAY_MSG.invalido));
    return res.status(200).json(await dentroDoRepasse({ tenantId, repasseId, opts }));
  } catch (err) {
    if (err instanceof FalhaDaStripe) {
      const r = err.resposta;
      console.warn('pay-conta recusado', r.status, r.erro, motivoDaStripe(r.dados));
      if (r.status === 401) return responder(res, refusal(502, 'chave_recusada', PAY_MSG.chaveRecusada));
      if (r.status === 403) return responder(res, refusal(502, 'sem_acesso', CONTA_MSG.semAcesso));
      return responder(res, refusal(502, 'stripe_fora', PAY_MSG.stripeFora));
    }
    await captureError(err, req);
    return responder(res, refusal(500, 'falhou', PAY_MSG.stripeFora));
  }
}
