// O alto dos três painéis da Visão geral na STRONIX Gestão: o título, o mês com
// as setas e os filtros da tela. A frase do que está sendo comparado fica dentro
// do filtro "Comparar com". Tudo vem do endereço e volta para ele, pelo `barra` do hook de cada painel.
import { useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { Button } from '../../../components/gestao/button.jsx';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from '../../../components/gestao/dropdown-menu.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../../components/gestao/popover.jsx';
import { FOCO, H1 } from '../../relatorios/gestao/estilos.js';
import { NO_COMPARE_LABEL } from '../DashFilterBar.jsx';

const ROLA = 'max-h-[min(60dvh,var(--radix-popover-content-available-height))] overflow-y-auto overscroll-y-contain';

function Mes({ barra }) {
  const [aberto, abrir] = useState(false);
  const nome = barra.monthOptions.find((o) => o.key === barra.monthKey)?.label ?? '';
  const seta = (rotulo, Icone, vai, pode) => (
    <Button
      size="icon-lg" variant="ghost" className="rounded-full hover:bg-foreground/5" aria-label={rotulo} aria-disabled={!pode || undefined}
      onClick={() => { if (pode) vai(); }}
    >
      <Icone />
    </Button>
  );
  return (
    <div role="group" aria-label="Mês" className="flex h-9 items-center rounded-full bg-secondary pointer-coarse:h-11">
      {seta('Mês anterior', ChevronLeft, barra.onPrev, barra.canPrev)}
      <Popover open={aberto} onOpenChange={abrir}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Escolher o mês: ${nome}`} className={cn('h-9 min-w-[116px] rounded-full px-1.5 text-[14px] font-medium pointer-coarse:h-11', FOCO)}>{nome}</button>
        </PopoverTrigger>
        <PopoverContent align="center" aria-label="Escolher o mês" className={cn(ROLA, 'w-[272px] gap-0 p-1.5')}>
          {barra.monthOptions.map((o) => (
            <button
              key={o.key}
              type="button" aria-pressed={o.key === barra.monthKey}
              onClick={() => { abrir(false); barra.onMonth(o.key); }}
              className={cn('flex min-h-9 w-full items-center gap-2 rounded-xl px-2.5 text-left text-[14px] hover:bg-accent pointer-coarse:min-h-11', FOCO)}
            >
              <span className="flex-1 whitespace-nowrap">{o.label}</span>
              {o.note && <span className="text-[13px] text-muted-foreground">{o.note}</span>}
              {o.key === barra.monthKey && <Check className="size-4" aria-hidden="true" />}
            </button>
          ))}
        </PopoverContent>
      </Popover>
      {seta('Próximo mês', ChevronRight, barra.onNext, barra.canNext)}
    </div>
  );
}

// Um filtro de escolha única: o nome dele quando está no padrão e, fora do
// padrão, a escolha.
function Filtro({ rotulo, opcoes, valor, padrao, onValor, texto, nota }) {
  const escolhida = opcoes.find((o) => o.key === valor)?.label ?? '';
  const mostra = texto ?? (valor === padrao ? opcoes[0]?.label : escolhida);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button size="lg" variant="secondary" aria-label={`${rotulo}: ${escolhida}`} className="max-w-[220px]">
          <span className="truncate">{mostra}</span><ChevronDown data-icon="inline-end" className="opacity-60" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[min(50dvh,var(--radix-dropdown-menu-content-available-height))] min-w-[200px]">
        {nota && <p className="max-w-64 px-3 py-2 text-[13px] leading-[18px] text-muted-foreground">{nota}</p>}
        <DropdownMenuRadioGroup value={valor} onValueChange={onValor}>
          {opcoes.map((o) => <DropdownMenuRadioItem key={o.key} value={o.key} className="min-h-9"><span className="truncate">{o.label}</span></DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const SEM_COMPARAR = '__nenhum__';

export function BarraDoPainel({ titulo, barra }) {
  const meses = barra.compareOptions || [];
  const comparar = barra.compareOn ? barra.compareKey : SEM_COMPARAR;
  // "Contra novembro"; o ano só aparece quando é outro.
  const comparado = meses.find((o) => o.key === comparar)?.label.toLowerCase();
  const nomeDoComparado = comparado?.replace(` ${barra.monthKey.slice(0, 4)}`, '').replace(' ', ' de ');
  const pessoas = barra.people && [{ key: 'all', label: 'Equipe toda' }, ...barra.people.map((p) => ({ key: p.id, label: p.name }))];
  const funis = barra.funnels && [{ key: 'all', label: 'Todos os funis' }, ...barra.funnels.map((f) => ({ key: f.id, label: f.name }))];
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className={H1}>{titulo}</h1>
        <p className="sr-only">{barra.subline}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Mes barra={barra} />
        <Filtro
          rotulo="Comparar com" valor={comparar} padrao={SEM_COMPARAR} nota={barra.subline} texto={nomeDoComparado ? `Contra ${nomeDoComparado}` : NO_COMPARE_LABEL}
          opcoes={[{ key: SEM_COMPARAR, label: NO_COMPARE_LABEL }, ...meses]} onValor={(k) => barra.onCompare(k === SEM_COMPARAR ? null : k)}
        />
        {pessoas && <Filtro rotulo="Pessoa" valor={barra.person || 'all'} padrao="all" opcoes={pessoas} onValor={barra.onPerson} />}
        {funis && <Filtro rotulo="Funil" valor={barra.funnel || 'all'} padrao="all" opcoes={funis} onValor={barra.onFunnel} />}
      </div>
    </header>
  );
}
