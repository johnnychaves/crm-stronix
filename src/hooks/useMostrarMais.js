import { useState } from 'react';

// Uma lista longa que cresce de 50 em 50 e volta ao começo quando muda o
// filtro (`chave`).
const POR_VEZ = 50;
export function useMostrarMais(chave) {
  const [mostra, setMostra] = useState({ chave, n: POR_VEZ });
  const n = mostra.chave === chave ? mostra.n : POR_VEZ;
  return [n, () => setMostra({ chave, n: n + POR_VEZ })];
}
