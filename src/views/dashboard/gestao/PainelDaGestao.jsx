// A casca dos três painéis da Visão geral na STRONIX Gestão: a barra do alto,
// os avisos e o véu de quando os números estão chegando.
import { cn } from '../../../lib/utils.js';
import { TooltipProvider } from '../../../components/gestao/tooltip.jsx';
import { Alerta } from '../../financeiro/pecas.jsx';
import { BarraDoPainel } from './BarraDoPainel.jsx';
import { COR } from './cores.js';

export function PainelDaGestao({ titulo, barra, avisos = [], loading = false, children }) {
  return (
    <TooltipProvider delayDuration={150}>
      <div data-assunto={COR} className="gestao @container mx-auto flex max-w-[1180px] flex-col gap-7 bg-background text-foreground">
        <BarraDoPainel titulo={titulo} barra={barra} />
        {avisos.length > 0 && <div role="status" className="flex flex-col gap-2">{avisos.map((a) => <Alerta key={a} assunto="atencao">{a}</Alerta>)}</div>}
        <div aria-busy={loading} className={cn('flex flex-col gap-10 transition-opacity motion-reduce:transition-none', loading && 'opacity-35')}>
          {children}
        </div>
      </div>
    </TooltipProvider>
  );
}
