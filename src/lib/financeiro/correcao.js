// O que o Corrigir do contrato faz com as parcelas (spec
// 2026-12-01-financeiro-b-antigos-e-corrigir, Parte 1). Conta pura: recebe os
// títulos do lead e os dois totais em centavos e devolve o que gravar. Usa a
// diferença do total, e não "total menos pago", para não apagar o desconto de
// uma renegociação.
import { fmtBRL } from '../format.js';
import { STATUS_TITULO } from './titulos.js';

const porOrdem = (a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0)
  || String(a.vencimento).localeCompare(String(b.vencimento));

const linha = (t) => ({ id: t.id, rotulo: t.rotulo, vencimento: t.vencimento, de: t.valorCentavos, correcoesValor: t.correcoesValor || [] });

export function parcelasDaCorrecao({ titulos, contratoId, totalAntigoCentavos, totalNovoCentavos }) {
  const diferenca = totalNovoCentavos - totalAntigoCentavos;
  const vazio = { atualizar: [], cancelar: [], criar: null, pagoAMaisCentavos: 0 };
  const doContrato = (titulos || []).filter((t) => t.contratoId === contratoId && t.status !== STATUS_TITULO.CANCELADO);
  if (!diferenca || !doContrato.length) return vazio;
  const abertas = doContrato.filter((t) => t.status === STATUS_TITULO.ABERTO).sort(porOrdem);
  if (!abertas.length) {
    if (diferenca < 0) return { ...vazio, pagoAMaisCentavos: -diferenca };
    const ordem = doContrato.reduce((max, t) => Math.max(max, Number(t.ordem) || 0), 0) + 1;
    return { ...vazio, criar: { valorCentavos: diferenca, ordem } };
  }
  const novoAberto = abertas.reduce((s, t) => s + t.valorCentavos, 0) + diferenca;
  if (novoAberto <= 0) return { ...vazio, cancelar: abertas.map(linha), pagoAMaisCentavos: Math.max(0, -novoAberto) };
  // Menos centavos que parcelas: a divisão daria parcela de 0, que a regra
  // recusa. A primeira fica com tudo e as outras são canceladas. Ela vai na
  // gravação mesmo sem mudar de valor, para a frase não dizer "todas canceladas".
  if (novoAberto < abertas.length) {
    const [primeira, ...outras] = abertas;
    return { ...vazio, atualizar: [{ ...linha(primeira), para: novoAberto }], cancelar: outras.map(linha) };
  }
  const base = Math.floor(novoAberto / abertas.length);
  const resto = novoAberto - base * abertas.length;
  const atualizar = abertas
    .map((t, i) => ({ ...linha(t), para: base + (i === 0 ? resto : 0) }))
    .filter((x) => x.para !== x.de);
  return { ...vazio, atualizar };
}

export const mudaAlgo = (r) => Boolean(r && (r.atualizar.length || r.cancelar.length || r.criar));

// Quem vende não dá desconto: a correção que baixa o total em aberto (soma dos
// valores novos abaixo dos de antes, ou parcela cancelada) é só do gestor.
// `atualizar` é a lista { de, para }; `cancelados`, quantas parcelas são
// canceladas. Cancelar só acontece quando o total cai. Quem decide se pode é o
// can(appUser, ACTIONS.FIN_CANCELAR), na gravação (commitContractPatch).
export const DESCONTO_NA_CORRECAO = 'Só o gestor baixa o valor das parcelas. Fale com o gestor.';
export const baixaOAberto = (atualizar, cancelados = 0) =>
  cancelados > 0 || (atualizar || []).reduce((s, t) => s + (t.para - t.de), 0) < 0;

const reais = (centavos) => fmtBRL(centavos / 100);
const dia = (iso) => iso.split('-').reverse().join('/');

// A frase que entra no fim do texto da correção na linha do tempo. Conta só as
// parcelas que mudaram de valor.
export function fraseDaCorrecao(r, { vencimento = null } = {}) {
  if (!r) return '';
  const partes = [];
  if (r.atualizar.length === 1) partes.push(`A parcela em aberto passou para ${reais(r.atualizar[0].para)}.`);
  if (r.atualizar.length > 1) partes.push(`As ${r.atualizar.length} parcelas em aberto passaram a somar ${reais(r.atualizar.reduce((s, x) => s + x.para, 0))}.`);
  if (r.criar && vencimento) partes.push(`Nova parcela de ${reais(r.criar.valorCentavos)} para ${dia(vencimento)}.`);
  if (r.cancelar.length && !r.atualizar.length) partes.push('As parcelas em aberto foram canceladas.');
  if (r.cancelar.length === 1 && r.atualizar.length) partes.push('A outra parcela em aberto foi cancelada.');
  if (r.cancelar.length > 1 && r.atualizar.length) partes.push(`As outras ${r.cancelar.length} parcelas em aberto foram canceladas.`);
  if (r.pagoAMaisCentavos > 0) partes.push(`O cliente pagou ${reais(r.pagoAMaisCentavos)} a mais que o novo total.`);
  return partes.join(' ');
}
