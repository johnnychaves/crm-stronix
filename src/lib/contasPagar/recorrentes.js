// As contas que se repetem todo mês (stronix_pagar_recorrentes, só na Gestão).
// O modelo guarda o que se repete, e cada mês nasce como uma conta comum, com o
// id fixo rec-<modelo>-<mês>: por isso a mesma conta nunca nasce duas vezes.
// Nascem o mês atual e o seguinte, no lançamento e na tarefa da manhã
// (api/_pagarDiario.js). `geradoAte` é o último mês que já nasceu: mudar o
// modelo vale dali em diante, e desligar não mexe no que já foi lançado.
// Puro e sem pacote, porque a api também lê.
import { lerReais } from '../financeiro/recebimento.js';
import { brl, diaValido } from '../financeiro/telaFinanceiro.js';
import { STATUS_CONTA, camposDaConta, contaVazia, emReais, limitesDoMes, mesDoDia, mesPorExtenso, mesValido, problemaDaConta } from './contas.js';

// Quantos meses nascem de uma vez: o modelo que começa lá atrás continua na
// manhã seguinte.
export const MESES_POR_VEZ = 24;

export function mesMais(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

// O dia 31 vira o último dia no mês curto.
export function vencimentoNoMes(mes, dia) {
  const { ate } = limitesDoMes(mes);
  return `${mes}-${String(Math.min(Number(dia), Number(ate.slice(8)))).padStart(2, '0')}`;
}

export const idDaRecorrente = (modeloId, mes) => `rec-${modeloId}-${mes}`;
export const ehRecorrente = (conta) => Boolean(conta?.recorrenciaId);

// Os meses que faltam nascer. O modelo que começa mais para a frente já nasce
// com o primeiro mês, para quem lançou ver a conta no calendário.
export function mesesParaCriar(modelo, hoje) {
  if (!modelo?.ativo || !mesValido(modelo.inicio) || !diaValido(hoje)) return [];
  const de = modelo.geradoAte && modelo.geradoAte >= modelo.inicio ? mesMais(modelo.geradoAte, 1) : modelo.inicio;
  const seguinte = mesMais(mesDoDia(hoje), 1);
  const horizonte = modelo.geradoAte || modelo.inicio <= seguinte ? seguinte : modelo.inicio;
  const ate = modelo.fim && modelo.fim < horizonte ? modelo.fim : horizonte;
  const meses = [];
  for (let m = de; m <= ate && meses.length < MESES_POR_VEZ; m = mesMais(m, 1)) meses.push(m);
  return meses;
}

// A conta de um mês, sem a hora em que foi criada (quem grava põe).
export function contaDoModelo(modelo, modeloId, mes, { tenantId, porId = null, porNome = null }) {
  const vencimento = vencimentoNoMes(mes, modelo.dia);
  return {
    tenantId,
    descricao: modelo.descricao,
    fornecedorId: modelo.fornecedorId || null,
    fornecedorNome: modelo.fornecedorNome || null,
    categoriaId: modelo.categoriaId,
    valorCentavos: modelo.valorCentavos,
    vencimento,
    competencia: mes,
    codigoBarras: null,
    pix: modelo.pix || null,
    obs: modelo.obs || null,
    valorEstimado: modelo.estimado === true,
    status: STATUS_CONTA.ABERTO,
    parcela: null,
    grupoId: null,
    recorrenciaId: modeloId,
    anexos: [],
    origem: 'recorrencia',
    criadoPorId: porId,
    criadoPorNome: porNome,
  };
}

/* ── A gaveta ───────────────────────────────────────────────────────────── */

// O rascunho do modelo usa a mesma gaveta da conta. No lugar do vencimento, que
// é de cada mês, a pessoa muda o dia.
export const rascunhoDoModelo = (m) => ({
  ...contaVazia(),
  repete: 'mensal', descricao: m.descricao || '', fornecedorId: m.fornecedorId || null, fornecedorNome: m.fornecedorNome || '',
  categoriaId: m.categoriaId || '', valor: emReais(m.valorCentavos), estimado: m.estimado === true,
  dia: String(m.dia || ''), inicio: m.inicio, vencimento: vencimentoNoMes(m.inicio, m.dia || 1), fim: m.fim || '', pix: m.pix || '', obs: m.obs || '',
});
const diaDoRascunho = (r) => Number(r.dia === undefined ? String(r.vencimento).slice(8, 10) : r.dia);
export function problemaDoModelo(r) {
  const dia = diaDoRascunho(r);
  if (r.dia !== undefined && (!Number.isInteger(dia) || dia < 1 || dia > 31)) return { campo: 'dia', texto: 'O dia do vencimento vai de 1 a 31.' };
  return problemaDaConta({ ...r, repete: 'mensal' });
}

// Os campos do modelo que a pessoa escreve. O início só se escolhe no lançamento.
export function camposDoModelo(r) {
  const c = camposDaConta(r);
  return {
    descricao: c.descricao, fornecedorId: c.fornecedorId, fornecedorNome: c.fornecedorNome, categoriaId: c.categoriaId,
    valorCentavos: lerReais(r.valor), estimado: r.estimado === true, dia: diaDoRascunho(r), fim: r.fim || null, pix: c.pix, obs: c.obs,
  };
}

/* ── A lista e o liga e desliga ─────────────────────────────────────────── */

export const ordenarModelos = (modelos) => [...(modelos || [])].sort((a, b) => Number(b.ativo) - Number(a.ativo)
  || a.dia - b.dia || String(a.descricao).localeCompare(String(b.descricao), 'pt-BR'));

export const terminou = (m, hoje) => Boolean(m.fim) && m.fim < mesDoDia(hoje);
export function fraseDoModelo(m, hoje) {
  const quanto = `${m.estimado ? 'cerca de ' : ''}${brl(m.valorCentavos)}`;
  if (terminou(m, hoje)) return `Terminou em ${mesPorExtenso(m.fim)} · ${quanto}`;
  return [`Todo dia ${m.dia}`, quanto, m.fim && `até ${mesPorExtenso(m.fim)}`].filter(Boolean).join(' · ');
}
// Quanto as contas ligadas somam por mês.
export const somaPorMes = (modelos, hoje) => (modelos || []).filter((m) => m.ativo && !terminou(m, hoje)).reduce((s, m) => s + m.valorCentavos, 0);

// "Vale a partir de março de 2027": o primeiro mês que ainda não nasceu.
export const valeAPartirDe = (m) => mesPorExtenso(mesMais(m.geradoAte && m.geradoAte >= m.inicio ? m.geradoAte : mesMais(m.inicio, -1), 1));

// Ao ligar de novo, os meses em que ficou desligado não nascem: vale a partir
// do primeiro vencimento de hoje em diante.
export function geradoAoLigar(m, hoje) {
  const atual = mesDoDia(hoje);
  const primeiro = vencimentoNoMes(atual, m.dia) >= hoje ? atual : mesMais(atual, 1);
  const antes = mesMais(primeiro, -1);
  return m.geradoAte && m.geradoAte > antes ? m.geradoAte : antes;
}
