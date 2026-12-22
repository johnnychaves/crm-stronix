// O que as telas da pesquisa de NPS dividem sobre uma nota de 0 a 10: o grupo
// (promotor, neutro ou detrator), as cores e o NPS com sinal.
export const tomDaNota = (n) => (n >= 9 ? 'p' : n >= 7 ? 'n' : 'x');
export const COR_TEXTO = {
  p: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200',
  n: 'bg-amber-50 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200',
  x: 'bg-rose-50 text-rose-800 dark:bg-rose-400/15 dark:text-rose-200',
};
export const sinal = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0');
