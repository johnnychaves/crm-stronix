// A pergunta antes de descartar, na caixinha do navegador. É o padrão do
// Stronilead; a STRONIX Gestão passa a janela dela (`usePerguntaDeDescartar`).
export function perguntarNoNavegador(titulo, sim, nao) {
  if (window.confirm(titulo)) sim();
  else nao?.();
}
