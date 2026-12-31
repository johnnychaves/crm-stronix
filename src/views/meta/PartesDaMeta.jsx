// As peças que a Meta diária do consultor e a do professor dividem na STRONIX
// Gestão: a moldura da tela, a barra de grupos, a fila "Depois", as listas que
// recolhem na lateral e os estados do dia. Só apresentam: as contas moram no
// useMetaDiaria, no useFocoDaMeta e no useMetaDoProfessor.
import { Fragment, useId, useState } from 'react';
import { ChevronDown, CircleCheck, MessageCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/gestao/popover.jsx';
import { MenuDaFicha } from '../ficha/PartesDaFicha.jsx';
import { Rosto } from '../lista/pecas.jsx';
import { saidasDaConversa } from './doAgora.js';

export const QUADRO = 'rounded-[24px] bg-tinta';
// O quadro do Agora, que recebe o foco quando a tarefa troca.
export const SECAO = `${QUADRO} scroll-mt-6 px-4 py-3.5 outline-none sm:px-5 sm:py-4`;
export const BOTAO = 'max-sm:h-11 max-sm:flex-1';

export function TelaDaMeta({ frase, seletor, aviso = null, children }) {
  return (
    <div className="gestao relative -m-4 flex h-[calc(100%+2rem)] flex-col bg-background text-foreground animate-fade-in md:-m-8 md:h-[calc(100%+4rem)]">
      <div data-rolagem className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-10 md:px-10 md:pt-7">
        <div className="mx-auto max-w-[1160px]">
          <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
            <div className="min-w-0">
              <h1 className="text-[clamp(28px,3vw,36px)] leading-[1.1] font-bold tracking-[-.025em]">Meta diária</h1>
              <p className="mt-1.5 text-[15px] text-muted-foreground"><span className="inline-block first-letter:uppercase">{frase}</span></p>
            </div>
            {seletor && <div className="min-w-0 pt-1">{seletor}</div>}
          </header>
          {aviso}
          {children}
        </div>
      </div>
    </div>
  );
}

// O fundo da página por baixo: no quadro tingido, as duas tintas somadas
// deixariam o texto sem contraste.
export const Etiqueta = ({ assunto = 'neutro', className, children }) => (
  <span data-assunto={assunto} className={cn('inline-flex h-6 shrink-0 items-center rounded-full bg-background bg-[linear-gradient(var(--tinta-forte),var(--tinta-forte))] px-2.5 text-[13px] font-medium whitespace-nowrap text-assunto-texto tabular-nums', className)}>{children}</span>
);

// Uma barra só. O ponto vermelho diz que há tarefa que já passou da hora.
export function Grupos({ itens, valor, onMudar }) {
  return (
    <div className="-mx-5 overflow-x-auto overscroll-x-contain px-5 [scrollbar-width:none] md:mx-0 md:px-0">
      <div role="group" aria-label="Foco em" className={cn('flex w-max gap-0.5 rounded-full bg-muted p-1', itens.length > 3 && 'min-w-full')}>
        {itens.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={valor === g.id}
            title={g.why || undefined}
            onClick={() => onMudar(g.id)}
            className={cn(
              'flex h-8 flex-auto items-center justify-center gap-1.5 rounded-full px-3 text-[14px] whitespace-nowrap outline-none transition-colors focus-visible:anel-foco pointer-coarse:h-11',
              valor === g.id ? 'bg-background font-semibold shadow-[0_1px_4px_rgb(0_0_0/.12)] dark:bg-white/18' : g.pending ? 'text-foreground/80 hover:text-foreground' : 'text-muted-foreground',
            )}
          >
            {g.label}
            <span className={cn('tabular-nums', g.dot === 'late' ? 'font-semibold text-grave-texto' : cn('font-normal', valor === g.id ? 'text-foreground/75' : 'text-muted-foreground'))}>{g.pending}</span>
            {g.why && <span className="sr-only">. {g.why}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

// A frase da tarefa. As partes { b, u } vêm de metaFocoTexts.js: `b` é o que
// importa, e `u`, o que já passou.
export const Frase = ({ partes }) => partes.map((p, i) => (typeof p === 'string'
  ? <Fragment key={i}>{p}</Fragment>
  : <b key={i} className={cn('font-semibold tabular-nums', p.u ? 'text-grave-texto' : 'text-foreground')}>{p.b}</b>));

// Cada informação na sua coluna, com o nome em cima. `nota` é a última anotação.
export function Fatos({ itens, nota, nomeDaNota = 'Sua última anotação' }) {
  if (!itens.length && !nota) return null;
  return (
    <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2.5">
      {itens.map(([nome, valor, cor]) => (
        <div key={nome} className="max-w-64 min-w-0">
          <dt className="text-[13px] leading-[18px] text-muted-foreground">{nome}</dt>
          <dd className={cn('truncate text-[14px] leading-5 font-medium tabular-nums', cor)} title={valor}>{valor}</dd>
        </div>
      ))}
      {nota && (
        <div className="min-w-0 flex-1 basis-[240px] max-sm:basis-full">
          <dt className="text-[13px] leading-[18px] text-muted-foreground">{nomeDaNota}</dt>
          <dd className="line-clamp-2 text-[14px] leading-5" title={nota}>{nota}</dd>
        </div>
      )}
    </dl>
  );
}

// `teclas` são os atalhos da Meta do consultor (W e Z).
export function Conversar({ onWhatsapp, onStronizap, teclas = false, principal = false }) {
  return (
    <MenuDaFicha
      align="start"
      gatilho={(
        <Button size="lg" variant={principal ? 'default' : 'secondary'} className={BOTAO} aria-keyshortcuts={teclas ? (onStronizap ? 'W Z' : 'W') : undefined}>
          <MessageCircle data-icon="inline-start" aria-hidden="true" />Conversar<ChevronDown data-icon="inline-end" aria-hidden="true" />
        </Button>
      )}
      grupos={[{ itens: saidasDaConversa({ onWhatsapp, onStronizap }) }]}
    />
  );
}
const MOSTRA = 7;

// `itens` são { id, nome, foto ou icone, nota, extra, etiqueta: { texto, assunto } }.
// `regras` é como a ordem é definida, e `onOrdem` volta à ordem sugerida.
export function Depois({ itens, onEscolher, regras = null, onOrdem = null, voltouId = null }) {
  const [todos, setTodos] = useState(false);
  const lista = todos ? itens : itens.slice(0, MOSTRA);
  return (
    <section aria-labelledby="meta-depois" className="mt-6">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3">
        <h2 id="meta-depois" className="text-[17px] font-semibold">Depois <span className="font-normal text-muted-foreground tabular-nums">{itens.length}</span></h2>
        <span className="-mr-2 flex">
          {onOrdem && <Button variant="ghost" className="font-normal text-marca-texto" onClick={onOrdem}>Voltar à ordem sugerida</Button>}
          {regras && (
            <Popover>
              <PopoverTrigger asChild><Button variant="ghost" className="font-normal text-muted-foreground">Como a ordem é definida</Button></PopoverTrigger>
              <PopoverContent align="end" className="w-[340px] max-w-[calc(100vw-2rem)]">
                <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[14px] leading-5">{regras.map((r) => <li key={r}>{r}</li>)}</ol>
              </PopoverContent>
            </Popover>
          )}
        </span>
      </div>
      {itens.length === 0 ? <p className="mt-1 text-[14px] text-muted-foreground">Nada na fila depois desta tarefa.</p> : (
        <ul className="-mx-3 mt-1">
          {lista.map((t) => (
            <li key={t.id} className={cn('rounded-2xl', t.id === voltouId && 'meta-voltou')}>
              <button type="button" onClick={(e) => { e.currentTarget.closest('[data-rolagem]')?.scrollTo?.({ top: 0, behavior: 'smooth' }); onEscolher(t.id); }} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left outline-none hover:bg-muted focus-visible:anel-foco focus-visible:ring-inset">
                {t.icone
                  ? <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><t.icone className="size-[18px]" /></span>
                  : <Rosto nome={t.nome} foto={t.foto} />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] leading-5 font-semibold"><span className="sr-only">Fazer agora: </span>{t.nome}</span>
                  <span className="block truncate text-[14px] leading-5 text-muted-foreground">{t.nota}</span>
                </span>
                {t.extra && <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums max-md:hidden">{t.extra}</span>}
                {t.etiqueta && <Etiqueta assunto={t.etiqueta.assunto} className="max-sm:max-w-[45%]"><span className="truncate">{t.etiqueta.texto}</span></Etiqueta>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {itens.length > MOSTRA && <Button size="lg" variant="secondary" className="mt-2" onClick={() => setTodos((v) => !v)}>{todos ? 'Mostrar menos' : `Mostrar as outras ${itens.length - MOSTRA}`}</Button>}
    </section>
  );
}

export function Recolhe({ titulo, conta, nota, children }) {
  const [aberta, setAberta] = useState(false);
  const id = useId();
  return (
    <section className="border-b last:border-b-0">
      <h3>
        <button type="button" aria-expanded={aberta} aria-controls={id} onClick={() => setAberta((v) => !v)} className="flex min-h-13 w-full items-center gap-2 rounded-lg px-1 text-left text-[15px] font-semibold outline-none focus-visible:anel-foco">
          <span className="min-w-0 truncate">{titulo}</span>
          <span className="ml-auto shrink-0 text-[14px] font-normal text-muted-foreground tabular-nums">{conta}</span>
          <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', aberta && 'rotate-180')} />
        </button>
      </h3>
      <div id={id} hidden={!aberta} className="px-1 pb-4">
        {aberta && <>{nota && <p className="mb-1 text-[13px] text-muted-foreground">{nota}</p>}{children}</>}
      </div>
    </section>
  );
}

// Uma lista curta da lateral: 4 linhas e o resto num toque.
export function ListaCurta({ itens, vazio, mais = 'Ver todos', linha }) {
  const [todos, setTodos] = useState(false);
  if (!itens.length) return <p className="text-[14px] text-muted-foreground">{vazio}</p>;
  return (
    <>
      <ul>{(todos ? itens : itens.slice(0, 4)).map(linha)}</ul>
      {itens.length > 4 && <Button variant="ghost" className="mt-1 -ml-2 text-marca-texto pointer-coarse:h-11" onClick={() => setTodos((v) => !v)}>{todos ? 'Ver menos' : `${mais} (${itens.length})`}</Button>}
    </>
  );
}

export const LinhaDoDia = ({ hora, nome, nota, ao }) => (
  <li className="flex gap-3 py-1.5">
    {hora && <span className="w-11 shrink-0 text-[14px] leading-6 text-muted-foreground tabular-nums">{hora}</span>}
    <span className="min-w-0 flex-1">
      <span className="flex min-h-6 items-center justify-between gap-2"><span className="min-w-0 truncate text-[15px] font-medium">{nome}</span>{ao}</span>
      {nota && <span className="block truncate text-[13px] leading-5 text-muted-foreground" title={typeof nota === 'string' ? nota : undefined}>{nota}</span>}
    </span>
  </li>
);

export function EstadoDaMeta({ titulo, texto, feito = false, acao = null, alerta = false, children }) {
  return (
    <section role={alerta ? 'alert' : undefined} data-slot="quadro" data-assunto={alerta ? 'grave' : feito ? 'tranquilo' : 'neutro'} className={cn(QUADRO, 'px-6 py-10')}>
      <div className="flex flex-col items-center text-center">
        {feito && <CircleCheck aria-hidden="true" className="size-10 text-assunto-texto" strokeWidth={1.6} />}
        {titulo && <h2 className="mt-3 text-[20px] font-bold tracking-[-.02em]">{titulo}</h2>}
        {texto && <p className="mt-1 text-[15px] text-muted-foreground">{texto}</p>}
        {acao}
      </div>
      {children}
    </section>
  );
}
