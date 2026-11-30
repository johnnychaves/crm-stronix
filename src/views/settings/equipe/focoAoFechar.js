// Diálogo sem gatilho: o Radix devolveria o foco ao body. Volta ao botão que
// abriu ou, se ele sumiu (Desligar vira Readmitir), ao título da ficha.
export function focoAoFecharDialogo(e, abridor) {
  e.preventDefault();
  const alvo = abridor && abridor !== document.body && abridor.isConnected ? abridor : document.querySelector('h1[tabindex="-1"]');
  alvo?.focus();
}
