// A gaveta do menu da STRONIX Gestão, abaixo do lg: o foco entra nela ao abrir,
// Esc fecha, e ao fechar o foco volta ao botão que a abriu. Quem usa deixa o
// resto da tela `inert` enquanto ela está aberta.
import { useEffect, useRef } from 'react';

export function useGavetaDoMenu(aberta, fechar) {
  const menuRef = useRef(null);
  const abrirRef = useRef(null);
  const fecharRef = useRef(null);

  useEffect(() => {
    if (!aberta) return undefined;
    const [menu, botao] = [menuRef.current, abrirRef.current];
    fecharRef.current?.focus();
    // O Esc de uma janela aberta de dentro do menu (o balão "Novo") é dela.
    const tecla = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) fechar(); };
    // Passou do lg, o menu vira a coluna fixa: aberto, deixaria a tela inert.
    const larga = window.matchMedia('(min-width: 1024px)');
    const alargou = () => { if (larga.matches) fechar(); };
    document.addEventListener('keydown', tecla);
    larga.addEventListener('change', alargou);
    return () => {
      document.removeEventListener('keydown', tecla);
      larga.removeEventListener('change', alargou);
      const foco = document.activeElement;
      if (foco === document.body || menu?.contains(foco)) botao?.focus();
    };
  }, [aberta, fechar]);

  return { menuRef, abrirRef, fecharRef };
}
