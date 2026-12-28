import { createContext, useContext, useState } from 'react';

// Janela e gaveta abertas por estado, sem o Trigger do Radix, fecham com o foco
// solto na página: o Radix cancela a volta e só conhece o Trigger. A raiz guarda
// quem tinha o foco no render em que abriu (`useQuemAbriu`), e o conteúdo devolve
// ao fechar (`useVoltaDoFoco`). Tem de ser no render: o item de menu que abriu a
// janela some no mesmo instante, e quem recebe o foco é o botão do menu.
export const QuemAbriu = createContext(null);

function quemTemOFoco() {
  const el = document.activeElement;
  const menu = el?.closest?.('[role="menu"]');
  return (menu && document.getElementById(menu.getAttribute('aria-labelledby'))) || el;
}

export function useQuemAbriu(open) {
  const [de, setDe] = useState(() => (open ? quemTemOFoco() : null));
  const [antes, setAntes] = useState(open);
  if (open !== antes) {
    setAntes(open);
    if (open) setDe(quemTemOFoco());
  }
  return de;
}

export function useVoltaDoFoco(onCloseAutoFocus) {
  const de = useContext(QuemAbriu);
  return (event) => {
    onCloseAutoFocus?.(event);
    if (event.defaultPrevented || !de?.isConnected || de === document.body) return;
    event.preventDefault();
    de.focus();
  };
}
