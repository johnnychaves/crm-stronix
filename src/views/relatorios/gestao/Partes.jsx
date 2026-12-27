// As peças que o relatório e a lista dividem: a célula, o voltar e a setinha.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { ESCREVE, FOCO, PINTA } from './estilos.js';

/** Desenha a célula do relatoriosGestao.js. */
export function Celula({ c }) {
  return (
    <>
      <span
        title={c.texto || undefined}
        className={cn('block min-w-0 truncate', c.fraco && 'text-muted-foreground', c.forte && 'font-medium', !c.ponto && ESCREVE[c.tom])}
      >
        {c.ponto && <i aria-hidden="true" className={cn('mr-2 inline-block size-2 rounded-full align-[1px]', PINTA[c.tom])} />}
        {c.texto}
      </span>
      {c.segunda && (
        <span title={c.segunda} className={cn('line-clamp-2 text-[13px]', ESCREVE[c.tomDaSegunda] ?? 'text-muted-foreground')}>{c.segunda}</span>
      )}
    </>
  );
}

export const Seta = () => <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />;

export function Voltar({ to, children }) {
  return (
    <AppLink to={to} className={cn('-ml-2 inline-flex h-9 items-center gap-0.5 pointer-coarse:h-11 rounded-full pr-3 pl-1 text-[15px] text-muted-foreground hover:bg-muted hover:text-foreground', FOCO)}>
      <ChevronLeft className="size-5" aria-hidden="true" />
      <span className="sr-only">Voltar para </span>{children}
    </AppLink>
  );
}
