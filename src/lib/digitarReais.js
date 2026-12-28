import { maskReais } from './financeiro/recebimento.js';

// O onChange de todo campo com a máscara de reais: devolve o texto formatado e deixa o
// cursor onde a pessoa estava. Quando o texto formatado é diferente do digitado, o React
// troca o valor do campo e o navegador joga o cursor para o fim: quem corrigia um número
// no meio via o dígito seguinte entrar no fim (2.882,70 virava 2.827,07 no lugar de
// 2.782,70). A posição é contada pelos dígitos à direita do cursor, que a máscara não muda.
export function digitarReais(e) {
  const campo = e.target;
  const texto = maskReais(campo.value);
  const cursor = campo.selectionStart;
  if (cursor == null || texto === campo.value) return texto;
  let faltam = campo.value.slice(cursor).replace(/\D/g, '').length;
  let pos = texto.length;
  while (pos > 0 && faltam > 0) {
    pos -= 1;
    if (/\d/.test(texto[pos])) faltam -= 1;
  }
  // Fica à esquerda do ponto ou da vírgula, para o Backspace apagar o dígito de antes e não
  // o separador que volta sozinho. Na tecla Delete é o contrário.
  if (e.nativeEvent?.inputType !== 'deleteContentForward' && pos < texto.length) {
    while (pos > 0 && /\D/.test(texto[pos - 1])) pos -= 1;
  }
  campo.value = texto;
  campo.setSelectionRange(pos, pos);
  return texto;
}
