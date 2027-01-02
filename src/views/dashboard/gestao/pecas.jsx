// As peças que os três painéis da Visão geral dividem no visual novo da STRONIX
// Gestão. Só desenham: os números chegam prontos dos hooks.
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { Sheet, SheetContent, SheetTitle } from '../../../components/gestao/sheet.jsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../components/gestao/tooltip.jsx';
import { CAIXA, FOCO, NOTA, TITULO } from '../../financeiro/aparencia.js';
import { Foto, Icone } from '../../financeiro/pecas.jsx';
import { COR as DA_MARCA } from './cores.js';

const COR = { good: 'text-tranquilo-texto', bad: 'text-grave-texto', quiet: 'text-muted-foreground' };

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
export function Marca({ dica, className, style, children }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} role="img" aria-label={dica} className={cn('cursor-default bg-assunto focus-visible:ring-offset-2 focus-visible:ring-offset-background', FOCO, className)} style={style}>{children}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72 leading-5 whitespace-normal">{dica}</TooltipContent>
    </Tooltip>
  );
}

// Um quadro da tela: o assunto, o número e um desenho pequeno, sem frase. O
// toque abre a gaveta com o detalhe, onde ficam os textos e as contas inteiras.
// O desenho é enfeite para o leitor de tela: o que ele diz está na gaveta.
export function Quadro({ titulo, icone, valor, unidade, delta, tom, desenho, detalhe, className, children }) {
  const [aberto, abrir] = useState(false);
  return (
    <section aria-label={titulo} data-assunto="neutro" className={cn(CAIXA, 'relative flex min-w-0 flex-col p-4 transition-colors hover:bg-tinta-forte motion-reduce:transition-none @2xl:p-5', className)}>
      <div className="flex items-center gap-2.5">
        {icone && <Icone de={icone} assunto={DA_MARCA} className="size-8" />}
        <h2 className="min-w-0 text-[15px] leading-5 font-medium text-muted-foreground">
          <button type="button" aria-haspopup="dialog" onClick={() => abrir(true)} className="text-left outline-none after:absolute after:inset-0 after:rounded-[22px] focus-visible:after:anel-foco">{titulo}</button>
        </h2>
        <ChevronRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-muted-foreground/60" />
      </div>
      {children ? <div data-assunto={DA_MARCA} className="contents">{children}</div> : (
        <>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className={cn('min-w-0 truncate text-[26px] leading-8 font-semibold tracking-tight tabular-nums', tom === 'grave' && 'text-grave-texto', valor === '—' && 'text-muted-foreground')}>{valor}</span>
            {unidade && <span className="text-[14px] text-muted-foreground tabular-nums">{unidade}</span>}
            {delta && <span className="ml-auto">{delta}</span>}
          </p>
          {desenho && <div aria-hidden="true" data-assunto={DA_MARCA} className="mt-auto flex h-14 items-end pt-3 @max-2xl:h-auto">{desenho}</div>}
        </>
      )}
      <Sheet open={aberto} onOpenChange={abrir}>
        <SheetContent
          data-assunto={DA_MARCA} aria-describedby={undefined} onOpenAutoFocus={(e) => { e.preventDefault(); e.currentTarget.focus(); }}
          className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[600px]"
        >
          <SheetTitle className="sr-only">{titulo}</SheetTitle>
          <div className="@container flex min-h-0 flex-1 flex-col gap-10 overflow-y-auto overscroll-y-contain p-6 pt-5">
            {typeof detalhe === 'function' ? detalhe(() => abrir(false)) : detalhe}
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
}

// Os números dentro da gaveta: { key, label, valor, unidade, sub, delta, tom, ajuda }.
export function Numeros({ titulo, numeros }) {
  return (
    <Parte titulo={titulo}>
      <dl className="flex flex-col gap-5">
        {numeros.map((n) => (
          <div key={n.key || n.label} data-numero={n.key}>
            {numeros.length > 1 && <dt className="text-[14px] leading-5 text-muted-foreground">{n.label}</dt>}
            <dd>
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className={cn('text-[24px] leading-8 font-semibold tracking-tight tabular-nums', n.tom === 'grave' && 'text-grave-texto')}>{n.valor}</span>
                {n.unidade && <span className="text-[14px] text-muted-foreground">{n.unidade}</span>}
                <span className="ml-auto">{n.delta}</span>
              </span>
              <span className="block text-[14px] leading-5 text-muted-foreground tabular-nums">{n.sub}</span>
              {n.ajuda && <Explica>{n.ajuda}</Explica>}
            </dd>
          </div>
        ))}
      </dl>
    </Parte>
  );
}

// O que o número é, no fim do assunto dele.
export const Explica = ({ children }) => <p className="mt-4 text-[13px] leading-[18px] text-pretty text-muted-foreground">{children}</p>;

// Um assunto dentro da gaveta: o título, a frase, o conteúdo e a explicação.
export function Parte({ titulo, ajuda, nota, acao, className, children }) {
  return (
    <section aria-label={titulo} className={cn('min-w-0', className)}>
      <div className="mb-4 flex items-start justify-between gap-4 pr-10">
        <div className="min-w-0">
          <h2 className={TITULO}>{titulo}</h2>
          {nota && <p className={NOTA}>{nota}</p>}
        </div>
        {acao}
      </div>
      {children}
      {ajuda && <Explica>{ajuda}</Explica>}
    </section>
  );
}

// ── Os desenhos pequenos dos quadros ───────────────────────────────────────
const FORCA = ['', 'opacity-60', 'opacity-35', 'opacity-20', 'opacity-10'];

// Uma barra partida em fatias. Sem `tom` (o de cores.js), a força cai da maior
// para a menor, e da quinta em diante é uma fatia só.
export function Fatias({ partes }) {
  const vivas = partes.filter((p) => p.n > 0);
  const semTom = !vivas.some((p) => p.tom);
  const lista = semTom && vivas.length > 5 ? [...vivas.slice(0, 4), { n: vivas.slice(4).reduce((a, p) => a + p.n, 0) }] : vivas;
  if (!lista.length) return <span className="h-2.5 w-full rounded-full bg-foreground/[.07]" />;
  return (
    <span className="flex h-2.5 w-full gap-[2px]">
      {lista.map((p, i) => <i key={i} className={cn('min-w-1.5 bg-assunto first:rounded-l-full last:rounded-r-full', semTom ? FORCA[i] : p.tom)} style={{ flexGrow: p.n }} />)}
    </span>
  );
}

export function MiniColunas({ valores, forte = () => true }) {
  const maior = Math.max(1, ...valores.map((v) => v || 0));
  return <span className="flex h-11 w-full items-end gap-1.5">{valores.map((v, i) => <i key={i} className={cn('flex-1 rounded-t-[4px] bg-assunto', !forte(i) && 'opacity-35')} style={{ height: `${Math.max(6, ((v || 0) / maior) * 100)}%` }} />)}</span>;
}

export function MiniLinha({ valores }) {
  if (valores.length < 2) return null;
  const menor = Math.min(...valores);
  const vao = Math.max(1, Math.max(...valores) - menor);
  const pts = valores.map((v, i) => [(i / (valores.length - 1)) * 194 + 2, 36 - ((v - menor) / vao) * 30]);
  const linha = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 200 40" preserveAspectRatio="none" className="h-11 w-full overflow-visible">
      <path d={`${linha} L196 40 L2 40 Z`} className="fill-assunto/10" />
      <path d={linha} fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" className="stroke-assunto" />
    </svg>
  );
}

// As pessoas com o número de cada uma embaixo da foto.
export function Gente({ pessoas }) {
  return (
    <ul className="mt-4 flex flex-wrap justify-between gap-x-3 gap-y-3">
      {pessoas.map((p) => (
        <li key={p.id} className="min-w-14 flex-1 text-center">
          <Foto nome={p.nome} className="mx-auto size-11" />
          <span className="mt-1.5 block text-[15px] leading-5 font-semibold tabular-nums">{p.valor}</span>
          <span className="block truncate text-[13px] leading-[18px] text-muted-foreground">{p.nome.split(' ')[0]}</span>
        </li>
      ))}
    </ul>
  );
}

export const TRES = 'grid grid-cols-1 gap-2.5 @2xl:grid-cols-2 @4xl:grid-cols-3';

// O texto dentro de um desenho encolhe junto com ele: na tela estreita sai maior.
export const TEXTO_DO_DESENHO = 'text-[13px] @max-md:text-[23px]';

// Uma linha de barra: o nome e o valor em cima, a barra embaixo e, na última
// linha, a contagem e a mudança. `largura` vai de 0 a 100.
export function LinhaDaBarra({ nome, valor, nota, delta, largura, tom, dica, className }) {
  return (
    <li className={cn('py-2.5 text-[15px] leading-5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 [overflow-wrap:anywhere]">{nome}</span>
        <span className="font-semibold whitespace-nowrap tabular-nums">{valor}</span>
      </div>
      <div className="mt-1.5 flex h-2 rounded-full bg-foreground/[.07]">
        {largura > 0 && <Marca dica={dica} className={cn('block h-full rounded-full', tom)} style={{ width: `${Math.max(2, largura)}%` }} />}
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
export function Legenda({ className, children }) {
  return <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-[3px] bg-assunto', className)} />{children}</span>;
}
