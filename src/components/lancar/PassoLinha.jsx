import { Check } from 'lucide-react';
import { cn } from '../../lib/utils.js';

// Um passo da gaveta de lançamento, no desenho do StepRow do Novo lead: espera
// mostra só o título, feito vira uma linha com o resumo e "Editar" (que reabre o
// passo sem apagar os seguintes) e aberto mostra o corpo. O passo aberto leva z-10:
// a entrada dele (step-reveal, com transform) ganha camada própria, e sem isso o
// resumo do passo de baixo pintava por cima da lista de planos que abre para baixo.
// O cabeçalho do aberto é o que recebe o foco quando o passo troca (a gaveta o
// procura por data-passo-cabecalho), no molde do StageHead.
function Bolinha({ estado, n }) {
  const base = 'size-7 rounded-full grid place-items-center shrink-0 text-[12px] font-bold num';
  if (estado === 'feito') return <span className={cn(base, 'bg-brand-600 text-white check-pop')}><Check size={14} /></span>;
  if (estado === 'aberto') return <span className={cn(base, 'bg-white dark:bg-ink-900 ring-2 ring-brand-300 dark:ring-brand-500/40 text-brand-700 dark:text-brand-300')}>{n}</span>;
  return <span className={cn(base, 'bg-slate-100 dark:bg-white/[0.05] text-slate-400 dark:text-slate-500')}>{n}</span>;
}

export function PassoLinha({ n, titulo, dica, estado, resumo, onEditar, ultimo = false, travado = false, children }) {
  return (
    <div data-passo={titulo} data-estado={estado} inert={travado || undefined} className={cn('relative flex gap-3', estado === 'aberto' && 'z-10')}>
      <div className="flex flex-col items-center">
        <Bolinha estado={estado} n={n} />
        {!ultimo && <div className={cn('w-px flex-1 my-1', estado === 'feito' ? 'bg-brand-600' : 'bg-slate-200 dark:bg-white/[0.08]')} />}
      </div>
      <div className={cn('flex-1 min-w-0', ultimo ? 'pb-0' : 'pb-5')}>
        {estado === 'espera' ? (
          <div className="pt-1 opacity-50 select-none text-[14px] font-semibold text-slate-400 dark:text-slate-500">{titulo}</div>
        ) : estado === 'feito' ? (
          <button
            type="button"
            onClick={onEditar}
            className="sum-in group flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-white px-3.5 py-2.5 text-left transition hover:border-slate-300 dark:bg-white/[0.02] dark:hover:border-white/10 focus-visible:outline-none focus-visible:anel-foco"
          >
            <span className="min-w-0">
              <span className="block text-[12px] font-medium text-slate-500 dark:text-slate-400">{titulo}</span>
              <span className="mt-0.5 block truncate text-[14px] font-semibold text-brand-700 dark:text-brand-300">{resumo}</span>
            </span>
            <span className="shrink-0 text-[12px] font-medium text-slate-500 group-hover:text-slate-800 dark:text-slate-400 dark:group-hover:text-slate-200">Editar</span>
          </button>
        ) : (
          <div className="step-reveal pt-0.5">
            <div className="mb-3">
              <h3 tabIndex={-1} data-passo-cabecalho className="text-[15px] font-semibold text-slate-900 outline-none focus-visible:anel-foco dark:text-white">{titulo}</h3>
              {dica && <p className="mt-0.5 text-[12.5px] leading-snug text-slate-500 dark:text-slate-400">{dica}</p>}
            </div>
            {children}
          </div>
        )}
      </div>
    </div>
  );
}
