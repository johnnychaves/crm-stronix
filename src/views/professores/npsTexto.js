// O que as telas da pesquisa de NPS dividem sobre uma nota de 0 a 10: o grupo
// (promotor, neutro ou detrator) e o NPS com sinal.
export const tomDaNota = (n) => (n >= 9 ? 'p' : n >= 7 ? 'n' : 'x');
export const sinal = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0');
