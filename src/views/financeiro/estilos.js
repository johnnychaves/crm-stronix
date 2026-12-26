// As classes e as cores que as peças da tela Financeiro dividem. JS sem JSX.
// O botão de fundo sólido leva a folga no anel de foco (ver "Anel de foco" no
// CLAUDE.md), senão o anel tem a cor do próprio botão.
import { cn } from '../../lib/utils.js';

export const BOTAO = 'inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors outline-none focus-visible:anel-foco';
export const BOTAO_CHEIO = cn(BOTAO, 'bg-brand-600 text-white hover:bg-brand-700 focus-visible:ring-offset-2 focus-visible:ring-offset-background');
export const BOTAO_CONTORNO = cn(BOTAO, 'border border-border bg-card text-foreground hover:border-brand-200 dark:hover:border-brand-500/45');
export const BOTAO_FANTASMA = cn(BOTAO, 'text-muted-foreground hover:bg-muted hover:text-foreground');
export const BOTAO_CONVERSAR = cn(BOTAO, 'bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:ring-offset-2 focus-visible:ring-offset-background');
export const BOTAO_PEQUENO = 'inline-flex h-8 items-center rounded-lg border border-border bg-card px-3 text-[12.5px] font-semibold whitespace-nowrap transition-colors outline-none hover:border-brand-200 focus-visible:anel-foco dark:hover:border-brand-500/45';
// O tamanho dos botões na janela Recebimento: 44 px, o alvo de toque.
export const BOTAO_GRANDE = 'h-11 justify-center gap-2 rounded-xl px-4 text-[14.5px]';
export const SETA = 'grid size-[30px] flex-none place-items-center rounded-[9px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:anel-foco aria-disabled:pointer-events-none aria-disabled:opacity-35';
export const CARTAO = 'rounded-2xl border border-border bg-card shadow-card';

// Uma cor por forma de pagamento (FORMAS, em titulos.js). O texto ao lado
// sempre diz a forma: a cor só reforça.
export const COR_DA_FORMA = Object.freeze({
  Pix: 'bg-brand-600',
  'Cartão de crédito': 'bg-violet-500',
  'Cartão de débito': 'bg-cyan-500',
  Dinheiro: 'bg-emerald-500',
  Boleto: 'bg-amber-500',
  'Transferência': 'bg-slate-500',
  'Débito automático': 'bg-teal-500',
  'Cartão': 'bg-violet-500',
  'Dinheiro do caixa': 'bg-emerald-500',
});

// As partes de uma coluna do STRONIX Pay (Colunas, em payPartes.jsx), do chão
// para cima: o certo e o que depende da renovação.
export const COR_DA_PARTE = ['bg-brand-600 dark:bg-brand-500', 'bg-brand-300 dark:bg-brand-300/45'];

// As cores de situação do Selo e das contas no calendário do Contas a pagar.
export const TOM_DO_SELO = Object.freeze({
  verde: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  azul: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
  ambar: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  rosa: 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300',
  cinza: 'bg-muted text-muted-foreground',
});
