// O topo do painel Operacional: as duas metas do mês e os quatro números, com as
// frases. As duas telas usam estas contas (OperacionalDashboard, no Stronilead,
// e OperacionalGestao, na STRONIX Gestão), então o número é sempre o mesmo.
import { fmtNum } from '../format.js';
import { deltaOf } from './metrics.js';
import { goalAxis, goalRows } from './view.js';

const plural = (n, one, many) => `${fmtNum(n)} ${n === 1 ? one : many}`;
// O tasksByType já traz o total dos tipos; somar os valores contaria dobrado.
const sumTasks = (t) => (t ? t.total : null);

export function topoDoOperacional({ cur, cmp, team, compareOn, person, personName }) {
  const d = (a, b, kind) => (compareOn ? deltaOf(a, b, { kind }) : null);
  const running = cur.running;
  const axis = goalAxis(cur.metaDays);
  const rows = goalRows({ rows: team, metaDays: cur.metaDays });

  const lateN = running && cur.late ? (person ? (cur.late.byUser.get(person) ?? 0) : cur.late.total) : null;
  const tasksTotal = sumTasks(cur.tasks);
  const when = running ? 'hoje' : 'no fim do mês';
  const tape = [
    {
      key: 'active', label: 'Clientes ativos', goodUp: true,
      help: `Pessoas com contrato vigente ${when}. Quem está trancado conta à parte.`,
      value: cur.base.active != null ? fmtNum(cur.base.active) : '—',
      delta: d(cur.base.active, cmp?.base.active, 'count'),
      sub: person ? 'base da academia, não da carteira'
        : cur.base.known ? (cur.base.locked > 0 ? `${plural(cur.base.locked, 'trancado', 'trancados')} à parte` : 'nenhum trancado') : 'sem contratos ainda'
    },
    {
      key: 'renew', label: 'Taxa de renovação', goodUp: true,
      help: 'Renovados ÷ contratos que já tiveram desfecho: renovou, não vai renovar ou venceu sem renovar. Quem venceu e ainda está na tolerância fica de fora até decidir.',
      value: cur.renewal.rate != null ? `${cur.renewal.rate}%` : '—',
      delta: d(cur.renewal.rate, cmp?.renewal.rate, 'pp'),
      sub: `${fmtNum(cur.renewal.counts.renew)} de ${fmtNum(cur.renewal.decided)} com desfecho`
    },
    {
      key: 'tasks', label: 'Tarefas concluídas', goodUp: true,
      help: 'Tarefas da Meta Diária marcadas como feitas no mês. Cada pessoa conta uma tarefa de cada tipo por lead e por dia.',
      value: tasksTotal != null ? fmtNum(tasksTotal) : '—',
      delta: d(tasksTotal, sumTasks(cmp?.tasks), 'count'),
      sub: 'tarefas da Meta no mês'
    },
    {
      key: 'late', label: 'Atrasados', flag: running ? 'agora' : null,
      help: 'Contatos que passaram da data sem retorno. É um retrato de agora e não existe para mês fechado.',
      value: lateN != null ? fmtNum(lateN) : '—',
      tone: lateN > 0 ? 'bad' : null,
      delta: null,
      sub: running ? 'contatos sem retorno hoje' : 'só no mês em andamento'
    }
  ];

  const personFirst = person ? (String(personName || '').trim().split(/\s+/)[0] || 'Sem nome') : null;

  const meta = cur.meta || cur.metaHidden ? {
    pct: cur.meta?.pct ?? null,
    done: cur.meta?.done ?? 0,
    total: cur.meta?.total ?? 0,
    hidden: cur.metaHidden && !cur.meta,
    person: Boolean(person),
    delta: d(cur.meta?.pct, cmp?.meta?.pct, 'pp')
  } : null;
  const prosp = cur.prosp ? { ...cur.prosp, delta: d(cur.prosp.pct, cmp?.prosp?.pct, 'pp') } : null;

  return { d, running, axis, rows, meta, prosp, tape, personFirst };
}

// O número da Meta diária e a frase que o explica.
export function textoDaMeta(meta) {
  return {
    valor: meta?.pct != null ? `${meta.pct}%` : '—',
    frase: meta?.hidden ? 'indisponível'
      : meta?.pct != null ? `${fmtNum(meta.done)} de ${fmtNum(meta.total)} ${meta.person ? 'dias batidos' : 'dias-pessoa batidos'}` : null
  };
}

// O número da Meta de prospecção e a frase. Desligada é o alvo 0 no cadastro.
export function textoDaProspeccao(prosp, running) {
  const desligada = Boolean(prosp && !prosp.on);
  return {
    desligada,
    valor: desligada ? 'Desligada' : prosp?.pct != null ? `${prosp.pct}%` : '—',
    frase: desligada ? 'alvo 0 no cadastro'
      : !prosp ? null
        : !running ? `${fmtNum(prosp.done)} de ${fmtNum(prosp.target)} ações até o fim do mês`
          : prosp.target > 0 ? `${fmtNum(prosp.done)} ações até hoje, alvo de ${fmtNum(prosp.target)} até ontem`
            : `${fmtNum(prosp.done)} ${prosp.done === 1 ? 'ação' : 'ações'} hoje`
  };
}

// O resultado da linha de uma pessoa, por extenso, para o leitor de tela.
export function falaDaMeta(r) {
  const m = r.meta;
  return m && m.pct != null ? `${r.name}: bateu a meta em ${fmtNum(m.done)} de ${fmtNum(m.total)} dias, ${m.pct}%` : `${r.name}: meta sem número`;
}

export function falaDaProspeccao(r) {
  const p = r.prosp;
  return !p ? `${r.name}: prospecção sem número`
    : !p.on ? `${r.name}: prospecção desligada`
      : p.pct == null ? `${r.name}: prospecção sem número` : `${r.name}: ${p.pct}% do alvo de prospecção`;
}

// A barra mais alta da prospecção, numa escala só para todas as linhas: a barra
// de um compara com a do outro.
export const escalaDaProspeccao = (rows) => Math.max(1, ...rows.flatMap((r) => (r.prosp?.on ? [r.prosp.dailyTarget * 1.6, ...r.prosp.cells.map((c) => c.value || 0)] : [])));

export const dicaDaProspeccao = (cell, target, name) => {
  const v = cell.value || 0;
  return `${name}, dia ${cell.day}: ${fmtNum(v)} ${v === 1 ? 'ação' : 'ações'}${cell.state === 'today' ? ' até agora' : ''} (alvo ${fmtNum(target)})`;
};

export const dicaDaMeta = (cell, name) => (cell.state === 'today'
  ? `${name}, hoje: ${cell.hit ? 'já bateu' : 'ainda não bateu'}`
  : `${name}, dia ${cell.day}: ${cell.hit ? 'bateu' : 'não bateu'}`);

// A escala da linha dos clientes ativos: os degraus do eixo e onde ele começa.
const NICE = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
export function eixoDaBase(vals) {
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const step = NICE.find((s) => (max - min) / s <= 4) || 10000;
  // A base nunca é negativa: com tudo zerado, o eixo começa em 0, e não em -1.
  const lo = Math.max(0, Math.floor(min / step) * step - (min % step === 0 ? step : 0));
  const hi = Math.ceil(max / step) * step + (max % step === 0 ? step : 0);
  const grid = [];
  for (let g = lo; g <= hi; g += step) grid.push(g);
  return { lo, hi, grid };
}
