// As peças das telas de Rotinas no visual novo da STRONIX Gestão.
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DAY_LONG, DAY_SHORT, WEEK_ORDER } from '../../lib/rotinas.js';
import { isDoneState } from '../../lib/rotinasTela.js';
import { FOCO } from '../financeiro/aparencia.js';
import { CIRCULO } from './estados.js';

// É só enfeite: o estado está sempre escrito ao lado.
export function MarcaDoEstado({ estado, className }) {
  return (
    <span aria-hidden="true" className={cn('grid size-5 shrink-0 place-items-center rounded-full border-2', CIRCULO[estado] ?? 'border-foreground/25', className)}>
      {isDoneState(estado) && <Check className="size-3" strokeWidth={3.2} />}
    </span>
  );
}

export function DiasDaSemana({ dias, onDia }) {
  return (
    <div role="group" aria-label="Dias da semana" className="flex flex-wrap gap-1.5">
      {WEEK_ORDER.map((d) => {
        const on = dias.includes(d);
        return (
          <button
            key={d} type="button" aria-pressed={on} aria-label={DAY_LONG[d]} onClick={() => onDia(d)}
            className={cn('h-10 w-[52px] rounded-full text-[14px] font-medium transition-colors motion-reduce:transition-none pointer-coarse:h-11', FOCO, on ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground')}
          >
            {DAY_SHORT[d]}
          </button>
        );
      })}
    </div>
  );
}
