// O STRONIX Pay do lado do servidor (etapa 1): o link de pagamento da parcela
// pela Stripe e a baixa sozinha quando o aluno paga. Proposta:
// https://claude.ai/artifact/DtJCTn6Nv4ntQtc9QQiWcU (o gateway passou do
// Pagar.me ao Asaas em 22/12/2026 e à Stripe em 24/12/2026). As ações vêm
// pelo POST do api/zap.js (sem função nova na Vercel):
// - pay-situacao, pay-ligar e pay-desligar: Configurações → Conexões → STRONIX
//   Pay (gestor ou cfg.conexoes). Ligar confere a chave na Stripe e cria lá o
//   webhook do aviso, com um segredo no endereço que só o hash fica na academia.
// - pay-link-criar e pay-link-cancelar: quem recebe parcela (fin.receber).
// - pay-conta e pay-conta-repasse: a tela do STRONIX Pay, só o gestor (api/_payConta.js).
// - O aviso da Stripe (POST /api/zap?acao=pay-aviso&academia=<id>&s=<segredo>),
//   sem login: confere o segredo do endereço, e a sessão é lida na Stripe com
//   a chave da Vercel antes de qualquer gravação. A assinatura Stripe-Signature
//   não é conferida porque a função não recebe o corpo cru; a releitura com a
//   chave é o que garante.
//
// Só o servidor grava o `pagamentoLink` da parcela: a regra de stronix_titulos
// fecha as chaves de cada caminho do navegador (hasOnly), então ele não passa.
// A baixa espelha o receberTitulos (src/lib/financeiro/titulosWrites.js) com o
// SDK de administrador, no nome "Stripe". Mudou um, confira o outro
// (payBaixaParidade no api/__tests__/pay.test.js).
import crypto from 'node:crypto';
import { admin, adminDb, verifyRequest } from './_firebaseAdmin.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { refusal } from './_zapLead.js';
import { PATHS, TENANT_RE, colecaoDaAcademia, responder, tenantRef } from './_catracaBase.js';
import { captureError } from './_sentry.js';
import {
  EVENTOS_DO_AVISO, configDaStripe, criarLinkNaStripe, criarWebhookNaStripe, desativarLinkNaStripe, lerSessaoNaStripe,
  linkDaResposta, motivoDaStripe, removerWebhookNaStripe, sessaoDoAviso, testarChaveNaStripe,
} from './_stripePay.js';
import { ACTIONS, alcanceDe, can } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { hojeEmBrasilia, STATUS_TITULO, textoDoRecebimento } from '../src/lib/financeiro/titulos.js';
import { taxaDaLinha, taxaDoRecebimento } from '../src/lib/financeiro/taxa.js';
import { BANDEIRAS } from '../src/lib/financeiro/recebimento.js';
import { itemDoComprovante, montarComprovante } from '../src/lib/financeiro/comprovante.js';
import { registroDoRecebimento } from '../src/lib/registro.js';
import {
  FORMAS_PADRAO, LINK_STATUS, VIA_CARTAO, conferenciaDoPagamento, corpoDoLink, expiraEmDoDia, linkAtivo,
  nomeNoLink, problemaDoLink, recebimentoDoPedido, ultimoDiaDoLink, valorDoLink,
} from '../src/lib/pay/link.js';
import { depoisDeResolver } from '../src/lib/pay/recorrencia.js';
import { ACOES_DA_CONTA, handleConta } from './_payConta.js';
import { ACOES_DA_DEVOLUCAO, handleDevolucao } from './_payDevolver.js';
import { ACOES_DA_RECORRENCIA, handleRecorrencia, processarSessaoDoCartao, soltarParcelasResolvidas } from './_payRecorrencia.js';

const HORA = 60 * 60 * 1000;
// O tipo da linha do tempo do Financeiro (FINANCEIRO_TYPE de src/lib/leads.js).
const FINANCEIRO_TYPE = 'financeiro';
// As academias que usam a conta da Stripe da chave da Vercel (a da STRONIX):
// outra academia só entra com a conta dela, numa etapa futura.
export const PAY_ACADEMIAS = Object.freeze(['stronix-crm-app']);
export const PAY_LIMITE = Object.freeze({ limit: 600, windowMs: HORA });
export const AVISO_LIMITE = Object.freeze({ limit: 1200, windowMs: HORA });

// Os caminhos de src/lib/firebase.js, que a api não importa.
export const COLECOES = Object.freeze({
  titulos: PATHS.TITULOS,
  leads: PATHS.LEADS,
  interacoes: PATHS.INTERACOES,
  registro: PATHS.REGISTRO,
  contratos: 'stronix_contratos',
  comprovantes: 'stronix_comprovantes',
  config: 'stronix_config',
});

// Quem assina o que o aviso da Stripe grava.
export const GATEWAY = Object.freeze({ id: 'stripe', name: 'Stripe' });

export const PAY_MSG = Object.freeze({
  login: 'Entre de novo na Gestão.',
  foraDaEquipe: 'Só quem é da equipe da academia usa o STRONIX Pay.',
  semPermissao: 'O seu acesso não mexe no STRONIX Pay.',
  soGestao: 'O STRONIX Pay é da STRONIX Gestão.',
  academia: 'O STRONIX Pay ainda não está liberado para esta academia.',
  semChave: 'A chave da Stripe ainda não foi posta na Vercel.',
  chaveRecusada: 'A Stripe recusou a chave. Confira a chave na Vercel.',
  formaDesligada: 'A Stripe recusou o link. Confira se o Pix e o cartão estão ligados na conta da Stripe.',
  webhook: 'A Stripe não aceitou o aviso de pagamento. Tente de novo daqui a pouco.',
  desligado: 'O STRONIX Pay está desligado. Ligue em Configurações, Conexões.',
  limite: 'Muitos pedidos. Tente de novo daqui a pouco.',
  invalido: 'Pedido inválido.',
  semParcela: 'Não achamos essa parcela.',
  outroDono: 'Essa parcela é de um cliente de outra pessoa.',
  mudou: 'Essa parcela mudou. Feche e abra de novo.',
  stripeFora: 'A Stripe não respondeu. Tente de novo daqui a pouco.',
  anteriorPreso: 'Não deu para cancelar o link anterior. Tente de novo.',
});

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const TS = () => admin.firestore.FieldValue.serverTimestamp();
const mesmasFormas = (a = [], b = []) => [...a].sort().join(',') === [...b].sort().join(',');

// --- Contas puras (testadas à parte) -------------------------------------------

// As formas pedidas, limpas e na ordem da casa. [] quando vem algo estranho.
export function formasDoPedido(formas) {
  if (!Array.isArray(formas)) return [];
  const lista = [...new Set(formas.map(String))];
  return lista.every((f) => FORMAS_PADRAO.includes(f)) ? FORMAS_PADRAO.filter((f) => lista.includes(f)) : [];
}

// O link ativo serve de novo quando o valor do dia e as formas são os mesmos.
export const reaproveitavel = (link, { valorCentavos, formas, hoje }) =>
  linkAtivo(link, hoje) && link.valorCentavos === valorCentavos && mesmasFormas(link.formas, formas);

// O campo gravado na parcela (o formato combinado com as Mensagens:
// id, url e expiraEm; o resto é da tela e da baixa).
export function linkParaGravar({ criado, valor, formas, expiraEm, quem, ambiente, agoraIso }) {
  return {
    id: criado.id,
    url: criado.url,
    expiraEm,
    valorCentavos: valor.valorCentavos,
    principalCentavos: valor.principalCentavos,
    multaCentavos: valor.multaCentavos,
    jurosCentavos: valor.jurosCentavos,
    formas: [...formas],
    status: LINK_STATUS.ATIVO,
    criadoEm: agoraIso,
    porId: quem?.id ?? null,
    porNome: quem?.name ?? null,
    ambiente,
  };
}

// A parcela da sessão paga, entre as lidas: a que gravou o link (plink_) e,
// sem ela, a da metadata (o id da parcela, que vai no link). Duas com o mesmo
// link não escolhem nenhuma.
export function parcelaDoPedido({ porLink = [], porReferencia = null }) {
  if (porLink.length === 1) return porLink[0];
  if (porLink.length > 1) return null;
  return porReferencia || null;
}

const nomeDoPedido = (pago) => ({ id: pago.pedidoId, data: pago.data, forma: pago.forma });

// O que o pagamento que não vira recebimento grava: o link vai para "A
// conferir", com o motivo e o pedido, para a equipe devolver ou acertar.
// O link vai inteiro (update com caminho pontilhado ficaria fora do banco em
// memória dos testes e não ganha nada: a transação já leu a parcela).
export function conferirPatch({ link, pago, motivo }) {
  return {
    pagamentoLink: { ...(link || {}), status: LINK_STATUS.CONFERIR, conferir: String(motivo).slice(0, 200), pedido: nomeDoPedido(pago) },
  };
}

// A baixa da parcela paga pelo link, nas mesmas formas do receberTitulos: o
// recebimento da parcela, a linha do tempo, o comprovante e a linha do Registro
// geral. `carimbo` é a hora do servidor (ou uma data nos testes).
export function baixaDoLink({ titulo, link, pago, lead, plano = null, config = null, comprovanteId, tenantId, hoje, carimbo }) {
  const data = ISO_RE.test(pago.data || '') && pago.data <= hoje ? pago.data : hoje;
  const linha = { pagoCentavos: link.principalCentavos, multaCentavos: link.multaCentavos || 0, jurosCentavos: link.jurosCentavos || 0 };
  const noCartao = link.via === VIA_CARTAO;
  const comum = {
    forma: pago.forma,
    vezesCartao: pago.forma === 'Cartão de crédito' ? pago.vezesCartao ?? 1 : null,
    data,
    porId: GATEWAY.id,
    porNome: GATEWAY.name,
    bandeira: BANDEIRAS.includes(pago.bandeira) ? pago.bandeira : null,
    autorizacao: pago.autorizacao || null,
    nsu: pago.nsu || null,
    detalhe: noCartao ? 'Cartão cadastrado' : 'Link de pagamento',
    obs: null,
    titularNome: null,
    titularCpf: null,
  };
  // A taxa é a que a Stripe cobrou (a balance_transaction) e, sem ela, a da
  // maquininha de Configurações → Financeiro.
  const pct = taxaDoRecebimento({ forma: comum.forma, vezesCartao: comum.vezesCartao, config });
  const total = linha.pagoCentavos + linha.multaCentavos + linha.jurosCentavos;
  const taxa = Number.isInteger(pago.taxaCentavos) && pago.taxaCentavos >= 0 ? Math.min(pago.taxaCentavos, total) : taxaDaLinha(linha, pct);
  const tituloPatch = {
    status: STATUS_TITULO.PAGO,
    recebimento: {
      ...comum,
      valorCentavos: linha.pagoCentavos,
      multaCentavos: linha.multaCentavos,
      jurosCentavos: linha.jurosCentavos,
      acrescimoDispensado: null,
      taxaCentavos: taxa,
      registradoEm: carimbo,
      restanteId: null,
    },
    pagamentoLink: { ...link, status: LINK_STATUS.PAGO, pedido: nomeDoPedido(pago) },
  };
  const acrescimo = linha.multaCentavos + linha.jurosCentavos;
  const interacao = {
    leadId: titulo.leadId,
    consultantName: GATEWAY.name,
    leadConsultantId: lead?.consultantId || null,
    leadConsultantAuthUid: lead?.consultantAuthUid || null,
    actorId: null,
    actorAuthUid: null,
    text: `${textoDoRecebimento({
      rotulo: titulo.contratoId ? titulo.rotulo : titulo.descricao || titulo.rotulo,
      valorCentavos: linha.pagoCentavos,
      forma: comum.forma,
      vezesCartao: comum.vezesCartao,
      bandeira: comum.bandeira,
      acrescimoCentavos: acrescimo,
    })} ${noCartao ? 'Cobrado no cartão cadastrado.' : 'Pago pelo link de pagamento.'}`,
    type: FINANCEIRO_TYPE,
    tituloId: titulo.id,
    via: GATEWAY.id,
    createdAt: carimbo,
  };
  const itens = [itemDoComprovante(titulo, linha)];
  const comprovante = montarComprovante({
    id: comprovanteId,
    tenantId,
    leadId: titulo.leadId,
    contratoId: titulo.contratoId ?? null,
    aluno: lead?.name,
    plano,
    itens,
    forma: comum.forma,
    vezesCartao: comum.vezesCartao,
    bandeira: comum.bandeira,
    autorizacao: comum.autorizacao,
    nsu: comum.nsu,
    data,
    recebidoPorId: GATEWAY.id,
    recebidoPorNome: GATEWAY.name,
    donoAuthUid: titulo.donoAuthUid ?? null,
  });
  // O registro.js monta a linha só com login; o servidor troca quem assina.
  const linhaRegistro = registroDoRecebimento({
    lead: lead ? { ...lead, id: titulo.leadId } : { id: titulo.leadId },
    appUser: { id: GATEWAY.id, name: GATEWAY.name, authUid: GATEWAY.id },
    itens: [{ titulo, pagoCentavos: linha.pagoCentavos, acrescimoCentavos: acrescimo, restanteCentavos: 0 }],
    forma: comum.forma,
    vezesCartao: comum.vezesCartao,
    data,
    bandeira: comum.bandeira,
    autorizacao: comum.autorizacao,
    nsu: comum.nsu,
    comprovante: comprovante.codigo || null,
  });
  const registro = linhaRegistro
    ? { ...linhaRegistro, tenantId, porId: GATEWAY.id, porNome: GATEWAY.name, porAuthUid: null, origem: 'sistema', em: carimbo }
    : null;
  return { tituloPatch, interacao, comprovante: { ...comprovante, criadoEm: carimbo }, registro };
}

// --- Leituras ------------------------------------------------------------------

export const col = (tenantId, nome) => colecaoDaAcademia(tenantId, nome);
export const lerDoc = async (ref) => { const s = await ref.get(); return s.exists ? { id: s.id, ...s.data() } : null; };
const lerConfigFinanceiro = async (tenantId) => (await lerDoc(col(tenantId, COLECOES.config).doc('financeiro'))) || null;
export const academiaDoPay = (tenantId, tenant) => PAY_ACADEMIAS.includes(tenantId) && hasModule(tenant, MODULES.FALTOSOS);

// Quem chama, pelo ID token, com a permissão. { tenantId, tenant, quem, uid } ou { refusal }.
export async function abrirPelaEquipe(req, permissao) {
  const auth = await verifyRequest(req);
  if (!auth?.tenantId) return { refusal: refusal(401, 'nao_autenticado', PAY_MSG.login) };
  const quem = await podeNoServidor(auth.tenantId, auth.uid, permissao);
  if (!quem.membro) return { refusal: refusal(403, 'fora_da_equipe', PAY_MSG.foraDaEquipe) };
  if (!quem.pode && !can(quem.membro, permissao)) return { refusal: refusal(403, 'sem_permissao', PAY_MSG.semPermissao) };
  const tSnap = await tenantRef(auth.tenantId).get();
  const tenant = tSnap.exists ? tSnap.data() : null;
  if (!tenant || !hasModule(tenant, MODULES.FALTOSOS)) return { refusal: refusal(403, 'so_gestao', PAY_MSG.soGestao) };
  if (!PAY_ACADEMIAS.includes(auth.tenantId)) return { refusal: refusal(403, 'academia', PAY_MSG.academia) };
  const limite = await checkRateLimit(`pay:${auth.tenantId}`, PAY_LIMITE);
  if (!limite.ok) return { refusal: refusal(429, 'limite', PAY_MSG.limite) };
  return { tenantId: auth.tenantId, tenant, quem: quem.membro, uid: auth.uid };
}

// O endereço do aviso, que o Ligar cadastra como webhook na Stripe, com o
// segredo do aviso (a Stripe não manda cabeçalho próprio). No preview da
// Vercel (atrás do login da Vercel), leva também o segredo do "Protection
// Bypass for Automation", senão o aviso não chega; em produção, nunca.
export function enderecoDoAviso(req, tenantId, segredo, env = process.env) {
  const host = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim();
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return null;
  const base = `https://${host}/api/zap?acao=pay-aviso&academia=${tenantId}&s=${encodeURIComponent(segredo)}`;
  const bypass = env.VERCEL_ENV === 'preview' ? String(env.VERCEL_AUTOMATION_BYPASS_SECRET || '') : '';
  return bypass ? `${base}&x-vercel-protection-bypass=${encodeURIComponent(bypass)}` : base;
}

// O segredo do aviso: vai no endereço do webhook (parâmetro s); a academia
// guarda só o hash.
const hashDoSegredo = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
export function segredoConfere(recebido, hashGuardado) {
  if (!recebido || !/^[0-9a-f]{64}$/.test(String(hashGuardado || ''))) return false;
  const a = Buffer.from(hashDoSegredo(recebido), 'hex');
  const b = Buffer.from(hashGuardado, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// --- O link da parcela -----------------------------------------------------------

// Cria (ou reaproveita) o link de uma parcela. Também é a porta das Mensagens
// automáticas: o servidor pede o link na hora de mandar ([link_pagamento]),
// com `quem` = quem assina a mensagem. Devolve { link, reaproveitado } ou
// { recusa } com o mesmo formato do refusal.
export async function criarLinkDaParcela({ tenantId, tenant, tituloId, formas = FORMAS_PADRAO, quem, donoAuthUid = null, agora = new Date(), opts }) {
  const cfg = configDaStripe(opts?.env);
  if (!cfg) return { recusa: refusal(503, 'sem_chave', PAY_MSG.semChave) };
  if (tenant?.integrations?.pay?.ligado !== true) return { recusa: refusal(409, 'desligado', PAY_MSG.desligado) };
  const lista = formasDoPedido(formas);
  if (!ID_RE.test(String(tituloId || '')) || !lista.length) return { recusa: refusal(400, 'dados_invalidos', PAY_MSG.invalido) };
  const ref = col(tenantId, COLECOES.titulos).doc(tituloId);
  const titulo = await lerDoc(ref);
  if (!titulo || titulo.tenantId && titulo.tenantId !== tenantId) return { recusa: refusal(404, 'nao_achado', PAY_MSG.semParcela) };
  if (donoAuthUid && titulo.donoAuthUid !== donoAuthUid) return { recusa: refusal(403, 'outro_dono', PAY_MSG.outroDono) };
  const problema = problemaDoLink({ titulo, formas: lista });
  if (problema) return { recusa: refusal(409, 'nao_aberto', problema) };
  const [lead, contrato, config] = await Promise.all([
    titulo.leadId ? lerDoc(col(tenantId, COLECOES.leads).doc(titulo.leadId)) : null,
    titulo.contratoId ? lerDoc(col(tenantId, COLECOES.contratos).doc(titulo.contratoId)) : null,
    lerConfigFinanceiro(tenantId),
  ]);
  if (!lead) return { recusa: refusal(404, 'nao_achado', PAY_MSG.semParcela) };
  const hoje = hojeEmBrasilia(agora);
  const valor = valorDoLink({ titulo, hoje, config });
  const anterior = titulo.pagamentoLink || null;
  // O link do modo de teste não serve depois que a chave de verdade entrou.
  const mesmoAmbiente = !anterior?.ambiente || anterior.ambiente === cfg.ambiente;
  if (mesmoAmbiente && reaproveitavel(anterior, { valorCentavos: valor.valorCentavos, formas: lista, hoje })) return { link: anterior, reaproveitado: true };
  const recusaDaStripe = (r, onde) => {
    // Só o status e a frase da Stripe, sem a chave nem dado do aluno.
    console.warn(`pay ${onde} recusado`, r.status, r.erro, motivoDaStripe(r.dados));
    if (r.status === 401) return { recusa: refusal(502, 'chave_recusada', PAY_MSG.chaveRecusada) };
    if (r.status === 400) return { recusa: refusal(502, 'forma_desligada', PAY_MSG.formaDesligada) };
    return { recusa: refusal(502, 'stripe_fora', PAY_MSG.stripeFora) };
  };
  // O link de antes (outro valor, outras formas ou vencido) sai antes do novo:
  // o da Stripe não vence sozinho, e pago depois cairia em "A conferir".
  if (anterior?.id && anterior.status === LINK_STATUS.ATIVO) {
    const r = await desativarLinkNaStripe(anterior.id, opts);
    if (!r.ok && r.status !== 404) return { recusa: refusal(502, 'anterior_preso', PAY_MSG.anteriorPreso) };
  }
  const ultimoDia = ultimoDiaDoLink({ vencimento: titulo.vencimento, hoje });
  const expiraEm = expiraEmDoDia(ultimoDia);
  const corpo = corpoDoLink({ nome: nomeNoLink(titulo, contrato?.planName || null), valorCentavos: valor.valorCentavos, formas: lista, tituloId });
  // O mesmo pedido repetido (rede que caiu no meio) devolve o mesmo link.
  const idempotencia = `pay-${tenantId}-${tituloId}-${anterior?.id || 'novo'}-${valor.valorCentavos}-${lista.join('.')}`;
  const resp = await criarLinkNaStripe(corpo, { ...opts, idempotencia });
  const criado = resp.ok ? linkDaResposta(resp.dados) : null;
  if (!criado) return recusaDaStripe(resp, 'link');
  const link = linkParaGravar({ criado, valor, formas: lista, expiraEm, quem, ambiente: cfg.ambiente, agoraIso: agora.toISOString() });
  // A parcela pode ter sido recebida ou cancelada enquanto a Stripe criava.
  const gravou = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const atual = snap.exists ? snap.data() : null;
    if (!atual || atual.status !== STATUS_TITULO.ABERTO) return false;
    // Dois pedidos juntos (toque repetido no app) recebem o mesmo link da
    // Stripe: o segundo não pode desligar o que o primeiro acabou de gravar.
    if (atual.pagamentoLink?.id === link.id) return atual.pagamentoLink.status === LINK_STATUS.ATIVO;
    if ((atual.pagamentoLink?.id || null) !== (anterior?.id || null)) return false;
    tx.update(ref, { pagamentoLink: link });
    return true;
  });
  if (!gravou) {
    await desativarLinkNaStripe(link.id, opts);
    return { recusa: refusal(409, 'mudou', PAY_MSG.mudou) };
  }
  return { link, reaproveitado: false };
}

// Cancela os links das parcelas. Com `motivo` 'parcela-mudou' (o Receber à mão,
// o Cancelar, a Renegociação), só o da parcela que já não está em aberto; com
// 'equipe' (o "Cancelar link" da janela), o ativo de cada uma.
export async function cancelarLinksDasParcelas({ tenantId, tituloIds, motivo, quem, donoAuthUid = null, agora = new Date(), opts }) {
  const feitos = [];
  for (const id of tituloIds) {
    const ref = col(tenantId, COLECOES.titulos).doc(id);
    const titulo = await lerDoc(ref);
    const link = titulo?.pagamentoLink;
    if (!titulo || !link?.id || link.status !== LINK_STATUS.ATIVO) continue;
    if (donoAuthUid && titulo.donoAuthUid !== donoAuthUid) continue;
    if (motivo === 'parcela-mudou' && titulo.status === STATUS_TITULO.ABERTO) continue;
    const r = await desativarLinkNaStripe(link.id, opts);
    if (!r.ok && r.status !== 404) continue;
    await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const atual = snap.data()?.pagamentoLink;
      if (atual?.id !== link.id || atual?.status !== LINK_STATUS.ATIVO) return;
      tx.update(ref, { pagamentoLink: { ...atual, status: LINK_STATUS.CANCELADO, canceladoEm: agora.toISOString(), canceladoPor: quem?.name ?? null } });
    });
    feitos.push(id);
  }
  return feitos;
}

// --- O aviso da Stripe (sessão paga) ---------------------------------------------

async function acharParcela(tenantId, pago) {
  const titulos = col(tenantId, COLECOES.titulos);
  const ja = await titulos.where('pagamentoLink.pedido.id', '==', pago.pedidoId).limit(1).get();
  if (!ja.empty) return { id: ja.docs[0].id, ja: true };
  const s = ID_RE.test(pago.linkId || '') ? await titulos.where('pagamentoLink.id', '==', pago.linkId).limit(2).get() : { docs: [] };
  const porLink = s.docs.map((d) => ({ id: d.id, ...d.data() }));
  let porReferencia = null;
  if (!porLink.length && ID_RE.test(pago.referencia || '')) {
    const t = await lerDoc(titulos.doc(pago.referencia));
    if (t && (!t.tenantId || t.tenantId === tenantId)) porReferencia = t;
  }
  const t = parcelaDoPedido({ porLink, porReferencia });
  return t ? { id: t.id, ja: false } : null;
}

// A baixa (ou o "A conferir") numa transação que relê a parcela, o lead, o
// contrato e a configuração. Repetir o mesmo pedido não grava nada.
// `linkProprio` (titulo => link) é o da cobrança no cartão guardado, que não
// passa por link: vale enquanto a parcela está em aberto.
export function darBaixaPeloLink({ tenantId, tituloId, pago, linkProprio = null, agora = new Date() }) {
  return adminDb.runTransaction(async (tx) => {
    const ref = col(tenantId, COLECOES.titulos).doc(tituloId);
    const snap = await tx.get(ref);
    if (!snap.exists) return 'sumiu';
    const titulo = { id: snap.id, ...snap.data() };
    if (titulo.pagamentoLink?.pedido?.id === pago.pedidoId) return 'ja';
    const proprio = linkProprio ? linkProprio(titulo) : null;
    const link = (titulo.status === STATUS_TITULO.ABERTO && proprio) || titulo.pagamentoLink || proprio;
    const motivo = conferenciaDoPagamento({ titulo, link, pago });
    // A cobrança pedida no Receber (cobrarParcela) termina junto com a baixa.
    const semManual = titulo.cartaoManual?.processando ? { cartaoManual: { ...titulo.cartaoManual, processando: false } } : {};
    if (motivo) {
      tx.update(ref, { ...conferirPatch({ link, pago, motivo }), ...semManual });
      return 'conferir';
    }
    const [leadSnap, contratoSnap, configSnap] = await tx.getAll(
      col(tenantId, COLECOES.leads).doc(titulo.leadId),
      col(tenantId, COLECOES.contratos).doc(titulo.contratoId || '_sem_contrato'),
      col(tenantId, COLECOES.config).doc('financeiro'),
    );
    const lead = leadSnap.exists ? { id: leadSnap.id, ...leadSnap.data() } : null;
    const comprovanteRef = col(tenantId, COLECOES.comprovantes).doc();
    const b = baixaDoLink({
      titulo,
      link,
      pago,
      lead,
      plano: contratoSnap.exists ? contratoSnap.data().planName || null : null,
      config: configSnap.exists ? configSnap.data() : null,
      comprovanteId: comprovanteRef.id,
      tenantId,
      hoje: hojeEmBrasilia(agora),
      carimbo: TS(),
    });
    tx.update(ref, { ...b.tituloPatch, ...semManual });
    // Paga por Pix ou no cartão, a parcela que segurava a cobrança todo mês solta o contrato.
    const rec = contratoSnap.exists ? contratoSnap.data().recorrencia : null;
    if (rec?.tentativa?.tituloId === titulo.id) tx.update(col(tenantId, COLECOES.contratos).doc(titulo.contratoId), { recorrencia: depoisDeResolver(rec, hojeEmBrasilia(agora)) });
    tx.set(col(tenantId, COLECOES.interacoes).doc(), b.interacao);
    tx.set(comprovanteRef, b.comprovante);
    if (b.registro) tx.set(col(tenantId, COLECOES.registro).doc(), b.registro);
    return 'pago';
  });
}

// POST /api/zap?acao=pay-aviso&academia=<id>&s=<segredo>. A Stripe repete o
// aviso por até 3 dias enquanto não recebe 2xx: falha de leitura na Stripe ou
// no banco devolve 502/500 para ela tentar de novo; aviso que não interessa
// devolve 200.
export async function handlePayAviso(req, res, { agora = new Date(), opts } = {}) {
  const tenantId = String(req.query?.academia || '');
  if (!TENANT_RE.test(tenantId) || !PAY_ACADEMIAS.includes(tenantId)) return res.status(404).json({ error: 'nao_achado' });
  const limite = await checkRateLimit(`pay-aviso:${tenantId}`, AVISO_LIMITE);
  if (!limite.ok) return res.status(429).json({ error: 'limite' });
  const tSnap = await tenantRef(tenantId).get();
  const tenant = tSnap.exists ? tSnap.data() : null;
  const pay = tenant?.integrations?.pay || {};
  if (!segredoConfere(req.query?.s, pay.avisoTokenHash)) return res.status(401).json({ error: 'segredo' });
  if (!academiaDoPay(tenantId, tenant) || pay.ligado !== true) return res.status(200).json({ ok: true, ignorado: 'desligado' });
  const sessaoId = sessaoDoAviso(req.body);
  if (!sessaoId) return res.status(200).json({ ok: true, ignorado: 'evento' });
  const lido = await lerSessaoNaStripe(sessaoId, opts);
  if (!lido.ok) return res.status(lido.status === 404 ? 200 : 502).json({ ok: lido.status === 404, ignorado: 'sessao' });
  // A página do cartão do plano recorrente: guarda o cartão e dá a baixa do mês.
  if (lido.dados?.metadata?.cartaoId) {
    const resultado = await processarSessaoDoCartao({ tenantId, sessaoId, agora, opts });
    return res.status(resultado === 'stripe_fora' ? 502 : 200).json({ ok: resultado !== 'stripe_fora', resultado });
  }
  const pago = recebimentoDoPedido(lido.dados);
  if (!pago || !pago.pedidoId) return res.status(200).json({ ok: true, ignorado: 'nao_pago' });
  const achada = await acharParcela(tenantId, pago);
  if (!achada) {
    // Dinheiro entrou sem parcela achada: vai ao Sentry só com o id da sessão.
    await captureError(new Error(`pay-aviso: sessão paga sem parcela (${sessaoId})`), req);
    return res.status(200).json({ ok: true, achado: false });
  }
  if (achada.ja) return res.status(200).json({ ok: true, resultado: 'ja' });
  const resultado = await darBaixaPeloLink({ tenantId, tituloId: achada.id, pago, agora });
  return res.status(200).json({ ok: true, resultado });
}

// --- As ações da equipe ------------------------------------------------------------

export async function handlePay(req, res, { opts, agora } = {}) {
  const action = req.body?.action;
  if (ACOES_DA_RECORRENCIA.includes(action)) return handleRecorrencia(req, res, { opts, agora });
  if (ACOES_DA_CONTA.includes(action)) return handleConta(req, res, { opts, agora });
  if (ACOES_DA_DEVOLUCAO.includes(action)) return handleDevolucao(req, res, { opts, agora });
  const deConexao = ['pay-situacao', 'pay-ligar', 'pay-desligar'].includes(action);
  if (!deConexao && !['pay-link-criar', 'pay-link-cancelar'].includes(action)) return responder(res, refusal(400, 'dados_invalidos', PAY_MSG.invalido));
  const aberto = await abrirPelaEquipe(req, deConexao ? ACTIONS.CFG_CONEXOES : ACTIONS.FIN_RECEBER);
  if (aberto.refusal) return responder(res, aberto.refusal);
  const { tenantId, tenant, quem, uid } = aberto;
  const cfg = configDaStripe(opts?.env);
  const pay = tenant.integrations?.pay || {};

  if (action === 'pay-situacao') {
    return res.status(200).json({
      chave: !!cfg,
      ambiente: cfg?.ambiente || null,
      ligado: pay.ligado === true,
      ligadoEm: pay.ligadoEm?.toDate?.().toISOString?.() || null,
      ligadoPorNome: pay.ligadoPorNome || null,
      aviso: pay.ligado === true && !!pay.webhookId,
    });
  }
  if (action === 'pay-ligar') {
    if (!cfg) return responder(res, refusal(503, 'sem_chave', PAY_MSG.semChave));
    const teste = await testarChaveNaStripe(opts);
    // Só o status e a frase da Stripe, sem a chave, para entender a recusa.
    if (!teste.ok) console.warn('pay-ligar recusado', teste.status, teste.erro, motivoDaStripe(teste.dados));
    if (!teste.ok) return responder(res, teste.status === 401 ? refusal(502, 'chave_recusada', PAY_MSG.chaveRecusada) : refusal(502, 'stripe_fora', PAY_MSG.stripeFora));
    const segredo = crypto.randomBytes(32).toString('hex');
    const url = enderecoDoAviso(req, tenantId, segredo, opts?.env);
    if (!url) return responder(res, refusal(400, 'dados_invalidos', PAY_MSG.invalido));
    // Ligar de novo troca o webhook (e o segredo) pelo novo.
    if (pay.webhookId) await removerWebhookNaStripe(pay.webhookId, opts);
    const wh = await criarWebhookNaStripe({
      url, enabled_events: [...EVENTOS_DO_AVISO], description: 'STRONIX Pay', metadata: { academia: tenantId },
    }, opts);
    if (!wh.ok || !wh.dados?.id) {
      console.warn('pay-ligar webhook recusado', wh.status, wh.erro, motivoDaStripe(wh.dados));
      return responder(res, wh.status === 401 ? refusal(502, 'chave_recusada', PAY_MSG.chaveRecusada) : refusal(502, 'webhook', PAY_MSG.webhook));
    }
    await tenantRef(tenantId).set({
      integrations: {
        pay: {
          ligado: true, ambiente: cfg.ambiente, gateway: GATEWAY.id, webhookId: String(wh.dados.id), avisoTokenHash: hashDoSegredo(segredo),
          ligadoEm: TS(), ligadoPorNome: quem.name || null, ligadoPorUid: uid,
        },
      },
    }, { merge: true });
    return res.status(200).json({ ligado: true, ambiente: cfg.ambiente });
  }
  if (action === 'pay-desligar') {
    if (pay.webhookId && cfg) await removerWebhookNaStripe(pay.webhookId, opts);
    await tenantRef(tenantId).set({
      integrations: { pay: { ligado: false, webhookId: null, avisoTokenHash: null, desligadoEm: TS(), desligadoPorNome: quem.name || null } },
    }, { merge: true });
    return res.status(200).json({ ligado: false });
  }

  // "Só os dele" no Financeiro: só as parcelas do próprio cliente.
  const dono = alcanceDe(quem, 'financeiro') === 'meu' ? uid : null;
  try {
    if (action === 'pay-link-criar') {
      const r = await criarLinkDaParcela({
        tenantId, tenant, tituloId: req.body?.tituloId, formas: req.body?.formas, quem: { id: quem.id, name: quem.name }, donoAuthUid: dono, opts,
      });
      if (r.recusa) return responder(res, r.recusa);
      return res.status(200).json({ link: r.link, reaproveitado: r.reaproveitado });
    }
    const ids = Array.isArray(req.body?.tituloIds) ? req.body.tituloIds.map(String).filter((id) => ID_RE.test(id)).slice(0, 30) : [];
    const motivo = req.body?.motivo === 'equipe' ? 'equipe' : 'parcela-mudou';
    if (!ids.length) return responder(res, refusal(400, 'dados_invalidos', PAY_MSG.invalido));
    const cancelados = await cancelarLinksDasParcelas({ tenantId, tituloIds: ids, motivo, quem: { id: quem.id, name: quem.name }, donoAuthUid: dono, opts });
    await soltarParcelasResolvidas({ tenantId, tituloIds: ids, donoAuthUid: dono });
    return res.status(200).json({ cancelados });
  } catch (err) {
    await captureError(err, req);
    return responder(res, refusal(500, 'falhou', PAY_MSG.stripeFora));
  }
}
