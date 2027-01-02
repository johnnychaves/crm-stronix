// Base de clientes: quem é cliente no fim do período e o que mudou nele. Os
// números são os da "A base no mês" do Operacional (baseMovementPeople), aqui
// com a lista de quem está em cada um.
import { baseMovementPeople, contractStateAt } from '../../operacional/base.js';
import { vigentesMaisRecentesAt } from '../../metas/medir.js';
import { crmDelta } from '../../crm/metrics.js';
import { getSafeDateOrNull } from '../../dates.js';
import { plural } from '../../crm/format.js';
import { applyCut, cutCode, cutLabelOf, fmtDate } from '../leads/base.js';
import {
  nomesDosClientes, linhaDoCliente, passaNosFiltros, cortesDoCliente, porPlano, porConsultor, porProfessor, porTempo, porNome,
  maisRecente, diaCurto, celulasDoCliente, COLUNAS_DO_CLIENTE, COLUNAS_DE_QUEM_CUIDA,
} from './comum.js';

export const GRUPOS_DA_BASE = Object.freeze({
  entraram: Object.freeze({ name: 'Entraram', pill: 'Novo em' }),
  voltaram: Object.freeze({ name: 'Voltaram', pill: 'Voltou em' }),
  cancelaram: Object.freeze({ name: 'Cancelaram', pill: 'Cancelou em' }),
  venceram: Object.freeze({ name: 'Venceram sem renovar', pill: 'Venceu em' }),
  trancados: Object.freeze({ name: 'Trancados', pill: 'Volta em' }),
});
export const cutDoGrupo = (grupo) => cutCode('situacao', grupo);

export const BASE_COLUMNS = Object.freeze([
  ...COLUNAS_DO_CLIENTE,
  Object.freeze({ key: 'contratoAte', label: 'Contrato até' }),
  Object.freeze({ key: 'clienteDesde', label: 'Cliente desde' }),
  Object.freeze({ key: 'tempo', label: 'Cliente há' }),
  ...COLUNAS_DE_QUEM_CUIDA,
  Object.freeze({ key: 'situacao', label: 'Situação' }),
]);

/** O dia em que a pessoa saiu da base: o do cancelamento, quando veio antes do fim, ou o do vencimento. */
export const saiuEm = (c) => (c.cancelledAt && (!c.endsAt || c.cancelledAt < c.endsAt || c.pauses?.some((p) => p.to == null)) ? c.cancelledAt : c.endsAt);

// A volta do trancado: a marcada, ou a que já aconteceu, no mês fechado.
function voltaDoTrancado(c, instante) {
  const pausa = (c.pauses || []).find((p) => p.from <= instante && (p.to == null || p.to > instante));
  if (pausa?.to) return pausa.to;
  return c.voltaDia ? getSafeDateOrNull(`${c.voltaDia}T12:00:00`) : null;
}

export function situacaoTexto(r) {
  if (r.grupo === 'trancados') return r.quando ? `Volta em ${diaCurto(r.quando)}` : 'Trancado';
  const g = GRUPOS_DA_BASE[r.grupo];
  return g ? `${g.pill} ${diaCurto(r.quando)}` : 'Ativo';
}

function gente(ctx, names, janela, filtro) {
  const m = baseMovementPeople(ctx.contracts, janela);
  const fim = new Date(janela.end.getTime() - 1);
  const linha = (c, grupo, quando, ate = fim) => ({ ...linhaDoCliente(c, { ctx, names, ate }), grupo, quando, fim: c.endsAt });
  const passo = (id, quando) => m.steps[id].map(({ contract: c }) => linha(c, id, quando(c), quando(c) || fim)).filter(filtro);
  const entraram = passo('entraram', (c) => c.startsAt);
  const voltaram = passo('voltaram', (c) => c.startsAt);
  const chegou = new Map([...entraram, ...voltaram].map((r) => [r.contract.personKey, r]));
  const ativos = vigentesMaisRecentesAt(ctx.contracts, fim).map((c) => {
    const novo = chegou.get(c.personKey);
    return linha(c, novo?.grupo || 'ativos', novo?.quando || null);
  }).filter(filtro);
  const trancado = new Map();
  (ctx.contracts || []).forEach((c) => {
    if (m.endStates.get(c.personKey) === 'trancado' && !trancado.has(c.personKey) && contractStateAt(c, fim) === 'trancado') trancado.set(c.personKey, c);
  });
  return {
    m,
    ativos,
    entraram,
    voltaram,
    cancelaram: passo('cancelaram', saiuEm),
    venceram: passo('venceram', saiuEm),
    trancados: [...trancado.values()].map((c) => linha(c, 'trancados', voltaDoTrancado(c, fim))).filter(filtro),
    // Com filtro, o "eram N" segue o mesmo filtro: a carteira de hoje do
    // consultor e o professor de hoje, sobre quem era cliente no começo.
    eram: vigentesMaisRecentesAt(ctx.contracts, janela.start).map((c) => linha(c, 'ativos', null)).filter(filtro),
    fora: ['importados', 'recebidos', 'transferiram', 'destrancaram', 'trancaram']
      .reduce((o, id) => ({ ...o, [id]: m.steps[id].map(({ contract: c }) => linha(c, id, null)).filter(filtro).length }), {}),
  };
}

// O que mudou a base e não está nas células: sem isso, a conta do topo parece
// não fechar.
export function textoDoQueFicouFora(f) {
  const partes = [
    f.destrancaram && plural(f.destrancaram, 'voltou de trancamento', 'voltaram de trancamento'),
    f.trancaram && plural(f.trancaram, 'trancou', 'trancaram'),
    f.importados && plural(f.importados, 'veio pela importação', 'vieram pela importação'),
    f.recebidos && plural(f.recebidos, 'recebeu contrato por transferência', 'receberam contrato por transferência'),
    f.transferiram && plural(f.transferiram, 'passou o contrato para outra pessoa', 'passaram o contrato para outra pessoa'),
  ].filter(Boolean);
  if (!partes.length) return null;
  const lista = partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`;
  return `Também mudaram a base no período: ${lista}.`;
}

export function baseReport(ctx, { period, cmp = null, userIds = [], planoIds = [], profIds = [], recorte = null }) {
  const names = nomesDosClientes(ctx);
  const filtro = passaNosFiltros({ userIds, planoIds, profIds });
  const agora = gente(ctx, names, period, filtro);
  const antes = cmp ? gente(ctx, names, cmp, filtro) : null;
  const celula = (id, extra = {}) => ({
    key: cutDoGrupo(id), name: GRUPOS_DA_BASE[id].name, value: agora[id].length, ...extra,
  });
  const delta = (id) => (antes ? crmDelta(agora[id].length, antes[id].length) : null);
  const cells = [
    celula('entraram', { tone: 'emerald', delta: delta('entraram') }),
    celula('voltaram', { tone: 'emerald', delta: delta('voltaram') }),
    celula('cancelaram', { tone: 'rose', delta: delta('cancelaram'), lowerBetter: true }),
    celula('venceram', { tone: 'rose', delta: delta('venceram'), lowerBetter: true }),
    celula('trancados', { tone: 'amber', rule: true }),
  ];
  const byPlan = porPlano(agora.ativos);
  const byOwner = porConsultor(agora.ativos, names);
  const byProf = porProfessor(agora.ativos);
  const byTempo = porTempo(agora.ativos);
  const items = [...cells, ...byPlan, ...byOwner, ...byProf, ...byTempo];

  const grupo = cells.find((c) => c.key === recorte && c.value > 0) ? recorte.slice('situacao:'.length) : null;
  const doGrupo = grupo && [...agora[grupo]].sort(grupo === 'trancados' ? porNome : maisRecente('quando'));
  const ativos = agora.ativos.map((r) => ({ ...r, cuts: cortesDoCliente(r) })).sort(porNome);
  const { cut, rows } = grupo
    ? { cut: recorte, rows: doGrupo }
    : applyCut(ativos, recorte, new Set([...byPlan, ...byOwner, ...byProf, ...byTempo].map((i) => i.key)));

  return {
    total: agora.ativos.length,
    inicio: agora.eram.length,
    delta: crmDelta(agora.ativos.length, agora.eram.length),
    cells,
    fora: textoDoQueFicouFora(agora.fora),
    byPlan,
    byOwner,
    byProf,
    byTempo,
    cut,
    cutLabel: cut ? cutLabelOf(cut, items) : null,
    baseTotal: agora.ativos.length,
    // O grupo não é um pedaço dos ativos: quem cancelou já não está neles.
    grupo: Boolean(grupo),
    rows,
    exportColumns: BASE_COLUMNS,
    exportRows: rows.map((r) => ({
      ...celulasDoCliente(r, ctx.now),
      contratoAte: fmtDate(r.grupo === 'cancelaram' ? r.quando : r.fim),
      tempo: r.tempo,
      situacao: situacaoTexto(r),
    })),
  };
}
