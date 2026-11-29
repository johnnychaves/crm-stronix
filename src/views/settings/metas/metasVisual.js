import { BadgeDollarSign, CircleCheck, FileText, Users } from 'lucide-react';

// O ícone e a cor de cada tipo de meta (src/lib/metas/metas.js), na lista e no
// editor. Em JS sem JSX, como o settingsRailIcons.js.
export const ICONE_DA_META = Object.freeze({
  faturamento: BadgeDollarSign,
  receita: CircleCheck,
  alunos: Users,
  vendas_contrato: FileText,
});

export const TOM_DA_META = Object.freeze({
  faturamento: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
  receita: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  alunos: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  vendas_contrato: 'bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300',
});
