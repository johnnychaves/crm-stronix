// src/lib/lancarContrato.js
// A conta da gaveta de lançar contrato (Stronix 2.0; spec
// docs/superpowers/specs/2026-11-30-adicional-de-modalidade-design.md). Puro:
// só importa módulos vizinhos sem pacote, para a api/ poder ler um dia.
// Valores do contrato em REAIS (como o `value` do plano); os títulos, em
// centavos inteiros.
import { comEntrada, gerarParcelas, problemaDasParcelas, rotulosDasParcelas, somarMeses } from './financeiro/titulos.js';
import { confirmBlockOf } from './contractModalView.js';
import { plansWithSales, topSellingPlans } from './renewal.js';

const cents = (x) => Math.round(x * 100) / 100;

// A renovação difere só no passo Início (as opções), não na lista de passos.
export function passosDe({ gestor } = {}) {
  return gestor ? ['plano', 'inicio', 'valor', 'responsavel', 'parcelas'] : ['plano', 'inicio', 'valor', 'parcelas'];
}

// Os mesmos três do modal de hoje: só planos ativos, contados nos contratos já gravados.
export function maisVendidos(planos, contratos) {
  const ativos = (planos || []).filter((p) => p.active !== false).sort((a, b) => (a.order || 0) - (b.order || 0));
  return topSellingPlans(plansWithSales(ativos, contratos), 3);
}

export const totalDoContrato = ({ valorPlano = 0, adicionaisTotal = 0 } = {}) => cents((Number(valorPlano) || 0) + (Number(adicionaisTotal) || 0));

export const valorPorMes = ({ total, meses } = {}) => (Number(meses) > 0 ? cents((Number(total) || 0) / Number(meses)) : 0);

export const datasPadrao = (inicio, n) => Array.from({ length: n }, (_, i) => somarMeses(inicio, i));

// Muda quando o que gera as parcelas muda. A gaveta guarda as datas editadas
// junto desta chave e as descarta quando ela troca (como a `chave` do
// pagamentoVenda), então nada é acertado num efeito.
export const chaveDoLancamento = ({ jeito, totalCentavos, vezes, entradaCentavos, inicio }) => [jeito, totalCentavos, vezes, entradaCentavos, inicio].join('|');

const ORDEM = 'As datas precisam seguir a ordem das parcelas.';

// `jeito`: 'avista' (um título), 'parcelado' (2 a `limite` iguais) ou 'entrada'
// (a entrada e o restante em 1 a `limite` iguais; `vezes` é o do restante).
// `datasEditadas`: { [índice]: 'AAAA-MM-DD' }. A soma dos títulos é sempre o total.
export function parcelasDoLancamento({ jeito, totalCentavos, vezes, entradaCentavos, inicio, datasEditadas = {}, limite = 12 } = {}) {
  if (!(totalCentavos > 0)) return { parcelas: [], problema: null };
  const fim = (parcelas, problema) => ({ parcelas, problema });
  let brutas;
  if (jeito === 'parcelado') {
    if (!Number.isInteger(vezes) || vezes < 2 || vezes > limite) return fim([], `Escolha de 2 a ${limite} parcelas.`);
    brutas = gerarParcelas({ totalCentavos, vezes, primeiroVencimento: inicio });
  } else if (jeito === 'entrada') {
    if (!Number.isInteger(entradaCentavos) || entradaCentavos <= 0 || entradaCentavos >= totalCentavos) return fim([], 'A entrada precisa ser menor que o total.');
    if (!Number.isInteger(vezes) || vezes < 1 || vezes > limite) return fim([], `Escolha de 1 a ${limite} parcelas.`);
    brutas = comEntrada(gerarParcelas({ totalCentavos, vezes: vezes + 1, primeiroVencimento: inicio }), totalCentavos, entradaCentavos);
  } else {
    brutas = gerarParcelas({ totalCentavos, vezes: 1, primeiroVencimento: inicio });
  }
  const rotulos = rotulosDasParcelas(brutas.length, jeito === 'entrada');
  const parcelas = brutas.map((p, i) => {
    const editada = Object.prototype.hasOwnProperty.call(datasEditadas || {}, i);
    return { rotulo: rotulos[i], valorCentavos: p.valorCentavos, vencimento: editada ? datasEditadas[i] : p.vencimento, editada };
  });
  const problema = problemaDasParcelas(parcelas, totalCentavos)
    || (parcelas.some((p, i) => i > 0 && p.vencimento < parcelas[i - 1].vencimento) ? ORDEM : null);
  return fim(parcelas, problema);
}

// Formato de `estado` (o que cada passo precisa):
//   plano            o plano escolhido, ou null
//   inicioProblema   a frase do problema do início (startProblem do modal), ou null
//   descontoLigado   a chave "Dar desconto"
//   descontoValor    o texto digitado do desconto
//   pedeMotivo       true quando o motivo é obrigatório (desconto no plano ou adicional fora da tabela)
//   motivo           o motivo escolhido, ou null
//   motivoDe         'desconto' | 'adicional' | null: de qual dos dois vem o pedido do motivo
//   adicionalInvalido  algum adicional com o valor por mês vazio ou inválido
//   parcelas         o retorno de parcelasDoLancamento
//   responsavel      { troca, motivo } (só do gestor)
// Devolve a frase do que falta no passo, ou null. As frases de motivo são as
// do confirmBlockOf do modal de hoje.
export function faltaParaContinuar({ passo, estado = {} } = {}) {
  if (passo === 'plano') return estado.plano ? null : 'Escolha um plano para continuar.';
  if (passo === 'inicio') return estado.inicioProblema || null;
  if (passo === 'valor') {
    if (estado.descontoLigado && !String(estado.descontoValor ?? '').trim()) return 'Informe o desconto.';
    if (estado.adicionalInvalido) return 'Informe o valor por mês do adicional.';
    if (!estado.pedeMotivo) return null;
    const doDesconto = estado.motivoDe !== 'adicional';
    return confirmBlockOf({
      plan: true, startsAt: true, hasDiscount: doDesconto, adicionalForaDaTabela: !doDesconto, reason: estado.motivo || null,
    }) || null;
  }
  if (passo === 'responsavel') {
    const r = estado.responsavel;
    return r?.troca && !String(r.motivo || '').trim() ? 'Escreva o motivo da troca de responsável.' : null;
  }
  if (passo === 'parcelas') return estado.parcelas?.problema || null;
  return null;
}
