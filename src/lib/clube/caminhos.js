// As coleções do Clube de recompensas. Só o servidor grava os pontos, o Pix,
// os resgates e o estado; o navegador grava os prêmios (firestore.rules).
// Sem import: a tela e a api/ leem.
export const CLUBE_PATHS = Object.freeze({
  PREMIOS: 'stronix_clube_premios',
  PONTOS: 'stronix_clube_pontos',
  PIX: 'stronix_clube_pix',
  RESGATES: 'stronix_clube_resgates',
  ESTADO: 'stronix_clube_estado',
});
