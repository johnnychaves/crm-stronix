// src/lib/financeiro/fit.js
// O STRONIX Fit no Financeiro da Gestão (Johnny, 25/12/2026; telas aprovadas:
// https://claude.ai/artifact/5k9HJq9V42cU5H1Z5LkuAy). O aluno assina e paga pelo
// app, na Stripe, e o STRONIX Coach manda cada pagamento para cá. Aqui ele vira um
// título já pago, com origem 'fit': conta no faturamento, na meta e no caixa da
// academia, e em nenhum consultor. Nunca vira dívida: o cartão recusado não gera
// título, e o que foi devolvido inteiro sai das contas (cancelado, com o
// recebimento em `estornos`).
// Puro: só importa o titulos.js, porque a api/ também lê.
import { hojeEmBrasilia, STATUS_TITULO, totalRecebidoCentavos } from './titulos.js';

export const ORIGEM_FIT = 'fit';
export const FIT_NOME = 'STRONIX Fit';
export const FIT_MAX = 50;
export const MOTIVO_FIT_DEVOLVIDO = 'Pagamento devolvido pela Stripe';
export const FIT_NAO_MEXE = 'Essa mensalidade é do STRONIX Fit. Quem cobra e devolve é o aplicativo, pela Stripe.';

export const ehFit = (titulo) => titulo?.origem === ORIGEM_FIT;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
// "janeiro": o mês em que a mensalidade foi cobrada.
export const mesDaMensalidade = (titulo) => MESES[Number(String(titulo?.vencimento || '').slice(5, 7)) - 1] || '';

const PAGAMENTO_RE = /^[A-Za-z0-9_]{6,120}$/;
const LEAD_RE = /^[A-Za-z0-9_-]{1,128}$/;
const TETO_CENTAVOS = 10_000_000;
const centavos = (v) => Number.isInteger(v) && v >= 0 && v <= TETO_CENTAVOS;

export const idDoTituloFit = (pagamento) => `fit-${pagamento}`;

// Um pagamento do pedido do Coach, limpo, ou null quando não serve. `leadId` vem
// null quando o aluno já não está ligado a um cadastro daqui.
export function lerPagamentoFit(item) {
  const { pagamento, leadId = null, em, brutoCentavos, devolvidoCentavos = 0, taxaCentavos = null } = item || {};
  if (typeof pagamento !== 'string' || !PAGAMENTO_RE.test(pagamento)) return null;
  if (leadId !== null && (typeof leadId !== 'string' || !LEAD_RE.test(leadId))) return null;
  const quando = typeof em === 'string' ? new Date(em) : null;
  if (!quando || Number.isNaN(quando.getTime())) return null;
  if (!centavos(brutoCentavos) || brutoCentavos === 0 || !centavos(devolvidoCentavos) || devolvidoCentavos > brutoCentavos) return null;
  if (taxaCentavos !== null && !centavos(taxaCentavos)) return null;
  return { pagamento, leadId, em: quando.toISOString(), brutoCentavos, devolvidoCentavos, taxaCentavos };
}

// O documento inteiro do título. `atual` é o que já estava gravado: guarda a data
// do cancelamento, o aluno (o pagamento que perdeu o cadastro no Coach continua no
// aluno de antes) e as devoluções. O mesmo pagamento cai sempre no mesmo título.
export function montarTituloFit({ tenantId, pago, atual = null, lead = null, carimbo, agora = new Date() }) {
  const dia = hojeEmBrasilia(new Date(pago.em));
  const resta = pago.brutoCentavos - pago.devolvidoCentavos;
  const base = {
    tenantId,
    leadId: pago.leadId ?? atual?.leadId ?? null,
    contratoId: null,
    origem: ORIGEM_FIT,
    fitPagamento: pago.pagamento,
    fitDevolvidoCentavos: pago.devolvidoCentavos,
    // Só a mensalidade do Fit tem este campo: a consulta por ele não lê as outras
    // parcelas (useTitulosDoFit).
    fitData: dia,
    rotulo: FIT_NOME,
    descricao: 'Mensalidade do aplicativo',
    // O mês do pagamento põe as mensalidades em ordem.
    ordem: Number(dia.slice(0, 7).replace('-', '')),
    vencimento: dia,
    criadoPorId: ORIGEM_FIT,
    criadoPorNome: FIT_NOME,
    // A hora do pagamento, e não a da chegada: é por ela que a aba Vendas lê.
    criadoEm: new Date(pago.em),
    donoAuthUid: lead?.consultantAuthUid ?? atual?.donoAuthUid ?? null,
  };
  const recebimento = {
    valorCentavos: resta,
    forma: 'Cartão de crédito',
    vezesCartao: 1,
    data: dia,
    porId: ORIGEM_FIT,
    porNome: FIT_NOME,
    registradoEm: carimbo,
    restanteId: null,
    bandeira: null,
    autorizacao: null,
    nsu: null,
    detalhe: null,
    obs: null,
    titularNome: null,
    titularCpf: null,
    multaCentavos: 0,
    jurosCentavos: 0,
    acrescimoDispensado: null,
    // A chave só vai com a taxa conhecida: sem ela o Caixa diz "Líquido (parcial)".
    ...(pago.taxaCentavos === null ? {} : { taxaCentavos: Math.min(pago.taxaCentavos, resta) }),
  };
  if (resta > 0) return { ...base, valorCentavos: resta, status: STATUS_TITULO.PAGO, recebimento };
  const em = agora.toISOString();
  return {
    ...base,
    valorCentavos: pago.brutoCentavos,
    status: STATUS_TITULO.CANCELADO,
    cancelamento: atual?.cancelamento ?? { motivo: MOTIVO_FIT_DEVOLVIDO, porId: ORIGEM_FIT, porNome: FIT_NOME, em },
    // Nunca o carimbo do servidor dentro de lista: o Firestore recusa.
    estornos: atual?.estornos ?? [{
      motivo: MOTIVO_FIT_DEVOLVIDO, porId: ORIGEM_FIT, porNome: FIT_NOME, em,
      recebimento: { ...recebimento, valorCentavos: pago.brutoCentavos, registradoEm: em },
    }],
  };
}

// As mensalidades pagas que valem dinheiro: { data, centavos } de cada uma, para
// a meta de Faturamento e o número do Início. A devolvida inteira sai.
export const entradasDoFit = (titulos) => (titulos || [])
  .filter((t) => ehFit(t) && t.status === STATUS_TITULO.PAGO && t.recebimento?.data)
  .map((t) => ({ data: t.recebimento.data, centavos: totalRecebidoCentavos(t.recebimento) }));

// O que entrou pelo Fit num mês (AAAA-MM): quantas mensalidades, o cheio, a taxa
// e o líquido. `semTaxa` conta os pagamentos cuja taxa ainda não chegou.
export function fitDoMes(titulos, mes) {
  const pagos = (titulos || []).filter((t) => ehFit(t) && t.status === STATUS_TITULO.PAGO && t.recebimento?.data?.startsWith(mes));
  const soma = { qtd: pagos.length, centavos: 0, taxaCentavos: 0, semTaxa: 0 };
  for (const t of pagos) {
    soma.centavos += totalRecebidoCentavos(t.recebimento);
    if (Number.isInteger(t.recebimento.taxaCentavos)) soma.taxaCentavos += t.recebimento.taxaCentavos;
    else soma.semTaxa += 1;
  }
  return { ...soma, liquidoCentavos: soma.centavos - soma.taxaCentavos };
}

// ---- Quem assina -------------------------------------------------------------

export const SITUACOES_FIT = Object.freeze({
  pagando: { rotulo: 'Pagando', fora: 'Assinando' },
  teste: { rotulo: 'Teste grátis', fora: 'Teste grátis' },
  recusado: { rotulo: 'Cartão recusado', fora: null },
  cancelou: { rotulo: 'Cancelou', fora: 'Cancelou' },
});
const DIA_RE = /^\d{4}-\d{2}-\d{2}$/;
const diaOuNull = (v) => {
  if (typeof v !== 'string') return null;
  if (DIA_RE.test(v)) return v;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : hojeEmBrasilia(d);
};

// A lista do Coach com campos fechados. Fora da casa, o cartão recusado não é dito:
// quem está nessa situação aparece como assinando.
export function lerAssinantes(corpo) {
  const casa = corpo?.casa === true;
  const lista = Array.isArray(corpo?.assinantes) ? corpo.assinantes : [];
  const assinantes = lista
    .filter((a) => a && Object.hasOwn(SITUACOES_FIT, a.situacao))
    .map((a) => ({
      leadId: typeof a.leadId === 'string' && LEAD_RE.test(a.leadId) ? a.leadId : null,
      nome: typeof a.nome === 'string' ? a.nome.slice(0, 120) : '',
      situacao: !casa && a.situacao === 'recusado' ? 'pagando' : a.situacao,
      desde: diaOuNull(a.desde),
      saiuEm: diaOuNull(a.saiuEm),
      ate: casa ? diaOuNull(a.ate) : null,
    }));
  return { ligada: corpo?.ligada === true, casa, assinantes };
}

export const contarSituacoes = (assinantes) => {
  const n = { pagando: 0, teste: 0, recusado: 0, cancelou: 0 };
  for (const a of assinantes || []) n[a.situacao] += 1;
  return n;
};

// A situação de um aluno na ficha: a assinatura que corre vence a que já acabou.
export function assinaturaDoAluno(assinantes, leadId) {
  const dele = (assinantes || []).filter((a) => a.leadId && a.leadId === leadId);
  return dele.find((a) => a.situacao !== 'cancelou') || dele[0] || null;
}

// A ordem da lista: primeiro quem precisa de uma conversa, depois quem paga, quem
// testa e quem saiu. Dentro de cada uma, o mais novo primeiro.
const ORDEM_FIT = ['recusado', 'pagando', 'teste', 'cancelou'];
export const naOrdemDoFit = (assinantes) => (assinantes || []).slice().sort((a, b) => (
  ORDEM_FIT.indexOf(a.situacao) - ORDEM_FIT.indexOf(b.situacao)
  || (b.desde || '').localeCompare(a.desde || '')
  || a.nome.localeCompare(b.nome, 'pt-BR')
));

// Quanto cada aluno já pagou, por leadId, em centavos.
export function pagoPorAluno(titulos) {
  const mapa = new Map();
  for (const t of titulos || []) {
    if (!ehFit(t) || t.status !== STATUS_TITULO.PAGO || !t.leadId) continue;
    mapa.set(t.leadId, (mapa.get(t.leadId) || 0) + totalRecebidoCentavos(t.recebimento));
  }
  return mapa;
}

const ddmm = (dia) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}` : '');

// A coluna "Próxima cobrança". Sem os pagamentos lidos (`pago` null), a frase de
// quem cancelou não diz que ele usou só o teste.
export function cobrancaDoFit(a, { hoje, pago = null }) {
  if (a.situacao === 'recusado') return 'O app tenta de novo';
  if (a.situacao === 'teste') return a.ate ? `1ª cobrança em ${ddmm(a.ate)}` : 'Depois do teste';
  if (a.situacao === 'pagando') return ddmm(a.ate) || '—';
  if (a.ate && a.ate >= hoje) return `Usa até ${ddmm(a.ate)}`;
  return pago === 0 ? 'Usou só o teste' : '—';
}

// O dia da próxima cobrança, só de quem vai ser cobrado.
export const proximaDoFit = (a) => (a && (a.situacao === 'pagando' || a.situacao === 'teste') ? ddmm(a.ate) : '');

export const cancelaramNoMes = (assinantes, mes) => (assinantes || []).filter((a) => a.situacao === 'cancelou' && a.saiuEm?.startsWith(mes));

// A mensagem pronta do Conversar, para quem teve o cartão recusado.
export const mensagemDoFit = (primeiroNome = '') => (
  `${primeiroNome ? `Oi, ${primeiroNome}!` : 'Oi!'} Tudo bem? O cartão da sua assinatura do STRONIX Fit não passou. Para continuar usando, é só trocar o cartão no aplicativo, em Fit, na parte da assinatura.`
);
