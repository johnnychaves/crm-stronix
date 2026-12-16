// src/lib/pay/link.js
// O link de pagamento do STRONIX Pay (Pagar.me), etapa 1: o link de uma parcela
// com Pix ou cartão à vista, e a baixa sozinha quando o aluno paga. Puro e sem
// pacote: a tela e o servidor (api/_pay.js) leem as mesmas contas.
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
  // Pago no Pagar.me, mas a parcela já não estava em aberto (recebida à mão,
  // cancelada, renegociada) ou o valor não bate: alguém confere e devolve.
  CONFERIR: 'conferir',
});

// As formas que o link da parcela aceita. O cartão é só à vista: parcelar uma
// parcela não faz sentido (o plano parcelado é o link da etapa 2).
export const FORMAS_DO_LINK = Object.freeze({ PIX: 'pix', CARTAO: 'cartao' });
export const FORMAS_PADRAO = Object.freeze([FORMAS_DO_LINK.PIX, FORMAS_DO_LINK.CARTAO]);
export const NOME_DA_FORMA = Object.freeze({ pix: 'Pix', cartao: 'Cartão à vista' });

// Quem paga primeiro o Pix ganha um QR Code que vale 1 dia; o link em si vale
// até o vencimento da parcela e nunca menos de DIAS_MINIMOS a partir de hoje.
export const DIAS_MINIMOS = 3;
export const PIX_VALIDADE_SEGUNDOS = 24 * 60 * 60;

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
// ISO, que é o `expires_at` do Pagar.me e o `expiraEm` gravado.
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

const soDigitos = (t) => String(t ?? '').replace(/\D/g, '');

// O cliente já preenchido na página do link, para o aluno não digitar tudo. Quem
// paga é o contato (no menor, o responsável), e o `code` é o id do lead: é por
// ele que o aviso de pago acha a parcela se o pedido não trouxer o id do link.
export function clienteDoLink({ lead, contato }) {
  const nome = String(contato?.name || lead?.name || '').trim().slice(0, 64);
  if (!nome) return null;
  const cpf = soDigitos(contato?.cpf);
  const fone = soDigitos(contato?.phone);
  const nacional = fone.length >= 12 && fone.startsWith('55') ? fone.slice(2) : fone;
  const email = String(lead?.email || '').trim();
  return {
    name: nome,
    type: 'individual',
    code: String(lead?.id || '').slice(0, 52),
    ...(cpf.length === 11 ? { document: cpf, document_type: 'CPF' } : {}),
    ...(email && email.length <= 64 ? { email } : {}),
    ...(nacional.length >= 10 ? { phones: { mobile_phone: { country_code: '55', area_code: nacional.slice(0, 2), number: nacional.slice(2) } } } : {}),
  };
}

// O pedido de criação ao Pagar.me (POST /core/v5/paymentlinks). Um pagamento só
// por link (max_paid_sessions 1). O cartão vai à vista: uma opção de 1 vez com o
// total, sem juros para o aluno.
export function corpoDoLink({ nome, valorCentavos, formas, expiraEm, cliente = null, academia = {} }) {
  const metodos = [];
  if (formas.includes(FORMAS_DO_LINK.PIX)) metodos.push('pix');
  if (formas.includes(FORMAS_DO_LINK.CARTAO)) metodos.push('credit_card');
  const pagamento = { accepted_payment_methods: metodos };
  const descritor = String(academia.descritor || '').replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, 13);
  if (descritor) pagamento.statement_descriptor = descritor;
  if (metodos.includes('pix')) pagamento.pix_settings = { expires_in: PIX_VALIDADE_SEGUNDOS };
  if (metodos.includes('credit_card')) {
    pagamento.credit_card_settings = { operation_type: 'auth_and_capture', installments: [{ number: 1, total: valorCentavos }] };
  }
  const layout = {};
  if (academia.logoUrl) layout.image_url = academia.logoUrl;
  if (/^#[0-9a-fA-F]{6}$/.test(academia.cor || '')) layout.primary_color = academia.cor;
  return {
    is_building: false,
    name: nome,
    type: 'order',
    expires_at: expiraEm,
    max_paid_sessions: 1,
    payment_settings: pagamento,
    cart_settings: { items: [{ name: nome, amount: valorCentavos, default_quantity: 1 }] },
    ...(cliente ? { customer_settings: { customer: cliente } } : {}),
    ...(Object.keys(layout).length ? { layout_settings: layout } : {}),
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

// O selo da linha da parcela.
export function seloDoLink(link, hoje) {
  const s = situacaoDoLink(link, hoje);
  if (s === LINK_STATUS.ATIVO) return { tom: 'azul', texto: `Link enviado · vale até ${ddmm(diaDoExpiraEm(link.expiraEm))}` };
  if (s === 'vencido') return { tom: 'cinza', texto: `Link venceu em ${ddmm(diaDoExpiraEm(link.expiraEm))}` };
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

// --- A volta do Pagar.me (o aviso de pedido pago) ---------------------------

const BANDEIRA = { visa: 'Visa', mastercard: 'Mastercard', elo: 'Elo', hipercard: 'Hipercard', amex: 'American Express' };

// Os ids de link (pl_...) que aparecem em qualquer texto do pedido. A
// documentação não diz em que campo o pedido aponta para o link que o gerou,
// então a busca é larga; o servidor só aceita um id que ele mesmo gravou.
export function idsDeLinkNoPedido(pedido) {
  const achados = new Set();
  const visitar = (v, fundo) => {
    if (fundo > 8 || v == null) return;
    if (typeof v === 'string') { for (const m of v.matchAll(/\bpl_[A-Za-z0-9]{8,64}\b/g)) achados.add(m[0]); return; }
    if (Array.isArray(v)) { v.forEach((x) => visitar(x, fundo + 1)); return; }
    if (typeof v === 'object') for (const x of Object.values(v)) visitar(x, fundo + 1);
  };
  visitar(pedido, 0);
  return [...achados];
}

// A cobrança paga do pedido (a última, se houver mais de uma).
const cobrancaPaga = (pedido) => {
  const lista = Array.isArray(pedido?.charges) ? pedido.charges : [];
  return lista.filter((c) => c?.status === 'paid').at(-1) || null;
};

// O dia de Brasília de um instante ISO (UTC-3).
export function diaDeBrasiliaDoIso(iso) {
  const ms = Date.parse(iso || '');
  if (Number.isNaN(ms)) return null;
  return isoDe(ms - 3 * 60 * 60 * 1000);
}

// O que o pedido pago vira no recebimento da Gestão: forma, vezes, bandeira,
// autorização, NSU e a data. null quando o pedido não está pago.
export function recebimentoDoPedido(pedido) {
  if (pedido?.status !== 'paid') return null;
  const c = cobrancaPaga(pedido);
  if (!c) return null;
  const t = c.last_transaction || {};
  const cartao = c.payment_method === 'credit_card' || t.transaction_type === 'credit_card';
  const pix = c.payment_method === 'pix' || t.transaction_type === 'pix';
  if (!cartao && !pix) return null;
  const limpa = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40) || null;
  const pagoEm = c.paid_at || pedido.closed_at || pedido.updated_at || null;
  return {
    forma: cartao ? 'Cartão de crédito' : 'Pix',
    vezesCartao: cartao ? Math.max(1, Number(t.installments) || 1) : null,
    bandeira: cartao ? BANDEIRA[String(t.card?.brand || '').toLowerCase()] || 'Outra' : null,
    autorizacao: cartao ? limpa(t.acquirer_auth_code) : null,
    nsu: cartao ? limpa(t.acquirer_nsu) : null,
    valorCentavos: Number(c.paid_amount ?? c.amount ?? pedido.amount) || 0,
    pagoEm,
    data: diaDeBrasiliaDoIso(pagoEm),
    pedidoId: String(pedido.id || ''),
    cobrancaId: String(c.id || ''),
  };
}

// Por que o pagamento não vira recebimento sozinho, ou '' quando vira. Quem
// chama já leu a parcela e o link gravado nela.
export function conferenciaDoPagamento({ titulo, link, pago }) {
  if (!titulo) return 'A parcela do link não existe mais.';
  if (titulo.status === 'pago') return 'A parcela já estava paga quando o aluno pagou o link.';
  if (titulo.status !== 'aberto') return 'A parcela foi cancelada ou renegociada antes do pagamento.';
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
    else if (s === LINK_STATUS.ATIVO) grupos.ativos.push(t);
    else if (s === LINK_STATUS.PAGO) grupos.pagos.push(t);
    else if (s === 'vencido' && t.status === 'aberto') grupos.vencidos.push(t);
  }
  const maisNovo = (a, b) => String(b.pagamentoLink?.criadoEm || '').localeCompare(String(a.pagamentoLink?.criadoEm || ''));
  for (const k of Object.keys(grupos)) grupos[k].sort(maisNovo);
  return grupos;
}
