// A aba Presenças da ficha, refeita com o risco de abandono (proposta B de
// 02/12/2026, mockup docs/superpowers/specs/mockups/2026-12-02-aba-presencas.html):
// à esquerda um mês grande, com setas, a hora de chegada em cada dia e os dias
// sem vir listrados em rosa; à direita o estado (risco, falta ou em dia) e três
// fatos. Azul é catraca e verde-água é aula pela agenda. As contas moram em
// lib/faltosos/fichaPresencas.js, e o mês mostrado mora na ficha (`mes`), que
// lê os meses sob demanda pelo usePresencasDoAluno.
import { useMemo, useRef, useState } from 'react';
import { CalendarCheck, ChevronLeft, ChevronRight, LogIn, MessageSquare, TimerOff } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover.jsx';
import { cn } from '@/lib/utils';
import {
  celulasDoMes, costumaVir, detalheDoDia, equipePorDia, estadoDaAba, horarioQueCostuma, juntarDias, mesAntes, presencasEm30, rotuloDoDia, ultimaPresenca,
} from '../../lib/faltosos/fichaPresencas.js';
import { dataCurta, diaValido, diasEntre, maiorDia, mesDoDia } from '../../lib/faltosos/dias.js';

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
const SEM_VIR = 'bg-[repeating-linear-gradient(135deg,#FFE4E9_0_6px,#FFFFFF_6px_12px)] text-rose-800 dark:bg-[repeating-linear-gradient(135deg,rgba(244,63,94,.28)_0_6px,rgba(244,63,94,.06)_6px_12px)] dark:text-rose-200';

const TOM = {
  rose: { caixa: 'bg-rose-50 dark:bg-rose-500/10', titulo: 'text-rose-700 dark:text-rose-300' },
  amber: { caixa: 'bg-amber-50 dark:bg-amber-500/10', titulo: 'text-amber-800 dark:text-amber-300' },
  emerald: { caixa: 'bg-emerald-50 dark:bg-emerald-500/10', titulo: 'text-emerald-700 dark:text-emerald-300' },
  slate: { caixa: 'bg-slate-100 dark:bg-white/[0.05]', titulo: 'text-slate-800 dark:text-slate-100' },
};
const tomDe = (e) => (e.tipo === 'falta' ? (e.urgente ? 'rose' : 'amber')
  : e.tipo === 'risco' ? (e.nivel === 'alto' ? 'rose' : 'amber')
    : e.tipo === 'ok' ? 'emerald' : 'slate');

// A ordem do teclado: um dia do mês fica no Tab (o escolhido, hoje, a última
// presença ou o primeiro dia que já passou), e as setas andam dentro do mês.
function diaDoTab(celulas, escolhido) {
  const passados = celulas.filter((c) => !c.futuro);
  return (passados.find((c) => c.dia === escolhido) || passados.find((c) => c.hoje)
    || [...passados].reverse().find((c) => c.info) || passados[0])?.dia || null;
}

// O balão do dia (mockup A de 02/12/2026): como o aluno veio, o "sem vir" do
// dia listrado e o que a equipe fez naquele dia, com o link para a Linha do
// tempo. Ao abrir, o foco vai para o próprio balão, que se lê pelo título e
// pela lista (aria-describedby), uma vez só.
const ICONE = {
  catraca: { Icon: LogIn, cls: 'bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300' },
  agenda: { Icon: CalendarCheck, cls: 'bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300' },
  semvir: { Icon: TimerOff, cls: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300' },
  equipe: { Icon: MessageSquare, cls: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300' },
};

function BalaoDoDia({ dia, detalhe, onVer }) {
  const titulo = `balao-${dia}-titulo`;
  const corpo = `balao-${dia}-corpo`;
  return (
    <>
      <h4 id={titulo} className="font-display text-[15px] font-bold text-slate-900 dark:text-white">{detalhe.titulo}</h4>
      <ul id={corpo} className="mt-1.5">
        {detalhe.linhas.map((l, i) => {
          const { Icon, cls } = ICONE[l.tom];
          return (
            <li key={i} className="flex items-start gap-2.5 border-t border-border py-2 first:border-t-0">
              <span aria-hidden="true" className={cn('grid size-[26px] flex-none place-items-center rounded-lg', cls)}><Icon className="size-3.5" /></span>
              <div className="min-w-0">
                <p className="line-clamp-2 text-[13px] font-semibold text-slate-900 dark:text-white">{l.titulo}</p>
                <p className="text-[12px] text-muted-foreground">{l.sub}</p>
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

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function Mes({ mes, dias, hojeDia, semVirDesde, equipe, escolhido, onEscolher, onVer }) {
  const { titulo, vazios, celulas } = celulasDoMes(mes, dias, { hojeDia, semVirDesde });
  const noTab = diaDoTab(celulas, escolhido);
  const indoParaLinha = useRef(false);
  const passados = celulas.filter((c) => !c.futuro);

  const andar = (e, dia) => {
    const passo = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    let alvo = null;
    if (passo) {
      const i = passados.findIndex((c) => c.dia === dia) + passo;
      alvo = passados[Math.max(0, Math.min(passados.length - 1, i))]?.dia;
    } else if (e.key === 'Home') alvo = passados[0]?.dia;
    else if (e.key === 'End') alvo = passados[passados.length - 1]?.dia;
    if (!alvo) return;
    e.preventDefault();
    e.currentTarget.closest('[data-mes]')?.querySelector(`[data-dia="${alvo}"]`)?.focus();
  };

  const base = 'flex aspect-[1/.82] min-w-0 flex-col justify-between rounded-xl px-1.5 py-1 text-left text-[12px] tabular-nums sm:px-2 sm:py-1.5';
  return (
    <div data-mes={mes} className="grid grid-cols-7 gap-1 sm:gap-1.5" role="group" aria-label={titulo}>
      {SEMANA.map((w) => <span key={w} aria-hidden="true" className="pb-1 text-center text-[11.5px] text-muted-foreground">{w}</span>)}
      {Array.from({ length: vazios }, (_, i) => <span key={`v${i}`} aria-hidden="true" />)}
      {celulas.map((c) => {
        if (c.futuro) return <span key={c.dia} aria-hidden="true" className={cn(base, 'text-slate-300 dark:text-slate-600')}>{c.n}</span>;
        const daEquipe = equipe.get(c.dia) || [];
        const detalhe = detalheDoDia({ dia: c.dia, info: c.info, equipe: daEquipe, semVirDesde, hojeDia });
        const botao = (
          <button
            key={c.dia}
            type="button"
            data-dia={c.dia}
            tabIndex={c.dia === noTab ? 0 : -1}
            aria-label={rotuloDoDia(c.dia, c.info, hojeDia) + (c.hoje ? ', hoje' : '')
              + (daEquipe.length ? `, ${plural(daEquipe.length, 'registro', 'registros')} da equipe` : '')}
            onKeyDown={(e) => andar(e, c.dia)}
            className={cn(
              base,
              'relative focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              c.tipo ? DIA[c.tipo]
                : c.semVir ? SEM_VIR
                  : 'bg-slate-100/80 text-muted-foreground hover:bg-slate-200/80 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]',
              c.hoje && 'shadow-[inset_0_0_0_2px_var(--color-slate-900)] dark:shadow-[inset_0_0_0_2px_white]',
              c.hoje && !c.tipo && 'font-bold text-slate-900 dark:text-white',
              escolhido === c.dia && 'outline-2 outline-offset-1 outline-slate-900 dark:outline-white',
            )}
          >
            <span>{c.n}</span>
            {daEquipe.length > 0 && <span aria-hidden="true" className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-indigo-500 dark:bg-indigo-300" />}
            {c.info?.hora && <span className={cn('truncate font-display text-[12px] font-semibold sm:text-[13px]', HORA[c.tipo])}>{c.info.hora}</span>}
          </button>
        );
        if (!detalhe) return botao;
        return (
          <Popover key={c.dia} open={escolhido === c.dia} onOpenChange={(aberto) => onEscolher(aberto ? c.dia : null)}>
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
// aria-disabled, e não disabled: na ponta a seta desliga com o foco nela, e o
// disabled jogaria o foco no body.
const Seta = ({ rotulo, disabled, onClick, children }) => (
  <button
    type="button"
    aria-label={rotulo}
    aria-disabled={disabled}
    onClick={disabled ? undefined : onClick}
    className="grid size-8 place-items-center rounded-full border border-border bg-card text-slate-700 hover:bg-slate-100 focus-visible:anel-foco aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-card dark:text-slate-200 dark:hover:bg-white/[0.06]"
  >
    {children}
  </button>
);
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function PresencasTab({ estado, risco = null, presencas, hojeDia, mes = null, onMes, clienteSince = null, ultimoDia = null, interacoes = [], usuarios = [], onVerNaLinha = null }) {
  const [escolhido, setEscolhido] = useState(null);
  const tituloRef = useRef(null);
  const dias = useMemo(() => juntarDias(presencas.docs), [presencas.docs]);
  const equipe = useMemo(() => equipePorDia(interacoes, usuarios), [interacoes, usuarios]);
  const hojeMes = hojeDia.slice(0, 7);
  const visto = mes && mes < hojeMes ? mes : hojeMes;
  const cartao = estadoDaAba({ estado, risco, dias, hojeDia, clienteSince });
  const tom = TOM[tomDe(cartao)];
  const ult = maiorDia(ultimaPresenca(dias, estado), ultimoDia);
  const ha = ult ? diasEntre(ult, hojeDia) : null;
  const em30 = presencasEm30(dias, hojeDia);
  const costuma = costumaVir(dias, hojeDia);
  const horario = horarioQueCostuma(dias, hojeDia);
  // A seta para trás vale enquanto há mês mais velho com presença já lido (a
  // ficha lê três meses além do mostrado) ou presença conhecida (o estado do
  // faltoso e o resumo do lead) mais velha que a janela lida, que a seta
  // alcança um mês por clique. O atalho leva direto à mais nova dessas.
  const lidos = new Set(presencas.meses || []);
  const fora = [estado?.ultimaPresenca, ultimoDia].filter((d) => diaValido(d) && mesDoDia(d) < visto && !lidos.has(mesDoDia(d)));
  const alvo = maiorDia(...fora);
  const temAntes = (presencas.comDoc || []).some((m) => m < visto) || fora.length > 0;
  const { titulo } = celulasDoMes(visto, dias, { hojeDia });
  const nada = !presencas.carregando && !presencas.erro && dias.size === 0;

  const irPara = (m) => {
    setEscolhido(null);
    onMes?.(m === hojeMes ? null : m);
  };
  // O atalho some depois do clique: o foco vai para o título do mês.
  const irParaAlvo = () => {
    irPara(mesDoDia(alvo));
    setTimeout(() => tituloRef.current?.focus(), 0);
  };

  return (
    <section className="rounded-2xl border border-border bg-card shadow-card" aria-label="Presenças">
      <div className="grid gap-8 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <div className="mb-3.5 flex flex-wrap items-center gap-3">
            <Seta rotulo="Mês anterior" disabled={!temAntes} onClick={() => irPara(mesAntes(visto, 1))}>
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Seta>
            <h3 ref={tituloRef} tabIndex={-1} aria-live="polite" className="min-w-0 rounded font-display text-[20px] font-bold tracking-tight focus-visible:anel-foco">{titulo}</h3>
            <Seta rotulo="Próximo mês" disabled={visto >= hojeMes} onClick={() => irPara(mesAntes(visto, -1))}>
              <ChevronRight className="size-4" aria-hidden="true" />
            </Seta>
            {alvo && (
              <button
                type="button"
                onClick={irParaAlvo}
                className="ml-auto h-8 rounded-lg px-2.5 text-[13px] font-semibold text-brand-700 hover:bg-slate-100 focus-visible:anel-foco dark:text-brand-300 dark:hover:bg-white/[0.06]"
              >
                Ir para a última presença ({dataCurta(alvo, hojeDia)})
              </button>
            )}
          </div>

          <Mes mes={visto} dias={dias} hojeDia={hojeDia} semVirDesde={cartao.semVirDesde} equipe={equipe} escolhido={escolhido} onEscolher={setEscolhido} onVer={onVerNaLinha} />

          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><Amostra className="bg-brand-100 dark:bg-brand-500/40" />Catraca, com a hora de chegada</span>
            <span className="inline-flex items-center gap-1.5"><Amostra className="bg-teal-100 dark:bg-teal-500/40" />Aula pela agenda</span>
            {cartao.semVirDesde && <span className="inline-flex items-center gap-1.5"><Amostra className={SEM_VIR} />Sem vir</span>}
            {equipe.size > 0 && <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="inline-block size-1.5 rounded-full bg-indigo-500 dark:bg-indigo-300" />Registro da equipe</span>}
          </div>

          {nada && <p className="mt-3 text-[13.5px] text-muted-foreground">Nenhuma presença registrada nestes meses.</p>}

          <p className="mt-3 text-[12.5px] text-muted-foreground">Escolha um dia para ver como o aluno veio e o que a equipe fez.</p>
        </div>

        <div className="grid content-start gap-5">
          <div data-slot="presencas-estado" className={cn('rounded-2xl p-[18px]', tom.caixa)}>
            <h3 className={cn('font-display text-[17px] font-bold', tom.titulo)}>{cartao.titulo}</h3>
            {cartao.texto && <p className="mt-1.5 text-[13.5px] text-slate-700 dark:text-slate-300">{cartao.texto}</p>}
            {cartao.medido && <p className="mt-1 text-[12.5px] text-slate-600 dark:text-slate-400">{cartao.medido}</p>}
            {cartao.numeros && (
              <dl className="mt-3.5 grid grid-cols-3 gap-2">
                {cartao.numeros.map(([rotulo, valor]) => (
                  <div key={rotulo}>
                    <dt className="text-[11.5px] text-slate-600 dark:text-slate-400">{rotulo}</dt>
                    <dd className="font-display text-[22px] font-bold tabular-nums">{valor}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          <dl className="grid gap-3.5">
            <div className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
              <dt className="text-[13.5px] text-slate-600 dark:text-slate-300">Última presença</dt>
              <dd className="text-right font-display text-[18px] font-semibold tabular-nums">
                {ult ? (ha === 0 ? 'Hoje' : dataCurta(ult, hojeDia)) : 'Nenhuma'}
                {ha > 0 && <span className="block font-sans text-[12px] font-normal text-muted-foreground">há {ha} {ha === 1 ? 'dia' : 'dias'}</span>}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
              <dt className="text-[13.5px] text-slate-600 dark:text-slate-300">Nos últimos 30 dias</dt>
              <dd className="font-display text-[18px] font-semibold tabular-nums">{em30} {em30 === 1 ? 'vez' : 'vezes'}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
              <dt className="text-[13.5px] text-slate-600 dark:text-slate-300">Dias que costuma vir</dt>
              <dd className="text-right text-[14px] font-semibold">{costuma.length ? costuma.map(capital).join(', ') : 'Sem um padrão'}</dd>
            </div>
            {horario && (
              <div className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
                <dt className="text-[13.5px] text-slate-600 dark:text-slate-300">Horário que costuma vir</dt>
                <dd className="text-right text-[14px] font-semibold">{horario}</dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      {presencas.erro ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-[13px] sm:px-6">
          <span className="text-rose-700 dark:text-rose-300">Não deu para ler as presenças.</span>
          <button type="button" onClick={presencas.tentarDeNovo} className="h-8 rounded-lg px-2.5 font-semibold text-brand-700 hover:bg-slate-100 focus-visible:anel-foco dark:text-brand-300 dark:hover:bg-white/[0.06]">Tentar de novo</button>
        </div>
      ) : presencas.carregando && (
        <p className="border-t border-border px-5 py-3.5 text-center text-[13px] text-muted-foreground sm:px-6" role="status">Carregando as presenças…</p>
      )}
    </section>
  );
}
