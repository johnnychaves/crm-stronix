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

// A cor do anel e da curva de cada tipo: no cartão claro e no painel escuro,
// mais a da meta batida.
export const COR_DA_META = Object.freeze({
  faturamento: '#2B59FF',
  receita: '#10B981',
  alunos: '#8B5CF6',
  vendas_contrato: '#FF6A2B',
});
export const COR_NO_ESCURO = Object.freeze({
  faturamento: '#8FB0FF',
  receita: '#34D399',
  alunos: '#A78BFA',
  vendas_contrato: '#FB923C',
});
export const COR_BATIDA = '#10B981';
export const COR_BATIDA_NO_ESCURO = '#34D399';

// O percentual da meta, arredondado para baixo: 99,6% não vira "100%" sem bater.
export const pctTexto = (pct) => `${Math.floor((Number(pct) || 0) * 100)}%`;

// A cor de cada nível, pela posição na lista da academia (a cor sobe com o
// nível): Meta azul, depois violeta, laranja, ciano e rosa. No painel escuro,
// os tons claros.
const COR_DO_NIVEL = ['#2B59FF', '#7C3AED', '#FF6A2B', '#0891B2', '#DB2777'];
const COR_DO_NIVEL_NO_ESCURO = ['#8FB0FF', '#C4B5FD', '#FDBA74', '#67E8F9', '#F9A8D4'];
export const corDoNivel = (i, escuro = false) => (escuro ? COR_DO_NIVEL_NO_ESCURO : COR_DO_NIVEL)[Math.max(0, i) % 5];
// A cor do anel de uma medida (meta ou parte): rumo à Meta, a cor do tipo;
// rumo a outro nível, a cor dele; com todos batidos, verde.
export function corDoAnel(m, niveisAcademia, escuro = false) {
  if (m.todosBatidos) return escuro ? COR_BATIDA_NO_ESCURO : COR_BATIDA;
  const i = (niveisAcademia || []).findIndex((n) => n.id === m.proximo?.id);
  if (i > 0) return corDoNivel(i, escuro);
  return (escuro ? COR_NO_ESCURO : COR_DA_META)[m.tipo];
}
