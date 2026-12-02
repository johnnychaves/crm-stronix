// src/lib/financeiro/taxa.js
// A taxa da maquininha (spec 2026-12-01-financeiro-c, Parte 3). A % é a da
// forma e, no crédito, a do número de vezes; sem taxa naquela vez, vale a da
// vez anterior que tenha, e sem nenhuma, 0. A taxa em centavos é calculada por
// título, sobre o total recebido dele (parcela, multa e juros), e gravada no
// recebimento: mudar a configuração depois não muda o que já foi recebido. Não
// entra na Receita nem na comissão. Puro: o Receber, a gravação e o caixa usam.
import { configFinanceiro, CREDITO_MAX_VEZES, percentualTexto } from './config.js';
import { fmtBRL } from '../format.js';

const CREDITO = 'Cartão de crédito';

export function taxaDoRecebimento({ forma, vezesCartao, config }) {
  const { taxas } = configFinanceiro(config);
  if (forma !== CREDITO) return taxas[forma] ?? 0;
  const vezes = Number.isInteger(vezesCartao) && vezesCartao >= 1 ? Math.min(vezesCartao, CREDITO_MAX_VEZES) : 1;
  for (let n = vezes; n >= 1; n -= 1) {
    if (taxas.credito[n] != null) return taxas.credito[n];
  }
  return 0;
}

// Conta inteira (a % tem no máximo duas casas): o float de 3000 × 1,15 / 100
// dá 34,499… e arredondaria o meio centavo para baixo.
export const taxaCentavosDe = (totalCentavos, pct) => Math.round(((Number(totalCentavos) || 0) * Math.round((Number(pct) || 0) * 100)) / 10000);

// Uma linha da distribuição (distribuirComAcrescimo): o que o título recebeu.
export const taxaDaLinha = (l, pct) => taxaCentavosDe((Number(l?.pagoCentavos) || 0) + (Number(l?.multaCentavos) || 0) + (Number(l?.jurosCentavos) || 0), pct);

// A soma do Receber, igual à que a gravação guarda título a título.
export const taxaDasLinhas = (linhas, pct) => (linhas || []).filter((l) => l.pagoCentavos > 0).reduce((s, l) => s + taxaDaLinha(l, pct), 0);

// O recebimento de antes do PR 3 não tem a chave: o caixa o marca.
export const taxaRegistrada = (r) => Number.isInteger(r?.taxaCentavos);

export const textoDaTaxa = (centavos, pct) => `Taxa da maquininha: ${fmtBRL((Number(centavos) || 0) / 100)} (${percentualTexto(pct)}%)`;
