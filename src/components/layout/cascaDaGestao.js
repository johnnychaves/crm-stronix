// O menu e o topo no visual novo da STRONIX Gestão (Johnny, 27/12/2026). O App
// diz pelo contexto que a academia é da Gestão, e as peças do menu e do topo
// trocam só o desenho: a lista de itens, as travas e os números são os mesmos
// do Stronilead, que continua como está.
import { createContext } from 'react';

export const CascaDaGestao = createContext(false);

// As telas que já têm o visual novo: elas trazem o próprio título, então o topo
// não o repete, e o fundo em volta é o delas.
const TELAS_NOVAS = ['kanban', 'clientes', 'relatorios'];
export const telaComVisualNovo = (tela) => TELAS_NOVAS.includes(tela);

// Botão redondo do topo (ajuda, sino, lupa). No toque ele cresce para os 44 px.
export const BOTAO_DO_TOPO = 'grid size-9 shrink-0 place-items-center rounded-full text-foreground pointer-coarse:size-11 outline-none transition-colors hover:bg-muted focus-visible:anel-foco motion-reduce:transition-none';
export const CADASTRAR_NO_TOPO = 'inline-flex h-9 items-center gap-1.5 rounded-2xl bg-secondary px-4 text-[14px] font-medium whitespace-nowrap text-secondary-foreground outline-none transition-opacity hover:opacity-80 focus-visible:anel-foco motion-reduce:transition-none';

// A coluna do menu: sempre aberta a partir do lg e, abaixo disso, uma gaveta
// aberta pelo botão do topo. Fechada, sai também do Tab.
export const colunaDoMenu = (aberto) =>
  `gestao fixed inset-y-0 left-0 z-50 flex w-72 flex-col overflow-hidden bg-[#f9f9fb] transition-[transform,visibility] duration-300 ease-out motion-reduce:transition-none lg:visible lg:w-[232px] lg:translate-x-0 lg:transition-none dark:bg-[#0d0d0e] ${aberto ? 'translate-x-0' : 'invisible -translate-x-full'}`;
