// As peças das telas da Carreira no visual novo da STRONIX Gestão: o período de
// avaliação, o pé da lista em páginas e a contagem da aba. Só desenham.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { periodoAnterior, periodoSeguinte, periodoTexto, periodoValido } from '../../lib/carreira/periodo.js';
import { numerosDasPaginas, POR_PAGINA } from '../../lib/paginas.js';
import { CAIXA } from '../financeiro/aparencia.js';
import { Passador } from '../financeiro/filtros.jsx';

// Do primeiro período com dado até o de agora.
export function PeriodoControl({ trilha, periodo, agora, onChave }) {
  const anterior = periodoAnterior(trilha, periodo);
  const seguinte = periodoSeguinte(trilha, periodo);
  const vai = (p) => (p && periodoValido(trilha, p.chave, agora) ? () => onChave(p.chave) : null);
  return (
    <Passador
      rotulo="Período de avaliação" texto={periodoTexto(periodo)}
      antes={{ nome: 'Período anterior', vai: vai(anterior) }}
      depois={{ nome: 'Próximo período', vai: vai(seguinte) }}
    />
  );
}

export const Contagem = ({ children }) => <span className="rounded-full bg-foreground/[.08] px-1.5 text-[13px] leading-5 font-semibold tabular-nums">{children}</span>;

// Quais linhas estão na tela, as setas e os números. Some quando tudo cabe numa
// página. A seta sem saída usa aria-disabled, para o foco não se perder.
export function Paginas({ pagina, paginas, total, onPagina, className }) {
  if (paginas <= 1) return null;
  const de = (pagina - 1) * POR_PAGINA + 1;
  const seta = (nome, Icone, vai) => (
    <Button size="icon-lg" variant="ghost" className="rounded-full pointer-coarse:size-11" aria-label={nome} aria-disabled={!vai || undefined} onClick={() => vai && vai()}><Icone aria-hidden="true" /></Button>
  );
  return (
    <nav aria-label="Páginas da lista" className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-3', className)}>
      <p role="status" className="text-[14px] text-muted-foreground tabular-nums">{de} a {Math.min(total, de + POR_PAGINA - 1)} de {total}</p>
      <div className="flex items-center gap-0.5">
        {seta('Página anterior', ChevronLeft, pagina > 1 && (() => onPagina(pagina - 1)))}
        {numerosDasPaginas(pagina, paginas).map((n, i) => (n === null
          ? <span key={`r${i}`} aria-hidden="true" className="hidden w-6 text-center text-[14px] text-muted-foreground sm:block">…</span>
          : (
            <Button
              key={n} size="icon-lg" variant={n === pagina ? 'secondary' : 'ghost'} aria-label={`Página ${n}`} aria-current={n === pagina ? 'page' : undefined} onClick={() => onPagina(n)}
              className={cn('rounded-full tabular-nums', n !== pagina && 'hidden sm:inline-flex')}
            >
              {n}
            </Button>
          )))}
        {seta('Próxima página', ChevronRight, pagina < paginas && (() => onPagina(pagina + 1)))}
      </div>
    </nav>
  );
}

// Os números do alto de uma aba, lado a lado no mesmo quadro cinza.
// numeros: [{ rotulo, valor, nota (ao lado do valor), sub (embaixo), selo }]
export function Resumo({ numeros }) {
  return (
    <dl data-assunto="neutro" className={cn(CAIXA, 'flex flex-wrap gap-x-12 gap-y-4 px-6 py-5')}>
      {numeros.map((n) => (
        <div key={n.rotulo} className="min-w-0">
          <dt className="text-[14px] leading-5 text-muted-foreground first-letter:uppercase">{n.rotulo}</dt>
          <dd className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-[26px] leading-8 font-semibold tracking-tight tabular-nums">{n.valor}</span>
            {n.nota && <span className="text-[14px] text-muted-foreground tabular-nums">{n.nota}</span>}
            {n.selo}
          </dd>
          {n.sub && <dd className="mt-0.5 text-[14px] leading-5 text-muted-foreground">{n.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}
