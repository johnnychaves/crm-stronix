// As classes e as cores que as telas do Financeiro repetem, no visual novo da
// STRONIX Gestão. JS sem JSX.
import { CalendarClock, Link2, Repeat, UserRound } from 'lucide-react';
import { cn } from '../../lib/utils.js';

export const FOCO = 'outline-none focus-visible:anel-foco';
export const CAIXA = 'rounded-[22px] bg-tinta';
export const TITULO = 'text-[17px] leading-6 font-semibold tracking-tight';
export const NOME = cn('rounded-md font-semibold hover:underline', FOCO);
export const NOTA = 'text-[14px] leading-5 text-muted-foreground';
export const LINHA_DA_TABELA = 'border-b border-border last:border-b-0';
export const TH = 'border-b border-border py-2 pr-4 text-left text-[13px] font-normal text-muted-foreground last:pr-0';
export const TD = 'py-2.5 pr-4 text-[14px] last:pr-0';
// No celular a tabela vira lista: as colunas de apoio somem, e o que elas dizem
// vai para uma linha embaixo do nome (NO_CELULAR).
export const SO_LARGO = '@max-3xl:hidden';
export const NO_CELULAR = 'block @3xl:hidden';
export const DINHEIRO = 'text-right whitespace-nowrap tabular-nums';
export const COR_DA_PARTE = ['bg-assunto', 'bg-assunto/35'];

// O Conversar é verde em todas as telas, na mesma peça.
export const CONVERSAR = cn('inline-flex h-9 items-center gap-1.5 rounded-2xl bg-tranquilo/15 dark:bg-foreground/[.12] px-4 text-[14px] font-semibold text-tranquilo-texto transition-colors hover:bg-tranquilo/25 dark:hover:bg-foreground/[.16] motion-reduce:transition-none pointer-coarse:h-11', FOCO);

// O tom que as contas de src/lib devolvem, na cor de situação da Gestão:
// recebido é verde, em aberto é amarelo e vencido é vermelho.
const COR_DO_TOM = { verde: 'tranquilo', bom: 'tranquilo', ambar: 'atencao', aberto: 'atencao', rosa: 'grave', vermelho: 'grave', ruim: 'grave', azul: 'azul', cinza: 'neutro' };
export const corDoTom = (tom) => COR_DO_TOM[tom] || 'ciano';

// As ações da parcela que aparecem em mais de um menu.
export const LINK_PARA_PAGAR = { nome: 'Link para pagar', Icone: Link2 };
export const TROCAR_VENCIMENTO = { nome: 'Trocar vencimento', Icone: CalendarClock };
export const RENEGOCIAR = { nome: 'Renegociar', Icone: Repeat };
export const ABRIR_FICHA = { nome: 'Abrir ficha', Icone: UserRound };
