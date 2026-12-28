// O menu e o topo no visual novo da STRONIX Gestão (Johnny, 27/12/2026). O App
// diz pelo contexto que a academia é da Gestão, e as peças do menu e do topo
// trocam só o desenho: a lista de itens, as travas e os números são os mesmos
// do Stronilead, que continua como está.
import { createContext, useContext } from 'react';

export const CascaDaGestao = createContext(false);

// As telas que já têm o visual novo: elas trazem o próprio título, então o topo
// não o repete, e o fundo em volta é o delas.
const TELAS_NOVAS = ['inicio', 'dashOperacional', 'dashCrm', 'dashGerencial', 'kanban', 'clientes', 'relatorios', 'ficha', 'settings', 'leads', 'aulas', 'visitas', 'dailyGoal', 'agenda', 'gradeHorarios', 'ocupacao', 'financeiro', 'professores', 'professorPerfil', 'consultorPerfil', 'rotinas', 'mensagens', 'feed', 'clube', 'pesquisas', 'loja'];
export const telaComVisualNovo = (tela) => TELAS_NOVAS.includes(tela);

// Botão redondo do topo (ajuda, sino, lupa). No toque ele cresce para os 44 px.
export const BOTAO_DO_TOPO = 'grid size-9 shrink-0 place-items-center rounded-full text-foreground pointer-coarse:size-11 outline-none transition-colors hover:bg-muted focus-visible:anel-foco motion-reduce:transition-none';
export const CADASTRAR_NO_TOPO = 'inline-flex h-9 pointer-coarse:h-11 items-center gap-1.5 rounded-2xl bg-secondary px-4 text-[14px] font-medium whitespace-nowrap text-secondary-foreground outline-none transition-opacity hover:opacity-80 focus-visible:anel-foco motion-reduce:transition-none';

// A coluna do menu: sempre aberta a partir do lg e, abaixo disso, uma gaveta
// aberta pelo botão do topo (useGavetaDoMenu.js). Fechada, sai também do Tab. A
// visibilidade só espera a animação na hora de fechar: ao abrir ela vale no
// mesmo instante, senão o foco não entraria.
export const colunaDoMenu = (aberto) =>
  `gestao fixed inset-y-0 left-0 z-50 flex w-72 flex-col overflow-hidden bg-[#f9f9fb] duration-300 ease-out motion-reduce:transition-none lg:visible lg:w-[232px] lg:translate-x-0 lg:transition-none dark:bg-[#0d0d0e] ${aberto ? 'translate-x-0 transition-transform' : 'invisible -translate-x-full transition-[transform,visibility]'}`;

// Dentro da casca das Configurações da Gestão (ConfiguracoesGestao.jsx) o título
// da página é da casca, e as ações de cada seção vão para o lado dele. O valor é
// `{ lugar, assunto }`: o elemento que recebe as ações (null enquanto ele não
// montou) e a cor do grupo; fora da casca é null, e a seção desenha o próprio cabeçalho.
export const CascaDasConfiguracoes = createContext(null);

// O que abre no body fica fora do elemento que leva a cor do grupo, então a
// gaveta e a janela a escrevem em si mesmas. Fora das Configurações da Gestão é
// undefined, e nada é escrito.
export const useAssunto = () => useContext(CascaDasConfiguracoes)?.assunto;
