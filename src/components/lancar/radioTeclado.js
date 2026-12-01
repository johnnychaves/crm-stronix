// Teclado de um grupo de rádios (padrão ARIA), do ContractModal e da gaveta de
// lançamento. Movido para cá sem mudar.
//
// As setas movem o foco para o próximo ou o anterior, com volta; Home e End vão às pontas.
// Com Shift, Ctrl, Alt ou Meta não faz nada, para o navegador agir. `ids` é a
// ordem dos rádios na tela. Com `pick`, o rádio que recebe o foco também é
// escolhido (ativação automática, o Início); sem ele, só o foco anda e Enter,
// Espaço ou o clique escolhem (ativação manual, o Plano).
const RADIO_STEP = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
export const radioKeyDown = (ids, pick) => (e) => {
  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
  const radios = [...e.currentTarget.querySelectorAll('[role="radio"]')];
  const at = radios.indexOf(e.target);
  if (at < 0 || radios.length !== ids.length) return;
  let to;
  if (e.key in RADIO_STEP) to = (at + RADIO_STEP[e.key] + radios.length) % radios.length;
  else if (e.key === 'Home') to = 0;
  else if (e.key === 'End') to = radios.length - 1;
  else return;
  e.preventDefault();
  radios[to].focus();
  pick?.(ids[to]);
};
// Quem fica no Tab: o marcado, ou o primeiro quando nenhum dos mostrados está marcado.
export const tabStopId = (ids, selectedId) => (ids.includes(selectedId) ? selectedId : ids[0] ?? null);
