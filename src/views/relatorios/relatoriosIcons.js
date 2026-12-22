import { CalendarCheck, CalendarClock, CalendarX, CircleAlert, CirclePause, GraduationCap, HandCoins, Lock, LogOut, RefreshCw, TrendingDown, TrendingUp, UserCheck, UserPlus, Users, Wallet } from 'lucide-react';

// O ícone de cada grupo da lista. O de Clientes é o mesmo do item Clientes do menu.
export const RELATORIOS_GROUP_ICONS = Object.freeze({ leads: Users, clientes: GraduationCap, financeiro: Wallet });

// O ícone de cada relatório, pelo id do submenu (src/lib/relatoriosRail.js).
// A lista ao lado e a apresentação do balão "Novo" usam os mesmos.
export const RELATORIOS_ICONS = Object.freeze({
  entrada: UserPlus,
  conversao: TrendingUp,
  'visitas-e-aulas': CalendarCheck,
  perdas: TrendingDown,
  parados: CirclePause,
  base: UserCheck,
  renovacoes: RefreshCw,
  saidas: LogOut,
  'sem-vir': CalendarX,
  bloqueados: Lock,
  recebimentos: HandCoins,
  inadimplencia: CircleAlert,
  'a-receber': CalendarClock,
});

// A cor do que cada relatório mede, no fundo do ícone (desenho C do mockup
// 2026-10-15-relatorios-menu-lateral.html): o par 700 no claro e 300 no
// escuro, como o GREEN_TEXT.
const GREEN = 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300';
const BLUE = 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300';
const AMBER = 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300';
const ROSE = 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300';
export const RELATORIOS_TONES = Object.freeze({
  entrada: BLUE,
  conversao: GREEN,
  'visitas-e-aulas': GREEN,
  perdas: ROSE,
  parados: AMBER,
  base: BLUE,
  renovacoes: GREEN,
  saidas: ROSE,
  'sem-vir': AMBER,
  bloqueados: ROSE,
  recebimentos: GREEN,
  inadimplencia: ROSE,
  'a-receber': BLUE,
});
