// A ponte entre o metricsOf e as props dos componentes da tela Gerencial.
//
// Mora aqui, e não dentro da view, porque é onde mora o erro silencioso: um
// campo com nome trocado não quebra nada, só apaga uma linha da tela. Sendo
// função pura, o teste renderiza a tela inteira a partir de contratos de
// mentira e confere o número que aparece (gerencial.dashboard.test.js).
import { fmtMoney } from '../format.js';
import { monthLabel } from '../operacional/month.js';
import { emptyMonth } from './texts.js';

// A mesma régua do SMALL_BASE de src/lib/crm/metrics.js.
const SMALL_BASE = 10;

const textOf = ({ title, body }) => ({ title, text: body });

// A pílula do herói mostra a variação em porcentagem e a linha de base diz de
// onde ela saiu. Mês comparado sem venda não vira "infinito por cento": a
// pílula fica "sem base" e a linha de base continua.
export function soldDelta(cur, cmp, { comparing }) {
  if (!comparing || !cmp) return null;
  const cmpName = monthLabel(cmp.monthKey, { capitalized: false, withYear: false });
  const baseline = `${fmtMoney(cmp.sold.sold)} em ${cmp.sold.count} ${cmp.sold.count === 1 ? 'contrato' : 'contratos'} ${cur.running ? `nos mesmos dias de ${cmpName}` : `em ${cmpName}`}`;
  if (!(cmp.sold.sold > 0)) return { none: true, text: 'sem base', baseline, name: cmpName };
  const pct = Math.round(((cur.sold.sold - cmp.sold.sold) / cmp.sold.sold) * 100);
  // Igual vira pílula neutra, como o "igual" das outras linhas: "▲ 0%" verde dizia alta.
  if (pct === 0) return { none: true, text: `igual a ${cmpName}`, baseline, name: cmpName };
  return { up: pct > 0, text: `${Math.abs(pct)}%`, baseline, name: cmpName };
}

// Variação de uma linha contra a mesma linha do mês comparado. `lowerBetter`
// vira o tom: saída que cresce é ruim. Sem base no mês comparado, "novo" (e
// nada, se também não vendeu agora). Sem comparação, null.
// Com `count`, a contagem comparada com menos de 10 (SMALL_BASE, a régua do
// CRM e dos Relatórios) sai em número: de 1 para 3 é "+2", e não "200%".
export function pctDelta(cur, prev, { lowerBetter = false, baseline, count = false } = {}) {
  if (prev == null) return null;
  if (!(prev > 0)) return cur > 0 ? { tone: 'quiet', text: 'novo', baseline } : null;
  if (count && prev < SMALL_BASE) {
    const d = cur - prev;
    if (d === 0) return { tone: 'quiet', text: 'igual', baseline };
    return { up: d > 0, tone: (d > 0) !== lowerBetter ? 'good' : 'bad', text: `${d > 0 ? '+' : '−'}${Math.abs(d)}`, baseline };
  }
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (pct === 0) return { tone: 'quiet', text: 'igual', baseline };
  const up = pct > 0;
  return { up, tone: up !== lowerBetter ? 'good' : 'bad', text: `${Math.abs(pct)}%`, baseline };
}

// Variação em pontos percentuais, para taxa (churn). Mesmo formato do
// pctDelta; `lowerBetter` diz que subir é ruim.
export function ppDelta(cur, prev, { lowerBetter = false, baseline } = {}) {
  if (cur == null || prev == null) return null;
  const d = Math.round((cur - prev) * 10) / 10;
  if (d === 0) return { tone: 'quiet', text: 'igual', baseline };
  const up = d > 0;
  return { up, tone: up !== lowerBetter ? 'good' : 'bad', text: `${Math.abs(d).toLocaleString('pt-BR')} p.p.`, baseline };
}

// Planos e origem entram no gráfico pelo VALOR vendido: a grandeza é dinheiro
// e a contagem de vendas vira a dica da fatia. `prevOf` devolve o valor do
// mesmo nome no mês comparado.
const breakdown = (rows, total, deltaOf) => ({
  items: (rows || []).map((r) => ({ id: r.id, name: r.name, count: r.value, times: r.count, delta: deltaOf ? deltaOf(r) : null })),
  total
});

export function dashboardProps({ cur, cmp, cmpFull = null, comparing, roleOf = () => null }) {
  const on = Boolean(comparing && cmp);
  const curve = cur.curve || [];
  const cutDay = curve.filter((v) => v != null).length;
  // Mês em andamento compara os mesmos dias do outro mês (pró-rata), e a dica
  // de cada linha diz a base com essa frase.
  const cmpName = on ? monthLabel(cmp.monthKey, { capitalized: false, withYear: false }) : '';
  const vs = cur.running ? `nos mesmos dias de ${cmpName}` : `em ${cmpName}`;
  const moneyDelta = (value, prev) => (on ? pctDelta(value, prev ?? 0, { baseline: `${fmtMoney(prev ?? 0)} ${vs}` }) : null);
  const byKey = (rows, key, pick) => new Map((rows || []).map((r) => [r[key], pick(r)]));

  const prevMix = on ? byKey(cmp.sold.mix, 'type', (r) => r.value) : null;
  const prevSellers = on ? byKey(cmp.sellers, 'id', (r) => r.value) : null;
  const prevPlans = on ? byKey(cmp.plans, 'id', (r) => r.value) : null;
  const prevSources = on ? byKey(cmp.sources, 'id', (r) => r.value) : null;
  const prevExits = on ? byKey(cmp.exits.items, 'kind', (r) => r.count) : null;

  return {
    // O topo: o vendido contado dia a dia contra o mês comparado inteiro. O
    // mês comparado vem sem corte (cmpFull), para a linha pontilhada seguir
    // até o fim e o marcador cair no mesmo dia do mês exibido.
    period: { monthName: monthLabel(cur.monthKey, { capitalized: false, withYear: false }), running: Boolean(cur.running), day: cutDay },
    curve: {
      days: curve.length,
      cur: curve,
      cutDay,
      prev: on && cmpFull ? cmpFull.curve : null,
      // O que o mês comparado tinha vendido no mesmo momento: a base da pílula.
      // Com o mês em andamento ela é menor que o acumulado do dia inteiro, e o
      // marcador da curva precisa dizer o mesmo número que a pílula.
      prevAtCut: on ? cmp.sold.sold : null,
      prevName: cmpName
    },
    sold: {
      mix: cur.sold.mix.map((m) => ({ ...m, delta: moneyDelta(m.value, prevMix?.get(m.type)) })),
      discount: { pct: cur.sold.discPct, abs: cur.sold.discAbs, prevPct: on ? cmp.sold.discPct : null },
      clawback: { count: cur.sold.clawCount, value: cur.sold.clawValue },
      delta: soldDelta(cur, cmp, { comparing })
    },
    wallet: {
      count: cur.wallet.count,
      monthly: cur.wallet.monthly,
      ticket: cur.wallet.ticket,
      lockedCount: cur.wallet.lockedCount
    },
    risk: {
      horizon: cur.risk.horizon,
      walletMonthly: cur.wallet.monthly,
      lapsedCount: cur.risk.expired.count
    },
    churn: {
      pct: cur.churn.pct,
      exits: cur.churn.exits,
      base: cur.churn.base,
      delta: on
        ? ppDelta(cur.churn.pct, cmp.churn.pct, {
          lowerBetter: true,
          baseline: cmp.churn.pct == null ? undefined : `${cmp.churn.pct.toLocaleString('pt-BR')}% ${vs}`
        })
        : null
    },
    exits: {
      items: cur.exits.items.map((e) => {
        const prev = prevExits?.get(e.kind) ?? 0;
        return {
          ...e,
          delta: on ? pctDelta(e.count, prev, { lowerBetter: true, count: true, baseline: `${prev} ${prev === 1 ? 'contrato' : 'contratos'} ${vs}` }) : null
        };
      })
    },
    sellers: {
      rows: cur.sellers.map((r) => ({ ...r, role: roleOf(r.id), delta: moneyDelta(r.value, prevSellers?.get(r.id)) }))
    },
    plans: breakdown(cur.plans, cur.sold.sold, on ? (r) => moneyDelta(r.value, prevPlans.get(r.id)) : null),
    sources: breakdown(cur.sources, cur.sold.sold, on ? (r) => moneyDelta(r.value, prevSources.get(r.id)) : null),
    flags: cur.flags,
    texts: { emptyMonth: textOf(emptyMonth()) }
  };
}

// Porcentagens inteiras que somam 100: arredonda para baixo e dá o ponto que
// falta às maiores sobras. Arredondar cada uma sozinha dava 99% ou 101%.
export function sharesOf(values) {
  const total = values.reduce((s, v) => s + (Number(v) || 0), 0);
  if (!(total > 0)) return values.map(() => 0);
  const raw = values.map((v) => ((Number(v) || 0) / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((s, v) => s + v, 0);
  raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => {
    if (left > 0) { out[i] += 1; left -= 1; }
  });
  return out;
}
