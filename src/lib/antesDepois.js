// A conta do comparador "Sem e com o Stronizap" da Loja (referência de design
// aprovada pelo Johnny em 13/12/2026, ideia do comparador arrastável, feita do
// zero). A posição é a porcentagem da largura que mostra o lado "Sem".
// Puro, sem import.

export const POSICAO_MIN = 4;
export const POSICAO_MAX = 96;
export const PASSO_DO_TECLADO = 5;
export const PASSO_GRANDE = 25;

export function limitarPosicao(p) {
  if (!Number.isFinite(p)) return 50;
  return Math.min(POSICAO_MAX, Math.max(POSICAO_MIN, p));
}

// Onde o dedo ou o mouse está, dentro da caixa.
export function posicaoDoPonteiro(x, esquerda, largura) {
  if (!(largura > 0)) return 50;
  return limitarPosicao(((x - esquerda) / largura) * 100);
}

// A tecla devolve a posição nova, ou null quando a tecla não é do comparador.
export function posicaoDoTeclado(pos, tecla) {
  switch (tecla) {
    case 'ArrowLeft': case 'ArrowDown': return limitarPosicao(pos - PASSO_DO_TECLADO);
    case 'ArrowRight': case 'ArrowUp': return limitarPosicao(pos + PASSO_DO_TECLADO);
    case 'PageDown': return limitarPosicao(pos - PASSO_GRANDE);
    case 'PageUp': return limitarPosicao(pos + PASSO_GRANDE);
    case 'Home': return POSICAO_MIN;
    case 'End': return POSICAO_MAX;
    default: return null;
  }
}

// O que o leitor de tela fala sobre a posição.
export function textoDaPosicao(pos) {
  const p = Math.round(limitarPosicao(pos));
  if (p <= POSICAO_MIN) return 'Mostrando só com o Stronizap';
  if (p >= POSICAO_MAX) return 'Mostrando só sem o Stronizap';
  return `${p}% sem o Stronizap, ${100 - p}% com o Stronizap`;
}
