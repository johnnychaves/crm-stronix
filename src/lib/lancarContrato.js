// src/lib/lancarContrato.js
// A conta da gaveta de lançar contrato (Stronix 2.0; spec
// docs/superpowers/specs/2026-11-30-adicional-de-modalidade-design.md). Puro:
// só importa módulos vizinhos sem pacote, para a api/ poder ler um dia.
// Valores do contrato em REAIS (como o `value` do plano); os títulos, em
// centavos inteiros.
import { comEntrada, gerarParcelas, problemaDasParcelas, rotulosDasParcelas, somarMeses } from './financeiro/titulos.js';
import { maskReais } from './financeiro/recebimento.js';
import { parcelasNoCartao } from './contratosRegras.js';
import { MOTIVO_OBRIGATORIO } from './vendaResponsavel.js';
import { adicionalLinha, adicionaisDoContrato, adicionaisJaIncluidos, adicionaisOferecidos, somaAdicionais } from './adicionais.js';
import { confirmBlockOf } from './contractModalView.js';
import { fmtBRL, lerValorMensal, parseValorBRL } from './format.js';
import { DISCOUNT_MODES, computeDiscount, plansWithSales, topSellingPlans } from './renewal.js';

const cents = (x) => Math.round(x * 100) / 100;

// A renovação difere só no passo Início (as opções), não na lista de passos.
// O "Contrato para assinar" (modelos de contrato, etapa 2) entra no fim, só
// quando o plano escolhido tem modelo. Os "Dados do aluno" vêm logo depois do
// plano, só quando falta algum campo do Cadastro obrigatório.
// No plano com recorrência, a "Cobrança no cartão" toma o lugar das Parcelas.
export function passosDe({ gestor, assinatura = false, recorrente = false, dados = false } = {}) {
  const dinheiro = recorrente ? 'cobranca' : 'parcelas';
  return ['plano', dados && 'dados', 'inicio', 'valor', gestor && 'responsavel', dinheiro, assinatura && 'assinatura'].filter(Boolean);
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

export const PROBLEMA_ORDEM = 'As datas precisam seguir a ordem das parcelas.';
const ORDEM = PROBLEMA_ORDEM;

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

export const PAY_DESLIGADO = 'Ligue o STRONIX Pay em Configurações para vender este plano.';

// As linhas do passo "Cobrança no cartão": o que o aluno vai autorizar. A
// primeira cobrança é no cadastro do cartão (decisão 1A do plano recorrente),
// mesmo que o contrato comece depois. `parcelas` é o retorno de parcelasDoLancamento.
export function linhasDaCobranca({ parcelas = [], hoje, meses, renova }) {
  if (!parcelas.length) return [];
  const [primeira, segunda] = parcelas;
  const ultima = parcelas[parcelas.length - 1];
  const igual = primeira.valorCentavos === ultima.valorCentavos;
  return [
    { rotulo: 'Cobranças', valor: `${parcelas.length} de ${reaisDe(ultima.valorCentavos)}` },
    { rotulo: 'Primeira', valor: `${primeira.vencimento === hoje ? 'Hoje, ao' : 'Ao'} cadastrar o cartão${igual ? '' : `, ${reaisDe(primeira.valorCentavos)}`}` },
    ...(segunda ? [{ rotulo: 'Depois', valor: `Todo dia ${Number(segunda.vencimento.slice(8, 10))}` }] : []),
    { rotulo: 'Última', valor: diaCurto(ultima.vencimento) },
    { rotulo: 'No fim do plano', valor: renova ? `Renova por mais ${meses} meses` : 'Não renova' },
  ];
}

// O resumo do passo Parcelas, quando ele fica para trás (com o passo "Contrato
// para assinar" depois dele, o resumo aparece). Antes caía no do Valor e dizia
// "Sem desconto". `parcelas` é o retorno de parcelasDoLancamento.
const diaCurto = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const reaisDe = (c) => fmtBRL(c / 100);
export function resumoDasParcelas({ jeito, parcelas = [] } = {}) {
  if (!parcelas.length) return 'Sem parcelas';
  if (parcelas.length === 1) return `À vista, ${reaisDe(parcelas[0].valorCentavos)}, vence ${diaCurto(parcelas[0].vencimento)}`;
  if (jeito === 'entrada') {
    const [entrada, ...resto] = parcelas;
    return `Entrada de ${reaisDe(entrada.valorCentavos)} e ${resto.length}x de ${reaisDe(resto[resto.length - 1].valorCentavos)}`;
  }
  // A primeira leva o resto da divisão: o valor dito é o das outras.
  return `${parcelas.length}x de ${reaisDe(parcelas[parcelas.length - 1].valorCentavos)}`;
}

// Formato de `estado` (o que cada passo precisa):
//   plano            o plano escolhido, ou null
//   inicioProblema   a frase do problema do início (startProblem do modal), ou null
//   descontoLigado   a chave "Dar desconto"
//   descontoValor    o texto digitado do desconto
//   foraDoFinal      a frase do valor final que não serve (valoresDoLancamento), ou null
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
    if (estado.foraDoFinal) return estado.foraDoFinal;
    if (estado.adicionalInvalido) return 'Informe o valor por mês do adicional.';
    if (!estado.pedeMotivo) return null;
    const doDesconto = estado.motivoDe !== 'adicional';
    return confirmBlockOf({
      plan: true, startsAt: true, hasDiscount: doDesconto, adicionalForaDaTabela: !doDesconto, reason: estado.motivo || null,
    }) || null;
  }
  if (passo === 'responsavel') {
    const r = estado.responsavel;
    return r?.troca && !String(r.motivo || '').trim() ? MOTIVO_OBRIGATORIO : null;
  }
  if (passo === 'cobranca' && estado.payDesligado) return PAY_DESLIGADO;
  if (passo === 'parcelas' || passo === 'cobranca') return estado.parcelas?.problema || null;
  return null;
}

// ---------------------------------------------------------------------------
// Valor e desconto, e os adicionais de modalidade
// ---------------------------------------------------------------------------

// O valor por mês de um adicional como o campo mascarado o mostra: 9.9 vira "9,90".
export const textoDoValorMensal = (v) => maskReais(String(Math.round((Number(v) || 0) * 100)));

// A máscara da porcentagem: só dígitos e uma vírgula (o ponto vale vírgula), uma casa. O que
// passa de 100 é recusado: fica o valor de antes (`anterior`).
export function maskPercentual(texto, anterior = '') {
  const s = String(texto ?? '').replace(/\./g, ',').replace(/[^\d,]/g, '');
  const [inteiro = '', ...resto] = s.split(',');
  const decimal = resto.join('').slice(0, 1);
  const i = inteiro.replace(/^0+(?=\d)/, '');
  if (Number(i) > 100 || (Number(i) === 100 && Number(decimal) > 0)) return anterior;
  if (!resto.length) return i;
  return `${i || '0'},${decimal}`;
}

// A conta do dinheiro, a mesma do ContractModal (computeDiscount sobre o plano, mais a
// soma dos adicionais). `est`: descontoLigado, descontoModo ('percent' | 'reais' | 'final'),
// descontoValor (o texto), adicionais ({ id: texto do valor por mês }). Duas diferenças de
// propósito do ContractModal, as duas no valor final:
// - ele é o total do contrato, com os adicionais dentro (o que se combina com o cliente). O
//   desconto continua saindo só do plano: o plano fica com o total menos os adicionais;
// - acima do contrato sem desconto, ou abaixo dos adicionais, não dá desconto e o passo
//   trava com a frase de `foraDoFinal` (o ContractModal cobraria o valor digitado).
export function valoresDoLancamento({ plano, catalogo, est } = {}) {
  const listValue = Number(plano?.value) || 0;
  const meses = Number(plano?.durationMonths) || 0;
  const ligado = Boolean(est?.descontoLigado);
  const modo = ligado ? est.descontoModo || DISCOUNT_MODES.PERCENT : DISCOUNT_MODES.NENHUM;
  const input = ligado ? est.descontoValor ?? '' : '';
  const oferecidos = plano ? adicionaisOferecidos({ plano, catalogo }) : [];
  const jaIncluidos = plano ? adicionaisJaIncluidos({ plano, catalogo }).map((a) => a.name) : [];
  const sel = est?.adicionais || {};
  const escolhidos = oferecidos.filter((a) => sel[a.id] != null);
  const valorDe = (a) => lerValorMensal(sel[a.id]);
  const adicionalInvalido = escolhidos.some((a) => valorDe(a) == null);
  const linhas = escolhidos.filter((a) => valorDe(a) != null)
    .map((a) => adicionalLinha({ adicional: a, meses, valorMensal: valorDe(a) }));
  const somaDosAdicionais = somaAdicionais(linhas).total;
  const semDesconto = cents(listValue + somaDosAdicionais);
  const combinado = modo === DISCOUNT_MODES.FINAL && listValue > 0 ? parseValorBRL(input) : null;
  const foraDoFinal = combinado == null ? null
    : combinado > semDesconto ? `O valor final não pode passar de ${fmtBRL(semDesconto)}, o contrato sem desconto.`
      : combinado < somaDosAdicionais ? `O valor final não pode ser menor que ${fmtBRL(somaDosAdicionais)}, só de adicional.`
        : null;
  const d = foraDoFinal ? computeDiscount({ listValue })
    : combinado != null ? computeDiscount({ listValue, mode: modo, input: cents(combinado - somaDosAdicionais) })
      : computeDiscount({ listValue, mode: modo, input });
  const adicionalForaDaTabela = linhas.some((l) => l.valorMensal !== l.valorMensalTabela);
  const pedeMotivo = d.hasDiscount || adicionalForaDaTabela;
  return {
    listValue, semDesconto, meses, foraDoFinal, ...d, oferecidos, jaIncluidos, linhas, adicionalInvalido, adicionalForaDaTabela, pedeMotivo,
    motivoDe: d.hasDiscount ? 'desconto' : adicionalForaDaTabela ? 'adicional' : null,
    total: cents(d.finalValue + somaDosAdicionais),
  };
}

// Os adicionais do contrato anterior que o plano aceita, no preço que tinham (só na
// renovação), sem os que a pessoa tirou.
export function adicionaisPreMarcados({ plano, catalogo, contratoAnterior, tirados = [], renovacao = false } = {}) {
  if (!renovacao || !plano) return {};
  const oferta = adicionaisOferecidos({ plano, catalogo });
  return Object.fromEntries(adicionaisDoContrato(contratoAnterior)
    .filter((l) => oferta.some((a) => a.id === l.id) && !tirados.includes(l.id))
    .map((l) => [l.id, textoDoValorMensal(l.valorMensal)]));
}

// Trocar de plano: saem os adicionais que o novo não aceita, os que ficam seguem e a
// renovação traz de volta os do contrato anterior que ele aceita.
export function adicionaisAoTrocarPlano({ plano, catalogo, atuais = {}, contratoAnterior, tirados = [], renovacao = false } = {}) {
  const oferta = plano ? adicionaisOferecidos({ plano, catalogo }) : [];
  return {
    ...adicionaisPreMarcados({ plano, catalogo, contratoAnterior, tirados, renovacao }),
    ...Object.fromEntries(Object.entries(atuais).filter(([k]) => oferta.some((a) => a.id === k))),
  };
}

// O teto de parcelas do passo Parcelas: o parcelasNoCartao do plano, quando ele tem
// regra, e 12 sem ela.
export const limiteDeParcelas = (plano) => (plano?.parcelasCartao == null ? 12 : parcelasNoCartao(plano));
