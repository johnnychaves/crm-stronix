// Qual item uma gaveta está mostrando. `aberto` é { aberta, vez, ...dados }, ou
// null antes da primeira abertura; ao fechar, os dados ficam para a animação.
import { useState } from 'react';

export function useAbrir() {
  const [aberto, setAberto] = useState(null);
  return {
    aberto,
    abrir: (dados = {}) => setAberto((a) => ({ ...dados, aberta: true, vez: (a?.vez || 0) + 1 })),
    fechar: () => setAberto((a) => (a ? { ...a, aberta: false } : a)),
  };
}
