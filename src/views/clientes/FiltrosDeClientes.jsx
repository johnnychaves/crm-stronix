// Os filtros de Clientes da Gestão: consultor, plano e risco. No computador
// ficam no alto à direita; no celular, num balão (`largo`). A situação não está
// aqui: o filtro dela é a faixa da carteira.
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../../components/gestao/dropdown-menu.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/gestao/popover.jsx';
import { NOME_DO_RISCO } from '../../lib/riscoNaLista.js';
import { RISCOS } from '../../lib/screenParams.js';
import { PONTO_DO_RISCO } from './aparencia.js';

const ITENS_DO_RISCO = RISCOS.map((id) => ({ id, name: NOME_DO_RISCO[id], ponto: PONTO_DO_RISCO[id] }));

// `curto` é como o único escolhido aparece no botão.
function Filtro({ rotulo, itens, valor, onValor, limpar, curto = (i) => i.name, largo }) {
  const unico = valor.length === 1 ? itens.find((i) => i.id === valor[0]) : null;
  const texto = valor.length === 0 ? rotulo : unico ? curto(unico) : `${rotulo}: ${valor.length}`;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button size="lg" variant={valor.length ? 'default' : 'secondary'} aria-label={unico ? `${rotulo}: ${unico.name}` : undefined} className={cn('max-w-[220px]', largo && 'w-full max-w-none justify-between')}>
          <span className="truncate">{texto}</span>
          <ChevronDown data-icon="inline-end" className="opacity-60" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[60dvh] w-60">
        {itens.map((i) => (
          <DropdownMenuCheckboxItem
            key={i.id}
            className="min-h-9"
            checked={valor.includes(i.id)}
            onSelect={(e) => e.preventDefault()}
            onCheckedChange={(liga) => onValor(liga ? [...valor, i.id] : valor.filter((id) => id !== i.id))}
          >
            {i.ponto && <i aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-full', i.ponto)} />}
            <span className="truncate">{i.name}</span>
            {i.nota && <span className="text-muted-foreground">{i.nota}</span>}
          </DropdownMenuCheckboxItem>
        ))}
        {valor.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-9" onSelect={() => onValor([])}>{limpar}</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Controles({ lista, euId, largo = false }) {
  const { sellers, consultantFilters, planItems, planSel, setPlanFilters, riscoOn, riscoFilters, setParams } = lista;
  return (
    <>
      <Filtro
        rotulo="Consultor" limpar="Toda a equipe" largo={largo}
        itens={sellers.map((u) => ({ id: u.id, name: u.name, nota: u.id === euId ? 'você' : null }))}
        curto={(u) => (u.name || '').split(' ')[0] || 'Consultor'}
        valor={consultantFilters} onValor={(ids) => setParams({ resp: ids })}
      />
      {planItems.length > 0 && <Filtro rotulo="Plano" limpar="Todos os planos" itens={planItems} valor={planSel} onValor={setPlanFilters} largo={largo} />}
      {riscoOn && (
        <Filtro
          rotulo="Risco" limpar="Todos os clientes" itens={ITENS_DO_RISCO} largo={largo}
          curto={(r) => (r.id === 'sem_vir' ? r.name : `Risco ${r.name.toLowerCase()}`)}
          valor={riscoFilters} onValor={(ids) => setParams({ risco: ids })}
        />
      )}
    </>
  );
}

export function FiltrosDeClientes({ lista, euId }) {
  const ativo = lista.hasPillFilters;
  return (
    <>
      <div className="flex shrink-0 gap-2 pt-1 max-md:hidden"><Controles lista={lista} euId={euId} /></div>
      <Popover>
        <PopoverTrigger asChild>
          <Button size="icon-lg" variant={ativo ? 'default' : 'secondary'} className="mt-0.5 shrink-0 md:hidden" aria-label={ativo ? 'Filtros, há filtro ativo' : 'Filtros'}>
            <SlidersHorizontal />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label="Filtros" className="gap-2"><Controles lista={lista} euId={euId} largo /></PopoverContent>
      </Popover>
    </>
  );
}
