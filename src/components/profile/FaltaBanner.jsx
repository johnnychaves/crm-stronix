// A faixa "Sem vir há X dias" no pé do cabeçalho da ficha (2C, mockup B de
// 30/11/2026). Âmbar com o aluno faltando, rosa no urgente. O texto vem pronto
// de faixaDe (lib/faltosos/fichaPresencas.js).
import { cn } from '@/lib/utils';

export function FaltaBanner({ faixa, onVerPresencas }) {
  if (!faixa) return null;
  const u = faixa.urgente;
  return (
    <div
      data-slot="falta-banner"
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-5 py-3 sm:px-6',
        u
          ? 'border-rose-200 bg-gradient-to-r from-rose-50 to-white dark:border-rose-500/25 dark:from-rose-500/10 dark:to-transparent'
          : 'border-amber-200 bg-gradient-to-r from-amber-50 to-white dark:border-amber-500/25 dark:from-amber-500/10 dark:to-transparent',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid size-9 flex-none place-items-center rounded-[10px] font-display text-[15px] font-bold tabular-nums',
          u ? 'bg-rose-200 text-rose-800 dark:bg-rose-500/25 dark:text-rose-200' : 'bg-amber-200 text-amber-800 dark:bg-amber-500/25 dark:text-amber-200',
        )}
      >
        {faixa.dias}
      </span>
      <p className="min-w-0 flex-1 text-[13.5px] leading-snug">
        <span className={cn('font-semibold', u ? 'text-rose-800 dark:text-rose-200' : 'text-amber-900 dark:text-amber-100')}>{faixa.titulo}</span>
        {faixa.detalhe && <span className="text-slate-600 dark:text-slate-300"> {faixa.detalhe}</span>}
      </p>
      {onVerPresencas && (
        <button
          type="button"
          onClick={onVerPresencas}
          className="h-8 rounded-lg px-2.5 text-[13px] font-semibold text-brand-700 hover:bg-white/70 hover:underline focus-visible:anel-foco dark:text-brand-300 dark:hover:bg-white/[0.06]"
        >
          Ver presenças
        </button>
      )}
    </div>
  );
}
