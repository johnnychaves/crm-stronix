// As peças que as telas do Financeiro dividem no visual novo da STRONIX Gestão:
// os números do alto, o bloco com título, o selo de situação, a pessoa, as
// pílulas de filtro, a tabela e as colunas. Só desenham.
import { CalendarClock, Check, Clock, FileText, Landmark, Repeat, Tag, TriangleAlert, UserRoundX, UsersRound, Wallet } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/gestao/avatar.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { getKanbanInitials } from '../../lib/kanban.js';
import { CAIXA, COR_DA_PARTE, FOCO, NOME, NOTA, TITULO, corDoTom } from './aparencia.js';

export function Selo({ tom, className, children }) {
  return <span data-assunto={corDoTom(tom)} className={cn('inline-flex h-6 items-center gap-1.5 rounded-full bg-tinta-forte px-2.5 text-[13px] font-semibold whitespace-nowrap text-assunto-texto tabular-nums', className)}>{children}</span>;
}

// ── Os números do alto ─────────────────────────────────────────────────────
const ICONES = { bom: Check, aberto: Clock, ruim: TriangleAlert, banco: Landmark, depois: CalendarClock, contrato: FileText, avulsa: Tag, alunos: UsersRound, saiu: UserRoundX, repete: Repeat };

// Cada número é { key, label, valor, sub, tom, icone, marca }. A cor é a da situação, sempre
// com o ícone e o nome; sem tom, a do assunto da tela.
export function Numeros({ numeros, className }) {
  return (
    <dl className={cn('grid gap-2.5', numeros.length === 4 ? 'grid-cols-2 @3xl:grid-cols-4' : 'grid-cols-1 @lg:grid-cols-3', className)}>
      {numeros.map((n) => {
        const Icone = ICONES[n.icone || n.tom] || Wallet;
        return (
          <div key={n.key} data-numero={n.key} data-assunto={n.tom ? corDoTom(n.tom) : undefined} className={cn(CAIXA, 'min-w-0 px-4 py-3.5', numeros.length < 4 && '@max-lg:flex @max-lg:items-center @max-lg:justify-between @max-lg:gap-4 @max-lg:py-3')}>
            <dt className="flex items-center gap-2 text-[14px] leading-5 font-semibold text-assunto-texto">{n.marca || <Icone className="size-4 shrink-0" strokeWidth={2.4} aria-hidden="true" />}<span className="min-w-0">{n.label}</span></dt>
            <dd className={cn('mt-1.5', numeros.length < 4 && '@max-lg:mt-0 @max-lg:text-right')}>
              <span className={cn('block text-[21px] leading-7 font-semibold tracking-tight whitespace-nowrap tabular-nums @lg:text-[24px] @lg:leading-8 @3xl:text-[28px]', n.valor === '—' && 'text-muted-foreground')}>{n.valor}</span>
              <span className={cn(NOTA, 'block @lg:min-h-5')}>{n.sub}</span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

// ── Textos e blocos ────────────────────────────────────────────────────────
export function Aviso({ children, erro = false }) {
  return <p role={erro ? 'alert' : undefined} className={cn('py-8 text-[15px]', erro ? 'text-grave-texto' : 'text-muted-foreground')}>{children}</p>;
}
export function Alerta({ assunto = 'grave', children }) {
  return <p role={assunto === 'grave' ? 'alert' : undefined} data-assunto={assunto} className="rounded-2xl bg-tinta px-4 py-3 text-[14px] leading-5 font-medium text-assunto-texto">{children}</p>;
}
export function Vazio({ titulo, children, acao }) {
  return (
    <div className="rounded-[22px] bg-muted px-6 py-10 text-center">
      {titulo && <p className="text-[16px] font-semibold tracking-tight">{titulo}</p>}
      {children && <p className="mx-auto max-w-[52ch] text-[15px] leading-snug text-muted-foreground">{children}</p>}
      {acao && <div className="mt-4 flex justify-center">{acao}</div>}
    </div>
  );
}

// Um assunto da página: título, o que ele diz e o conteúdo, sem caixa em volta.
export function Bloco({ id, titulo, nota, acao, className, children }) {
  return (
    <section aria-labelledby={id} className={cn('min-w-0', className)}>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <div className="min-w-0">
          <h3 id={id} className={TITULO}>{titulo}</h3>
          {nota && <p className={NOTA}>{nota}</p>}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

// ── A pessoa ───────────────────────────────────────────────────────────────
export function Foto({ lead, nome, className }) {
  return (
    <Avatar className={cn('size-9', className)} aria-hidden="true">
      {lead?.photoUrl && <AvatarImage src={lead.photoUrl} alt="" />}
      <AvatarFallback className="text-[13px]">{getKanbanInitials(nome)}</AvatarFallback>
    </Avatar>
  );
}

// A foto, o nome que abre a ficha e uma linha de apoio. Sem `leadId` não há
// ficha para abrir, e o nome é só texto. `marca` toma o lugar da foto.
export function Pessoa({ lead, leadId, nome, foto = true, marca = null, children }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {marca ? <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-muted">{marca}</span> : foto && <Foto lead={lead} nome={nome} className="@max-lg:hidden" />}
      <div className="min-w-0 leading-snug">
        {leadId ? <LeadLink leadId={leadId} className={cn(NOME, 'text-[15px]')}>{nome}</LeadLink> : <span className="text-[15px] font-semibold">{nome}</span>}
        {children && <div className={cn(NOTA, '[overflow-wrap:anywhere]')}>{children}</div>}
      </div>
    </div>
  );
}

// ── As pílulas de filtro ───────────────────────────────────────────────────
export function Pilulas({ rotulo, opcoes, valor, onValor, className }) {
  return (
    <div role="group" aria-label={rotulo} className={cn('inline-flex max-w-full overflow-x-auto overscroll-x-contain rounded-full bg-muted p-[3px] [scrollbar-width:none]', className)}>
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={valor === o.id}
          onClick={() => onValor(o.id)}
          className={cn(
            'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px] whitespace-nowrap transition-colors focus-visible:ring-inset motion-reduce:transition-none pointer-coarse:h-11', FOCO,
            valor === o.id ? 'bg-background font-semibold shadow-sm dark:bg-foreground/15' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.nome} <span className="font-normal text-muted-foreground tabular-nums">{o.qtd}</span>
        </button>
      ))}
    </div>
  );
}

// ── A tabela ───────────────────────────────────────────────────────────────
export function Tabela({ legenda, minimo = 'min-w-[640px]', className, children }) {
  return (
    <div className="overflow-x-auto overscroll-x-contain">
      <table className={cn('w-full border-collapse', minimo, className)}>
        <caption className="sr-only">{legenda}</caption>
        {children}
      </table>
    </div>
  );
}

// O dia que abre um grupo de linhas, com a soma dele.
export function DiaDaLista({ total, className, children }) {
  return (
    <h3 className={cn('flex items-baseline justify-between gap-3 border-b border-border pt-6 pb-2 text-[15px] font-semibold', className)}>
      <span>{children}</span>{total != null && <span className="font-medium text-muted-foreground tabular-nums">{total}</span>}
    </h3>
  );
}

// ── As colunas por dia ou por mês ──────────────────────────────────────────
// `partes` empilha do chão para cima: o certo e o que depende da renovação.
// `texto` é o que o leitor de tela ouve.
const ALTURA = 128;
export function Colunas({ rotulo, dados, escolhida, onEscolher, valorTexto }) {
  const total = (d) => d.partes.reduce((a, b) => a + b, 0);
  const maior = Math.max(1, ...dados.map(total));
  return (
    <div className="overflow-x-auto overscroll-x-contain">
      <div role="group" aria-label={rotulo} className="flex items-end gap-1 pt-8 pb-2" style={{ minWidth: dados.length * 50 }}>
        {dados.map((d) => {
          const on = d.id === escolhida;
          const v = Math.max(0, total(d));
          const ultima = d.partes.reduce((u, x, i) => (x > 0 ? i : u), 0);
          return (
            <button key={d.id} type="button" aria-pressed={on} aria-label={d.texto} onClick={() => onEscolher(d.id)} className={cn('group/col flex max-w-[96px] min-w-0 flex-1 flex-col items-center gap-1.5 rounded-xl pb-1', FOCO)}>
              <span aria-hidden="true" className="relative flex w-full flex-col-reverse items-center gap-[2px]" style={{ height: ALTURA }}>
                {d.partes.map((x, i) => x > 0 && (
                  <span key={i} className={cn('w-full max-w-[26px] transition-opacity motion-reduce:transition-none', COR_DA_PARTE[i], i === ultima && 'rounded-t-lg', i === 0 && 'rounded-b-[3px]', !on && 'opacity-40 group-hover/col:opacity-80')} style={{ height: `${(x / maior) * 100}%`, minHeight: 3 }} />
                ))}
                <span
                  className={cn('pointer-events-none absolute z-10 text-[13px] font-semibold whitespace-nowrap tabular-nums', !on && 'rounded-md bg-background px-1 opacity-0 group-hover/col:opacity-100')}
                  style={{ bottom: `calc(${(v / maior) * 100}% + 6px)` }}
                >
                  {valorTexto(total(d))}
                </span>
              </span>
              <span aria-hidden="true" className={cn('rounded-full px-2 text-[13px] leading-6 whitespace-nowrap tabular-nums', on ? 'bg-tinta-forte font-semibold text-assunto-texto' : 'text-muted-foreground')}>{d.rotulo}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Uma linha com o nome à esquerda, o valor à direita e, embaixo, a barra do
// quanto ela é do todo.
export function LinhaComBarra({ nome, valor, nota, parte, cor }) {
  return (
    <li className="py-2 text-[15px]">
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0">{nome}</span>
        <span className="font-semibold whitespace-nowrap tabular-nums">{valor}</span>
      </span>
      {parte != null && <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-foreground/[.07]"><i className={cn('block h-full rounded-full', cor || 'bg-assunto')} style={{ width: `${Math.max(parte > 0 ? 2 : 0, parte * 100)}%` }} /></span>}
      {nota && <span className="mt-1 block text-[13px] text-muted-foreground tabular-nums">{nota}</span>}
    </li>
  );
}
