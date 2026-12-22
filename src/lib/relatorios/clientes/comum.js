// O que os relatórios de Clientes dividem: quem é o consultor, o professor e o
// plano de cada linha, os filtros da barra, o tempo de casa e os números do
// topo. Puro. Quem entrou, quem saiu e quem renovou são contas do Operacional
// (operacional/base.js e renewal.js): aqui ninguém decide isso de novo.
import { getSafeDateOrNull, calendarDaysBetween } from '../../dates.js';
import { neverTookEffect } from '../../contracts.js';
import { fmtDate, contactCells, CONTACT_COLUMNS, countRows, cutCode, namesOf } from '../leads/base.js';
import { fmtNum } from '../../format.js';
import { ownerOf } from '../../operacional/renewal.js';
import { indexContracts } from '../../operacional/base.js';
import { dayKeyOf } from '../../operacional/month.js';

export const SEM_PLANO = 'sem-plano';
export const SEM_PROFESSOR = 'sem-professor';

// As faixas do tempo de casa, em meses completos. O id vai para o recorte do
// endereço e nunca muda.
export const FAIXAS_DE_TEMPO = Object.freeze([
  Object.freeze({ id: 'ate-3', name: 'Menos de 3 meses', ate: 3 }),
  Object.freeze({ id: '3-a-6', name: '3 a 6 meses', ate: 6 }),
  Object.freeze({ id: '6-a-12', name: '6 a 12 meses', ate: 12 }),
  Object.freeze({ id: '12-a-24', name: '1 a 2 anos', ate: 24 }),
  Object.freeze({ id: 'mais-24', name: 'Mais de 2 anos', ate: Infinity }),
]);

const mesesCompletos = (desde, ate) => Math.max(0,
  (ate.getFullYear() - desde.getFullYear()) * 12 + ate.getMonth() - desde.getMonth() - (ate.getDate() < desde.getDate() ? 1 : 0));

export const faixaDoTempo = (meses) => FAIXAS_DE_TEMPO.find((f) => meses < f.ate);
export const tempoTexto = (desde, ate) => {
  if (!desde) return '';
  const meses = mesesCompletos(desde, ate);
  if (meses < 1) {
    const dias = Math.max(0, calendarDaysBetween(desde, ate) ?? 0);
    return dias === 1 ? '1 dia' : `${dias} dias`;
  }
  if (meses < 12) return meses === 1 ? '1 mês' : `${meses} meses`;
  const anos = Math.floor(meses / 12);
  const resto = meses % 12;
  const a = anos === 1 ? '1 ano' : `${anos} anos`;
  return resto ? `${a} e ${resto === 1 ? '1 mês' : `${resto} meses`}` : a;
};

// O tempo de casa de uma linha: a faixa do recorte e o texto da lista.
export const tempoDeCasa = (desde, ate) => ({
  tempoId: desde ? faixaDoTempo(mesesCompletos(desde, ate)).id : 'sem-data',
  tempo: tempoTexto(desde, ate) || 'Sem data',
});

/** Os nomes que os relatórios de Clientes usam: consultor, plano, professor e desde quando a pessoa é cliente. */
export function nomesDosClientes(ctx) {
  const team = namesOf(ctx);
  const planos = new Map((ctx.planos || []).map((p) => [p.id, p.name || 'Plano sem nome']));
  const profs = new Map((ctx.professores || []).map((p) => [p.id, p.name || 'Sem nome']));
  const { byPerson } = indexContracts(ctx.contracts);
  const planId = (c) => c.planId || (c.planName ? c.planName : SEM_PLANO);
  // O nome gravado no contrato segue valendo quando o plano saiu do catálogo.
  const nomesGravados = new Map();
  (ctx.contracts || []).forEach((c) => { if (c.planId && c.planName) nomesGravados.set(c.planId, c.planName); });
  return {
    ...team,
    planId,
    planName: (id) => (id === SEM_PLANO ? 'Sem plano' : planos.get(id) || nomesGravados.get(id) || id),
    profId: (lead) => lead?.professorId || SEM_PROFESSOR,
    profName: (id, lead = null) => (id === SEM_PROFESSOR ? 'Sem professor' : profs.get(id) || lead?.professorName || 'Professor excluído'),
    // A primeira matrícula: o clienteSince do cadastro ou, sem ele, o início do
    // contrato mais antigo que valeu.
    desde: (key, lead) => getSafeDateOrNull(lead?.clienteSince)
      || (byPerson.get(key) || []).find((c) => c.startsAt && !neverTookEffect(c))?.startsAt
      || null,
  };
}

/**
 * O que toda linha de cliente tem, venha de qual relatório vier.
 *
 * @param {object} c O contrato que explica a linha.
 * @param {object} p
 * @param {object} p.names O retorno de nomesDosClientes.
 * @param {Date} p.ate O instante em que o tempo de casa é medido.
 */
export function linhaDoCliente(c, { ctx, names, ate }) {
  const lead = ctx.leadsById?.get(c.leadId) || null;
  const ownerId = names.ownerKey({ consultantId: ownerOf(c, ctx.leadsById) });
  const planId = names.planId(c);
  const profId = names.profId(lead);
  const desde = names.desde(c.personKey, lead);
  return {
    id: c.id,
    leadId: c.leadId || null,
    lead,
    contract: c,
    name: lead?.name || c.leadName || 'Sem nome',
    ownerId,
    owner: names.ownerLabel(lead?.consultantId ? lead : c),
    planId,
    plan: names.planName(planId),
    profId,
    prof: names.profName(profId, lead),
    desde,
    ...tempoDeCasa(desde, ate),
  };
}

/** Os filtros da barra. Lista vazia é todo mundo. */
export const passaNosFiltros = ({ userIds = [], planoIds = [], profIds = [] }) => (r) =>
  (!userIds.length || userIds.includes(r.ownerId))
  && (!planoIds.length || planoIds.includes(r.planId))
  && (!profIds.length || profIds.includes(r.profId));

export const cortesDoCliente = (r) => [
  cutCode('plano', r.planId), cutCode('consultor', r.ownerId), cutCode('professor', r.profId), cutCode('tempo', r.tempoId),
];

export const nomeDe = (rows, id, valor) => {
  const map = new Map(rows.map((r) => [r[id], r[valor]]));
  return (k) => map.get(k) || k;
};

export const porPlano = (rows) => countRows(rows, (r) => r.planId, nomeDe(rows, 'planId', 'plan'), 'plano');
export const porProfessor = (rows) => countRows(rows, (r) => r.profId, nomeDe(rows, 'profId', 'prof'), 'professor');
export const porConsultor = (rows, names) => countRows(rows, (r) => r.ownerId, names.ownerName, 'consultor', (id) => ({ note: names.ownerNote(id) }));

// O tempo de casa fica na ordem das faixas, e não do maior para o menor.
export function porTempo(rows, valorDe) {
  const ordem = [...FAIXAS_DE_TEMPO.map((f) => f.id), 'sem-data'];
  const nomes = new Map([...FAIXAS_DE_TEMPO.map((f) => [f.id, f.name]), ['sem-data', 'Sem data']]);
  return countRows(rows, (r) => r.tempoId, (id) => nomes.get(id), 'tempo', undefined, valorDe)
    .sort((a, b) => ordem.indexOf(a.id) - ordem.indexOf(b.id));
}

export const porNome = (a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id);
export const maisRecente = (campo) => (a, b) => (b[campo]?.getTime?.() ?? 0) - (a[campo]?.getTime?.() ?? 0) || porNome(a, b);
export const maisCedo = (campo) => (a, b) => (a[campo]?.getTime?.() ?? 0) - (b[campo]?.getTime?.() ?? 0) || porNome(a, b);

export const reaisInteiros = (v) => `R$ ${fmtNum(Math.round(v))}`;
export const reais = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ');
// Na planilha o valor vai como número com vírgula, para o Excel somar.
export const reaisDaPlanilha = (v) => (v == null ? '' : Number(v).toFixed(2).replace('.', ','));

export const diaCurto = (d) => (d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}` : '');

export const COLUNAS_DO_CLIENTE = Object.freeze([
  Object.freeze({ key: 'nome', label: 'Nome' }),
  ...CONTACT_COLUMNS,
  Object.freeze({ key: 'plano', label: 'Plano' }),
]);
export const COLUNAS_DE_QUEM_CUIDA = Object.freeze([
  Object.freeze({ key: 'consultor', label: 'Consultor' }),
  Object.freeze({ key: 'professor', label: 'Professor' }),
]);

export const celulasDoCliente = (r, now) => ({
  nome: r.name,
  ...contactCells(r.lead, now),
  plano: r.plan,
  clienteDesde: fmtDate(r.desde),
  consultor: r.owner,
  professor: r.prof,
});

// O dia AAAA-MM-DD (o da catraca e das parcelas) como data, ao meio-dia do aparelho.
export const dataDoDia = (dia) => (dia ? new Date(`${dia}T12:00:00`) : null);

export const nomeDoArquivo = (secao, period, grupo = 'clientes') => {
  const last = new Date(Math.max(period.start.getTime(), period.end.getTime() - 1));
  return `${grupo}-${secao}-${dayKeyOf(period.start)}-a-${dayKeyOf(last)}.csv`;
};

/**
 * De quem são os leads que o relatório precisa ler: os contratos que valeram em
 * algum momento entre o começo do comparado e o fim do período. O trancado
 * passa do fim gravado, então entra sempre.
 */
export function leadIdsDoPeriodo(contracts, { start, end }) {
  const ids = new Set();
  (contracts || []).forEach((c) => {
    if (!c.leadId || !c.startsAt || c.startsAt >= end) return;
    const fim = Math.max(c.endsAt?.getTime() ?? 0, c.plannedEndsAt?.getTime() ?? 0);
    if (!fim || fim >= start.getTime() || (c.pauses || []).some((p) => p.to == null || p.to >= start)) ids.add(c.leadId);
  });
  return [...ids];
}
