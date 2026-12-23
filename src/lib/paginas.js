// As páginas de uma lista longa. Puro.
export const POR_PAGINA = 20;

// Os números que o pé da lista mostra: a primeira, a última e as vizinhas da
// página aberta. O null é a reticência. Até sete páginas, aparecem todas.
export function numerosDasPaginas(atual, total) {
  const faixa = (de, ate) => Array.from({ length: ate - de + 1 }, (_, i) => de + i);
  if (total <= 7) return faixa(1, total);
  if (atual <= 4) return [...faixa(1, 5), null, total];
  if (atual >= total - 3) return [1, null, ...faixa(total - 4, total)];
  return [1, null, ...faixa(atual - 1, atual + 1), null, total];
}
