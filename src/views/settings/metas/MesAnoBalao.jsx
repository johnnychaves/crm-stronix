// O nome do mês, entre as setas das Metas da academia, abre um balão de mês e
// ano (pedido do Johnny, 29/11/2026): o ano no alto, com as setas, e os 12 meses
// em grade. O mês aberto fica marcado e o mês que já tem metas ganha um ponto
// (useMesesComMetas, só com o balão aberto). O mês fora da janela das Metas
// (limitesDasMetas) fica desligado. Escolher um mês fecha o balão, e o Radix
// devolve o foco ao botão.
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '../../../components/ui/popover.jsx';
import { monthLabel, monthText } from '../../../lib/operacional/month.js';
import { useMesesComMetas } from '../../../hooks/useMesesComMetas.js';

const anoDe = (key) => Number(String(key).slice(0, 4));
const pad = (n) => String(n).padStart(2, '0');
const SETA = 'grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground outline-none focus-visible:anel-foco disabled:opacity-40 disabled:hover:bg-transparent';

export function MesAnoBalao({ db, mes, limites, onEscolher }) {
  const [aberto, setAberto] = useState(false);
  const [ano, setAno] = useState(() => anoDe(mes));
  const comMetas = useMesesComMetas({ db, ano, active: aberto });
  const anoMin = anoDe(limites.primeiro);
  const anoMax = anoDe(limites.ultimo);

  const abrir = (v) => {
    if (v) setAno(anoDe(mes));
    setAberto(v);
  };
  const escolher = (key) => {
    setAberto(false);
    if (key !== mes) onEscolher(key);
  };

  return (
    <Popover open={aberto} onOpenChange={abrir}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Escolher o mês. Aberto: ${monthText(mes, { capitalized: false })}`}
          className="min-w-[150px] rounded-full px-2 py-1 text-center text-[13.5px] font-semibold outline-none transition hover:bg-muted focus-visible:anel-foco"
        >
          {monthText(mes)}
        </button>
      </PopoverTrigger>
      <PopoverContent align="center" className="w-[288px] p-3">
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Ano anterior" disabled={ano <= anoMin} onClick={() => setAno(ano - 1)} className={SETA}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <span className="num font-display text-[15px] font-bold" aria-live="polite">{ano}</span>
          <button type="button" aria-label="Ano seguinte" disabled={ano >= anoMax} onClick={() => setAno(ano + 1)} className={SETA}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
        <ul aria-label={`Meses de ${ano}`} className="mt-3 grid grid-cols-3 gap-1.5">
          {Array.from({ length: 12 }, (_, i) => {
            const key = `${ano}-${pad(i + 1)}`;
            const marcado = key === mes;
            const temMeta = Boolean(comMetas?.has(key));
            const fora = key < limites.primeiro || key > limites.ultimo;
            return (
              <li key={key}>
                <button
                  type="button"
                  aria-pressed={marcado}
                  aria-label={`${monthText(key)}${temMeta ? ', com metas' : ''}`}
                  disabled={fora}
                  onClick={() => escolher(key)}
                  className={cn(
                    'relative flex h-10 w-full items-center justify-center rounded-xl text-[13px] font-semibold outline-none transition focus-visible:anel-foco disabled:opacity-35',
                    marcado ? 'bg-brand-600 text-white focus-visible:ring-offset-2 focus-visible:ring-offset-background' : 'hover:bg-muted disabled:hover:bg-transparent'
                  )}
                >
                  {monthLabel(key, { withYear: false }).slice(0, 3)}
                  {temMeta && (
                    <span aria-hidden="true" className={cn('absolute bottom-1.5 left-1/2 size-1.5 -translate-x-1/2 rounded-full', marcado ? 'bg-white' : 'bg-brand-600 dark:bg-brand-400')} />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-2.5 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-600 dark:bg-brand-400" /> Mês com metas
        </p>
      </PopoverContent>
    </Popover>
  );
}
