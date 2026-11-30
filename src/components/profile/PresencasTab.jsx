// A aba Presenças da ficha (2C, mockup B de 30/11/2026): o resumo dos últimos
// 30 dias, três meses em calendário por página e o detalhe do dia escolhido.
// Azul é catraca, verde-água é aula pela agenda e o listrado é o tempo sem vir.
// As contas moram em lib/faltosos/fichaPresencas.js.
import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import {
  celulasDoMes, detalheDoDia, juntarDias, presencasEm30, rotuloDoDia, ultimaPresenca,
} from '../../lib/faltosos/fichaPresencas.js';
import { dataCurta, diasEntre } from '../../lib/faltosos/dias.js';

const SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const SEMANA_LONGA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIA_SEMANA = (dia) => SEMANA_LONGA[new Date(`${dia}T12:00:00Z`).getUTCDay()];

const TIPO = {
  catraca: 'bg-brand-600 text-white',
  agenda: 'bg-teal-700 text-white',
  ambos: 'bg-[linear-gradient(135deg,var(--color-brand-600)_50%,var(--color-teal-700)_50%)] text-white',
};
const SEM_VIR = 'bg-[repeating-linear-gradient(135deg,#FDE3B0_0_3px,#FFF7E6_3px_6px)] text-amber-800 dark:bg-[repeating-linear-gradient(135deg,rgba(245,158,11,.35)_0_3px,rgba(245,158,11,.08)_3px_6px)] dark:text-amber-200';
const SEM_VIR_URG = 'bg-[repeating-linear-gradient(135deg,#FECDD6_0_3px,#FFF1F3_3px_6px)] text-rose-800 dark:bg-[repeating-linear-gradient(135deg,rgba(244,63,94,.35)_0_3px,rgba(244,63,94,.08)_3px_6px)] dark:text-rose-200';

// A ordem do teclado: um dia por mês fica no Tab (o escolhido, hoje, a última
// presença ou o primeiro dia que já passou), e as setas andam dentro do mês.
function diaDoTab(celulas, escolhido) {
  const passados = celulas.filter((c) => !c.futuro);
  return (passados.find((c) => c.dia === escolhido) || passados.find((c) => c.hoje)
    || [...passados].reverse().find((c) => c.info) || passados[0])?.dia || null;
}

function Mes({ mes, dias, hojeDia, semVirDesde, urgente, escolhido, onEscolher }) {
  const { titulo, vazios, celulas, presencas } = celulasDoMes(mes, dias, { hojeDia, semVirDesde });
  const noTab = diaDoTab(celulas, escolhido);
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

  return (
    <div data-mes={mes} className="md:w-[calc((100%-2.5rem)/3)]">
      <h3 className="mb-2 flex items-baseline justify-between gap-2 font-display text-[14px] font-semibold">
        {titulo}
        <span className="font-sans text-[12px] font-medium text-muted-foreground tabular-nums">
          {presencas} {presencas === 1 ? 'presença' : 'presenças'}
        </span>
      </h3>
      <div className="grid grid-cols-7 gap-1" role="group" aria-label={titulo}>
        {SEMANA.map((w) => <span key={w} aria-hidden="true" className="pb-0.5 text-center text-[11px] text-muted-foreground">{w}</span>)}
        {Array.from({ length: vazios }, (_, i) => <span key={`v${i}`} aria-hidden="true" />)}
        {celulas.map((c) => {
          const base = 'grid aspect-square place-items-center rounded-lg text-[12px] tabular-nums';
          if (c.futuro) return <span key={c.dia} aria-hidden="true" className={cn(base, 'text-slate-300 dark:text-slate-600')}>{c.n}</span>;
          return (
            <button
              key={c.dia}
              type="button"
              data-dia={c.dia}
              tabIndex={c.dia === noTab ? 0 : -1}
              aria-label={rotuloDoDia(c.dia, c.info, hojeDia) + (c.hoje ? ', hoje' : '')}
              aria-pressed={escolhido === c.dia}
              onClick={() => onEscolher(escolhido === c.dia ? null : c.dia)}
              onKeyDown={(e) => andar(e, c.dia)}
              className={cn(
                base,
                'focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                c.tipo ? cn(TIPO[c.tipo], 'font-semibold')
                  : c.semVir ? (urgente ? SEM_VIR_URG : SEM_VIR)
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-white/[0.04] dark:text-slate-400 dark:hover:bg-white/[0.08]',
                c.hoje && 'shadow-[inset_0_0_0_2px_var(--color-slate-900)] dark:shadow-[inset_0_0_0_2px_white]',
                c.hoje && !c.tipo && 'font-bold text-slate-900 dark:text-white',
                escolhido === c.dia && 'outline-2 outline-offset-1 outline-slate-900 dark:outline-white',
              )}
            >
              {c.n}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const Amostra = ({ className }) => <i aria-hidden="true" className={cn('inline-block size-3 rounded', className)} />;

export function PresencasTab({ estado, presencas, hojeDia }) {
  const [escolhido, setEscolhido] = useState(null);
  const dias = useMemo(() => juntarDias(presencas.docs), [presencas.docs]);
  const ult = ultimaPresenca(dias, estado);
  const faltando = estado?.status === 'faltando';
  const urgente = faltando && Boolean(estado?.urgente);
  const semVirDesde = faltando ? ult : null;
  const ha = ult ? diasEntre(ult, hojeDia) : null;
  // Cada página de três meses fica no código do mais novo para o mais velho (o
  // celular e o leitor de tela começam pelo mês de hoje), e o computador os
  // mostra em ordem de calendário, da esquerda para a direita.
  const linhas = [];
  for (let i = 0; i < presencas.meses.length; i += 3) linhas.push(presencas.meses.slice(i, i + 3));
  const nada = !presencas.carregando && !presencas.erro && dias.size === 0;

  return (
    <section className="rounded-2xl border border-border bg-card shadow-card" aria-label="Presenças">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-3 px-5 pt-5 pb-4 sm:px-6">
        <div>
          <div className="font-display text-[40px] font-bold leading-none tracking-tight tabular-nums">{presencasEm30(dias, hojeDia)}</div>
          <div className="mt-1.5 text-[13px] text-muted-foreground">presenças nos últimos 30 dias</div>
        </div>
        <div>
          <div className="font-display text-[17px] font-semibold tabular-nums">{ult ? `${dataCurta(ult, hojeDia)}, ${DIA_SEMANA(ult)}` : 'Nenhuma'}</div>
          <div className="mt-1.5 text-[13px] text-muted-foreground">
            última presença{ha > 0 ? `, há ${ha} ${ha === 1 ? 'dia' : 'dias'}` : ha === 0 ? ', hoje' : ''}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground sm:ml-auto">
          <span className="inline-flex items-center gap-1.5"><Amostra className="bg-brand-600" />Catraca</span>
          <span className="inline-flex items-center gap-1.5"><Amostra className="bg-teal-700" />Aula pela agenda</span>
          {faltando && <span className="inline-flex items-center gap-1.5"><Amostra className={urgente ? SEM_VIR_URG : SEM_VIR} />Sem vir</span>}
        </div>
      </div>

      {nada ? (
        <p className="px-5 pb-6 text-[13.5px] text-muted-foreground sm:px-6">Nenhuma presença importada da Next Fit nestes meses.</p>
      ) : (
        <div className="flex flex-col gap-6 px-5 pb-4 sm:px-6">
          {linhas.map((meses) => (
            <div key={meses.join()} className="flex flex-col gap-5 md:flex-row-reverse md:justify-end">
              {meses.map((mes) => (
                <Mes key={mes} mes={mes} dias={dias} hojeDia={hojeDia} semVirDesde={semVirDesde} urgente={urgente} escolhido={escolhido} onEscolher={setEscolhido} />
              ))}
            </div>
          ))}
        </div>
      )}

      <p aria-live="polite" className="mx-5 mb-4 flex min-h-11 items-center rounded-xl bg-slate-50 px-4 py-2.5 text-[13.5px] dark:bg-white/[0.04] sm:mx-6">
        {escolhido
          ? detalheDoDia(escolhido, dias.get(escolhido) || null, hojeDia)
          : <span className="text-muted-foreground">Escolha um dia para ver a hora e de onde veio a presença.</span>}
      </p>

      {presencas.erro ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-[13px] sm:px-6">
          <span className="text-rose-700 dark:text-rose-300">Não deu para ler as presenças.</span>
          <button type="button" onClick={presencas.tentarDeNovo} className="h-8 rounded-lg px-2.5 font-semibold text-brand-700 hover:bg-slate-100 focus-visible:anel-foco dark:text-brand-300 dark:hover:bg-white/[0.06]">Tentar de novo</button>
        </div>
      ) : presencas.carregando ? (
        <p className="border-t border-border px-5 py-3.5 text-center text-[13px] text-muted-foreground sm:px-6" role="status">Carregando as presenças…</p>
      ) : !presencas.semMais && (
        <button
          type="button"
          onClick={presencas.carregarMais}
          className="block w-full rounded-b-2xl border-t border-border bg-slate-50/60 px-5 py-3.5 text-[13px] font-semibold text-brand-700 hover:bg-slate-100 focus-visible:anel-foco focus-visible:ring-inset dark:bg-white/[0.02] dark:text-brand-300 dark:hover:bg-white/[0.06]"
        >
          Ver meses anteriores
        </button>
      )}
    </section>
  );
}
