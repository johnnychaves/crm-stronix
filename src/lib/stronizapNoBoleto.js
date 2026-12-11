// O Stronizap da Loja cobrado no mesmo boleto do Stronilead (Johnny,
// 11/12/2026: "A cobrança para quem aceita virá junto no mesmo boleto do
// stronilead", e "Entra sozinho" no fim do teste). Conta pura, sem import: a
// api/ lê este arquivo.
//
// O tenant guarda `stronizap`:
//   { cobranca: 'boleto', valorCentavos, testeAte: 'AAAA-MM-DD',
//     canceladoAte: 'AAAA-MM-DD' | null, linhaCobrada: centavos | null }
// A linha entra na mensalidade depois do último dia do teste e sai quando o
// gestor cancela pela Loja. O ciclo anual não ganha a linha (limite conhecido).

export const COBRANCA_NO_BOLETO = 'boleto';

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** O bloco do Stronizap do tenant, lido com cuidado, ou null quando não é pelo boleto. */
export function stronizapNoBoleto(tenant) {
  const s = tenant?.stronizap;
  if (!s || s.cobranca !== COBRANCA_NO_BOLETO) return null;
  const valor = Number.isInteger(s.valorCentavos) && s.valorCentavos > 0 ? s.valorCentavos : 0;
  return {
    valorCentavos: valor,
    testeAte: typeof s.testeAte === 'string' && DIA.test(s.testeAte) ? s.testeAte : null,
    canceladoAte: typeof s.canceladoAte === 'string' && DIA.test(s.canceladoAte) ? s.canceladoAte : null,
    linhaCobrada: Number.isInteger(s.linhaCobrada) ? s.linhaCobrada : null,
  };
}

/**
 * Quanto o Stronizap soma na mensalidade de hoje, em centavos. Zero no teste
 * (até o último dia dele), depois do cancelamento e no ciclo anual.
 */
export function linhaDoStronizap(tenant, hoje) {
  const s = stronizapNoBoleto(tenant);
  if (!s || !s.valorCentavos) return 0;
  if (tenant?.billingCycle === 'annual') return 0;
  if (s.canceladoAte) return 0;
  if (s.testeAte && hoje <= s.testeAte) return 0;
  return s.valorCentavos;
}

/** O valor da mensalidade (em reais, como o Asaas usa) com a linha do Stronizap. */
export function comStronizap(valorReais, tenant, hoje) {
  const linha = linhaDoStronizap(tenant, hoje);
  return linha ? Math.round((valorReais * 100 + linha)) / 100 : valorReais;
}

/** "AAAA-MM-DD" mais n dias. */
export function somarDias(dia, n) {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * O último dia com o Stronizap quando o gestor cancela pela Loja: no teste, o
 * último dia do teste (nada é cobrado); depois, a véspera da próxima
 * mensalidade, que já sai sem a linha. Sem próxima mensalidade conhecida, hoje.
 */
export function ultimoDiaNoBoleto(tenant, hoje, proximaMensalidade) {
  const s = stronizapNoBoleto(tenant);
  if (s?.testeAte && hoje <= s.testeAte) return { ultimoDia: s.testeAte, noTeste: true, saiDe: null };
  if (proximaMensalidade && DIA.test(proximaMensalidade) && proximaMensalidade > hoje) {
    return { ultimoDia: somarDias(proximaMensalidade, -1), noTeste: false, saiDe: proximaMensalidade };
  }
  return { ultimoDia: hoje, noTeste: false, saiDe: null };
}
