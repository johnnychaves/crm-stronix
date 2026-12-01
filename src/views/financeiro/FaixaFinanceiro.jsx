// A faixa de três números, igual nas três abas (spec 2026-12-01, "Cabeçalho"):
// A receber, Vencido e Entrou hoje. As contas são as do numerosDaFaixa.
import { cn } from '../../lib/utils.js';
import { CARTAO } from './estilos.js';

export function FaixaFinanceiro({ numeros }) {
  return (
    <div className={cn(CARTAO, 'grid grid-cols-1 gap-y-5 px-5 py-4 sm:grid-cols-3')}>
      {numeros.map((n) => (
        <div key={n.key} className="min-w-0 sm:border-l sm:border-border sm:px-6 sm:first:border-l-0 sm:first:pl-1">
          <div className="text-[13px] font-medium text-muted-foreground">{n.label}</div>
          <div
            className={cn(
              'num mt-1 whitespace-nowrap font-display text-[26px] font-bold leading-[1.1] tracking-[-0.03em] sm:text-[30px]',
              n.tom === 'ruim' && 'text-rose-700 dark:text-rose-300',
              n.tom === 'bom' && 'text-emerald-700 dark:text-emerald-300',
            )}
          >
            {n.valor}
          </div>
          <div className="mt-1 min-h-[18px] text-[13px] text-muted-foreground">{n.sub}</div>
        </div>
      ))}
    </div>
  );
}
