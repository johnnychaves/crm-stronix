// O calendário da aba Frequência: um mês, com a presença de cada dia (catraca
// em azul, agenda da Next Fit em verde-água, os dias sem vir listrados em rosa)
// e as aulas da agenda do STRONIX em selos (feita, faltou, cancelada, marcada).
// Passado e futuro no mesmo mês: o dia que já passou e o dia com aula marcada
// abrem o balão, com o que aconteceu, as aulas (com o Cancelar da marcada) e o
// que a equipe fez. As contas moram em lib/faltosos/fichaPresencas.js e
// lib/agenda/frequencia.js.
import { useRef } from 'react';
import { Ban, CalendarCheck, CalendarClock, Check, LogIn, MessageSquare, RotateCcw, TimerOff, TriangleAlert, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover.jsx';
import { cn } from '@/lib/utils';
import { celulasDoMes, detalheDoDia, rotuloDoDia } from '../../../lib/faltosos/fichaPresencas.js';
import { falaDasAulas, linhaDaAula } from '../../../lib/agenda/frequencia.js';

const SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];

const DIA = {
  catraca: 'bg-brand-100 text-slate-900 dark:bg-brand-500/20 dark:text-white',
  agenda: 'bg-teal-100 text-slate-900 dark:bg-teal-500/20 dark:text-white',
  ambos: 'bg-[linear-gradient(135deg,var(--color-brand-100)_50%,var(--color-teal-100)_50%)] text-slate-900 dark:bg-[linear-gradient(135deg,rgba(90,127,255,.22)_50%,rgba(20,184,166,.22)_50%)] dark:text-white',
};
const HORA = {
  catraca: 'text-brand-700 dark:text-brand-300',
  agenda: 'text-teal-700 dark:text-teal-300',
  ambos: 'text-brand-700 dark:text-brand-300',
};
export const SEM_VIR = 'bg-[repeating-linear-gradient(135deg,#FFE4E9_0_6px,#FFFFFF_6px_12px)] text-rose-800 dark:bg-[repeating-linear-gradient(135deg,rgba(244,63,94,.28)_0_6px,rgba(244,63,94,.06)_6px_12px)] dark:text-rose-200';
const FALTOU = 'bg-rose-50 text-rose-900 ring-1 ring-inset ring-rose-300 dark:bg-rose-500/10 dark:text-rose-100 dark:ring-rose-500/40';

const ICONE = {
  catraca: { Icon: LogIn, cls: 'bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300' },
  agenda: { Icon: CalendarCheck, cls: 'bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300' },
  aula: { Icon: CalendarCheck, cls: 'bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300' },
  marcada: { Icon: CalendarClock, cls: 'bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300' },
  faltou: { Icon: X, cls: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300' },
  veio: { Icon: X, cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' },
  cancelada: { Icon: Ban, cls: 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300' },
  semvir: { Icon: TimerOff, cls: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300' },
  equipe: { Icon: MessageSquare, cls: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300' },
};

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const BTN_SOFT = 'inline-flex h-8 items-center rounded-lg bg-slate-100 px-2.5 text-[12.5px] font-semibold text-slate-800 hover:bg-slate-200 focus-visible:anel-foco aria-disabled:cursor-not-allowed aria-disabled:opacity-50 dark:bg-white/[0.06] dark:text-slate-100 dark:hover:bg-white/[0.1]';

// O selo da aula na célula do dia: só a hora (o nome vai no balão e no leitor de tela).
const SELO = 'flex min-w-0 items-center gap-0.5 truncate rounded-md px-1 py-px font-display text-[10.5px] font-semibold leading-tight';
function SeloAula({ a }) {
  const reposicao = a.origem === 'reposicao';
  if (a.estado === 'presente') return <span className={cn(SELO, 'bg-white/70 text-teal-800 dark:bg-black/20 dark:text-teal-200')}><Check className="size-3 shrink-0" />{a.inicio}</span>;
  if (a.estado === 'faltou') return <span className={cn(SELO, 'bg-rose-600 text-white')}><X className="size-3 shrink-0" />{a.inicio}</span>;
  if (a.estado === 'veio') return <span className={cn(SELO, 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200')}><X className="size-3 shrink-0" />{a.inicio}</span>;
  if (a.estado === 'cancelou' || a.estado === 'academia' || a.estado === 'liberada') {
    return <span className={cn(SELO, 'bg-slate-200 text-slate-700 line-through decoration-1 dark:bg-white/10 dark:text-slate-300')}>{a.inicio}</span>;
  }
  if (a.estado === 'passou') return <span className={cn(SELO, 'bg-white/70 text-slate-700 dark:bg-black/20 dark:text-slate-200')}>{a.inicio}</span>;
  return (
    <span className={cn(SELO, 'border border-dashed border-teal-600/70 text-teal-800 dark:border-teal-300/60 dark:text-teal-200')}>
      {reposicao ? <RotateCcw className="size-3 shrink-0" /> : <CalendarClock className="size-3 shrink-0" />}{a.inicio}
    </span>
  );
}

// O balão do dia. A linha da aula marcada leva o Cancelar, com a confirmação
// ali mesmo e o aviso de fora do prazo.
function BalaoDoDia({ dia, detalhe, onVer, cancelar }) {
  return (
    <>
      <h4 id={`balao-${dia}-titulo`} className="font-display text-[15px] font-bold text-slate-900 dark:text-white">{detalhe.titulo}</h4>
      <ul id={`balao-${dia}-corpo`} className="mt-1.5">
        {detalhe.linhas.map((l, i) => {
          const { Icon, cls } = ICONE[l.tom] ?? ICONE.aula;
          const confirmando = l.chave && cancelar?.aberto === l.chave;
          return (
            <li key={i} className="flex items-start gap-2.5 border-t border-border py-2 first:border-t-0">
              <span aria-hidden="true" className={cn('grid size-[26px] flex-none place-items-center rounded-lg', cls)}><Icon className="size-3.5" /></span>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[13px] font-semibold text-slate-900 dark:text-white">{l.titulo}</p>
                <p className="text-[12px] text-muted-foreground">{l.sub}</p>
                {l.chave && cancelar && !confirmando && (
                  <button type="button" data-cancelar={l.chave} onClick={() => cancelar.abrir(l.chave)} className={cn(BTN_SOFT, 'mt-1.5')}>Cancelar a aula</button>
                )}
                {confirmando && (
                  <div className="mt-1.5">
                    <p className="text-[12.5px] font-semibold text-foreground">Cancelar esta aula?</p>
                    {l.origemFixo && <p className="text-[12px] text-muted-foreground">O horário fixo continua nas outras semanas.</p>}
                    {cancelar.aviso && (
                      <p className="mt-1.5 flex gap-1.5 rounded-lg bg-amber-500/12 px-2 py-1.5 text-[12px] text-amber-800 dark:text-amber-300">
                        <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />{cancelar.aviso}
                      </p>
                    )}
                    <span className="mt-1.5 flex flex-wrap gap-1.5">
                      <button type="button" autoFocus onClick={cancelar.fechar} className={BTN_SOFT}>Manter</button>
                      <button type="button" aria-disabled={cancelar.gravando || undefined} onClick={() => cancelar.confirmar(l.chave)} className={cn(BTN_SOFT, 'text-rose-700 dark:text-rose-300')}>
                        {cancelar.gravando ? 'Cancelando…' : 'Confirmar o cancelamento'}
                      </button>
                    </span>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {detalhe.alvo && onVer && (
        <button
          type="button"
          onClick={() => onVer(detalhe.alvo)}
          className="mt-1 h-8 rounded-lg px-1.5 -mx-1.5 text-[12.5px] font-semibold text-brand-700 hover:bg-slate-100 focus-visible:anel-foco dark:text-brand-300 dark:hover:bg-white/[0.06]"
        >
          Ver na Linha do tempo
        </button>
      )}
    </>
  );
}

// A ordem do teclado: um dia do mês fica no Tab (o escolhido, hoje, a última
// presença ou o primeiro dia que abre), e as setas andam pelos dias que abrem.
function diaDoTab(abrem, escolhido) {
  return (abrem.find((c) => c.dia === escolhido) || abrem.find((c) => c.hoje)
    || [...abrem].reverse().find((c) => c.info && !c.futuro) || abrem[0])?.dia || null;
}

export function CalendarioFrequencia({ mes, dias, hojeDia, semVirDesde, equipe, aulas, nomeMod, escolhido, onEscolher, onVer, cancelar }) {
  const { titulo, vazios, celulas } = celulasDoMes(mes, dias, { hojeDia, semVirDesde });
  const indoParaLinha = useRef(false);
  const aulasDe = (dia) => aulas.get(dia) || [];
  const abrem = celulas.filter((c) => !c.futuro || aulasDe(c.dia).length > 0);
  const noTab = diaDoTab(abrem, escolhido);

  const andar = (e, dia) => {
    const passo = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    let alvo = null;
    if (passo) {
      // Pelas datas: a seta para cima vai à mesma coluna, ou ao dia que abre mais perto.
      const i = celulas.findIndex((c) => c.dia === dia);
      const candidatos = passo > 0 ? celulas.slice(i + passo) : celulas.slice(0, Math.max(0, i + passo + 1)).reverse();
      alvo = candidatos.find((c) => abrem.includes(c))?.dia;
    } else if (e.key === 'Home') alvo = abrem[0]?.dia;
    else if (e.key === 'End') alvo = abrem[abrem.length - 1]?.dia;
    if (!alvo) return;
    e.preventDefault();
    e.currentTarget.closest('[data-mes]')?.querySelector(`[data-dia="${alvo}"]`)?.focus();
  };

  const base = 'relative flex aspect-[1/.82] min-w-0 flex-col justify-between overflow-hidden rounded-xl px-1.5 py-1 text-left text-[12px] tabular-nums sm:px-2 sm:py-1.5';
  return (
    <div data-mes={mes} className="grid grid-cols-7 gap-1 sm:gap-1.5" role="group" aria-label={titulo}>
      {SEMANA.map((w) => <span key={w} aria-hidden="true" className="pb-1 text-center text-[11.5px] text-muted-foreground">{w}</span>)}
      {Array.from({ length: vazios }, (_, i) => <span key={`v${i}`} aria-hidden="true" />)}
      {celulas.map((c) => {
        const doDia = aulasDe(c.dia);
        if (c.futuro && doDia.length === 0) return <span key={c.dia} aria-hidden="true" className={cn(base, 'text-slate-300 dark:text-slate-600')}>{c.n}</span>;
        const daEquipe = equipe.get(c.dia) || [];
        const linhasDasAulas = doDia.map((a) => ({
          ...linhaDaAula(a, nomeMod),
          ...(a.estado === 'marcada' && cancelar?.pode(a.chave) ? { chave: a.chave, origemFixo: a.origem === 'fixo' } : {}),
        }));
        const detalhe = detalheDoDia({ dia: c.dia, info: c.info, equipe: daEquipe, semVirDesde, hojeDia, aulas: linhasDasAulas });
        const faltou = doDia.some((a) => a.estado === 'faltou');
        const fala = falaDasAulas(doDia, nomeMod);
        const mostrar = doDia.slice(0, 2);
        const botao = (
          <button
            key={c.dia}
            type="button"
            data-dia={c.dia}
            tabIndex={c.dia === noTab ? 0 : -1}
            aria-label={(c.futuro ? `${c.n}/${c.dia.slice(5, 7)}` : rotuloDoDia(c.dia, c.info, hojeDia)) + (c.hoje ? ', hoje' : '')
              + (fala ? `, ${fala}` : '')
              + (daEquipe.length ? `, ${plural(daEquipe.length, 'registro', 'registros')} da equipe` : '')}
            onKeyDown={(e) => andar(e, c.dia)}
            className={cn(
              base,
              'focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              c.futuro ? 'bg-card text-slate-700 ring-1 ring-inset ring-border hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/[0.04]'
                : c.tipo ? DIA[c.tipo]
                  : faltou ? FALTOU
                    : c.semVir ? SEM_VIR
                      : 'bg-slate-100/80 text-muted-foreground hover:bg-slate-200/80 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]',
              c.hoje && 'shadow-[inset_0_0_0_2px_var(--color-slate-900)] dark:shadow-[inset_0_0_0_2px_white]',
              c.hoje && !c.tipo && 'font-bold text-slate-900 dark:text-white',
              escolhido === c.dia && 'outline-2 outline-offset-1 outline-slate-900 dark:outline-white',
            )}
          >
            <span>{c.n}</span>
            {daEquipe.length > 0 && <span aria-hidden="true" className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-indigo-500 dark:bg-indigo-300" />}
            <span aria-hidden="true" className="flex min-w-0 flex-col gap-0.5">
              {mostrar.map((a) => <SeloAula key={a.chave} a={a} />)}
              {doDia.length > 2 && <span className="text-[10.5px] font-semibold text-muted-foreground">{`+${doDia.length - 2}`}</span>}
              {c.info?.hora && <span className={cn('truncate font-display text-[12px] font-semibold sm:text-[13px]', HORA[c.tipo])}>{c.info.hora}</span>}
            </span>
          </button>
        );
        if (!detalhe) return botao;
        return (
          // Fechar só limpa a escolha se ela ainda é este dia: o clique noutro dia
          // pode abrir o novo antes de o balão velho avisar que fechou.
          <Popover key={c.dia} open={escolhido === c.dia} onOpenChange={(aberto) => { cancelar?.fechar(); onEscolher(aberto ? c.dia : (atual) => (atual === c.dia ? null : atual)); }}>
            <PopoverTrigger asChild>{botao}</PopoverTrigger>
            <PopoverContent
              side="bottom"
              sideOffset={6}
              collisionPadding={16}
              aria-label={detalhe.titulo}
              aria-describedby={`balao-${c.dia}-corpo`}
              onOpenAutoFocus={(e) => { e.preventDefault(); e.currentTarget?.focus?.(); }}
              onCloseAutoFocus={(e) => { if (indoParaLinha.current) { indoParaLinha.current = false; e.preventDefault(); } }}
              tabIndex={-1}
              className="w-[300px] max-w-[calc(100vw-32px)] rounded-2xl px-4 py-3.5 shadow-[0_18px_40px_-18px_rgba(14,26,64,.45)] focus-visible:outline-none"
            >
              <BalaoDoDia
                dia={c.dia}
                detalhe={detalhe}
                cancelar={cancelar}
                onVer={onVer && ((alvo) => { indoParaLinha.current = true; onEscolher(null); onVer(alvo); })}
              />
            </PopoverContent>
          </Popover>
        );
      })}
    </div>
  );
}

const Amostra = ({ className }) => <i aria-hidden="true" className={cn('inline-block size-3 rounded', className)} />;

export function LegendaDaFrequencia({ comAgenda, semVir, comEquipe }) {
  return (
    <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground">
      <span className="inline-flex items-center gap-1.5"><Amostra className="bg-brand-100 dark:bg-brand-500/40" />Catraca, com a hora de chegada</span>
      <span className="inline-flex items-center gap-1.5"><Amostra className="bg-teal-100 dark:bg-teal-500/40" />Aula pela agenda</span>
      {comAgenda && (
        <>
          <span className="inline-flex items-center gap-1.5"><Amostra className="border border-dashed border-teal-600" />Aula marcada</span>
          <span className="inline-flex items-center gap-1.5"><RotateCcw aria-hidden="true" className="size-3 text-teal-700 dark:text-teal-300" />Reposição</span>
          <span className="inline-flex items-center gap-1.5"><Amostra className="bg-slate-300 dark:bg-white/20" />Cancelada</span>
        </>
      )}
      {semVir && <span className="inline-flex items-center gap-1.5"><Amostra className={SEM_VIR} />Sem vir</span>}
      {comEquipe && <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="inline-block size-1.5 rounded-full bg-indigo-500 dark:bg-indigo-300" />Registro da equipe</span>}
    </div>
  );
}
