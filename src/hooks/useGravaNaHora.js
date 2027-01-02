// Um grupo de escolhas gravado inteiro a cada mudança. A tela mostra a escolha
// nova na hora e a segura até o que está gravado ficar igual; as gravações vão
// uma por vez, sempre com a última escolha, para duas trocas seguidas não se
// atropelarem. Na falha, volta ao gravado.
import { useRef, useState } from 'react';

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function useGravaNaHora(gravado, gravar) {
  const [novo, setNovo] = useState(null);
  const ultimo = useRef(null);
  const fila = useRef(Promise.resolve());
  if (novo && igual(novo, gravado)) setNovo(null);

  const mudar = (valor) => {
    ultimo.current = valor;
    setNovo(valor);
    const vez = fila.current.then(async () => {
      if (ultimo.current !== valor) return true;
      const ok = await gravar(valor);
      if (!ok && ultimo.current === valor) setNovo(null);
      return ok;
    });
    fila.current = vez;
    return vez;
  };
  return [novo ?? gravado, mudar];
}
