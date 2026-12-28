// A barra de cima: os três grupos à esquerda, o período e os filtros à direita.
// Tudo vem do endereço e volta para ele.
import { useId, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { Button } from '../../../components/gestao/button.jsx';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '../../../components/gestao/dropdown-menu.jsx';
import { Input } from '../../../components/gestao/input.jsx';
import { Label } from '../../../components/gestao/label.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../../components/gestao/popover.jsx';
import { monthLabel, monthText } from '../../../lib/operacional/month.js';
import { intervalRefusal, oldestDayKey } from '../../../lib/period.js';
import { nomeDoPeriodo } from '../../../lib/relatoriosGestao.js';
import { relatoriosGroups } from '../../../lib/relatoriosRail.js';
import { DIAS_PARADOS, DIAS_PARADOS_PADRAO } from '../../../lib/screenParams.js';
import { FOCO, assuntoDe } from './estilos.js';

const OPCAO = cn('flex min-h-9 w-full items-center pointer-coarse:min-h-11 justify-between gap-3 rounded-xl px-2.5 text-left text-[14px] hover:bg-accent', FOCO);

function Opcao({ escolhida, onClick, children }) {
  return (
    <button type="button" aria-pressed={escolhida} onClick={onClick} className={OPCAO}>
      {children}{escolhida && <Check className="size-4" aria-hidden="true" />}
    </button>
  );
}

// O rascunho das datas só existe com o balão aberto: cada abertura começa do endereço.
function Datas({ period, todayKey, onAplicar }) {
  const id = useId();
  const [de, setDe] = useState(period.de || '');
  const [ate, setAte] = useState(period.ate || '');
  const [erro, setErro] = useState('');
  const campo = (nome, valor, muda, min, max) => (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <Label htmlFor={`${id}-${nome}`}>{nome}</Label>
      <Input
        id={`${id}-${nome}`} type="date" value={valor} min={min} max={max} className="px-2.5 dark:scheme-dark"
        aria-invalid={Boolean(erro)} aria-describedby={erro ? `${id}-erro` : undefined}
        onChange={(e) => { muda(e.target.value); setErro(''); }}
      />
    </div>
  );
  // noValidate: a recusa é do intervalRefusal, com o texto em português.
  return (
    <form
      noValidate
      className="flex flex-col gap-3 p-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        const motivo = intervalRefusal(de, ate, todayKey);
        if (motivo) setErro(motivo); else onAplicar(de, ate);
      }}
    >
      <div className="flex gap-2">
        {campo('De', de, setDe, oldestDayKey(todayKey), ate || todayKey)}
        {campo('Até', ate, setAte, de || oldestDayKey(todayKey), todayKey)}
      </div>
      {erro && <p id={`${id}-erro`} role="alert" className="text-[13px] text-grave-texto">{erro}</p>}
      <Button type="submit" size="lg">Aplicar</Button>
    </form>
  );
}

function Periodo({ controle, ano }) {
  const [aberto, abrir] = useState(false);
  const { period, todayKey, monthKey, meses } = controle;
  const [comDatas, pedirDatas] = useState(false);
  const noMes = Boolean(period.monthKey);
  const escolher = (fazer) => { abrir(false); fazer(); };
  const nomeDoMes = (k) => (k.startsWith(`${ano}-`) ? monthLabel(k, { withYear: false }) : monthText(k));
  const seta = (rotulo, Icone, vai, pode) => (
    <Button
      size="icon-lg" variant="ghost" className="rounded-full hover:bg-foreground/5" aria-label={rotulo} aria-disabled={!pode || undefined}
      onClick={() => { if (pode) vai(); }}
    >
      <Icone />
    </Button>
  );
  return (
    <div role="group" aria-label="Período" className="flex h-9 items-center rounded-full bg-secondary pointer-coarse:h-11">
      {noMes && seta('Mês anterior', ChevronLeft, controle.onPrev, controle.canPrev)}
      <Popover open={aberto} onOpenChange={(v) => { abrir(v); pedirDatas(period.kind === 'intervalo'); }}>
        <PopoverTrigger asChild>
          <button type="button" className={cn('h-9 min-w-[92px] rounded-full text-[14px] font-medium pointer-coarse:h-11', noMes ? 'px-1.5' : 'px-4', FOCO)}>{nomeDoPeriodo(period, ano)}</button>
        </PopoverTrigger>
        <PopoverContent align="center" aria-label="Escolher o período" className="max-h-[min(70dvh,var(--radix-popover-content-available-height))] w-[272px] gap-0 divide-y overflow-y-auto overscroll-y-contain p-0">
          <div className="p-1.5">
            {[['hoje', 'Hoje'], ['ontem', 'Ontem'], ['semana', 'Esta semana'], ['semana-passada', 'Semana passada']].map(([kind, nome]) => (
              <Opcao
                key={kind}
                escolhida={!comDatas && period.kind === kind}
                onClick={() => escolher(() => controle.onPeriod(kind))}
              >
                {nome}
              </Opcao>
            ))}
            <Opcao escolhida={comDatas} onClick={() => pedirDatas(true)}>Escolher as datas</Opcao>
            {comDatas && <Datas period={period} todayKey={todayKey} onAplicar={(de, ate) => escolher(() => controle.onRange(de, ate))} />}
          </div>
          <div role="group" aria-label="Mês" className="p-1.5">
            {meses.map((k) => (
              <Opcao
                key={k}
                escolhida={noMes && !comDatas && k === monthKey}
                onClick={() => escolher(() => controle.onMonth(k))}
              >
                {nomeDoMes(k)}
              </Opcao>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      {noMes && seta('Próximo mês', ChevronRight, controle.onNext, controle.canNext)}
    </div>
  );
}

const SetaDoFiltro = <ChevronDown data-icon="inline-end" className="opacity-60" aria-hidden="true" />;
function Gatilho({ rotulo, texto, ligado, ...rest }) {
  return (
    <Button size="lg" variant={ligado ? 'default' : 'secondary'} {...rest} aria-label={ligado ? `${rotulo}: ${texto}` : rotulo} className="w-full justify-between">
      <span className="truncate">{ligado ? texto : rotulo}</span>{SetaDoFiltro}
    </Button>
  );
}

// Consultor, plano e professor aceitam mais de um; origem e funil, um só.
function Varios({ rotulo, itens, valor, onValor }) {
  const nome = valor.length === 1 ? itens.find((x) => x.id === valor[0])?.name : null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><Gatilho rotulo={rotulo} ligado={valor.length > 0} texto={nome ?? `${rotulo}: ${valor.length}`} /></DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-[min(50dvh,var(--radix-dropdown-menu-content-available-height))]">
        {itens.map((x) => (
          <DropdownMenuCheckboxItem
            key={x.id} className="min-h-9" checked={valor.includes(x.id)} onSelect={(e) => e.preventDefault()}
            onCheckedChange={(liga) => onValor(liga ? [...valor, x.id] : valor.filter((id) => id !== x.id))}
          >
            <span className="truncate">{x.name}</span>
          </DropdownMenuCheckboxItem>
        ))}
        {valor.length > 0 && <><DropdownMenuSeparator /><DropdownMenuItem className="min-h-9" onSelect={() => onValor([])}>Todos</DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Um({ rotulo, itens, valor, padrao, onValor }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><Gatilho rotulo={rotulo} ligado={valor !== padrao} texto={itens.find((x) => x.id === valor)?.name ?? ''} /></DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-[min(50dvh,var(--radix-dropdown-menu-content-available-height))]">
        <DropdownMenuRadioGroup value={valor} onValueChange={onValor}>
          {itens.map((x) => <DropdownMenuRadioItem key={x.id} value={x.id} className="min-h-9"><span className="truncate">{x.name}</span></DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const TODAS = '__todas__';
function Filtros({ dados, secao }) {
  const { params, setParams, people, origens, leadFunnels, planosDaBarra, profsDaBarra, dosContratos } = dados;
  const { resp, origem, funnel, planoIds, profIds, dias } = params;
  const ativos = resp.length + (dosContratos ? planoIds.length + profIds.length : Number(Boolean(origem)) + Number(funnel !== 'all'));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="lg" variant={ativos ? 'default' : 'secondary'}><SlidersHorizontal data-icon="inline-start" />{ativos ? `Filtros: ${ativos}` : 'Filtros'}</Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Filtros" className="w-72 gap-2">
        {secao === 'parados' && (
          <Um
            rotulo={`Sem registro há mais de ${dias} dias`} valor={String(dias)} padrao={String(DIAS_PARADOS_PADRAO)}
            itens={DIAS_PARADOS.map((n) => ({ id: String(n), name: `Sem registro há mais de ${n} dias` }))}
            onValor={(v) => setParams({ dias: Number(v) })}
          />
        )}
        <Varios rotulo="Consultor" itens={people} valor={resp} onValor={(ids) => setParams({ resp: ids })} />
        {dosContratos ? (
          <>
            {planosDaBarra.length > 0 && <Varios rotulo="Plano" itens={planosDaBarra} valor={planoIds} onValor={(ids) => setParams({ planoIds: ids })} />}
            {profsDaBarra.length > 0 && <Varios rotulo="Professor" itens={profsDaBarra} valor={profIds} onValor={(ids) => setParams({ profIds: ids })} />}
          </>
        ) : (
          <>
            <Um
              rotulo="Origem" valor={origem ?? TODAS} padrao={TODAS} onValor={(v) => setParams({ origem: v === TODAS ? null : v })}
              itens={[{ id: TODAS, name: 'Todas as origens' }, ...origens.map((o) => ({ id: o, name: o }))]}
            />
            <Um
              rotulo="Funil" valor={funnel} padrao="all" onValor={(v) => setParams({ funnel: v })}
              itens={[{ id: 'all', name: 'Todos os funis' }, ...leadFunnels]}
            />
          </>
        )}
        {ativos > 0 && (
          <Button size="lg" variant="ghost" onClick={() => setParams({ resp: [], origem: null, funnel: 'all', planoIds: [], profIds: [] })}>Limpar filtros</Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function BarraDosRelatorios({ dados, grupo, secao, comPeriodo, ano }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Relatórios" className="inline-flex rounded-full bg-muted p-[3px]">
        {relatoriosGroups(true, dados.veParcelas).map((g) => (
          <AppLink
            key={g.id} to={dados.hrefOf(g.id)} aria-current={g.id === grupo ? 'page' : undefined}
            data-assunto={assuntoDe(g.id)}
            className={cn(
              'flex h-8 items-center rounded-full px-4 text-[14px] transition-colors pointer-coarse:h-[38px] motion-reduce:transition-none', FOCO,
              g.id === grupo ? 'bg-background font-semibold text-assunto-texto shadow-sm dark:bg-foreground/15' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {g.label}
          </AppLink>
        ))}
      </nav>
      <div className="flex items-center gap-2">
        {comPeriodo && <Periodo controle={dados.controleDoPeriodo} ano={ano} />}
        <Filtros dados={dados} secao={secao} />
      </div>
    </div>
  );
}
