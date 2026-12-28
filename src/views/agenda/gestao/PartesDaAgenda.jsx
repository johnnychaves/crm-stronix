// As peças que a Agenda diária, a Grade de horários e a Ocupação dividem na
// STRONIX Gestão: a moldura, a semana em linhas de hora, o bloco que se enche
// conforme as vagas e a gaveta ao lado. Só apresentam.
import { Fragment, useRef } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { Input } from '../../../components/gestao/input.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../../components/gestao/sheet.jsx';
import { LeadLink } from '../../../components/nav/AppLink.jsx';
import { DIAS_DA_SEMANA } from '../../../lib/agenda/grades.js';
import { Rosto } from '../../lista/pecas.jsx';

const nomeDoDia = (id) => DIAS_DA_SEMANA.find((d) => d.id === id)?.nome || '';
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// `ladoAberto` abre lugar para a gaveta em tela larga: o quadro fica inteiro à vista.
export function TelaDaAgenda({ titulo, frase, tituloRef, ao, ladoAberto = false, children }) {
  return (
    <div className="gestao relative -m-4 flex h-[calc(100%+2rem)] flex-col bg-background text-foreground animate-fade-in md:-m-8 md:h-[calc(100%+4rem)]">
      <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-10 md:px-10 md:pt-7', ladoAberto && '2xl:pr-[472px]')}>
        <div className="@container mx-auto max-w-[1160px]">
          <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
            <div className="min-w-0">
              <h1 ref={tituloRef} tabIndex={-1} className="text-[clamp(28px,3vw,36px)] leading-[1.1] font-bold tracking-[-.025em] outline-none">{titulo}</h1>
              {frase && <p className="mt-1.5 text-[15px] text-muted-foreground">{frase}</p>}
            </div>
            {ao && <div className="flex shrink-0 flex-wrap items-center gap-1 pt-1">{ao}</div>}
          </header>
          {children}
        </div>
      </div>
    </div>
  );
}

export function NavDaSemana({ naSemanaDeHoje, podeVoltar, podeAvancar, onVoltar, onAvancar, onHoje }) {
  return (
    <>
      <Button size="icon-lg" variant="ghost" aria-label="Semana anterior" aria-disabled={!podeVoltar || undefined} onClick={() => { if (podeVoltar) onVoltar(); }}><ChevronLeft /></Button>
      <Button size="lg" variant="secondary" aria-disabled={naSemanaDeHoje || undefined} onClick={() => { if (!naSemanaDeHoje) onHoje(); }}>Hoje</Button>
      <Button size="icon-lg" variant="ghost" aria-label="Próxima semana" aria-disabled={!podeAvancar || undefined} onClick={() => { if (podeAvancar) onAvancar(); }}><ChevronRight /></Button>
    </>
  );
}

// `dias` são os ids da semana à mostra (1 é segunda) e `datas`, os dias (AAAA-MM-DD).
export function TiraDeDias({ dias, datas, dia, onDia, conta }) {
  return (
    <div role="group" aria-label="Dia" className="mt-5 grid gap-1 @3xl:hidden" style={{ gridTemplateColumns: `repeat(${dias.length}, minmax(0,1fr))` }}>
      {dias.map((id) => (
        <button key={id} type="button" aria-pressed={dia === id} aria-label={`${nomeDoDia(id)}${datas ? ` ${Number(datas[id - 1].slice(8))}` : ''}, ${conta(id)}`} onClick={() => onDia(id)} className={cn('flex flex-col items-center justify-center rounded-2xl outline-none focus-visible:anel-foco', datas ? 'h-16' : 'h-11', dia === id ? 'bg-foreground text-background' : 'hover:bg-muted')}>
          <span className={cn(datas ? 'text-[13px] opacity-70' : 'text-[15px] font-medium')}>{nomeDoDia(id).slice(0, 3)}</span>
          {datas && <span className="text-[19px] font-semibold tabular-nums">{Number(datas[id - 1].slice(8))}</span>}
        </button>
      ))}
    </div>
  );
}

const COLUNAS = (n) => ({ gridTemplateColumns: `52px repeat(${n}, minmax(0,1fr))` });

export function CabecaDaSemana({ dias, datas, hoje, noDia }) {
  return (
    <div className="sticky -top-7 z-20 grid gap-x-1.5 border-b bg-page py-2.5" style={COLUNAS(dias.length)}>
      <span />
      {dias.map((id) => {
        const eHoje = hoje === id;
        return (
          <div key={id} className="flex h-7 items-center gap-1.5 pl-1">
            <span className={cn('text-[14px]', eHoje ? 'font-semibold' : 'text-muted-foreground')}>{nomeDoDia(id).slice(0, 3)}</span>
            {datas && <span className={cn('grid h-7 min-w-7 place-items-center rounded-full px-1 text-[15px] font-semibold tabular-nums', eHoje && 'bg-primary text-primary-foreground')}>{Number(datas[id - 1].slice(8))}{eHoje && <span className="sr-only"> (hoje)</span>}</span>}
            {noDia?.(id)}
          </div>
        );
      })}
    </div>
  );
}

// Uma linha por hora que tem alguma coisa e uma coluna por dia; no celular, a
// lista do dia escolhido. `itens` são { chave, diaSemana, inicio } e `agora`,
// { diaSemana, minutos }; sem ele, `hoje` só marca o dia.
export function TabelaDaSemana({ itens, bloco, dias, datas = null, dia, agora = null, hoje = agora?.diaSemana, noDia = null, vazio }) {
  const horas = [...new Set(itens.map((t) => t.inicio))].sort();
  const linha = agora ? horas.findIndex((h) => h > hm(agora.minutos)) : -1;
  const doDia = itens.filter((t) => t.diaSemana === dia).sort((a, b) => a.inicio.localeCompare(b.inicio));
  return (
    <>
      <div className="mt-4 @max-3xl:hidden">
        <CabecaDaSemana dias={dias} datas={datas} hoje={hoje} noDia={noDia} />
        {horas.map((h, i) => (
          <div
            key={h}
            className={cn('relative grid gap-x-1.5 py-1.5', i === 0 && 'pt-3', linha === i && 'pt-6')}
            style={COLUNAS(dias.length)}
          >
            {linha === i && (
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1 z-10 h-[18px]">
                <span className="absolute left-0 rounded-full bg-primary px-1.5 text-[13px] leading-[18px] font-semibold text-primary-foreground tabular-nums">{hm(agora.minutos)}</span>
                <span className="absolute top-2 h-[2px] rounded-full bg-marca" style={{ left: `calc(52px + (100% - 52px) * ${dias.indexOf(agora.diaSemana)} / ${dias.length})`, width: `calc((100% - 52px) / ${dias.length})` }} />
              </span>
            )}
            <span className="pt-2 text-[13px] text-muted-foreground tabular-nums">{h}</span>
            {dias.map((d) => (
              <div key={d} className="flex min-w-0 flex-col gap-1.5">{itens.filter((t) => t.inicio === h && t.diaSemana === d).map((t) => <Fragment key={t.chave}>{bloco(t)}</Fragment>)}</div>
            ))}
          </div>
        ))}
      </div>
      <ul className="mt-4 flex flex-col gap-2 @3xl:hidden">
        {doDia.map((t) => <li key={t.chave} className="flex gap-3"><span className="w-11 shrink-0 pt-2.5 text-[14px] text-muted-foreground tabular-nums">{t.inicio}</span><div className="min-w-0 flex-1">{bloco(t)}</div></li>)}
        {!doDia.length && <li className="py-10 text-center text-[15px] text-muted-foreground">{vazio}</li>}
      </ul>
    </>
  );
}

// O bloco se enche conforme as vagas: dá para ver a semana cheia sem ler número.
export function BlocoDaAula({ assunto, titulo, direita, baixo, corDoBaixo, fracao = 0, aceso, apagado, cancelada, rotulo, Como = 'button', ...resto }) {
  return (
    <Como
      {...(Como === 'button' && { type: 'button', 'aria-pressed': aceso })}
      data-assunto={cancelada ? 'neutro' : assunto}
      aria-label={rotulo}
      className={cn('relative block w-full overflow-hidden rounded-xl bg-tinta px-2.5 py-1.5 text-left outline-none focus-visible:anel-foco pointer-coarse:min-h-11', aceso && 'ring-2 ring-assunto', apagado && 'opacity-60 hover:opacity-90')}
      {...resto}
    >
      {!cancelada && fracao > 0 && <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-tinta-forte dark:bg-assunto/30 transition-[width] motion-reduce:transition-none" style={{ width: `${Math.min(1, fracao) * 100}%` }} />}
      <span className="relative flex items-baseline gap-1">
        <span className={cn('min-w-0 flex-1 truncate text-[14px] leading-5 font-semibold', cancelada && 'text-muted-foreground line-through')}>{titulo}</span>
        {!cancelada && <span className="text-[13px] font-medium text-assunto-texto tabular-nums">{direita}</span>}
      </span>
      <span className={cn('relative block truncate text-[13px] leading-[18px]', corDoBaixo || (cancelada ? 'text-muted-foreground' : 'text-foreground/70'))}>{cancelada ? 'Cancelada' : baixo || ' '}</span>
    </Como>
  );
}

// Sem fundo escuro e sem prender o foco: dá para clicar em outro bloco.
export function Gaveta({ titulo, sub, assunto, tituloRef, onFechar, rodape, children }) {
  const proprio = useRef(null);
  const ref = tituloRef || proprio;
  return (
    <Sheet open modal={false} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <SheetContent
        data-assunto={assunto}
        onInteractOutside={(e) => e.preventDefault()}
        onOpenAutoFocus={(e) => { e.preventDefault(); ref.current?.focus(); }}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[440px]"
      >
        <div className="bg-tinta px-5 pt-6 pb-5 sm:px-6">
          <SheetTitle ref={ref} tabIndex={-1} className="pr-10 text-[24px] leading-tight font-bold tracking-[-.02em] outline-none">{titulo}</SheetTitle>
          <SheetDescription className="mt-1 text-[15px] text-muted-foreground">{sub}</SheetDescription>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{children}</div>
        {rodape && <div className="border-t px-5 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] has-[[role=status]:only-child:empty]:border-0 has-[[role=status]:only-child:empty]:p-0 sm:px-6">{rodape}</div>}
      </SheetContent>
    </Sheet>
  );
}

export const TituloDaParte = ({ children, conta }) => (
  <h3 className="flex items-baseline gap-1.5 text-[15px] font-semibold">{children}{conta != null && <span className="font-normal text-muted-foreground tabular-nums">{conta}</span>}</h3>
);

// As vagas como lugares: o fixo é cheio, o avulso é claro e o livre, só o contorno.
export function Lugares({ vagas, cheios, claros = 0, texto }) {
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="flex flex-wrap gap-1.5">
        {Array.from({ length: vagas }, (_, i) => <i key={i} className={cn('size-3.5 rounded-full', i < cheios ? 'bg-assunto' : i < cheios + claros ? 'bg-assunto/45' : 'ring-[1.5px] ring-foreground/20 ring-inset')} />)}
      </span>
      <span className="shrink-0 text-[15px] tabular-nums">{texto}</span>
    </div>
  );
}

export function Pessoa({ leadId, nome, etiquetas, nota, corDaNota, antes = null, apagada = false, ao, children }) {
  return (
    <li className="py-2">
      <div className="flex min-h-10 items-center gap-3">
        {antes}
        <Rosto nome={nome} className={cn(apagada && 'opacity-60')} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[15px] leading-5 font-semibold">
            {leadId ? <LeadLink leadId={leadId} className="relative rounded-md outline-none after:absolute after:-inset-x-1 after:-inset-y-3 hover:underline focus-visible:anel-foco">{nome}</LeadLink> : nome}
            {etiquetas}
          </span>
          {nota && <span className={cn('block text-[14px] leading-5', corDaNota || 'text-muted-foreground')}>{nota}</span>}
        </span>
        {ao}
      </div>
      {children && <div className="pt-2 pl-12">{children}</div>}
    </li>
  );
}

export function CampoDeBusca({ id, rotulo, dica, valor, onMudar }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[15px] font-semibold">{rotulo}</label>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input id={id} type="search" autoComplete="off" placeholder="Buscar pelo nome" value={valor} onChange={(e) => onMudar(e.target.value)} aria-describedby={dica ? `${id}-dica` : undefined} className="h-11 pl-10 text-[16px] md:text-[15px] [&::-webkit-search-cancel-button]:appearance-none" />
      </div>
      {dica && <p id={`${id}-dica`} className="mt-1.5 text-[13px] leading-[18px] text-muted-foreground">{dica}</p>}
    </div>
  );
}

// Um resultado da busca. `desligado` diz por que a pessoa não entra, na nota.
export function Achado({ nome, nota, ligado, desligado, onClick }) {
  return (
    <li>
      <button type="button" aria-pressed={ligado} aria-disabled={desligado || undefined} onClick={() => { if (!desligado) onClick(); }} className={cn('flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left outline-none focus-visible:anel-foco', ligado ? 'bg-marca/14 dark:bg-foreground/[.12] ring-[1.5px] ring-marca ring-inset' : !desligado && 'hover:bg-foreground/[.05]', desligado && 'cursor-default')}>
        <Rosto nome={nome} className={cn(desligado && 'opacity-50')} />
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate text-[15px] leading-5 font-semibold', desligado && 'text-muted-foreground')}>{nome}</span>
          {nota && <span className="block text-[14px] leading-5 text-muted-foreground">{nota}</span>}
        </span>
      </button>
    </li>
  );
}

export const Alerta = ({ assunto = 'atencao', children }) => (
  <p data-assunto={assunto} className="rounded-[16px] bg-tinta px-4 py-3 text-[14px] leading-5 font-medium text-assunto-texto">{children}</p>
);

export function Rodape({ status, erro = false, children }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="status" className={cn('min-w-0 flex-1 basis-40 text-[14px] leading-5', erro ? 'font-medium text-grave-texto' : 'text-muted-foreground')}>{status}</p>
      {children && <div className="ml-auto flex flex-wrap justify-end gap-2">{children}</div>}
    </div>
  );
}
