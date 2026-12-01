import { useEffect, useRef, useState } from 'react';
import { temMovimento } from './useContagem.js';

// O número que vai do que está na tela até o valor novo, a cada vez que o valor muda (o
// useContagem sobe do zero uma vez por montagem). Na montagem mostra o valor direto, e o
// mesmo valor de novo não anima. Sem movimento (reduzido, ou sem matchMedia, como no jsdom),
// devolve o valor na hora. Quem lê o número em voz alta usa o valor final, à parte.
export function useContagemAte(valor, dur = 450) {
  const [anima] = useState(temMovimento);
  const [mostrado, setMostrado] = useState(valor);
  const atual = useRef(valor);
  useEffect(() => {
    if (!anima || atual.current === valor) return undefined;
    const de = atual.current;
    const t0 = performance.now();
    let id;
    const passo = (t) => {
      const f = Math.min(1, Math.max(0, (t - t0) / dur));
      atual.current = f >= 1 ? valor : de + (valor - de) * (1 - (1 - f) ** 3);
      setMostrado(atual.current);
      if (f < 1) id = requestAnimationFrame(passo);
    };
    id = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(id);
  }, [anima, valor, dur]);
  return anima ? mostrado : valor;
}
