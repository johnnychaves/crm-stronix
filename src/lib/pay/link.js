// src/lib/pay/link.js
// O link de pagamento do STRONIX Pay (Stripe), etapa 1: o link de uma parcela
// com Pix ou cartão à vista, e a baixa sozinha quando o aluno paga. O link é um
// Payment Link da Stripe de um uso só (Johnny, 24/12/2026: sai pela Stripe).
// Puro e sem pacote: a tela e o servidor (api/_pay.js) leem as mesmas contas.
//
// O link mora na própria parcela, no campo `pagamentoLink`, que só o servidor
// grava (a regra de stronix_titulos não deixa o navegador mexer nele):
//   { id, url, expiraEm, valorCentavos, multaCentavos, jurosCentavos, formas,
//     status, criadoEm, porId, porNome, ambiente, pedido?, conferir? }
// `id`, `url` e `expiraEm` são o combinado com as Mensagens automáticas, que
// leem o campo para preencher o [link_pagamento] da cobrança.
import { fmtBRL } from '../format.js';
import { acrescimosDosTitulos } from '../financeiro/acrescimo.js';
import { tituloLegivel } from '../financeiro/titulos.js';

export const LINK_STATUS = Object.freeze({
  ATIVO: 'ativo',
  PAGO: 'pago',
  CANCELADO: 'cancelado',
  // Pago na Stripe, mas a parcela já não estava em aberto (recebida à mão,
  // cancelada, renegociada) ou o valor não bate: alguém confere e devolve.
  CONFERIR: 'conferir',
  // Pago e depois devolvido ao aluno pela Gestão (api/_payDevolver.js). O
  // `pedido` fica: é ele que barra o aviso repetido da Stripe.
  DEVOLVIDO: 'devolvido',
});

// As formas que o link da parcela aceita. O cartão é só à vista: parcelar uma
// parcela não faz sentido (o plano parcelado é o link da etapa 2).
export const FORMAS_DO_LINK = Object.freeze({ PIX: 'pix', CARTAO: 'cartao' });
export const FORMAS_PADRAO = Object.freeze([FORMAS_DO_LINK.PIX, FORMAS_DO_LINK.CARTAO]);
export const NOME_DA_FORMA = Object.freeze({ pix: 'Pix', cartao: 'Cartão à vista' });

// O link vale até o vencimento da parcela e nunca menos de DIAS_MINIMOS a
// partir de hoje.
export const DIAS_MINIMOS = 3;

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const msDoDia = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const isoDe = (ms) => new Date(ms).toISOString().slice(0, 10);
const somarDias = (iso, n) => isoDe(msDoDia(iso) + n * 86400000);
const brl = (c) => fmtBRL((Number(c) || 0) / 100);
const ddmm = (iso) => (ISO_RE.test(iso || '') ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

// O último dia em que o link vale (AAAA-MM-DD de Brasília): o vencimento da
// parcela, ou hoje + DIAS_MINIMOS se o vencimento já passou ou está perto.
export function ultimoDiaDoLink({ vencimento, hoje }) {
  const minimo = somarDias(hoje, DIAS_MINIMOS);
  return ISO_RE.test(vencimento || '') && vencimento > minimo ? vencimento : minimo;
}

// O fim do último dia em Brasília (UTC-3, sem horário de verão desde 2019), em
// ISO, que é o `expiraEm` gravado. O link da Stripe não vence sozinho: a Gestão
// o desativa quando cria outro ou quando a parcela muda.
export const expiraEmDoDia = (dia) => `${dia}T23:59:59-03:00`;
export const diaDoExpiraEm = (expiraEm) => (typeof expiraEm === 'string' ? expiraEm.slice(0, 10) : null);

// O valor do link: a parcela mais a multa e os juros do dia em que o link nasce
// (as regras de Configurações → Financeiro). O link vence antes de o atraso
// crescer: depois dele, um link novo traz o valor do dia.
export function valorDoLink({ titulo, hoje, config }) {
  const acr = acrescimosDosTitulos([titulo], { hoje, config }).porId[titulo.id] || { multaCentavos: 0, jurosCentavos: 0 };
  const principal = Number(titulo.valorCentavos) || 0;
  return {
    principalCentavos: principal,
    multaCentavos: acr.multaCentavos,
    jurosCentavos: acr.jurosCentavos,
    valorCentavos: principal + acr.multaCentavos + acr.jurosCentavos,
  };
}

export function problemaDoLink({ titulo, formas }) {
  if (!titulo || titulo.status !== 'aberto') return 'Essa parcela não está em aberto.';
  if (!Array.isArray(formas) || formas.length === 0) return 'Escolha ao menos uma forma de pagamento.';
  if (formas.some((f) => !FORMAS_PADRAO.includes(f))) return 'Forma de pagamento inválida.';
  return '';
}

// O nome da parcela no link e na mensagem: "Parcela 3 de 10 · Clube+ Flow", ou
// a descrição da avulsa.
export function nomeNoLink(titulo, plano = null) {
  const nome = titulo?.contratoId ? tituloLegivel(titulo.rotulo) : titulo?.descricao || 'Cobrança';
  return [nome, plano].filter(Boolean).join(' · ').slice(0, 64);
}

// As formas da casa no nome da Stripe.
const TIPO_NA_STRIPE = { pix: 'pix', cartao: 'card' };

// A frase da página do link que já foi pago ou trocado por outro.
export const LINK_INATIVO = 'Este link já foi pago ou foi trocado por outro. Fale com a academia.';

// O pedido de criação à Stripe (POST /v1/payment_links): um item com o valor
// do dia, só as formas escolhidas e um pagamento só (completed_sessions 1). O
// id da parcela vai na metadata da sessão e do pagamento, por onde o aviso
// confere. Quem paga preenche os dados na página da Stripe.
export function corpoDoLink({ nome, valorCentavos, formas, tituloId }) {
  const metadata = { tituloId: String(tituloId || '').slice(0, 100) };
  const descricao = String(nome || 'Cobrança').slice(0, 250);
  return {
    line_items: [{ quantity: 1, price_data: { currency: 'brl', unit_amount: Math.round(Number(valorCentavos) || 0), product_data: { name: descricao } } }],
    payment_method_types: formas.map((f) => TIPO_NA_STRIPE[f]).filter(Boolean),
    restrictions: { completed_sessions: { limit: 1 } },
    metadata,
    payment_intent_data: { metadata, description: descricao },
    inactive_message: LINK_INATIVO,
    submit_type: 'pay',
  };
}

// A situação do link na tela, pelo campo gravado e pelo relógio: o link ativo
// que passou do último dia está vencido (nada é gravado no vencimento).
export function situacaoDoLink(link, hoje) {
  if (!link || !link.id) return null;
  if (link.status === LINK_STATUS.ATIVO && diaDoExpiraEm(link.expiraEm) && diaDoExpiraEm(link.expiraEm) < hoje) return 'vencido';
  return link.status;
}

// O link que ainda serve: ativo e dentro do prazo. É o que o "Mandar link"
// reaproveita e o que as Mensagens leem.
export const linkAtivo = (link, hoje) => situacaoDoLink(link, hoje) === LINK_STATUS.ATIVO;

// O link que o próprio aluno abriu pelo app (api/_coachPagar.js).
export const QUEM_E_O_APP = Object.freeze({ id: null, name: 'App do aluno' });

// O selo da linha da parcela.
export function seloDoLink(link, hoje) {
  const s = situacaoDoLink(link, hoje);
  if (s === LINK_STATUS.ATIVO) return { tom: 'azul', texto: `${link.porNome === QUEM_E_O_APP.name ? 'Link aberto no app' : 'Link enviado'} · vale até ${ddmm(diaDoExpiraEm(link.expiraEm))}` };
  if (s === 'vencido') return { tom: 'cinza', texto: `Link venceu em ${ddmm(diaDoExpiraEm(link.expiraEm))}` };
  if (s === LINK_STATUS.DEVOLVIDO) return { tom: 'cinza', texto: `Devolvido ao aluno em ${ddmm(link.devolvido?.dia)}` };
  if (s === LINK_STATUS.CONFERIR) return { tom: 'vermelho', texto: 'Pago pelo link, conferir' };
  return null;
}

// A mensagem pronta para o WhatsApp (nunca enviada sozinha).
export function mensagemDoLink({ primeiroNome, nome, valorCentavos, url, ultimoDia }) {
  const oi = primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!';
  return [
    `${oi} Segue o link para pagar ${nome ? `a ${nome.charAt(0).toLowerCase()}${nome.slice(1)}` : 'a sua parcela'}, de ${brl(valorCentavos)}.`,
    'Dá para pagar no Pix ou no cartão.',
    url,
    ultimoDia ? `O link vale até ${ddmm(ultimoDia)}.` : null,
  ].filter(Boolean).join('\n');
}

// --- A volta da Stripe (o aviso de sessão paga) ------------------------------

const BANDEIRA = {
  visa: 'Visa', mastercard: 'Mastercard', elo: 'Elo', hipercard: 'Hipercard', amex: 'American Express',
};
const obj = (v) => (v && typeof v === 'object' ? v : null);
// O dia de Brasília (UTC-3) de um instante da Stripe (segundos desde 1970).
const diaDoInstante = (seg) => (Number.isFinite(seg) && seg > 0 ? new Date(seg * 1000 - 3 * 3600000).toISOString().slice(0, 10) : null);

// O que a sessão paga vira no recebimento da Gestão: forma, vezes, bandeira,
// autorização, o valor, a taxa da Stripe e a data. null quando a sessão não
// está paga. `pedidoId` é o id da sessão (cs_) e `linkId` o do link (plink_).
export function recebimentoDoPedido(sessao) {
  if (sessao?.status !== 'complete' || sessao?.payment_status !== 'paid') return null;
  const pi = obj(sessao.payment_intent);
  const cobranca = obj(pi?.latest_charge);
  // Já devolvida: o aviso que a Stripe repete não paga a parcela outra vez. No
  // cartão guardado (pi_) segue como paga, porque o "não" viraria recusa, e a
  // recusa cobra o aluno de novo.
  if (String(sessao.id || '').startsWith('cs_') && cobranca?.amount_captured > 0 && cobranca.amount_refunded >= cobranca.amount_captured) return null;
  const det = obj(cobranca?.payment_method_details);
  const tipo = String(det?.type || '');
  const card = obj(det?.card);
  const forma = tipo === 'pix' ? 'Pix'
    : tipo === 'boleto' ? 'Boleto'
      : tipo === 'card' ? (card?.funding === 'debit' ? 'Cartão de débito' : 'Cartão de crédito')
        : null;
  if (!forma) return null;
  const credito = forma === 'Cartão de crédito';
  const cartao = forma.startsWith('Cartão');
  const bt = obj(cobranca?.balance_transaction);
  const taxa = Number.isInteger(bt?.fee) && bt.fee >= 0 ? bt.fee : null;
  const autorizacao = /^[A-Za-z0-9]{1,40}$/.test(String(card?.authorization_code || '')) ? String(card.authorization_code).toUpperCase() : null;
  return {
    forma,
    vezesCartao: credito ? Math.max(1, Number(card?.installments?.plan?.count) || 1) : null,
    bandeira: cartao ? BANDEIRA[String(card?.brand || '').toLowerCase()] || 'Outra' : null,
    autorizacao: cartao ? autorizacao : null,
    nsu: null,
    valorCentavos: Number.isInteger(sessao.amount_total) ? sessao.amount_total : 0,
    taxaCentavos: taxa,
    data: diaDoInstante(cobranca?.created) || diaDoInstante(sessao.created),
    pedidoId: String(sessao.id || ''),
    linkId: typeof sessao.payment_link === 'string' ? sessao.payment_link : String(obj(sessao.payment_link)?.id || ''),
    referencia: String(sessao.metadata?.tituloId || pi?.metadata?.tituloId || ''),
  };
}

// A cobrança feita no cartão guardado (plano com recorrência) lida do mesmo
// jeito: o pagamento da Stripe (pi_) vira uma sessão paga, e a baixa é uma só.
export function recebimentoDoCartao(pi) {
  if (pi?.status !== 'succeeded') return null;
  return recebimentoDoPedido({
    id: pi.id, status: 'complete', payment_status: 'paid', payment_intent: pi, created: pi.created,
    amount_total: Number.isInteger(pi.amount_received) ? pi.amount_received : pi.amount, metadata: pi.metadata,
  });
}

// O que a parcela guarda no lugar do link quando quem pagou foi o cartão
// cadastrado. `via` a tira da aba Links, que é dos links mandados.
export const VIA_CARTAO = 'cartao';
export const linkDoCartao = ({ id, valorCentavos, ambiente, agoraIso }) => ({
  id, url: null, expiraEm: null, valorCentavos, principalCentavos: valorCentavos, multaCentavos: 0, jurosCentavos: 0,
  formas: ['cartao'], status: LINK_STATUS.ATIVO, criadoEm: agoraIso, porId: null, porNome: null, ambiente, via: VIA_CARTAO,
});

// Por que o pagamento não vira recebimento sozinho, ou '' quando vira. Quem
// chama já leu a parcela e o link gravado nela.
export function conferenciaDoPagamento({ titulo, link, pago }) {
  if (!titulo) return 'A parcela do link não existe mais.';
  if (titulo.status === 'pago') return 'A parcela já estava paga quando o aluno pagou o link.';
  if (titulo.status !== 'aberto') return 'A parcela foi cancelada ou renegociada antes do pagamento.';
  if (link?.id && pago.linkId && link.id !== pago.linkId) return 'O aluno pagou um link antigo desta parcela. Confira se o link novo também foi pago.';
  if (!link || link.status !== LINK_STATUS.ATIVO) return 'O link tinha sido cancelado antes do pagamento.';
  if (pago.valorCentavos !== link.valorCentavos) return `O valor pago (${brl(pago.valorCentavos)}) não bate com o do link (${brl(link.valorCentavos)}).`;
  if (link.principalCentavos != null && link.principalCentavos !== titulo.valorCentavos) return 'O valor da parcela mudou depois de o link ser criado.';
  return '';
}

// O STRONIX Pay está ligado na academia da sessão (o App lê
// tenants/{id}.integrations.pay no login e guarda em appUser.tenantPay).
export const payLigado = (appUser) => appUser?.tenantPay?.ligado === true;

// O resumo que vai para o appUser: o Pay é da Gestão (módulo faltosos) e só
// vale com integrations.pay.ligado gravado pelo servidor. `ambiente` diz se a
// chave na Vercel é de teste ou de produção, para a tela marcar "Teste".
export function payDaAcademia(pay, tenantModules) {
  if (!Array.isArray(tenantModules) || !tenantModules.includes('faltosos')) return null;
  if (!pay || pay.ligado !== true) return null;
  return { ligado: true, ambiente: pay.ambiente === 'producao' ? 'producao' : 'teste' };
}

// --- A aba Links da tela Financeiro -----------------------------------------

// Quantos dias para trás a aba Links olha (pelo `criadoEm` do link).
export const DIAS_DA_ABA_LINKS = 30;

// O primeiro instante (ISO) que a aba Links lê: o começo do dia de Brasília
// DIAS_DA_ABA_LINKS dias antes de hoje. O `criadoEm` gravado é ISO em UTC; a
// comparação de texto vale porque os dois saem do toISOString.
export function desdeDaAbaLinks(hoje) {
  const dia = somarDias(hoje, -DIAS_DA_ABA_LINKS);
  return new Date(msDoDia(dia) + 3 * 60 * 60 * 1000).toISOString();
}

// As parcelas com link, nos grupos da aba: as que alguém precisa conferir, as
// que esperam o aluno pagar, as que pagaram pelo link e as vencidas sem
// pagamento. Os cancelados ficam fora. Cada grupo do mais novo ao mais velho.
export function linksDaTela(titulos, hoje) {
  const grupos = { conferir: [], ativos: [], pagos: [], vencidos: [] };
  for (const t of titulos || []) {
    const s = situacaoDoLink(t?.pagamentoLink, hoje);
    if (s === LINK_STATUS.CONFERIR) grupos.conferir.push(t);
    else if (t?.pagamentoLink?.via === VIA_CARTAO) continue;
    else if (s === LINK_STATUS.ATIVO) grupos.ativos.push(t);
    else if (s === LINK_STATUS.PAGO) grupos.pagos.push(t);
    else if (s === 'vencido' && t.status === 'aberto') grupos.vencidos.push(t);
  }
  const maisNovo = (a, b) => String(b.pagamentoLink?.criadoEm || '').localeCompare(String(a.pagamentoLink?.criadoEm || ''));
  for (const k of Object.keys(grupos)) grupos[k].sort(maisNovo);
  return grupos;
}
