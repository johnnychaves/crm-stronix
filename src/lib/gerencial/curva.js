// As contas da curva de venda acumulada do Gerencial, as mesmas nas duas telas
// (SalesCurve, no Stronilead, e CurvaDaVenda, na Gestão). Cada uma só desenha.
import { fmtMoney } from '../format.js';

// Teto do eixo: o maior valor, arredondado para cima em degraus de 50 mil.
function niceMax(max) {
  const step = max > 200000 ? 100000 : 50000;
  return Math.max(step, Math.ceil(max / step) * step);
}

export function contasDaCurva({ days, cur, prev, prevAtCut = null, cutDay, curName, prevName }) {
  const curVals = cur || [];
  // A linha do mês comparado passa pelo mesmo ponto do marcador.
  // O eixo é o do mês exibido: o comparado mais longo (outubro contra
  // novembro) para no último dia dele, e o mais curto (fevereiro contra março)
  // para no último dia que tem. O ponto do marcador é o da pílula (prevAtCut).
  const prevDays = (prev || []).slice(0, days);
  const prevAt = Math.min(cutDay, prevDays.length) - 1;
  const prevVals = prevDays.map((v, i) => (i === prevAt && prevAtCut != null ? prevAtCut : v));
  const top = niceMax(Math.max(1, ...curVals.filter((v) => v != null), ...prevVals.filter((v) => v != null)));
  const lastCur = curVals[cutDay - 1] ?? 0;
  const lastPrev = prev ? prevVals[prevAt] : null;
  const dayTicks = [1, 5, 10, 15, 20, 25, 30].filter((d) => d <= days);
  const closed = cutDay >= days;
  const upTo = closed ? 'no mês' : `até o dia ${cutDay}`;
  const summary = `Venda acumulada em ${curName}: ${fmtMoney(lastCur)} ${upTo}.${prev ? ` ${prevName}: ${fmtMoney(lastPrev ?? 0)} ${closed ? 'no mês' : 'no mesmo dia'}.` : ''}`;
  return { curVals, prevVals, prevAt, top, lastCur, lastPrev, dayTicks, closed, summary };
}
