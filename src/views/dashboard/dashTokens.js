// Tokens e helpers puros do dashboard, fora dos arquivos de componente para
// o Fast Refresh funcionar (react-refresh/only-export-components).

// Sequência de cores da cápsula segmentada dos cards de quebra (sbrk-):
// laranja → azul → navy → cinza → verde, com equivalentes legíveis no dark.
export const BREAKDOWN_PALETTE = [
  'bg-accent-500',
  'bg-brand-600 dark:bg-brand-500',
  'bg-ink-900 dark:bg-slate-400',
  'bg-slate-400 dark:bg-slate-600',
  'bg-success'
];

// Cores das perdas por motivo no CRM: a sequência da cápsula de quebra, com
// violeta no quinto no lugar do verde (verde é matrícula, não perda), mais o
// azul claro para o sexto motivo (LOSS_COLORS do handoff do CRM). No escuro o
// sexto fica mais claro ainda (brand-200), longe do azul do segundo item.
export const LOSS_PALETTE = [...BREAKDOWN_PALETTE.slice(0, 4), 'bg-violet-500 dark:bg-violet-400', 'bg-brand-300 dark:bg-brand-200'];

// Iniciais para os monogramas quadrados do mockup (te-av / opc-av / cf-mono).
export function dashInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// Dinheiro do Gerencial mora em lib/format.js, junto com o resto da
// formatação, e é reexportado aqui para os componentes da tela importarem de
// um lugar só.
export { fmtMoney, fmtMoneyShort } from '../../lib/format.js';
