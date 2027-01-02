// As classes das telas da Carreira no visual novo da STRONIX Gestão.
import { FOCO } from '../financeiro/aparencia.js';

export const TELA = '-m-4 min-h-[calc(100%+2rem)] px-5 pt-5 pb-24 text-foreground md:-m-8 md:min-h-[calc(100%+4rem)] md:px-10 md:pt-7';
export const MIOLO = '@container mx-auto flex max-w-[1160px] flex-col gap-6';
export const VOLTAR = `inline-flex w-fit items-center gap-1 rounded-lg pr-2 text-[15px] font-medium text-marca-texto hover:underline pointer-coarse:min-h-11 ${FOCO}`;

export const ABAS = 'max-w-full justify-start overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-full bg-muted p-[3px] [scrollbar-width:none] group-data-[orientation=horizontal]/tabs:h-auto';
export const ABA = 'h-9 flex-none rounded-full px-4 text-[14px] font-medium text-muted-foreground pointer-coarse:h-11 focus-visible:ring-inset data-[state=active]:bg-background data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-sm dark:data-[state=active]:bg-foreground/15';
export const PAINEL = 'flex flex-col gap-6 text-[15px] outline-none';

export const FORA_DO_PLANO = 'Fora do plano de carreira. O gestor põe de volta em Configurações, Plano de carreira.';
export const SEM_TRILHA = 'Sem trilha. Defina a trilha e o nível no cabeçalho.';
