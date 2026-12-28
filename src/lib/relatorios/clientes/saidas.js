// Saídas: quem deixou a base no período, por quê e quanto pagava. São os mesmos
// "Cancelaram" e "Venceram sem renovar" da Base de clientes e do Operacional.
import { baseMovementPeople } from '../../operacional/base.js';
import { vigentesMaisRecentesAt } from '../../metas/medir.js';
import { hasValue, monthlyTicket } from '../../gerencial/scope.js';
import { crmDelta } from '../../crm/metrics.js';
import { applyCut, countRows, cutCode, cutLabelOf, fmtDate } from '../leads/base.js';
import { cutDoGrupo, saiuEm } from './base.js';
import {
  nomesDosClientes, linhaDoCliente, passaNosFiltros, cortesDoCliente, porPlano, porConsultor, porProfessor, porTempo,
  maisRecente, celulasDoCliente, reaisDaPlanilha, COLUNAS_DO_CLIENTE, COLUNAS_DE_QUEM_CUIDA,
} from './comum.js';

export const SEM_MOTIVO = 'Sem motivo registrado';
export const CUT_NOVATOS = cutCode('situacao', 'novatos');
const COMO = Object.freeze({ cancelaram: 'Cancelou', venceram: 'Venceu' });

export const SAIDAS_COLUMNS = Object.freeze([
  ...COLUNAS_DO_CLIENTE,
  Object.freeze({ key: 'motivo', label: 'Motivo' }),
  Object.freeze({ key: 'saiuEm', label: 'Saiu em' }),
  Object.freeze({ key: 'clienteDesde', label: 'Cliente desde' }),
  Object.freeze({ key: 'tempo', label: 'Era cliente há' }),
  Object.freeze({ key: 'porMes', label: 'Pagava por mês' }),
  ...COLUNAS_DE_QUEM_CUIDA,
  Object.freeze({ key: 'comoSaiu', label: 'Como saiu' }),
]);

// O motivo do cancelamento é o do contrato, com o "Outro" dos painéis. Quem
// venceu só tem motivo quando alguém marcou "Não vai renovar".
// O nomeDoMotivo (só na Gestão) junta o motivo antigo com o de hoje.
const motivoDe = (grupo, r, nome = (m) => m) => {
  if (grupo === 'cancelaram') return nome(r.contract.cancelReason || 'Outro');
  return r.lead?.renewalDeclined && r.lead.renewalDeclineReason ? nome(r.lead.renewalDeclineReason) : SEM_MOTIVO;
};

function saidas(ctx, names, janela, filtro) {
  const m = baseMovementPeople(ctx.contracts, janela);
  const de = (grupo) => m.steps[grupo].map(({ contract: c }) => {
    const quando = saiuEm(c);
    const r = linhaDoCliente(c, { ctx, names, ate: quando || janela.end });
    return { ...r, grupo, quando, motivo: motivoDe(grupo, r, ctx.nomeDoMotivo), como: COMO[grupo], mensal: hasValue(c) ? monthlyTicket(c) : 0 };
  }).filter(filtro);
  const rows = [...de('cancelaram'), ...de('venceram')];
  return {
    rows,
    cancelaram: rows.filter((r) => r.grupo === 'cancelaram').length,
    venceram: rows.filter((r) => r.grupo === 'venceram').length,
    novatos: rows.filter((r) => r.tempoId === 'ate-3').length,
  };
}

export function saidasReport(ctx, { period, cmp = null, userIds = [], planoIds = [], profIds = [], recorte = null }) {
  const names = nomesDosClientes(ctx);
  const filtro = passaNosFiltros({ userIds, planoIds, profIds });
  const agora = saidas(ctx, names, period, filtro);
  const antes = cmp ? saidas(ctx, names, cmp, filtro) : null;
  const inicio = vigentesMaisRecentesAt(ctx.contracts, period.start)
    .map((c) => linhaDoCliente(c, { ctx, names, ate: period.start })).filter(filtro).length;
  const delta = (k) => (antes ? crmDelta(agora[k], antes[k]) : null);
  const total = agora.rows.length;

  const cells = [
    { key: cutDoGrupo('cancelaram'), name: 'Cancelaram', value: agora.cancelaram, tone: 'rose', delta: delta('cancelaram'), lowerBetter: true },
    { key: cutDoGrupo('venceram'), name: 'Venceram sem renovar', value: agora.venceram, tone: 'rose', delta: delta('venceram'), lowerBetter: true },
    { key: CUT_NOVATOS, name: 'Tinham menos de 3 meses', value: agora.novatos, delta: delta('novatos'), lowerBetter: true, rule: true },
  ];
  const rows = agora.rows.map((r) => ({
    ...r,
    cuts: [...cortesDoCliente(r), cutDoGrupo(r.grupo), cutCode('motivo', r.motivo), ...(r.tempoId === 'ate-3' ? [CUT_NOVATOS] : [])],
  })).sort(maisRecente('quando'));
  const byReason = countRows(rows, (r) => r.motivo, (id) => id, 'motivo');
  const byPlan = porPlano(rows);
  const byTempo = porTempo(rows);
  const byOwner = porConsultor(rows, names);
  const byProf = porProfessor(rows);
  const items = [...cells.filter((c) => c.value > 0), ...byReason, ...byPlan, ...byTempo, ...byOwner, ...byProf];
  const { cut, rows: visible } = applyCut(rows, recorte, new Set(items.map((i) => i.key)));

  return {
    total,
    inicio,
    pct: inicio > 0 ? Math.round((total / inicio) * 1000) / 10 : null,
    delta: antes ? crmDelta(total, antes.rows.length) : null,
    porMes: rows.reduce((s, r) => s + r.mensal, 0),
    cells,
    byReason,
    byPlan,
    byTempo,
    byOwner,
    byProf,
    cut,
    cutLabel: cut ? cutLabelOf(cut, items) : null,
    baseTotal: total,
    rows: visible,
    exportColumns: SAIDAS_COLUMNS,
    exportRows: visible.map((r) => ({
      ...celulasDoCliente(r, ctx.now),
      motivo: r.motivo,
      saiuEm: fmtDate(r.quando),
      tempo: r.tempo,
      porMes: reaisDaPlanilha(r.mensal),
      comoSaiu: r.como,
    })),
  };
}
