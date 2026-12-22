// A situação de uma nota fiscal numa linha (aba Notas fiscais, aba Financeiro
// da ficha e Ver recebimento). A nota emitida é um botão que abre o PDF.
import { FileText, Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { seloDaNota } from '../../lib/notaFiscalMes.js';

const TOM = {
  indo: 'bg-brand-500/10 text-brand-700 dark:text-brand-300',
  depois: 'bg-muted text-muted-foreground',
  voce: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
};

export function SeloDaNota({ nota, hoje, onAbrir }) {
  const { texto, tom } = seloDaNota(nota, hoje);
  if (tom === 'ok') {
    return (
      <button type="button" onClick={onAbrir} className="num inline-flex items-center gap-1.5 rounded-md text-[13px] font-semibold text-brand-600 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
        <FileText size={14} aria-hidden="true" />{texto}<span className="sr-only">, abrir o PDF da nota</span>
      </button>
    );
  }
  if (tom === 'fora') return <span className="num text-[12.5px] text-muted-foreground">{texto}</span>;
  return (
    <span className={cn('num inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap', TOM[tom])}>
      {tom === 'indo' && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}{texto}
    </span>
  );
}
