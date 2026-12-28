// Os controles do alto das telas do Financeiro: andar no mês ou no dia, o
// consultor, uma escolha entre várias e o período. Tudo vem do endereço e volta
// para ele; aqui só mora o rascunho das datas, que é do balão.
import { useId, useState } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../../components/gestao/dropdown-menu.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { Label } from '../../components/gestao/label.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/gestao/popover.jsx';
import { cn } from '../../lib/utils.js';
import { MAX_DIAS_INTERVALO, ddmm, recusaDoIntervalo } from '../../lib/financeiro/telaFinanceiro.js';
import { FOCO } from './aparencia.js';

const Baixo = () => <ChevronDown data-icon="inline-end" className="opacity-60" aria-hidden="true" />;
const LISTA = 'max-h-[min(60dvh,var(--radix-dropdown-menu-content-available-height))] w-60';

// As setas usam aria-disabled, e não disabled: o foco não cai no body quando
// uma trava. Com `opcoes` ([{ id, nome }]), o nome do meio abre a lista.
export function Passador({ rotulo, texto, antes, depois, valor, opcoes, onValor }) {
  const seta = ({ nome, vai }, Icone) => (
    <Button size="icon-lg" variant="ghost" className="rounded-full hover:bg-foreground/5" aria-label={nome} aria-disabled={!vai || undefined} onClick={() => vai?.()}><Icone aria-hidden="true" /></Button>
  );
  return (
    <div role="group" aria-label={rotulo} className="flex h-9 w-fit items-center rounded-full bg-secondary pointer-coarse:h-11">
      {seta(antes, ChevronLeft)}
      {opcoes ? (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild><button type="button" className={cn('h-9 min-w-[132px] rounded-full px-1.5 text-[14px] font-medium pointer-coarse:h-11', FOCO)}>{texto}</button></DropdownMenuTrigger>
          <DropdownMenuContent align="center" className={LISTA}>
            <DropdownMenuRadioGroup value={valor} onValueChange={onValor}>
              {opcoes.map((o) => <DropdownMenuRadioItem key={o.id} value={o.id} className="min-h-9">{o.nome}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : <span aria-live="polite" className="min-w-[132px] px-1.5 text-center text-[14px] font-medium tabular-nums">{texto}</span>}
      {seta(depois, ChevronRight)}
    </div>
  );
}

// Uma escolha só. O botão acende com o nome dela quando não é o padrão. A
// `nota` da opção é um número ao lado do nome, como quantas pessoas ela tem.
export function UmFiltro({ rotulo, opcoes, valor, padrao, onValor }) {
  const ligado = valor !== padrao;
  const texto = opcoes.find((o) => o.id === valor)?.nome || 'Outra';
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button size="lg" variant={ligado ? 'default' : 'secondary'} aria-label={ligado ? `${rotulo}: ${texto}` : rotulo}><span className="max-w-[160px] truncate">{ligado ? texto : rotulo}</span><Baixo /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={LISTA}>
        <DropdownMenuRadioGroup value={valor} onValueChange={onValor}>
          {opcoes.map((o) => (
            <DropdownMenuRadioItem key={o.id} value={o.id} className="min-h-9">
              <span className="truncate">{o.nome}</span>
              {o.nota != null && <span className="text-muted-foreground tabular-nums">{o.nota}</span>}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ConsultorFiltro({ pessoas, valor, onValor }) {
  const unico = valor.length === 1 ? pessoas.find((p) => p.id === valor[0])?.name : null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button size="lg" variant={valor.length ? 'default' : 'secondary'} aria-label={unico ? `Consultor: ${unico}` : undefined}>
          {unico ? unico.split(' ')[0] : valor.length ? `Consultor: ${valor.length}` : 'Consultor'}<Baixo />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={LISTA}>
        {pessoas.map((p) => (
          <DropdownMenuCheckboxItem
            key={p.id} className="min-h-9" checked={valor.includes(p.id)} onSelect={(e) => e.preventDefault()}
            onCheckedChange={(liga) => onValor(liga ? [...valor, p.id] : valor.filter((id) => id !== p.id))}
          >
            <span className="truncate">{p.name}</span>
          </DropdownMenuCheckboxItem>
        ))}
        {valor.length > 0 && <><DropdownMenuSeparator /><DropdownMenuItem className="min-h-9" onSelect={() => onValor([])}>Toda a equipe</DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// O período das abas A vencer e Vendas: os atalhos e o intervalo livre, de até
// 92 dias. A recusa é a mesma do endereço (recusaDoIntervalo).
export function PeriodoFiltro({ rotulo, janela, atalhos, padrao, onPeriodo, onIntervalo }) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState({ de: '', ate: '' });
  // Depois de um Aplicar recusado, o aviso aparece mesmo com as datas vazias.
  const [tentou, setTentou] = useState(false);
  const recusa = rascunho.de || rascunho.ate || tentou ? recusaDoIntervalo(rascunho.de, rascunho.ate) : null;
  const abrir = (v) => {
    setAberto(v);
    setTentou(false);
    if (v) setRascunho(janela.tipo === 'intervalo' ? { de: janela.de, ate: janela.ate } : { de: '', ate: '' });
  };
  const aplicar = (e) => {
    e.preventDefault();
    if (recusaDoIntervalo(rascunho.de, rascunho.ate)) { setTentou(true); return; }
    setAberto(false);
    onIntervalo(rascunho.de, rascunho.ate);
  };
  const texto = janela.tipo === 'intervalo' ? janela.rotulo : `${janela.rotulo}, ${ddmm(janela.de)}${janela.ate === janela.de ? '' : ` a ${ddmm(janela.ate)}`}`;
  const campo = (nome, chave) => (
    <div className="min-w-0 flex-1">
      <Label htmlFor={`${id}-${chave}`} className="mb-1.5">{nome}</Label>
      <Input id={`${id}-${chave}`} type="date" value={rascunho[chave]} onChange={(e) => setRascunho((r) => ({ ...r, [chave]: e.target.value }))} className="px-2.5 dark:scheme-dark" />
    </div>
  );
  return (
    <Popover open={aberto} onOpenChange={abrir}>
      <PopoverTrigger asChild>
        <Button size="lg" variant={janela.tipo === padrao ? 'secondary' : 'default'} aria-label={rotulo}><CalendarDays data-icon="inline-start" aria-hidden="true" /><span className="tabular-nums">{texto}</span><Baixo /></Button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} aria-label="Escolher o período" className="w-[290px] gap-0 divide-y p-0">
        <div className="p-1.5">
          {atalhos.map((a) => (
            <button
              key={a.key} type="button" aria-pressed={janela.tipo === a.key} onClick={() => { setAberto(false); onPeriodo(a.key); }}
              className={cn('flex min-h-9 w-full items-center justify-between gap-3 rounded-xl px-2.5 text-left text-[14px] hover:bg-accent pointer-coarse:min-h-11', FOCO)}
            >
              {a.label}{janela.tipo === a.key && <Check className="size-4" aria-hidden="true" />}
            </button>
          ))}
        </div>
        <form onSubmit={aplicar} noValidate className="flex flex-col gap-2.5 p-4">
          <p className="text-[13px] text-muted-foreground">Período, até {MAX_DIAS_INTERVALO} dias</p>
          <div className="flex gap-2">{campo('De', 'de')}{campo('Até', 'ate')}</div>
          <p role="status" className="min-h-[18px] text-[13px] text-grave-texto">{recusa || ''}</p>
          <Button type="submit" size="lg">Aplicar</Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
