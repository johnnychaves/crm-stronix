// As contas dos pontos do Clube de recompensas. Cada ganho é uma entrada
// (stronix_clube_pontos) com o que ainda resta dela e o dia em que vence. A
// troca gasta primeiro o que vence antes e guarda de onde tirou, para o código
// que ninguém usou devolver tudo com o prazo que já tinha.
//
// Puro: a api/ lê. Só importa contas de dia.
import { ddmm, diaEmBrasilia, diasEntre, diaValido, somarDias } from '../faltosos/dias.js';
import { somarMeses } from '../financeiro/titulos.js';
import { deriveLeadContractStatus, CONTRACT_STATUS, neverTookEffect } from '../contracts.js';
import { contractEndOf } from '../contractHistory.js';
import { parcelasVencidas } from '../trancamento.js';

export const TIPO = Object.freeze({ AULA: 'aula', PLANO: 'plano', FREQUENCIA: 'frequencia', EM_DIA: 'em_dia' });
export const RESGATE = Object.freeze({ ABERTO: 'aberto', ENTREGUE: 'entregue', CANCELADO: 'cancelado', VENCIDO: 'vencido' });
export const PIX = Object.freeze({ A_PAGAR: 'a_pagar', PAGO: 'pago', CANCELADO: 'cancelado' });

// O app avisa que os pontos estão para vencer com esta antecedência.
export const AVISAR_DIAS = 60;
export const EXTRATO_MAX = 60;
export const ABERTOS_MAX = 5;

export const idDaAula = (amigoId) => `aula_${amigoId}`;
export const idDoPlano = (amigoId) => `plano_${amigoId}`;
export const idDaFrequencia = (leadId, mes) => `freq_${leadId}_${mes}`;
export const idDoEmDia = (leadId, mes) => `emdia_${leadId}_${mes}`;

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const nomeDoMes = (mes) => MESES[Number(String(mes ?? '').slice(5, 7)) - 1] ?? '';

// A entrada nova, pronta para gravar (sem a hora do servidor).
export function novaEntrada({ tipo, leadId, pontos, dia, meses, mes = null, vezes = null, amigoId = null, amigoNome = null }) {
  return { leadId, tipo, pontos, restam: pontos, dia, mes, vezes, venceEm: somarMeses(dia, meses), amigoId, amigoNome };
}

// O dia do vencimento ainda vale.
export const entradaVale = (e, hojeDia) => Number(e?.restam) > 0 && diaValido(e?.venceEm) && e.venceEm >= hojeDia;

export const saldoDe = (entradas, hojeDia) => (entradas || []).reduce((s, e) => s + (entradaVale(e, hojeDia) ? e.restam : 0), 0);

const antes = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const naOrdemDoGasto = (entradas, hojeDia) => (entradas || []).filter((e) => entradaVale(e, hojeDia))
  .sort((a, b) => antes(a.venceEm, b.venceEm) || antes(a.dia, b.dia) || antes(a.id, b.id));

// De quais entradas sai o preço, a que vence antes primeiro:
// [{ id, pontos, restam }], ou null quando os pontos não chegam.
export function gastar(entradas, preco, hojeDia) {
  if (!Number.isInteger(preco) || preco <= 0) return null;
  let falta = preco;
  const saidas = [];
  for (const e of naOrdemDoGasto(entradas, hojeDia)) {
    if (!falta) break;
    const usa = Math.min(falta, e.restam);
    falta -= usa;
    saidas.push({ id: e.id, pontos: usa, restam: e.restam - usa });
  }
  return falta ? null : saidas;
}

// O caminho de volta: [{ id, restam }] das entradas que ainda existem. O prazo
// é o de antes, então o que venceu no meio volta vencido.
export function devolver(consumiu, entradas) {
  const porId = new Map((entradas || []).map((e) => [e.id, e]));
  const soma = new Map();
  for (const c of consumiu || []) if (porId.has(c?.id) && c.pontos > 0) soma.set(c.id, (soma.get(c.id) || 0) + c.pontos);
  return [...soma].map(([id, p]) => ({ id, restam: Math.min(porId.get(id).pontos, porId.get(id).restam + p) }));
}

// O que vence e quando, do mais perto para o mais longe: [{ dia, pontos }].
export function vencimentosDe(entradas, hojeDia) {
  const porDia = new Map();
  for (const e of naOrdemDoGasto(entradas, hojeDia)) porDia.set(e.venceEm, (porDia.get(e.venceEm) || 0) + e.restam);
  return [...porDia].map(([dia, pontos]) => ({ dia, pontos }));
}

export const venceLogo = (vencimento, hojeDia) => {
  const n = diasEntre(hojeDia, vencimento?.dia);
  return n != null && n <= AVISAR_DIAS;
};

export function tituloDaEntrada(e) {
  const amigo = e?.amigoNome || 'Um amigo';
  if (e?.tipo === TIPO.AULA) return `${amigo} fez a primeira aula`;
  if (e?.tipo === TIPO.PLANO) return `${amigo} fechou um plano`;
  if (e?.tipo === TIPO.FREQUENCIA) return e.vezes ? `Treinou ${e.vezes} vezes em ${nomeDoMes(e.mes)}` : `Frequência de ${nomeDoMes(e.mes)}`;
  return `Mensalidade em dia em ${nomeDoMes(e?.mes)}`;
}

const gastou = (r) => r?.status === RESGATE.ABERTO || r?.status === RESGATE.ENTREGUE;

// Tudo o que entrou e saiu, do mais novo para o mais velho. A troca cancelada e
// a que venceu somem, porque os pontos voltaram. A soma do extrato inteiro é o
// saldo.
export function extratoDe(entradas, resgates, hojeDia) {
  const linhas = [];
  const vencidos = new Map();
  for (const e of entradas || []) {
    linhas.push({ id: e.id, dia: e.dia, titulo: tituloDaEntrada(e), pontos: e.pontos });
    if (e.restam > 0 && diaValido(e.venceEm) && e.venceEm < hojeDia) vencidos.set(e.venceEm, (vencidos.get(e.venceEm) || 0) + e.restam);
  }
  for (const [dia, pontos] of vencidos) linhas.push({ id: `venceu_${dia}`, dia: somarDias(dia, 1), titulo: 'Pontos que venceram', pontos: -pontos });
  for (const r of resgates || []) if (gastou(r)) linhas.push({ id: r.id, dia: r.dia, titulo: `Trocou por ${r.premioNome}`, pontos: -r.pontos });
  return linhas.sort((a, b) => antes(b.dia, a.dia) || antes(b.id, a.id));
}

// ---- Quem pode trocar ----

const PODE_TROCAR = new Set([CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER, CONTRACT_STATUS.TRANCADO]);
export const BLOQUEIO = Object.freeze({ PARCELA: 'parcela', SEM_CONTRATO: 'sem_contrato' });

export const temContrato = (lead, agora) => PODE_TROCAR.has(deriveLeadContractStatus(lead, agora));

// Por que este aluno não troca agora, ou null. Os pontos dele ficam guardados.
export function bloqueioDe({ lead, titulos, agora, hojeDia }) {
  if (!temContrato(lead, agora)) return BLOQUEIO.SEM_CONTRATO;
  return parcelasVencidas(titulos, hojeDia).length ? BLOQUEIO.PARCELA : null;
}

// ---- O código da recepção ----

export const CODIGO_RE = /^\d{4}$/;
export const resgateVenceu = (r, hojeDia) => r?.status === RESGATE.ABERTO && diaValido(r.valeAte) && r.valeAte < hojeDia;

// Um código de 4 números que ninguém está usando. `sorteio(n)` devolve um
// inteiro de 0 a n-1. null só com os 9.000 códigos ocupados.
export function codigoLivre(usados, sorteio) {
  const ocupados = new Set(usados);
  const livres = [];
  for (let n = 1000; n <= 9999; n += 1) if (!ocupados.has(String(n))) livres.push(n);
  return livres.length ? String(livres[sorteio(livres.length)]) : null;
}

export const valeAteTexto = (r) => `Vale até ${ddmm(r?.valeAte)}`;

// ---- Frequência e mensalidade em dia ----

// Quantos dias do mês a pessoa veio, a partir do dia em que o clube começou.
export function diasNoMes(presenca, desde) {
  return Object.keys(presenca?.dias || {}).filter((d) => diaValido(d) && (!desde || d >= desde)).length;
}

export const mesAnterior = (mes) => somarMeses(`${mes}-01`, -1).slice(0, 7);
export const mesSeguinte = (mes) => somarMeses(`${mes}-01`, 1).slice(0, 7);

// Algum destes contratos valeu entre os dois dias? Pelas datas de cada um, e não
// pela situação de hoje. O trancado ainda não terminou, mesmo com o fim antigo.
export const valeuEntre = (contratos, de, ate) => (contratos || []).some((c) => {
  const inicio = diaEmBrasilia(c?.startsAt);
  const fim = c?.status === CONTRACT_STATUS.TRANCADO ? null : diaEmBrasilia(contractEndOf(c));
  return Boolean(inicio) && !neverTookEffect(c) && inicio <= ate && (!fim ? c.status === CONTRACT_STATUS.TRANCADO : fim >= de);
});
