// Os filtros das listas da Gestão (Clientes, Leads, Aulas e Visitas). No
// computador ficam no alto à direita; no celular, num balão (`largo`).
import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../../components/gestao/dropdown-menu.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/gestao/popover.jsx';

// `curto` é como o único escolhido aparece no botão.
export function Filtro({ rotulo, itens, valor, onValor, limpar, curto = (i) => i.name, largo }) {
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

// Uma escolha só. `padrao` é o valor em que o botão fica apagado.
export function Escolha({ rotulo, itens, valor, onValor, padrao = null, largo }) {
  const item = itens.find((i) => i.id === valor);
  const ligado = Boolean(item) && valor !== padrao;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button size="lg" variant={ligado ? 'default' : 'secondary'} aria-label={`${rotulo}: ${item?.name || 'sem escolha'}`} className={cn('max-w-[240px]', largo && 'w-full max-w-none justify-between')}>
          <span className="truncate">{item?.curto || item?.name || rotulo}</span>
          <ChevronDown data-icon="inline-end" className="opacity-60" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[60dvh] w-60">
        {itens.map((i) => (
          <DropdownMenuItem key={i.id ?? 'todos'} className="min-h-9" aria-current={i.id === valor ? 'true' : undefined} onSelect={() => onValor(i.id)}>
            <span className="min-w-0 flex-1 truncate">{i.name}</span>
            {i.nota != null && <span className="text-muted-foreground tabular-nums">{i.nota}</span>}
            {i.id === valor && <Check aria-hidden="true" className="text-marca-texto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// `children` recebe `largo`: verdadeiro no balão do celular.
export function FiltrosDaTela({ ativo, children }) {
  return (
    <>
      <div className="flex shrink-0 gap-2 pt-1 max-md:hidden">{children(false)}</div>
      <Popover>
        <PopoverTrigger asChild>
          <Button size="icon-lg" variant={ativo ? 'default' : 'secondary'} className="mt-0.5 shrink-0 md:hidden" aria-label={ativo ? 'Filtros, há filtro ativo' : 'Filtros'}>
            <SlidersHorizontal />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label="Filtros" className="gap-2">{children(true)}</PopoverContent>
      </Popover>
    </>
  );
}
