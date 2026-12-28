// O que cada parcela diz na aba Financeiro da ficha, nos dois produtos. Puro.
import { fmtBRL } from '../format.js';
import { fromDateInputValue, getSafeDateOrNull } from '../dates.js';
import { VIA_CARTAO } from '../pay/link.js';
import { ehFit, mesDaMensalidade } from './fit.js';
import { diasDeAtraso, situacaoDoTitulo, totaisDoCliente } from './titulos.js';

export const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
export const ddmm = (iso) => fromDateInputValue(iso)?.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) || '';
export const ddmmaaaa = (iso) => fromDateInputValue(iso)?.toLocaleDateString('pt-BR') || '';
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// A avulsa aparece pela descrição.
export const nomeDaLinha = (t) => {
  if (ehFit(t)) return mesDaMensalidade(t).replace(/^./, (c) => c.toUpperCase());
  return t.contratoId ? t.rotulo : t.descricao || t.rotulo;
};

// Como a parcela foi paga. A cobrança do cartão cadastrado também chega pela
// Stripe, mas ninguém abriu link.
const comoPagou = (t) => {
  const r = t.recebimento || {};
  const parte = r.valorCentavos != null && r.valorCentavos < t.valorCentavos ? `${brl(r.valorCentavos)} de ${brl(t.valorCentavos)}` : null;
  const jeito = r.porId !== 'stripe' ? null : t.pagamentoLink?.via === VIA_CARTAO ? 'cobrança automática' : 'pelo link';
  return [r.forma, parte, jeito];
};

const canceladaEm = (t) => {
  const em = getSafeDateOrNull(t.cancelamento?.em);
  return em ? `Cancelada em ${em.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}` : null;
};

export function notaDe(t, situacao, hoje) {
  if (situacao === 'pago') {
    const data = t.recebimento?.data;
    return [data ? `Paga em ${ddmm(data)}` : 'Paga', ...comoPagou(t)].filter(Boolean).join(' · ');
  }
  if (situacao === 'vencido') return `Venceu há ${plural(diasDeAtraso(t, hoje), 'dia', 'dias')}`;
  if (situacao === 'cancelado') return [canceladaEm(t), t.cancelamento?.motivo].filter(Boolean).join(' · ');
  return '';
}

// O restante vem logo depois do título de origem, que tem a mesma ordem.
export const emOrdem = (a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)
  || (a.restanteDe ? 1 : 0) - (b.restanteDe ? 1 : 0)
  || String(a.vencimento).localeCompare(String(b.vencimento));

// ── STRONIX Gestão ─────────────────────────────────────────────────────────
// Recebido, em aberto e vencido são três partes que não se misturam: o em
// aberto daqui é só o que ainda vai vencer (Johnny, 27/12/2026). No
// `totaisDoCliente` ele soma o vencido, e é assim que o Stronilead lê.
export function totaisPorCor(titulos, hoje) {
  const { aberto, vencido, pago } = totaisDoCliente(titulos, hoje);
  return { recebido: pago, aberto: { centavos: aberto.centavos - vencido.centavos, qtd: aberto.qtd - vencido.qtd }, vencido };
}

// As duas listas da aba: o que falta receber, do vencimento mais antigo para o
// mais novo, e o que já foi, do mais novo para o mais antigo.
export function listasDaAba(titulos, hoje) {
  const falta = [], recebidas = [], canceladas = [];
  for (const t of titulos) {
    const s = situacaoDoTitulo(t, hoje);
    (s === 'pago' ? recebidas : s === 'cancelado' ? canceladas : falta).push(t);
  }
  const dia = (t) => t.recebimento?.data || t.vencimento || '';
  falta.sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)) || emOrdem(a, b));
  recebidas.sort((a, b) => dia(b).localeCompare(dia(a)) || emOrdem(b, a));
  canceladas.sort((a, b) => String(b.vencimento).localeCompare(String(a.vencimento)) || emOrdem(b, a));
  return { falta, recebidas, canceladas };
}

// As duas frases da linha: o dia que interessa e o que é a parcela. `contrato`
// é o nome do plano, só quando a ficha tem mais de uma origem de cobrança.
export function linhaDaParcela(t, hoje, { contrato = null } = {}) {
  const s = situacaoDoTitulo(t, hoje);
  const nome = nomeDaLinha(t);
  if (s === 'pago') {
    const data = t.recebimento?.data;
    return { titulo: data ? `Paga em ${ddmmaaaa(data)}` : 'Paga', nota: [nome, contrato, ...comoPagou(t)].filter(Boolean).join(' · ') };
  }
  if (s === 'cancelado') return { titulo: canceladaEm(t) || 'Cancelada', nota: [nome, contrato, t.cancelamento?.motivo].filter(Boolean).join(' · ') };
  if (s === 'vencido') return { titulo: `Venceu em ${ddmmaaaa(t.vencimento)}`, nota: [nome, contrato, `há ${plural(diasDeAtraso(t, hoje), 'dia', 'dias')}`].filter(Boolean).join(' · ') };
  return { titulo: t.vencimento === hoje ? 'Vence hoje' : `Vence em ${ddmmaaaa(t.vencimento)}`, nota: [nome, contrato].filter(Boolean).join(' · ') };
}
