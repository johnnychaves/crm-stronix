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

// Taxa da maquininha (PR 3): por forma e, no crédito, por número de vezes. A
// lista é a FORMAS de titulos.js sem o crédito, escrita aqui para este arquivo
// continuar sem dependência (o teste confere as duas).
export const TAXA_MAX = 30;
export const TAXA_FORMAS = Object.freeze(['Pix', 'Dinheiro', 'Cartão de débito', 'Boleto', 'Transferência']);
export const CREDITO_MAX_VEZES = 24;
export const CREDITO_VEZES_NA_TELA = 12;
const CAMPO_TAXA_CREDITO_RE = /^taxas\.credito\.([1-9]|1\d|2[0-4])$/;
const campoDeTaxa = (campo) => TAXA_FORMAS.some((f) => campo === `taxas.${f}`) || CAMPO_TAXA_CREDITO_RE.test(campo);

// Só as taxas válidas ficam; a vez do crédito é a chave do mapa (texto no
// Firestore). Ausente ou null é "sem taxa".
function lerTaxas(t) {
  const d = t && typeof t === 'object' ? t : {};
  const out = { credito: {} };
  for (const f of TAXA_FORMAS) {
    const v = lerPct(d[f], TAXA_MAX);
    if (v != null) out[f] = v;
  }
  const c = d.credito && typeof d.credito === 'object' ? d.credito : {};
  for (let n = 1; n <= CREDITO_MAX_VEZES; n += 1) {
    const v = lerPct(c[n], TAXA_MAX);
    if (v != null) out.credito[n] = v;
  }
  return out;
}

// O bloqueio por inadimplência (bloqueioInadimplencia.js): nasce desligado. Os
// dias são a folga (5 bloqueia no sexto dia de atraso), e cada lugar em que ele
// vale se liga à parte.
export const BLOQUEIO_DIAS_MAX = 90;
export const BLOQUEIO_LUGARES = Object.freeze(['recepcao', 'app', 'equipe']);
export const BLOQUEIO_PADRAO = Object.freeze({ ligado: false, dias: 5, recepcao: true, app: true, equipe: true });
const diasDeBloqueioOk = (v) => Number.isInteger(v) && v >= 0 && v <= BLOQUEIO_DIAS_MAX;

export function configBloqueio(b) {
  const d = b && typeof b === 'object' ? b : {};
  const out = { ligado: d.ligado === true, dias: diasDeBloqueioOk(d.dias) ? d.dias : BLOQUEIO_PADRAO.dias };
  for (const lugar of BLOQUEIO_LUGARES) out[lugar] = d[lugar] !== false;
  return out;
}

export function configFinanceiro(data) {
  const d = data && typeof data === 'object' ? data : {};
  const tol = d.toleranciaDias;
  return {
    multaPercent: lerPct(d.multaPercent, LIMITES.multaPercent),
    jurosMesPercent: lerPct(d.jurosMesPercent, LIMITES.jurosMesPercent),
    toleranciaDias: Number.isInteger(tol) && tol >= 0 && tol <= TOLERANCIA_MAX ? tol : 0,
    taxas: lerTaxas(d.taxas),
    bloqueio: configBloqueio(d.bloqueio),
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
  if (campo === 'bloqueio.dias') {
    return diasDeBloqueioOk(valor) ? '' : `Use um número inteiro de 0 a ${BLOQUEIO_DIAS_MAX} dias.`;
  }
  if (campo === 'bloqueio.ligado' || BLOQUEIO_LUGARES.some((l) => campo === `bloqueio.${l}`)) {
    return typeof valor === 'boolean' ? '' : 'Escolha ligado ou desligado.';
  }
  if (String(campo).startsWith('taxas.')) {
    if (!campoDeTaxa(campo)) return 'Campo desconhecido.';
    if (valor === null) return '';
    if (Number.isNaN(valor)) return 'Use um número com até duas casas, como 2 ou 2,5.';
    return percentOk(valor, TAXA_MAX) ? '' : `Use um número de 0 a ${TAXA_MAX}.`;
  }
  const max = LIMITES[campo];
  if (max == null) return 'Campo desconhecido.';
  if (valor === null) return '';
  if (Number.isNaN(valor)) return 'Use um número com até duas casas, como 2 ou 2,5.';
  return percentOk(valor, max) ? '' : `Use um número de 0 a ${max}.`;
}

// O que vai para o documento, com merge. O campo da taxa é um caminho
// ('taxas.credito.3') e vira o objeto aninhado: o merge do setDoc junta os
// mapas sem apagar as outras taxas.
export const patchDaConfig = (campo, valor) => String(campo).split('.').reduceRight((acc, k) => ({ [k]: acc }), valor);
