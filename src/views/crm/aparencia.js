// As classes que as telas do grupo CRM e a Loja repetem no visual novo da
// STRONIX Gestão. JS sem JSX.
import { cn } from '../../lib/utils.js';
import { FOCO } from '../financeiro/aparencia.js';

export const PILULA = cn('inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-muted px-3.5 text-[14px] font-medium transition-colors hover:bg-foreground/[.09] motion-reduce:transition-none pointer-coarse:h-11', FOCO);
export const ESCOLHIDA = 'bg-marca/14 dark:bg-foreground/[.14] text-marca-texto';
// O texto comprido: a mensagem, a postagem, a pergunta.
export const AREA = cn('w-full rounded-2xl bg-input/50 px-3.5 py-3 text-[16px] leading-6 placeholder:text-muted-foreground md:text-[15px]', FOCO);
export const CAMPO = 'h-10 rounded-xl px-3.5 text-[16px] pointer-coarse:h-11 md:text-[15px]';
export const TITULO_DO_BLOCO = 'text-[17px] leading-6 font-semibold tracking-tight';
export const LINK = cn('rounded-md font-medium text-marca-texto hover:underline', FOCO);
