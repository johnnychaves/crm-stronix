import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { numerosDasPaginas, POR_PAGINA } from '../../lib/paginas.js';

// O pé da lista em páginas (usePaginas): quais linhas estão na tela, as setas e
// os números. Some quando tudo cabe numa página. A seta sem saída usa
// aria-disabled, e não disabled, para o foco não se perder na última página.
const BOTAO = 'num grid h-9 min-w-9 place-items-center rounded-[10px] px-2 text-[13px] font-semibold outline-none hover:bg-muted focus-visible:anel-foco aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-transparent';

export function Paginas({ pagina, paginas, total, onPagina, className }) {
  if (paginas <= 1) return null;
  const de = (pagina - 1) * POR_PAGINA + 1;
  return (
    <nav aria-label="Páginas da lista" className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-4 py-3 md:px-[22px]', className)}>
      <p role="status" className="num m-0 text-[13px] text-muted-foreground">{de} a {Math.min(total, de + POR_PAGINA - 1)} de {total}</p>
      <div className="flex items-center gap-0.5">
        <button type="button" aria-label="Página anterior" aria-disabled={pagina === 1} onClick={() => onPagina(pagina - 1)} className={BOTAO}><ChevronLeft size={16} aria-hidden="true" /></button>
        {numerosDasPaginas(pagina, paginas).map((n, i) => (n === null
          ? <span key={`r${i}`} aria-hidden="true" className="hidden w-6 text-center text-[13px] text-muted-foreground sm:block">…</span>
          : (
            <button
              key={n}
              type="button"
              aria-label={`Página ${n}`}
              aria-current={n === pagina ? 'page' : undefined}
              onClick={() => onPagina(n)}
              className={cn(BOTAO, n === pagina ? 'bg-brand-600 text-white hover:bg-brand-600 focus-visible:ring-offset-2 focus-visible:ring-offset-background' : 'hidden sm:grid')}
            >
              {n}
            </button>
          )))}
        <button type="button" aria-label="Próxima página" aria-disabled={pagina === paginas} onClick={() => onPagina(pagina + 1)} className={BOTAO}><ChevronRight size={16} aria-hidden="true" /></button>
      </div>
    </nav>
  );
}
