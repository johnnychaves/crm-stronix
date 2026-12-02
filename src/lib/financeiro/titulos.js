// src/lib/financeiro/titulos.js
// A conta do Financeiro do cliente (spec
// docs/superpowers/specs/2026-11-29-financeiro-do-cliente-design.md). A venda
// gera os títulos (stronix_titulos), e cada um é recebido num passo à parte.
// Os valores são sempre centavos inteiros, e as datas, texto AAAA-MM-DD do
// calendário. O "vencido" não é gravado: é o título aberto com vencimento
// antes de hoje, no dia de Brasília. Puro: só importa o
// api/_horarioDeBrasilia.js e o ../format.js, que não importam nada.
import { diaDeBrasilia, isoDoDia } from '../../../api/_horarioDeBrasilia.js';
import { fmtBRL } from '../format.js';

export const STATUS_TITULO = Object.freeze({ ABERTO: 'aberto', PAGO: 'pago', CANCELADO: 'cancelado' });
export const FORMAS = Object.freeze(['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Transferência']);

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n) => String(n).padStart(2, '0');

export const hojeEmBrasilia = (agora = new Date()) => isoDoDia(diaDeBrasilia(agora));

// O mesmo dia `n` meses depois. No mês que não tem o dia, o último dia do mês;
// o dia original volta no mês seguinte, porque a conta parte sempre do início.
export function somarMeses(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const alvo = new Date(Date.UTC(y, m - 1 + n, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  return `${alvo.getUTCFullYear()}-${pad(alvo.getUTCMonth() + 1)}-${pad(Math.min(d, ultimo))}`;
}

// O total em `vezes` partes iguais, em centavos, com o resto na primeira, e um
// vencimento por mês a partir do primeiro.
export function gerarParcelas({ totalCentavos, vezes, primeiroVencimento }) {
  const n = Math.max(1, Math.floor(vezes));
  const base = Math.floor(totalCentavos / n);
  const resto = totalCentavos - base * n;
  return Array.from({ length: n }, (_, i) => ({
    ordem: i,
    valorCentavos: base + (i === 0 ? resto : 0),
    vencimento: somarMeses(primeiroVencimento, i),
  }));
}

// A primeira parcela vira a entrada, e as outras dividem o que sobra em partes
// iguais, com o resto dos centavos na primeira delas. É o que acontece quando
// quem vende troca o valor da primeira parcela (decisão do plano do PR 1: o
// resto dos centavos da divisão sozinho não vira entrada).
export function comEntrada(parcelas, totalCentavos, entradaCentavos) {
  const n = parcelas.length;
  if (n < 2) return parcelas;
  const sobra = totalCentavos - entradaCentavos;
  if (sobra < 0) return parcelas.map((p, i) => (i === 0 ? { ...p, valorCentavos: entradaCentavos } : p));
  const base = Math.floor(sobra / (n - 1));
  const resto = sobra - base * (n - 1);
  return parcelas.map((p, i) => ({ ...p, valorCentavos: i === 0 ? entradaCentavos : base + (i === 1 ? resto : 0) }));
}

export function rotulosDasParcelas(n, entrada) {
  if (n <= 1) return ['Parcela única'];
  if (entrada) return ['Entrada', ...Array.from({ length: n - 1 }, (_, i) => `${i + 1} de ${n - 1}`)];
  return Array.from({ length: n }, (_, i) => `${i + 1} de ${n}`);
}

export function conferirSoma(parcelas, totalCentavos) {
  const soma = (parcelas || []).reduce((s, p) => s + (Number(p.valorCentavos) || 0), 0);
  return { soma, diferenca: soma - totalCentavos, bate: soma === totalCentavos };
}

// O primeiro problema das parcelas, ou null.
export function problemaDasParcelas(parcelas, totalCentavos) {
  if ((parcelas || []).some((p) => !Number.isInteger(p.valorCentavos) || p.valorCentavos <= 0)) return 'Toda parcela precisa de um valor.';
  if ((parcelas || []).some((p) => !ISO_RE.test(p.vencimento || ''))) return 'Toda parcela precisa de uma data de vencimento.';
  if (!conferirSoma(parcelas, totalCentavos).bate) return 'A soma das parcelas não bate com o valor do contrato.';
  return null;
}

// Os títulos que a venda grava. Sem parcelar, um só, com o valor inteiro,
// vencendo no início do contrato.
export function titulosDaVenda({ parcelar, parcelas = [], entrada = false, totalCentavos, inicio }) {
  if (!parcelar) return [{ ordem: 0, rotulo: 'Parcela única', valorCentavos: totalCentavos, vencimento: inicio }];
  const rotulos = rotulosDasParcelas(parcelas.length, entrada);
  return parcelas.map((p, i) => ({ ordem: i, rotulo: rotulos[i], valorCentavos: p.valorCentavos, vencimento: p.vencimento }));
}

// 'pago', 'cancelado', 'vencido' ou 'aberto'. `hoje` é o AAAA-MM-DD de
// Brasília (hojeEmBrasilia).
export function situacaoDoTitulo(titulo, hoje) {
  if (titulo?.status === STATUS_TITULO.PAGO) return 'pago';
  if (titulo?.status === STATUS_TITULO.CANCELADO) return 'cancelado';
  return (titulo?.vencimento || '') < hoje ? 'vencido' : 'aberto';
}

// O dinheiro que entrou num recebimento: a parte da parcela, a multa e os juros
// (Financeiro C). É a única soma disso: a Receita, o caixa e as telas a usam. A
// comissão por recebimento fica só com o valorCentavos.
export const totalRecebidoCentavos = (r) => (Number(r?.valorCentavos) || 0) + (Number(r?.multaCentavos) || 0) + (Number(r?.jurosCentavos) || 0);

// Os totais do alto da aba. O em aberto conta os vencidos; o pago soma o que
// foi recebido; o cancelado fica fora.
export function totaisDoCliente(titulos, hoje) {
  const t = { aberto: { centavos: 0, qtd: 0 }, vencido: { centavos: 0, qtd: 0, desde: null }, pago: { centavos: 0, qtd: 0 } };
  for (const ti of titulos || []) {
    const s = situacaoDoTitulo(ti, hoje);
    if (s === 'pago') {
      t.pago.centavos += ti.recebimento ? totalRecebidoCentavos(ti.recebimento) : Number(ti.valorCentavos) || 0;
      t.pago.qtd += 1;
    } else if (s === 'aberto' || s === 'vencido') {
      t.aberto.centavos += Number(ti.valorCentavos) || 0;
      t.aberto.qtd += 1;
      if (s === 'vencido') {
        t.vencido.centavos += Number(ti.valorCentavos) || 0;
        t.vencido.qtd += 1;
        if (!t.vencido.desde || ti.vencimento < t.vencido.desde) t.vencido.desde = ti.vencimento;
      }
    }
  }
  return t;
}

// Quantos dias de calendário o título está vencido em `hoje` (0 quando não
// venceu). As duas datas são AAAA-MM-DD.
export function diasDeAtraso(titulo, hoje) {
  if (situacaoDoTitulo(titulo, hoje) !== 'vencido') return 0;
  const ms = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((ms(hoje) - ms(titulo.vencimento)) / 86400000);
}

// ---- Recebimento (PR 2) ----

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => (ISO_RE.test(iso || '') ? iso.split('-').reverse().join('/') : '');
const CREDITO = 'Cartão de crédito';
const COMO = {
  Pix: 'no Pix',
  Dinheiro: 'em dinheiro',
  'Cartão de débito': 'no cartão de débito',
  'Cartão de crédito': 'no cartão de crédito',
  Boleto: 'no boleto',
  'Transferência': 'por transferência',
};

// Em quantas vezes o cartão de crédito pode passar: o limite do contrato
// vendido (parcelasRegra) e, no contrato sem regra, 12.
export function limiteDoCartao(contrato) {
  const n = contrato?.parcelasRegra;
  return Number.isInteger(n) && n >= 1 && n <= 24 ? n : 12;
}

// O que o Receber vai gravar, ou o primeiro problema. `hoje` é o AAAA-MM-DD de
// Brasília; a data do recebimento pode ser passada, nunca futura. Recebendo
// menos que o título, sobra o restante, que vira um título novo.
export function planoDoRecebimento({ titulo, recebidoCentavos, forma, vezesCartao, data, hoje, vencimentoRestante, limiteCartao }) {
  const valor = Number(titulo?.valorCentavos) || 0;
  const credito = forma === CREDITO;
  // O restante sai do valor recebido, mesmo com outro problema no formulário,
  // para o aviso aparecer enquanto a pessoa escolhe a forma.
  const valido = Number.isInteger(recebidoCentavos) && recebidoCentavos > 0 && recebidoCentavos <= valor;
  const restanteCentavos = valido ? valor - recebidoCentavos : 0;
  const fim = (problema) => ({ problema, restanteCentavos, vezesCartao: null });
  if (!Number.isInteger(recebidoCentavos) || recebidoCentavos <= 0) return fim('Informe o valor recebido.');
  if (recebidoCentavos > valor) return fim('O valor recebido passa do valor da parcela.');
  if (!FORMAS.includes(forma)) return fim('Escolha a forma de pagamento.');
  if (credito && !(Number.isInteger(vezesCartao) && vezesCartao >= 1 && vezesCartao <= limiteCartao)) return fim('Escolha em quantas vezes no cartão.');
  if (!ISO_RE.test(data || '')) return fim('Informe a data do recebimento.');
  if (data > hoje) return fim('A data do recebimento não pode ser futura.');
  if (restanteCentavos > 0 && !ISO_RE.test(vencimentoRestante || '')) return fim('Informe o vencimento do restante.');
  return { problema: null, restanteCentavos, vezesCartao: credito ? vezesCartao : null };
}

// O título no meio da frase: "parcela 2 de 10" para o rótulo numerado, e o
// rótulo como está para os outros ("Entrada", "Restante", "Parcela única",
// "Renegociação 1 de 3", "Diferença").
const nomeDoTitulo = (rotulo) => (/^\d+ de \d+$/.test(String(rotulo || '')) ? `parcela ${rotulo}` : String(rotulo || ''));
// O mesmo nome no começo de frase ou num título de tela: "Parcela 2 de 10".
export const tituloLegivel = (rotulo) => { const n = nomeDoTitulo(rotulo); return `${n.charAt(0).toUpperCase()}${n.slice(1)}`; };

// A linha do tempo do recebimento: "Parcela 2 de 10 recebida: R$ 273,90 no
// Pix." Com acréscimo: ", com multa e juros de R$ 3,10." Dispensado: ". Multa e
// juros dispensados: <motivo>." No parcial, diz o restante e o vencimento dele.
export function textoDoRecebimento({ rotulo, valorCentavos, forma, vezesCartao, bandeira = null, restanteCentavos = 0, vencimentoRestante = null, acrescimoCentavos = 0, dispensa = null }) {
  const sujeito = `${tituloLegivel(rotulo)} ${rotulo === 'Restante' ? 'recebido' : 'recebida'}`;
  const resto = restanteCentavos > 0 ? ` Ficou um restante de ${brl(restanteCentavos)}, vencendo em ${ddmmaaaa(vencimentoRestante)}.` : '';
  const parcelado = forma === CREDITO && vezesCartao > 1;
  // Com a bandeira: "no cartão de crédito Visa, 3x". Sem ela, o texto de sempre.
  const como = bandeira ? `${COMO[forma] || `em ${forma}`} ${bandeira}${parcelado ? `, ${vezesCartao}x` : ''}` : `${COMO[forma] || `em ${forma}`}${parcelado ? ` em ${vezesCartao}x` : ''}`;
  const acr = acrescimoCentavos > 0 ? `, com multa e juros de ${brl(acrescimoCentavos)}` : '';
  const dispensado = dispensa ? ` Multa e juros dispensados: ${String(dispensa).trim().replace(/\.+$/, '')}.` : '';
  return `${sujeito}: ${brl(valorCentavos)} ${como}${acr}.${dispensado}${resto}`;
}

// A linha do tempo do recebimento desfeito pelo gestor.
export function textoDoEstorno({ rotulo, valorCentavos, motivo }) {
  const m = String(motivo || '').trim().replace(/\.+$/, '');
  return `Recebimento desfeito: ${nomeDoTitulo(rotulo)}, ${brl(valorCentavos)}. Motivo: ${m}.`;
}

// O título do restante que o recebimento parcial gerou, na lista do lead.
export function restanteDe(titulo, titulos) {
  const id = titulo?.recebimento?.restanteId;
  return id ? (titulos || []).find((t) => t.id === id) || null : null;
}
