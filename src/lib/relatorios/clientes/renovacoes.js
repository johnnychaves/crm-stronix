// Renovações: os contratos que vencem no período e o que aconteceu com cada um.
// Quem vence, quem renovou e a taxa são da coorte do Operacional (renewalCohort
// e summarizeCohort), com o mesmo dono e a mesma tolerância.
import { renewalCohort, summarizeCohort } from '../../operacional/renewal.js';
import { hasValue, monthlyTicket } from '../../gerencial/scope.js';
import { crmDelta } from '../../crm/metrics.js';
import { calendarDaysBetween, getSafeDateOrNull } from '../../dates.js';
import { applyCut, cutCode, cutLabelOf, fmtDate } from '../leads/base.js';
import {
  nomesDosClientes, linhaDoCliente, passaNosFiltros, cortesDoCliente, porPlano, porConsultor, porProfessor,
  maisCedo, celulasDoCliente, reaisDaPlanilha, diaCurto, COLUNAS_DO_CLIENTE, COLUNAS_DE_QUEM_CUIDA,
} from './comum.js';

export const DESFECHOS = Object.freeze({
  renew: Object.freeze({ cut: 'renovaram', name: 'Renovaram', pill: 'Renovou', tone: 'emerald' }),
  pending: Object.freeze({ cut: 'a-decidir', name: 'A decidir', pill: 'A decidir', tone: 'amber' }),
  wont: Object.freeze({ cut: 'nao-vao', name: 'Não vão renovar', pill: 'Não vai renovar', tone: 'rose' }),
  lapsed: Object.freeze({ cut: 'venceram', name: 'Venceram sem renovar', pill: 'Venceu sem renovar', tone: 'rose' }),
});
const cutDo = (outcome) => cutCode('situacao', DESFECHOS[outcome].cut);

export const RENOVACOES_COLUMNS = Object.freeze([
  ...COLUNAS_DO_CLIENTE,
  Object.freeze({ key: 'venceEm', label: 'Vence em' }),
  Object.freeze({ key: 'porMes', label: 'Por mês' }),
  Object.freeze({ key: 'clienteDesde', label: 'Cliente desde' }),
  Object.freeze({ key: 'ultimoContato', label: 'Último contato' }),
  ...COLUNAS_DE_QUEM_CUIDA,
  Object.freeze({ key: 'situacao', label: 'Situação' }),
  Object.freeze({ key: 'motivo', label: 'Motivo de não renovar' }),
]);

function coorte(ctx, names, { start, end, asOf }, filtro) {
  return renewalCohort(ctx.contracts, { start, end, asOf, graceDays: ctx.graceDays, leadsById: ctx.leadsById, nomeDoMotivo: ctx.nomeDoMotivo })
    .map((x) => {
      const r = linhaDoCliente(x.contract, { ctx, names, ate: ctx.now });
      return {
        ...r,
        outcome: x.outcome,
        motivo: x.reason || '',
        vence: x.contract.plannedEndsAt,
        mensal: hasValue(x.contract) ? monthlyTicket(x.contract) : null,
        contato: getSafeDateOrNull(r.lead?.lastInteractionAt),
      };
    })
    .filter(filtro);
}

const resumo = (rows) => summarizeCohort(rows.map((r) => ({ outcome: r.outcome, owner: r.ownerId })));

// Cada linha das abas: quantos vencem, quantos renovaram e a taxa dos decididos.
const comTaxa = (linhas, rows, campo) => linhas.map((l) => {
  const s = resumo(rows.filter((r) => r[campo] === l.id));
  return { ...l, leads: s.cohort, decided: s.decided, enrolled: s.counts.renew, conv: s.rate };
});

export function ultimoContatoTexto(contato, now) {
  if (!contato) return 'Sem registro';
  const dias = Math.max(0, calendarDaysBetween(contato, now) ?? 0);
  return dias === 0 ? 'hoje' : dias === 1 ? 'há 1 dia' : `há ${dias} dias`;
}

export function renovacoesReport(ctx, { period, cmp = null, userIds = [], planoIds = [], profIds = [], recorte = null }) {
  const names = nomesDosClientes(ctx);
  const filtro = passaNosFiltros({ userIds, planoIds, profIds });
  const futuro = period.start > ctx.now;
  // Quem vence é o período inteiro; o que já se sabe de cada um vai até agora.
  // No comparado, até o mesmo ponto dele (cmp.end), como no Operacional.
  const agora = coorte(ctx, names, { start: period.start, end: period.fullEnd, asOf: ctx.now }, filtro);
  const s = resumo(agora);
  const antes = cmp && !futuro ? resumo(coorte(ctx, names, { start: cmp.start, end: cmp.fullEnd, asOf: cmp.end }, filtro)) : null;

  const cell = (outcome, extra = {}) => ({
    key: cutDo(outcome), name: DESFECHOS[outcome].name, value: s.counts[outcome], tone: DESFECHOS[outcome].tone, ...extra,
  });
  const ultimoDia = new Date(period.fullEnd.getTime() - 1);
  const cells = [
    { key: null, name: 'Vencem no período', value: s.cohort },
    cell('renew', { arrow: true }),
    cell('pending', { note: s.counts.pending === 0 ? '' : period.fullEnd > ctx.now ? `vencem até ${diaCurto(ultimoDia)}` : 'ainda na tolerância' }),
    cell('wont'),
    cell('lapsed'),
  ];
  const rows = agora.map((r) => ({ ...r, cuts: [...cortesDoCliente(r), cutDo(r.outcome)] })).sort(maisCedo('vence'));
  const byOwner = comTaxa(porConsultor(rows, names), rows, 'ownerId');
  const byPlan = comTaxa(porPlano(rows), rows, 'planId');
  const byProf = comTaxa(porProfessor(rows), rows, 'profId');
  const items = [...cells.filter((c) => c.key && c.value > 0), ...byOwner, ...byPlan, ...byProf];
  const { cut, rows: visible } = applyCut(rows, recorte, new Set(items.map((i) => i.key)));

  return {
    total: s.cohort,
    rate: s.rate,
    renewed: s.counts.renew,
    decided: s.decided,
    delta: antes ? crmDelta(s.rate, antes.rate, { kind: 'pp' }) : null,
    futuro,
    cells,
    byOwner,
    byPlan,
    byProf,
    cut,
    cutLabel: cut ? cutLabelOf(cut, items) : null,
    baseTotal: s.cohort,
    // A lista e a planilha cobrem o período inteiro, e não só até agora.
    window: { start: period.start, end: period.fullEnd },
    rows: visible,
    exportColumns: RENOVACOES_COLUMNS,
    exportRows: visible.map((r) => ({
      ...celulasDoCliente(r, ctx.now),
      venceEm: fmtDate(r.vence),
      porMes: reaisDaPlanilha(r.mensal),
      ultimoContato: fmtDate(r.contato),
      situacao: DESFECHOS[r.outcome].pill,
      motivo: r.motivo,
    })),
  };
}
