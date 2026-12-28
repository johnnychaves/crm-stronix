// As peças que os três painéis da Visão geral dividem no visual novo da STRONIX
// Gestão. Só desenham: os números chegam prontos dos hooks.
import { CircleHelp } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { Popover, PopoverContent, PopoverTrigger } from '../../../components/gestao/popover.jsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../components/gestao/tooltip.jsx';
import { CAIXA, FOCO, NOTA, TITULO } from '../../financeiro/aparencia.js';
import { Icone } from '../../financeiro/pecas.jsx';

const COR = { good: 'text-tranquilo-texto', bad: 'text-grave-texto', quiet: 'text-muted-foreground' };

// A explicação do número, no toque do "?".
export function Ajuda({ de, children }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button" aria-label={`O que é "${de}"?`}
          className={cn('relative inline-grid size-5 shrink-0 place-items-center rounded-full align-[-4px] text-muted-foreground/70 after:absolute after:-inset-2 hover:text-foreground pointer-coarse:after:-inset-3', FOCO)}
        >
          <CircleHelp className="size-[15px]" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label={de} className="w-72 text-[14px] leading-5">{children}</PopoverContent>
    </Popover>
  );
}

// A mudança contra o mês comparado. A cor diz se é boa ou ruim, e a base vai
// na dica e para o leitor de tela.
export function Variacao({ delta, className }) {
  if (!delta) return null;
  const seta = delta.tone === 'quiet' ? '' : delta.up ? '▲ ' : '▼ ';
  return (
    <span title={delta.baseline} className={cn('text-[13px] font-medium whitespace-nowrap tabular-nums', COR[delta.tone] || COR.quiet, className)}>
      {`${seta}${delta.text}`}{delta.baseline && <span className="sr-only">{`, ${delta.baseline}`}</span>}
    </span>
  );
}

// A mesma mudança escrita com o mês: "▲ 12% sobre novembro". Serve ao delta do
// número principal, que chega com { none, flat, up, text } e, às vezes, `name`.
export function VariacaoCheia({ delta, nome, desceBom = false }) {
  if (!delta) return null;
  const contra = delta.name || nome;
  const parada = delta.none || delta.flat;
  const boa = desceBom ? !delta.up : delta.up;
  return (
    <span title={delta.baseline} className={cn('text-[14px] font-medium tabular-nums', parada ? COR.quiet : boa ? COR.good : COR.bad)}>
      {delta.none ? delta.text : delta.flat ? `igual a ${contra}` : `${delta.up ? '▲' : '▼'} ${String(delta.text).replace(/^[+−-]\s?/, '')} sobre ${contra}`}
      {delta.baseline && <span className="sr-only">{`, ${delta.baseline}`}</span>}
    </span>
  );
}

// A marca de um gráfico, com o valor na dica do mouse e do teclado.
export function Marca({ dica, assunto, className, style, children }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} role="img" aria-label={dica} data-assunto={assunto} className={cn('cursor-default bg-assunto focus-visible:ring-offset-2 focus-visible:ring-offset-background', FOCO, className)} style={style}>{children}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72 leading-5 whitespace-normal">{dica}</TooltipContent>
    </Tooltip>
  );
}

// Os quadros do alto: cinza, e só o ícone leva cor. Cada número é
// { key, label, ajuda, valor, unidade, sub, delta, icone, assunto, tom }.
export function Quadros({ numeros }) {
  return (
    <dl data-assunto="neutro" className="grid grid-cols-1 gap-2.5 @md:grid-cols-2 @4xl:grid-cols-4">
      {numeros.map((n) => (
        <div key={n.key} data-numero={n.key} className={cn(CAIXA, 'flex min-w-0 flex-col px-4 py-3.5')}>
          <dt className="flex items-center gap-2.5 text-[14px] leading-5 font-medium text-muted-foreground">
            <Icone de={n.icone} assunto={n.assunto} className="size-8" />
            <span className="min-w-0">{n.label}</span>
            {n.ajuda && <Ajuda de={n.label}>{n.ajuda}</Ajuda>}
          </dt>
          <dd className="mt-2">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className={cn('text-[24px] leading-8 font-semibold tracking-tight whitespace-nowrap tabular-nums', n.tom === 'grave' && 'text-grave-texto', n.valor === '—' && 'text-muted-foreground')}>{n.valor}</span>
              {n.unidade && <span className="text-[14px] text-muted-foreground">{n.unidade}</span>}
              <span className="ml-auto">{n.delta}</span>
            </span>
            <span className="block text-[13px] leading-[18px] text-muted-foreground">{n.sub}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

// Um assunto do painel: o título com a explicação, a frase e o conteúdo.
export function Parte({ titulo, ajuda, nota, acao, className, children }) {
  return (
    <section aria-label={titulo} className={cn('min-w-0', className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className={cn(TITULO, 'flex items-center gap-1.5')}>{titulo}{ajuda && <Ajuda de={titulo}>{ajuda}</Ajuda>}</h2>
          {nota && <p className={NOTA}>{nota}</p>}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

export const DUAS = 'grid grid-cols-1 gap-x-12 gap-y-10 @4xl:grid-cols-2';

// Uma linha de barra: o nome e o valor em cima, a barra embaixo e, na última
// linha, a contagem e a mudança. `largura` vai de 0 a 100.
export function LinhaDaBarra({ nome, valor, nota, delta, largura, assunto, dica, className }) {
  return (
    <li className={cn('py-2.5 text-[15px] leading-5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 [overflow-wrap:anywhere]">{nome}</span>
        <span className="font-semibold whitespace-nowrap tabular-nums">{valor}</span>
      </div>
      <div className="mt-1.5 flex h-2 rounded-full bg-foreground/[.07]">
        {largura > 0 && <Marca dica={dica} assunto={assunto} className="block h-full rounded-full" style={{ width: `${Math.max(2, largura)}%` }} />}
      </div>
      {(nota || delta) && (
        <div className="mt-1.5 flex items-baseline justify-between gap-3 text-[13px] leading-[18px] text-muted-foreground tabular-nums">
          <span className="min-w-0">{nota}</span><Variacao delta={delta} />
        </div>
      )}
    </li>
  );
}

// A legenda de uma cor: o quadradinho e o nome.
export function Legenda({ assunto, className, children }) {
  return <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" data-assunto={assunto} className={cn('size-2.5 shrink-0 rounded-[3px] bg-assunto', className)} />{children}</span>;
}
