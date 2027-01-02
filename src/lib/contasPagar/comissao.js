// A comissão do mês fechado que vira conta a pagar (só na Gestão).
// Fechar o mês em Configurações > Comissões cria uma conta por pessoa, com o id
// fixo com-<mês>-<pessoa>-<volta>. A volta é quantas vezes o mês já foi reaberto:
// o mesmo fechamento nunca cria a conta duas vezes, e fechar de novo cria só o que
// falta além do que já foi pago. Reabrir cancela o que ainda não foi pago.
// Puro: a gravação mora em comissoes/fechamentoWrites.js.
import { diaValido } from '../financeiro/telaFinanceiro.js';
import { LIMITES_DA_CONTA, STATUS_CONTA, estaAberta, estaPaga, mesDoDia, mesPorExtenso, mesValido, saiuDaConta } from './contas.js';
import { mesMais } from './recorrentes.js';

export const ORIGEM_COMISSAO = 'comissao';
export const CATEGORIA_DA_COMISSAO = 'pessoal';
export const ehDaComissao = (c) => c?.origem === ORIGEM_COMISSAO;

export const idDaComissao = (mes, userId, volta) => `com-${mes}-${userId}-${volta}`;
// Os ids de uma pessoa no mês, do primeiro fechamento até o de agora.
export const idsDaPessoa = (mes, userId, volta) => Array.from({ length: volta + 1 }, (_, i) => idDaComissao(mes, userId, i));

// O dia 5 do mês seguinte ou, se já passou, hoje.
export function vencimentoSugerido(mes, hoje) {
  const dia = `${mesMais(mes, 1)}-05`;
  return dia < hoje ? hoje : dia;
}

export function problemaDoVencimento(vencimento, mes) {
  if (!diaValido(vencimento)) return 'Escolha o dia do vencimento.';
  if (!mesValido(mes) || vencimento < `${mes}-01`) return 'O vencimento não pode ser antes do mês da comissão.';
  return '';
}

const centavos = (v) => Math.round(Number(v) || 0);
const vale = (c) => estaAberta(c) || estaPaga(c);

// O que falta lançar. `contas` são as contas de comissão do mês, com o id. Quem já
// recebeu mais do que o total de agora não ganha conta, e vai em `aMais` para a
// academia acertar com a pessoa. A conta deste fechamento que alguém cancelou à
// mão não volta.
export function planoDasContas({ mes, pessoas, volta = 0, contas = [] }) {
  const porId = new Map(contas.map((c) => [c.id, c]));
  const criar = [];
  const aMais = [];
  for (const p of pessoas) {
    const total = Math.max(0, centavos(p.total));
    const ids = idsDaPessoa(mes, p.userId, volta);
    const jaTem = ids.map((id) => porId.get(id)).filter(vale).reduce((s, c) => s + centavos(c.valorCentavos), 0);
    if (jaTem > total) aMais.push({ userId: p.userId, nome: p.nome, centavos: jaTem - total });
    const id = ids[ids.length - 1];
    if (total > jaTem && !porId.has(id)) criar.push({ id, userId: p.userId, nome: p.nome, valorCentavos: total - jaTem });
  }
  return { criar, aMais, totalCentavos: criar.reduce((s, c) => s + c.valorCentavos, 0) };
}

// A conta de uma pessoa, sem o criadoEm (quem grava põe a hora do servidor).
export function contaDaComissao({ nome, valorCentavos }, { mes, vencimento, tenantId, porId = null, porNome = null }) {
  const quem = String(nome || '').trim();
  return {
    tenantId,
    descricao: `Comissão de ${quem || 'pessoa fora da equipe'}`.slice(0, LIMITES_DA_CONTA.descricao),
    fornecedorId: null,
    fornecedorNome: quem.slice(0, LIMITES_DA_CONTA.fornecedor) || null,
    categoriaId: CATEGORIA_DA_COMISSAO,
    valorCentavos,
    vencimento,
    competencia: mes,
    codigoBarras: null,
    pix: null,
    obs: null,
    valorEstimado: false,
    status: STATUS_CONTA.ABERTO,
    parcela: null,
    grupoId: null,
    recorrenciaId: null,
    anexos: [],
    origem: ORIGEM_COMISSAO,
    criadoPorId: porId,
    criadoPorNome: porNome,
  };
}

export const motivoDoReabrir = (motivo) => `Mês da comissão reaberto: ${motivo}`.slice(0, LIMITES_DA_CONTA.motivo);

// O retrato das contas de um mês fechado, sem as canceladas. O primeiro mês em que
// alguma vence é para onde o link leva.
export function resumoDasContas(contas = []) {
  const valem = contas.filter(vale);
  const soma = (lista) => lista.reduce((s, c) => s + centavos(saiuDaConta(c)), 0);
  const abertas = valem.filter(estaAberta);
  return { quantas: valem.length, totalCentavos: soma(valem), abertas: abertas.length, abertasCentavos: soma(abertas), pagas: valem.length - abertas.length, primeiroMes: valem.map((c) => mesDoDia(c.vencimento)).sort()[0] || '' };
}

export const textoDaOrigem = (c) => `comissão de ${mesPorExtenso(c.competencia)}`;
