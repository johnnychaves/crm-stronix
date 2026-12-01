import { fmtBRL } from '../../lib/format.js';
import { useContagemAte } from '../../hooks/useContagemAte.js';
import { cn } from '../../lib/utils.js';

// O rodapé da gaveta de lançamento: o valor do contrato (R$ 0,00 até haver plano) e
// a frase do que falta. O texto visível fica escondido do leitor de tela e não é
// região viva (digitar a data muda a frase a cada tecla): quem fala é o Announcer da
// gaveta, com a mensagem final. `tom`: 'ok' quando nada impede de
// seguir, 'falta' quando falta algo. As saídas (Tarefa 5) entram depois, ao lado.
export function ResumoRodape({ total = 0, porMes = 0, texto = '', tom = 'falta', semPlano = false, erro = '', children }) {
  const contado = useContagemAte(total);
  return (
    <div data-slot="lancar-rodape" className="border-t border-border bg-white px-7 pb-5 pt-3.5 dark:bg-ink-900">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <span className="block text-[12px] font-medium text-slate-500 dark:text-slate-400">Valor do contrato</span>
          <span data-slot="lancar-total" className={cn('num block font-display text-[26px] font-bold leading-tight tracking-tight', semPlano && 'text-slate-400 dark:text-slate-500')}><span aria-hidden="true">{fmtBRL(contado)}</span><span className="sr-only">{fmtBRL(total)}</span></span>
          <span className="num block text-[12.5px] text-slate-500 dark:text-slate-400">{semPlano ? 'Escolha um plano para ver o valor' : `${fmtBRL(porMes)} por mês`}</span>
        </div>
        {children}
      </div>
      <p data-slot="lancar-status" aria-hidden="true" className="mt-3 flex min-w-0 items-center gap-2 text-[13px] text-slate-600 dark:text-slate-300">
        <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', tom === 'ok' ? 'bg-emerald-500' : 'bg-amber-500')} />
        <span className="min-w-0">{texto}</span>
      </p>
      {/* O erro de gravação aparece na hora, em região de alerta própria, fora do anunciador. */}
      {erro && <p role="alert" data-slot="lancar-erro" className="mt-2 text-[13px] font-semibold text-rose-700 dark:text-rose-300">{erro}</p>}
    </div>
  );
}
