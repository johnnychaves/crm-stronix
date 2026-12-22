// src/lib/pay/link.js
// O link de pagamento do STRONIX Pay (Asaas), etapa 1: o link de uma parcela
// com Pix ou cartão à vista, e a baixa sozinha quando o aluno paga. O link é a
// fatura de uma cobrança do Asaas (Johnny, 22/12/2026: sai pelo Asaas). Puro e sem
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
  // Pago no Asaas, mas a parcela já não estava em aberto (recebida à mão,
  // cancelada, renegociada) ou o valor não bate: alguém confere e devolve.
  CONFERIR: 'conferir',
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
// ISO, que é o `expiraEm` gravado (o vencimento da cobrança no Asaas é o dia).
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

// O cliente que paga, no formato do Asaas (POST /v3/customers). Quem paga é o
// contato (no menor, o responsável). O Asaas exige o CPF: sem ele, null, e o
// servidor recusa com "sem_cpf". As notificações do próprio Asaas ficam
// desligadas: quem avisa o aluno é a academia (WhatsApp, Mensagens).
export function clienteDoLink({ lead, contato }) {
  const nome = String(contato?.name || lead?.name || '').trim().slice(0, 100);
  const cpf = soDigitos(contato?.cpf);
  if (!nome || cpf.length !== 11) return null;
  const fone = soDigitos(contato?.phone);
  const nacional = fone.length >= 12 && fone.startsWith('55') ? fone.slice(2) : fone;
  const email = String(lead?.email || '').trim();
  return {
    name: nome,
    cpfCnpj: cpf,
    notificationDisabled: true,
    ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 100 ? { email } : {}),
    ...(nacional.length >= 10 && nacional.length <= 11 ? { mobilePhone: nacional } : {}),
  };
}

// O tipo de cobrança do Asaas pelas formas escolhidas: as duas juntas são a
// fatura em que o aluno escolhe (UNDEFINED, com as formas ligadas na conta).
export function tipoDaCobranca(formas) {
  const pix = formas.includes(FORMAS_DO_LINK.PIX);
  const cartao = formas.includes(FORMAS_DO_LINK.CARTAO);
  if (pix && cartao) return 'UNDEFINED';
  return pix ? 'PIX' : 'CREDIT_CARD';
}

// O pedido de criação ao Asaas (POST /v3/payments). O vencimento é o último dia
// do link; multa e juros vão zerados porque o valor do dia já os traz (sem
// isso, o Asaas somaria os da conta depois do vencimento). O externalReference
// é o id da parcela, por onde o aviso confere a cobrança.
export function corpoDoLink({ clienteId, nome, valorCentavos, formas, ultimoDia, tituloId }) {
  return {
    customer: clienteId,
    billingType: tipoDaCobranca(formas),
    value: Math.round(Number(valorCentavos) || 0) / 100,
    dueDate: ultimoDia,
    description: String(nome || 'Cobrança').slice(0, 500),
    externalReference: String(tituloId || '').slice(0, 100),
    fine: { value: 0 },
    interest: { value: 0 },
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

// --- A volta do Asaas (o aviso de cobrança paga) ------------------------------

const BANDEIRA = {
  VISA: 'Visa', MASTERCARD: 'Mastercard', ELO: 'Elo', HIPERCARD: 'Hipercard', AMEX: 'American Express',
};
const FORMA_DO_TIPO = { PIX: 'Pix', CREDIT_CARD: 'Cartão de crédito', DEBIT_CARD: 'Cartão de débito', BOLETO: 'Boleto' };
// Paga pela fatura: confirmada (cartão aprovado) ou recebida. A "recebida em
// dinheiro" é a baixa à mão no painel do Asaas, que a Gestão não segue.
const PAGAS = new Set(['CONFIRMED', 'RECEIVED']);
const centavos = (v) => Math.round((Number(v) || 0) * 100);

// O que a cobrança paga vira no recebimento da Gestão: forma, vezes, bandeira,
// o valor, a taxa do Asaas e a data. null quando a cobrança não está paga.
// `pedidoId` é o id da cobrança (pay_), o mesmo do link gravado.
export function recebimentoDoPedido(cobranca) {
  if (!PAGAS.has(String(cobranca?.status || ''))) return null;
  const forma = FORMA_DO_TIPO[String(cobranca.billingType || '')];
  if (!forma) return null;
  const cartao = forma.startsWith('Cartão');
  const valorCentavos = centavos(cobranca.value);
  const liquido = cobranca.netValue != null ? centavos(cobranca.netValue) : null;
  const taxa = liquido != null && liquido <= valorCentavos ? valorCentavos - liquido : null;
  const data = [cobranca.clientPaymentDate, cobranca.paymentDate, cobranca.confirmedDate].find((d) => ISO_RE.test(String(d || '').slice(0, 10)));
  return {
    forma,
    vezesCartao: cartao ? Math.max(1, Number(cobranca.installmentNumber) || 1) : null,
    bandeira: cartao ? BANDEIRA[String(cobranca.creditCard?.creditCardBrand || '').toUpperCase()] || 'Outra' : null,
    autorizacao: null,
    nsu: null,
    valorCentavos,
    taxaCentavos: taxa,
    data: data ? String(data).slice(0, 10) : null,
    pedidoId: String(cobranca.id || ''),
    referencia: String(cobranca.externalReference || ''),
  };
}

// Por que o pagamento não vira recebimento sozinho, ou '' quando vira. Quem
// chama já leu a parcela e o link gravado nela.
export function conferenciaDoPagamento({ titulo, link, pago }) {
  if (!titulo) return 'A parcela do link não existe mais.';
  if (titulo.status === 'pago') return 'A parcela já estava paga quando o aluno pagou o link.';
  if (titulo.status !== 'aberto') return 'A parcela foi cancelada ou renegociada antes do pagamento.';
  if (link?.id && pago.pedidoId && link.id !== pago.pedidoId) return 'O aluno pagou um link antigo desta parcela. Confira se o link novo também foi pago.';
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
