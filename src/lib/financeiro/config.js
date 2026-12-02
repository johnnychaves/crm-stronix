// src/lib/financeiro/config.js
// A configuração do Financeiro da academia (spec
// 2026-12-01-financeiro-c-comprovante-acrescimo-taxa, "A configuração do
// Financeiro"), em stronix_config/financeiro, na regra geral de stronix_config:
// todo membro lê, só o gestor grava. Aqui ficam a leitura (configFinanceiro), o
// que a tela aceita e o que se grava, um campo por vez. Puro e sem pacote: o
// Receber, a tela de Configurações e a gravação leem daqui.

export const LIMITES = Object.freeze({ multaPercent: 20, jurosMesPercent: 10 });
// O teto dos juros de uma parcela, em vezes o valor dela: a regra de
// stronix_titulos confere o mesmo número (10% ao mês por 30 meses).
export const JUROS_TETO_VEZES = 3;
export const TOLERANCIA_MAX = 30;

// Número de 0 ao máximo com até duas casas. A conta das casas tolera o erro do
// ponto flutuante (1,15 × 100 = 114,999…).
const percentOk = (v, max) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max
  && Math.abs(Math.round(v * 100) - v * 100) < 1e-9;
const lerPct = (v, max) => (percentOk(v, max) ? v : null);

export function configFinanceiro(data) {
  const d = data && typeof data === 'object' ? data : {};
  const tol = d.toleranciaDias;
  return {
    multaPercent: lerPct(d.multaPercent, LIMITES.multaPercent),
    jurosMesPercent: lerPct(d.jurosMesPercent, LIMITES.jurosMesPercent),
    toleranciaDias: Number.isInteger(tol) && tol >= 0 && tol <= TOLERANCIA_MAX ? tol : 0,
  };
}

export const cobraAcrescimo = (cfg) => Boolean(cfg && (cfg.multaPercent > 0 || cfg.jurosMesPercent > 0));

// O texto do campo: vazio é null, o que não é número com até duas casas é NaN.
export function lerPercentual(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return null;
  if (!/^\d{1,3}([.,]\d{1,2})?$/.test(t)) return Number.NaN;
  return Number(t.replace(',', '.'));
}

export function lerDias(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return 0;
  if (!/^\d{1,2}$/.test(t)) return Number.NaN;
  return Number(t);
}

export const percentualTexto = (v) => (v == null ? '' : String(v).replace('.', ','));

// O problema do valor de um campo, ou '' quando dá para gravar.
export function problemaDoCampo(campo, valor) {
  if (campo === 'toleranciaDias') {
    return Number.isInteger(valor) && valor >= 0 && valor <= TOLERANCIA_MAX ? '' : `Use um número inteiro de 0 a ${TOLERANCIA_MAX} dias.`;
  }
  const max = LIMITES[campo];
  if (max == null) return 'Campo desconhecido.';
  if (valor === null) return '';
  if (Number.isNaN(valor)) return 'Use um número com até duas casas, como 2 ou 2,5.';
  return percentOk(valor, max) ? '' : `Use um número de 0 a ${max}.`;
}

// O que vai para o documento, com merge.
export const patchDaConfig = (campo, valor) => ({ [campo]: valor });
