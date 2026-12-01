import { useEffect, useState } from 'react';

export const temMovimento = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && typeof window.requestAnimationFrame === 'function'
  && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// O número que sobe do zero até o valor, uma vez por montagem. Sem movimento
// (ou sem matchMedia, como no jsdom), devolve o valor direto.
export function useContagem(valor, dur = 1100) {
  const [anima] = useState(temMovimento);
  const [k, setK] = useState(anima ? 0 : 1);
  useEffect(() => {
    if (!anima) return undefined;
    let id;
    const t0 = performance.now();
    const passo = (t) => {
      const f = Math.min(1, (t - t0) / dur);
      setK(f);
      if (f < 1) id = requestAnimationFrame(passo);
    };
    id = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(id);
  }, [anima, dur]);
  return k >= 1 ? valor : Math.round(valor * (1 - (1 - k) ** 3));
}
