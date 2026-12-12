// Tira as parcelas do cliente de teste (src/lib/clienteTeste.js) de uma lista
// de títulos lida para as contas da academia. Os leads de teste saem dos
// contratos do GeneralConfigContext; fora do Provider a lista vem vazia e os
// títulos voltam como vieram (quem está fora, como o useAvisosNovos, filtra
// com os contratos que recebe). Não serve para a aba Financeiro da ficha, que
// precisa mostrar as parcelas do próprio cliente de teste.
import { useMemo } from 'react';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { leadsDeTeste, semTitulosDeTeste } from '../lib/clienteTeste.js';

export function useSemTitulosDeTeste(titulos) {
  const { contratos } = useGeneralConfig();
  const ids = useMemo(() => leadsDeTeste(contratos), [contratos]);
  return useMemo(() => semTitulosDeTeste(titulos, ids), [titulos, ids]);
}
