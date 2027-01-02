import { useRef, useState } from 'react';
import { POR_PAGINA } from '../lib/paginas.js';

// Uma lista longa em páginas de 20, para a tela não crescer com a carteira
// (Johnny, 22/12/2026). A `chave` é o período com o filtro: quando ela muda, a
// lista volta à página 1. Os botões ficam no pé: trocar de página leva a tela
// ao começo da lista (`listaRef`) quando ele já passou para cima.
const ALTURA_DO_CABECALHO = 64;
export function usePaginas(itens, chave = '') {
  const listaRef = useRef(null);
  const [aberta, setAberta] = useState({ chave, pagina: 1 });
  const paginas = Math.max(1, Math.ceil(itens.length / POR_PAGINA));
  const pagina = aberta.chave === chave ? Math.min(aberta.pagina, paginas) : 1;
  const inicio = (pagina - 1) * POR_PAGINA;
  const onPagina = (n) => {
    if (n < 1 || n > paginas || n === pagina) return;
    setAberta({ chave, pagina: n });
    const lista = listaRef.current;
    if (lista && lista.getBoundingClientRect().top < ALTURA_DO_CABECALHO) lista.scrollIntoView({ block: 'start' });
  };
  return { visiveis: itens.slice(inicio, inicio + POR_PAGINA), listaRef, pe: { pagina, paginas, total: itens.length, onPagina } };
}
