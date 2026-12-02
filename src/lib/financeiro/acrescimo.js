// src/lib/financeiro/acrescimo.js
// A multa e os juros da parcela vencida (spec 2026-12-01-financeiro-c, Parte 1).
// O atraso são os dias de calendário entre o vencimento e hoje (texto
// AAAA-MM-DD do dia de Brasília). Dentro da tolerância não há acréscimo;
// passou, conta desde o vencimento. Multa uma vez, juros simples por dia, sobre
// o valor da parcela em aberto. Puro: a tela e a gravação usam a mesma conta.
import { configFinanceiro, percentualTexto } from './config.js';
import { distribuirRecebimento } from './recebimento.js';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const msDoDia = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };

export const MOTIVOS_DISPENSA = Object.freeze(['Atraso foi do banco', 'Primeira vez', 'Combinado com o gestor']);
export const MOTIVO_DISPENSA_MAX = 200;
export const NAO_COBRE = 'O valor não cobre a multa e os juros.';
export const FICA_COM_ACRESCIMO = 'Desmarque a parcela que fica em aberto: ela tem multa e juros.';
export const FALTA_MOTIVO = 'Escreva por que não cobrar a multa e os juros.';

// n / d arredondado, com o meio para cima (n >= 0, d > 0, inteiros).
const divideArredonda = (n, d) => Math.floor((2 * n + d) / (2 * d));

export function acrescimoDe({ valorCentavos, vencimento, hoje, config }) {
  if (!ISO_RE.test(vencimento || '') || !ISO_RE.test(hoje || '') || vencimento >= hoje) return { dias: 0, multaCentavos: 0, jurosCentavos: 0 };
  const cfg = configFinanceiro(config);
  const dias = Math.round((msDoDia(hoje) - msDoDia(vencimento)) / 86400000);
  if (dias <= cfg.toleranciaDias) return { dias, multaCentavos: 0, jurosCentavos: 0 };
  const v = Number(valorCentavos) || 0;
  // Conta em inteiros (percentual em centésimos), com o meio centavo para cima:
  // em ponto flutuante, 6382,5 virava 6382,4999… e perdia o centavo.
  const centesimos = (p) => Math.round((p || 0) * 100);
  return {
    dias,
    multaCentavos: divideArredonda(v * centesimos(cfg.multaPercent), 10000),
    jurosCentavos: divideArredonda(v * centesimos(cfg.jurosMesPercent) * dias, 300000),
  };
}

// O acréscimo de cada título marcado e a soma. `diasJuros` diz os dias quando
// só uma parcela tem juros (o rótulo "11 dias" do mockup).
export function acrescimosDosTitulos(titulos, { hoje, config }) {
  const cfg = configFinanceiro(config);
  const porId = {};
  let multaCentavos = 0;
  let jurosCentavos = 0;
  const diasComJuros = [];
  for (const t of titulos || []) {
    const a = acrescimoDe({ valorCentavos: t.valorCentavos, vencimento: t.vencimento, hoje, config: cfg });
    porId[t.id] = a;
    multaCentavos += a.multaCentavos;
    jurosCentavos += a.jurosCentavos;
    if (a.jurosCentavos > 0) diasComJuros.push(a.dias);
  }
  return { porId, multaCentavos, jurosCentavos, totalCentavos: multaCentavos + jurosCentavos, diasJuros: diasComJuros.length === 1 ? diasComJuros[0] : null };
}

export const rotuloDaMulta = (config) => `Multa (${percentualTexto(configFinanceiro(config).multaPercent)}%)`;
export function rotuloDosJuros(config, { diasJuros = null } = {}) {
  const dias = diasJuros ? `, ${diasJuros} ${diasJuros === 1 ? 'dia' : 'dias'}` : '';
  return `Juros (${percentualTexto(configFinanceiro(config).jurosMesPercent)}% ao mês${dias})`;
}

// O dinheiro recebido paga primeiro o acréscimo, por inteiro; o que sobra vai
// para as parcelas pela distribuição de sempre. `porId` é o acréscimo cobrado de
// cada título (vazio com a chave desligada). Cada linha leva o acréscimo do seu
// título. A parcela com acréscimo que não recebe nada é recusada, porque o
// acréscimo dela não teria onde ser gravado.
export function distribuirComAcrescimo(titulos, recebidoCentavos, porId = {}) {
  const de = (id) => porId[id] || { multaCentavos: 0, jurosCentavos: 0 };
  const acrescimoCentavos = (titulos || []).reduce((s, t) => s + de(t.id).multaCentavos + de(t.id).jurosCentavos, 0);
  const falha = (problema) => ({ linhas: [], restanteCentavos: 0, acrescimoCentavos, problema });
  if (acrescimoCentavos > 0 && Number.isInteger(recebidoCentavos) && recebidoCentavos > 0 && recebidoCentavos <= acrescimoCentavos) return falha(NAO_COBRE);
  const base = Number.isInteger(recebidoCentavos) ? recebidoCentavos - acrescimoCentavos : recebidoCentavos;
  const d = distribuirRecebimento(titulos, base);
  if (d.problema) return falha(d.problema);
  const linhas = d.linhas.map((l) => ({ ...l, ...de(l.id) }));
  if (linhas.some((l) => l.pagoCentavos <= 0 && l.multaCentavos + l.jurosCentavos > 0)) return falha(FICA_COM_ACRESCIMO);
  return { linhas, restanteCentavos: d.restanteCentavos, acrescimoCentavos };
}
