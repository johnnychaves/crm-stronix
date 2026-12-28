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
      {`${seta}${seta ? String(delta.text).replace(/^[+−-]\s?/, '') : delta.text}`}{delta.baseline && <span className="sr-only">{`, ${delta.baseline}`}</span>}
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
// { key, label, ajuda, valor, unidade, sub, delta, icone, assunto, tom }. Na tela
// estreita cada um é uma linha, com o valor à direita.
export function Quadros({ numeros }) {
  return (
    <dl data-assunto="neutro" className="grid grid-cols-1 gap-2 @2xl:grid-cols-2 @2xl:gap-2.5 @4xl:grid-cols-4">
      {numeros.map((n) => (
        <div key={n.key} data-numero={n.key} className={cn(CAIXA, 'grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3 @2xl:grid-cols-[auto_minmax(0,1fr)] @2xl:content-start @2xl:gap-x-2.5 @2xl:py-3.5')}>
          <dt className="contents">
            <Icone de={n.icone} assunto={n.assunto} className="size-8 @max-2xl:row-span-2" />
            <span className="flex min-w-0 items-center gap-1.5 text-[14px] leading-5 font-medium text-muted-foreground">{n.label}{n.ajuda && <Ajuda de={n.label}>{n.ajuda}</Ajuda>}</span>
          </dt>
          <dd className="contents">
            <span className="flex items-baseline justify-end gap-x-2 @2xl:col-span-2 @2xl:mt-2 @2xl:justify-start">
              <span className={cn('text-[20px] leading-7 font-semibold tracking-tight whitespace-nowrap tabular-nums @2xl:text-[24px] @2xl:leading-8', n.tom === 'grave' && 'text-grave-texto', n.valor === '—' && 'text-muted-foreground')}>{n.valor}</span>
              {n.unidade && <span className="text-[14px] text-muted-foreground @max-2xl:hidden">{n.unidade}</span>}
              <span className="ml-auto @max-2xl:hidden">{n.delta}</span>
            </span>
            <span className="col-start-2 text-[13px] leading-[18px] text-muted-foreground @2xl:col-span-2 @2xl:col-start-1">{n.sub}</span>
            <span className="self-start text-right text-[13px] leading-[18px] text-muted-foreground @2xl:hidden">{n.unidade}{n.delta}</span>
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
      <div className="mb-4 flex items-start justify-between gap-4">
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

// O texto dentro de um desenho encolhe junto com ele: na tela estreita sai maior.
export const TEXTO_DO_DESENHO = 'text-[13px] @max-2xl:text-[23px]';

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
