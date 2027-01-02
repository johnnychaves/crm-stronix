// A situação da assinatura do STRONIX Fit, em cor e texto. Fora da STRONIX
// Academia, quem paga aparece como "Assinando".
import { cn } from '../../lib/utils.js';
import { SITUACOES_FIT } from '../../lib/financeiro/fit.js';

const TOM = {
  pagando: 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  teste: 'bg-brand-600/10 text-brand-700 dark:text-brand-300',
  recusado: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  cancelou: 'bg-slate-500/10 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300',
};

export function SeloDoFit({ situacao, casa }) {
  const { rotulo, fora } = SITUACOES_FIT[situacao];
  return (
    <span className={cn('inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 font-sans text-[12px] font-semibold tracking-normal', TOM[situacao])}>
      {casa ? rotulo : fora || rotulo}
    </span>
  );
}
