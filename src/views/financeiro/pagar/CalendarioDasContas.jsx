// O mês das contas a pagar (calendário escolhido pelo Johnny em 03/12/2026).
// Todo dia é um botão, porque o dia vazio também serve para lançar uma conta
// nele. Só um dia fica no Tab: as setas andam pelo mês, Home e End vão às pontas.
import { Check } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { brl } from '../../../lib/financeiro/telaFinanceiro.js';
import { DIAS_DA_SEMANA, SITUACOES, diaPorExtenso, falaDoDia, mesPorExtenso, semanasDoMes, situacaoDaConta } from '../../../lib/contasPagar/contas.js';
import { ehDaComissao } from '../../../lib/contasPagar/comissao.js';
import { corDoTom } from '../aparencia.js';

const PASSOS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const NA_CELULA = 2;
// Na célula cabem só os reais; o valor inteiro está na lista ao lado e na fala.
const semCentavos = (centavos) => brl(centavos).replace(/^R\$\s*|,\d{2}$/g, '');
const LEGENDA = ['atrasada', 'avencer', 'paga'];
const corDa = (situacao) => corDoTom(SITUACOES[situacao].tom);

function ContaNoDia({ conta, hoje }) {
  const situacao = situacaoDaConta(conta, hoje);
  return (
    <span data-assunto={corDa(situacao)} className={cn('flex h-[22px] min-w-0 items-center gap-1 rounded-[7px] bg-tinta-forte px-1.5 text-[13px] font-medium text-assunto-texto', situacao === 'cancelada' && 'line-through')}>
      {situacao === 'paga' && <Check className="size-3 flex-none" strokeWidth={3} />}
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
        'flex min-h-[52px] min-w-0 flex-col items-stretch gap-1 rounded-2xl p-1 text-left outline-none transition-colors focus-visible:anel-foco motion-reduce:transition-none @3xl:min-h-[92px] @3xl:p-1.5',
        on ? 'bg-tinta-forte ring-2 ring-assunto ring-inset' : 'hover:bg-tinta',
      )}
    >
      <span className="flex items-center justify-center gap-1 @3xl:justify-between">
        <span className={cn('grid size-[26px] flex-none place-items-center rounded-full text-[14px] tabular-nums', ehHoje ? 'bg-primary font-semibold text-primary-foreground' : 'font-medium')}>{Number(dia.slice(8))}</span>
        {info && <span className="hidden min-w-0 truncate text-[13px] text-muted-foreground tabular-nums @3xl:block">{semCentavos(info.centavos)}</span>}
      </span>
      {info && <span data-assunto={corDa(info.situacao)} className="mx-auto size-2 rounded-full bg-assunto @3xl:hidden" />}
      <span className="hidden min-w-0 flex-col gap-1 @3xl:flex">
        {contas.slice(0, mais === 1 ? NA_CELULA + 1 : NA_CELULA).map((c) => <ContaNoDia key={c.id} conta={c} hoje={hoje} />)}
        {mais > 1 && <span className="px-1.5 text-[13px] leading-[18px] text-muted-foreground">mais {mais}</span>}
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
    <div>
      <div data-mes={mes} role="group" aria-label={`Calendário de ${mesPorExtenso(mes)}`} className="grid grid-cols-7">
        {DIAS_DA_SEMANA.map((d) => <span key={d} aria-hidden="true" className="pb-1 text-center text-[13px] text-muted-foreground @3xl:px-2.5 @3xl:text-left">{d}</span>)}
        {semanas.flat().map((data, i) => (
          <span key={data || `v${i}`} className="grid border-t border-border py-1">
            {data && <Dia dia={data} info={porDia.get(data)} hoje={hoje} escolhido={escolhido} noTab={data === noTab} onEscolher={onEscolher} onAndar={andar} />}
          </span>
        ))}
      </div>
      <div aria-hidden="true" className="mt-3 flex flex-wrap gap-x-5 gap-y-1 px-2 text-[13px] text-muted-foreground">
        {LEGENDA.map((id) => (
          <span key={id} data-assunto={corDa(id)} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-assunto" />{SITUACOES[id].nome}</span>
        ))}
      </div>
    </div>
  );
}
