// Os filtros do Pipeline da Gestão: o mês, o consultor e só os atrasados. No
// computador ficam no alto à direita; no celular, num balão (`largo`).
import { ChevronDown, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../../components/gestao/dropdown-menu.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/gestao/popover.jsx';
import { KANBAN_ALL_MONTHS } from '../../lib/kanban.js';

const Seta = <ChevronDown data-icon="inline-end" className="opacity-60" aria-hidden="true" />;

function SetaDoMes({ rotulo, Icone, trava, onClick }) {
  return (
    <Button size="icon-lg" variant="ghost" className="shrink-0 hover:bg-foreground/5" aria-label={rotulo} aria-disabled={trava || undefined} onClick={() => { if (!trava) onClick(); }}>
      <Icone className={cn(trava && 'opacity-30')} />
    </Button>
  );
}

// As setas só aparecem com um mês escolhido. A lista vai do mês atual para trás,
// com "Todos" na posição 0, então a "próximo" para no mês atual.
function Mes({ board, largo }) {
  const { monthOptions, monthValue, monthIdx, pickMonth, isExpiredView } = board;
  const escolhido = monthIdx > 0;
  const rotuloDe = (o) => (o.key === KANBAN_ALL_MONTHS && isExpiredView ? 'Todos os vencidos' : o.label);
  const que = isExpiredView ? 'Mês de vencimento' : 'Mês de cadastro';
  return (
    <div role="group" aria-label={que} className={cn('flex h-9 items-center rounded-full bg-secondary pointer-coarse:h-11', escolhido && 'bg-marca/13 dark:bg-foreground/[.12] text-marca-texto', largo && 'w-full')}>
      {escolhido && <SetaDoMes rotulo="Mês anterior" Icone={ChevronLeft} trava={monthIdx >= monthOptions.length - 1} onClick={() => pickMonth(monthOptions[monthIdx + 1].key)} />}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button size="lg" variant="ghost" className={cn('rounded-full hover:bg-foreground/5', largo && 'flex-1 justify-between')}>
            {rotuloDe(monthOptions[monthIdx])}{Seta}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-[60dvh] w-56">
          <DropdownMenuRadioGroup value={monthValue} onValueChange={pickMonth}>
            {monthOptions.map((o) => (
              <DropdownMenuRadioItem key={o.key} value={o.key} className="min-h-9">{rotuloDe(o)}</DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {escolhido && <SetaDoMes rotulo="Próximo mês" Icone={ChevronRight} trava={monthIdx <= 1} onClick={() => pickMonth(monthOptions[monthIdx - 1].key)} />}
    </div>
  );
}

function Consultor({ board, euId, largo }) {
  const { respFilter, respOptions, respIsDefault, setParams } = board;
  const troca = (ids) => setParams({ resp: ids });
  const unico = respFilter.length === 1 && respOptions.find((u) => u.id === respFilter[0]);
  const texto = respFilter.length === 0 ? 'Consultor' : unico ? (unico.name || '').split(' ')[0] || 'Consultor' : `Consultor: ${respFilter.length}`;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button size="lg" variant={respIsDefault ? 'secondary' : 'default'} aria-label={unico ? `Consultor: ${unico.name}` : undefined} className={cn(largo && 'w-full justify-between')}>
          {texto}{Seta}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[60dvh] w-60">
        {respOptions.map((u) => (
          <DropdownMenuCheckboxItem
            key={u.id}
            className="min-h-9"
            checked={respFilter.includes(u.id)}
            onSelect={(e) => e.preventDefault()}
            onCheckedChange={(liga) => troca(liga ? [...respFilter, u.id] : respFilter.filter((id) => id !== u.id))}
          >
            <span className="truncate">{u.name}</span>
            {u.id === euId && <span className="text-muted-foreground">você</span>}
          </DropdownMenuCheckboxItem>
        ))}
        {respFilter.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-9" onSelect={() => troca([])}>Toda a equipe</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Controles({ board, euId, atrasados, largo = false }) {
  const { showPeriod, isRenewalView, onlyOverdue, setParams } = board;
  return (
    <>
      {showPeriod && <Mes board={board} largo={largo} />}
      <Consultor board={board} euId={euId} largo={largo} />
      {/* Em Renovações o relógio é o vencimento, e não há atraso. O botão só
          fica se o filtro veio ligado do endereço, para dar para desligar. */}
      {(!isRenewalView || onlyOverdue) && (
        <Button
          size="lg"
          variant={onlyOverdue ? 'default' : 'secondary'}
          aria-pressed={onlyOverdue}
          onClick={() => setParams({ overdue: !onlyOverdue })}
          className={cn(largo && 'w-full justify-between')}
        >
          Em atraso
          {!isRenewalView && <span className={cn('tabular-nums', !onlyOverdue && atrasados > 0 && 'text-grave-texto')}>{atrasados}</span>}
        </Button>
      )}
    </>
  );
}

export function FiltrosDoQuadro({ board, euId, atrasados }) {
  const ativo = board.hasActiveFilters;
  return (
    <>
      <div className="flex shrink-0 gap-2 pt-1 max-md:hidden"><Controles board={board} euId={euId} atrasados={atrasados} /></div>
      <Popover>
        <PopoverTrigger asChild>
          <Button size="icon-lg" variant={ativo ? 'default' : 'secondary'} className="mt-0.5 shrink-0 md:hidden" aria-label={ativo ? 'Filtros, há filtro ativo' : 'Filtros'}>
            <SlidersHorizontal />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label="Filtros" className="gap-2"><Controles board={board} euId={euId} atrasados={atrasados} largo /></PopoverContent>
      </Popover>
    </>
  );
}
