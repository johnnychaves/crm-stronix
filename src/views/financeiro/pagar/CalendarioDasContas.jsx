// O mês das contas a pagar (calendário escolhido pelo Johnny em 03/12/2026).
// Todo dia é um botão, porque o dia vazio também serve para lançar uma conta
// nele. Só um dia fica no Tab: as setas andam pelo mês, Home e End vão às pontas.
import { Check } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { brl } from '../../../lib/financeiro/telaFinanceiro.js';
import { DIAS_DA_SEMANA, SITUACOES, diaPorExtenso, falaDoDia, mesPorExtenso, semanasDoMes, situacaoDaConta } from '../../../lib/contasPagar/contas.js';
import { ehDaComissao } from '../../../lib/contasPagar/comissao.js';
import { TOM_DO_SELO } from '../estilos.js';

const PASSOS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const PONTO = { rosa: 'bg-rose-500', ambar: 'bg-amber-500', azul: 'bg-brand-500', verde: 'bg-emerald-500', cinza: 'bg-slate-400' };
const NA_CELULA = 2;
const LEGENDA = ['atrasada', 'hoje', 'avencer', 'paga'];

function ContaNoDia({ conta, hoje }) {
  const s = SITUACOES[situacaoDaConta(conta, hoje)];
  return (
    <span className={cn('flex h-[21px] min-w-0 items-center gap-1 rounded-md px-1.5 text-[11.5px] font-medium', TOM_DO_SELO[s.tom], s.tom === 'cinza' && 'line-through')}>
      {s.tom === 'verde' && <Check className="size-3 flex-none" />}
      {/* Na comissão vai o nome da pessoa: "Comissão de…" cortado não diz de quem é. */}
      <span className="truncate">{(ehDaComissao(conta) && conta.fornecedorNome) || conta.descricao}</span>
    </span>
  );
}

function Dia({ dia, info, hoje, escolhido, noTab, onEscolher, onAndar }) {
  const ehHoje = dia === hoje;
  const on = dia === escolhido;
  const contas = info?.contas || [];
  const mais = contas.length - NA_CELULA;
  return (
    <button
      type="button"
      data-dia={dia}
      tabIndex={noTab ? 0 : -1}
      aria-pressed={on}
      aria-label={`${diaPorExtenso(dia)}${ehHoje ? ', hoje' : ''}${info ? `, ${falaDoDia(info, hoje)}` : ', sem contas'}`}
      onClick={() => onEscolher(on ? null : dia)}
      onKeyDown={onAndar}
      className={cn(
        'flex min-h-[52px] min-w-0 flex-col items-stretch gap-1 rounded-xl p-1 text-left outline-none transition-colors focus-visible:anel-foco md:min-h-[96px] md:p-1.5',
        on ? 'bg-brand-50 ring-2 ring-inset ring-brand-600 dark:bg-brand-500/15 dark:ring-brand-400' : 'hover:bg-muted',
      )}
    >
      <span className="flex items-center justify-center gap-1 md:justify-between">
        <span className={cn('num grid size-[26px] flex-none place-items-center rounded-full text-[13px]', ehHoje ? 'bg-foreground font-bold text-background' : 'font-medium')}>{Number(dia.slice(8))}</span>
        {info && <span className="num hidden min-w-0 truncate text-[11.5px] font-medium text-muted-foreground md:block">{brl(info.centavos)}</span>}
      </span>
      {info && <span className={cn('mx-auto size-1.5 rounded-full md:hidden', PONTO[SITUACOES[info.situacao].tom])} />}
      <span className="hidden min-w-0 flex-col gap-1 md:flex">
        {contas.slice(0, mais === 1 ? NA_CELULA + 1 : NA_CELULA).map((c) => <ContaNoDia key={c.id} conta={c} hoje={hoje} />)}
        {mais > 1 && <span className="px-1.5 text-[11.5px] font-medium text-muted-foreground">mais {mais}</span>}
      </span>
    </button>
  );
}

export function CalendarioDasContas({ mes, porDia, hoje, escolhido, onEscolher }) {
  const semanas = semanasDoMes(mes);
  const doMes = semanas.flat().filter(Boolean);
  const noTab = [escolhido, hoje].find((d) => d && doMes.includes(d)) || doMes[0];

  const andar = (e) => {
    const i = doMes.indexOf(e.currentTarget.dataset.dia);
    const alvo = e.key === 'Home' ? doMes[0] : e.key === 'End' ? doMes[doMes.length - 1] : PASSOS[e.key] ? doMes[i + PASSOS[e.key]] : null;
    if (!alvo) return;
    e.preventDefault();
    e.currentTarget.closest('[data-mes]')?.querySelector(`[data-dia="${alvo}"]`)?.focus();
  };

  return (
    <div className="p-2 md:p-3">
      <div data-mes={mes} role="group" aria-label={`Calendário de ${mesPorExtenso(mes)}`} className="grid grid-cols-7 gap-0.5 md:gap-1">
        {DIAS_DA_SEMANA.map((d) => <span key={d} aria-hidden="true" className="pb-1 text-center text-[12px] font-medium text-muted-foreground md:px-2.5 md:text-left">{d}</span>)}
        {semanas.flat().map((data, i) => (data ? (
          <Dia key={data} dia={data} info={porDia.get(data)} hoje={hoje} escolhido={escolhido} noTab={data === noTab} onEscolher={onEscolher} onAndar={andar} />
        ) : <span key={`v${i}`} aria-hidden="true" />))}
      </div>
      <div aria-hidden="true" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 px-2 pb-1 text-[12px] text-muted-foreground">
        {LEGENDA.map((id) => (
          <span key={id} className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-full', PONTO[SITUACOES[id].tom])} />{SITUACOES[id].nome}</span>
        ))}
      </div>
    </div>
  );
}
