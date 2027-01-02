// As peças que as abas da ficha dividem na STRONIX Gestão: o quadro do topo, o
// total do Financeiro, a etiqueta com balão, o menu e os textos curtos.
import { useRef, useState } from 'react';
import {
  CalendarCheck, Check, ChevronDown, CircleCheck, Clock, FileText, MessageCircle, Pause, Plus, TriangleAlert, Wallet,
} from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../../components/gestao/dropdown-menu.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/gestao/popover.jsx';
import { cn } from '../../lib/utils.js';

// ── Os desenhos pequenos ───────────────────────────────────────────────────
// Todos dizem o mesmo que o número ao lado, então ficam fora da leitura de tela.
function Anel({ pct }) {
  return (
    <svg viewBox="0 0 36 36" className="size-9 -rotate-90" aria-hidden="true">
      <circle cx="18" cy="18" r="14.5" fill="none" stroke="var(--assunto)" strokeOpacity=".2" strokeWidth="5" />
      {pct > 0 && <circle cx="18" cy="18" r="14.5" fill="none" stroke="var(--assunto)" strokeWidth="5" strokeLinecap="round" pathLength="100" strokeDasharray={`${pct} 100`} />}
    </svg>
  );
}

function Barras({ semanas }) {
  return (
    <span className="flex h-9 items-end gap-[3px]" aria-hidden="true">
      {semanas.map((n, i) => <i key={i} className={cn('w-[5px] rounded-full bg-assunto', !n && 'opacity-30')} style={{ height: n ? Math.min(36, 8 + n * 5) : 5 }} />)}
    </span>
  );
}

function Folha({ dia }) {
  return (
    <span className="flex size-9 flex-col items-center overflow-hidden rounded-[9px] bg-background shadow-sm" aria-hidden="true">
      <i className="h-[9px] w-full shrink-0 bg-assunto" />
      <b className="my-auto text-[16px] leading-none font-semibold tabular-nums">{dia}</b>
    </span>
  );
}

const Etapas = ({ total, atual }) => (total > 0 ? (
  <span className="flex h-2 w-14 gap-[3px] pt-1" aria-hidden="true">
    {Array.from({ length: Math.min(total, 8) }, (_, i) => <i key={i} className={cn('h-1.5 flex-1 rounded-full bg-assunto', i > atual && 'opacity-25')} />)}
  </span>
) : null);

const ICONES = {
  mais: Plus, contrato: FileText, pausa: Pause, dinheiro: Wallet, alerta: TriangleAlert, certo: Check, presenca: CalendarCheck, conversa: MessageCircle,
};

export function Redondo({ Icone, vazio = false }) {
  return (
    <span
      className={cn('grid size-9 shrink-0 place-items-center rounded-full', vazio
        ? 'border-2 border-dashed border-assunto/50 text-assunto-texto'
        : 'bg-tinta-forte text-assunto-texto')}
      aria-hidden="true"
    >
      <Icone className="size-[18px]" strokeWidth={2.5} />
    </span>
  );
}

function Desenho({ desenho }) {
  if (!desenho) return null;
  if (desenho.tipo === 'anel') return <Anel pct={desenho.pct} />;
  if (desenho.tipo === 'barras') return <Barras semanas={desenho.semanas} />;
  if (desenho.tipo === 'folha') return <Folha dia={desenho.dia} />;
  if (desenho.tipo === 'etapas') return <Etapas total={desenho.total} atual={desenho.atual} />;
  return <Redondo Icone={ICONES[desenho.icone] || CircleCheck} vazio={desenho.vazio} />;
}

// ── O quadro do topo ───────────────────────────────────────────────────────
const CAIXA = 'flex min-w-0 flex-col items-stretch rounded-[22px] bg-tinta p-4 text-left text-foreground sm:p-[18px]';

export function Quadro({ quadro, className, ...props }) {
  const { rotulo, assunto, numero, unidade, nota, desenho } = quadro;
  return (
    <button
      type="button"
      data-assunto={assunto}
      data-quadro={quadro.id}
      className={cn(CAIXA, 'outline-none transition-colors hover:bg-tinta-forte focus-visible:anel-foco data-[state=open]:bg-tinta-forte motion-reduce:transition-none', className)}
      {...props}
    >
      <span className="flex h-9 items-start justify-between gap-2">
        <span className="whitespace-nowrap text-[13px] leading-5 font-semibold text-assunto-texto sm:text-[14px]">{rotulo}</span>
        <Desenho desenho={desenho} />
      </span>
      <span className="mt-3 flex flex-wrap items-baseline gap-x-1.5 sm:mt-4">
        <span className={cn('font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere]', String(numero).length > 9 ? 'text-[21px] leading-8 sm:text-[23px]' : 'text-[26px] leading-8 sm:text-[28px]')}>{numero}</span>
        {unidade && <span className="text-[15px] font-medium text-muted-foreground">{unidade}</span>}
      </span>
      <span className="mt-0.5 text-[14px] leading-5 text-muted-foreground">{nota}</span>
    </button>
  );
}

// ── Recebido, Em aberto e Vencido ──────────────────────────────────────────
const TOTAIS = { recebido: ['Recebido', 'tranquilo', Check], aberto: ['Em aberto', 'atencao', Clock], vencido: ['Vencido', 'grave', TriangleAlert] };

export function Total({ tipo, valor, nota, zerado = false, className }) {
  const [nome, assunto, Icone] = TOTAIS[tipo];
  return (
    <div data-assunto={zerado ? 'neutro' : assunto} data-total={tipo} className={cn('min-w-0 rounded-[22px] bg-tinta p-4 sm:p-[18px]', className)}>
      <dt className="flex h-9 items-start justify-between gap-2">
        <span className="whitespace-nowrap text-[13px] leading-5 font-semibold text-assunto-texto sm:text-[14px]">{nome}</span>
        {!zerado && <Redondo Icone={Icone} />}
      </dt>
      <dd className="mt-3 sm:mt-4">
        <span className={cn('block whitespace-nowrap text-[22px] leading-8 font-semibold tracking-tight tabular-nums sm:text-[26px]', zerado && 'text-muted-foreground')}>{valor}</span>
        <span className="mt-0.5 block text-[14px] leading-5 text-muted-foreground">{nota}</span>
      </dd>
    </div>
  );
}

// ── A situação ao lado do nome ─────────────────────────────────────────────
const PILULA = 'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-tinta-forte px-3 text-[14px] font-semibold text-assunto-texto';
const Bolinha = () => <i className="size-2 shrink-0 rounded-full bg-assunto" aria-hidden="true" />;

// Um balão com o que a equipe precisa saber e o que dá para fazer. `children`
// recebe `fechar`, para a ação que leva a outro lugar.
export function Balao({ gatilho, titulo, className, children }) {
  const [aberto, setAberto] = useState(false);
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>{typeof gatilho === 'function' ? gatilho(aberto) : gatilho}</PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={8}
        collisionPadding={16}
        aria-label={titulo}
        className={cn('max-h-(--radix-popover-content-available-height) w-[320px] max-w-[calc(100vw-32px)] gap-0 overflow-y-auto p-5', className)}
      >
        <p className="text-[17px] font-semibold tracking-tight">{titulo}</p>
        {typeof children === 'function' ? children(() => setAberto(false)) : children}
      </PopoverContent>
    </Popover>
  );
}

export function Etiqueta({ nome, assunto, titulo, children }) {
  if (!children) return <span data-assunto={assunto} className={PILULA}><Bolinha />{nome}</span>;
  return (
    <Balao
      titulo={titulo}
      gatilho={(aberto) => (
        <button type="button" data-assunto={assunto} className={cn(PILULA, 'relative outline-none after:absolute after:-inset-2 focus-visible:anel-foco')}>
          <Bolinha />{nome}
          <ChevronDown className={cn('size-3.5 transition-transform motion-reduce:transition-none', aberto && 'rotate-180')} aria-hidden="true" />
        </button>
      )}
    >
      {children}
    </Balao>
  );
}

// ── O menu ─────────────────────────────────────────────────────────────────
// `grupos` é uma lista de `{ nome?, itens: [{ id, nome, Icone, acao, href, selo,
// perigo, desligado, janela }] }`. O item com `janela` só age depois de o menu
// fechar: a lista prende o foco enquanto existe, e a janela aberta antes disso
// não saberia para onde devolvê-lo. `triggerRef` é o botão do menu.
export function MenuDaFicha({ gatilho, grupos, align = 'end', triggerRef, className }) {
  const depois = useRef(null);
  const comItens = grupos.map((g) => ({ ...g, itens: g.itens.filter(Boolean) })).filter((g) => g.itens.length);
  if (!comItens.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild ref={triggerRef}>{gatilho}</DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        sideOffset={8}
        collisionPadding={12}
        className={cn('w-[272px] max-w-[calc(100vw-24px)]', className)}
        // O foco volta ao botão antes de a ação rodar: é para ele que a janela o
        // devolve quando fecha.
        onCloseAutoFocus={() => {
          const acao = depois.current;
          depois.current = null;
          if (acao) setTimeout(acao, 0);
        }}
      >
        {comItens.map((g, n) => (
          <DropdownMenuGroup key={g.nome || n}>
            {n > 0 && <DropdownMenuSeparator />}
            {g.nome && <DropdownMenuLabel className="text-[13px] text-muted-foreground">{g.nome}</DropdownMenuLabel>}
            {g.itens.map((item) => <ItemDoMenu key={item.id} item={item} guardar={(acao) => { depois.current = acao; }} />)}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ItemDoMenu({ item, guardar }) {
  const { nome, Icone, acao, href, selo, perigo, desligado, janela, marcado, className } = item;
  const dentro = (
    <>
      {Icone && <Icone aria-hidden="true" />}
      <span className="min-w-0 flex-1 truncate">{nome}</span>
      {selo && <span data-assunto={selo.assunto} className="shrink-0 text-[13px] font-medium text-assunto-texto">{selo.texto}</span>}
      {marcado && <Check aria-label="Atual" />}
    </>
  );
  const classe = cn('min-h-9 text-[15px] pointer-coarse:min-h-11', className);
  if (href) {
    return (
      <DropdownMenuItem asChild className={classe}>
        <a href={href} target="_blank" rel="noopener noreferrer">{dentro}</a>
      </DropdownMenuItem>
    );
  }
  return (
    <DropdownMenuItem className={classe} variant={perigo ? 'destructive' : 'default'} disabled={desligado} onSelect={() => (janela ? guardar(acao) : acao())}>
      {dentro}
    </DropdownMenuItem>
  );
}

// ── Textos curtos ──────────────────────────────────────────────────────────
export const Titulo = ({ as: Tag = 'h2', className, children, ...props }) => (
  <Tag className={cn('text-[17px] leading-6 font-semibold tracking-tight', className)} {...props}>{children}</Tag>
);

export function Vazio({ titulo, texto, children }) {
  return (
    <div className="rounded-3xl bg-muted px-6 py-10 text-center">
      <p className="text-[16px] font-semibold tracking-tight">{titulo}</p>
      {texto && <p className="mx-auto mt-1 max-w-[46ch] text-[15px] leading-snug text-muted-foreground">{texto}</p>}
      {children && <div className="mt-4 flex justify-center gap-2">{children}</div>}
    </div>
  );
}

export function Dado({ nome, children, className }) {
  if (children == null || children === '' || children === false) return null;
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="text-[13px] text-muted-foreground">{nome}</dt>
      <dd className="mt-0.5 text-[15px] leading-snug [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
