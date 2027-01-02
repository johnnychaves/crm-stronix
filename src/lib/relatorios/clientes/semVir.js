// Sem vir: quem tem contrato valendo agora e não passa na catraca há mais de 7
// dias. Retrato de agora, só na Gestão. A última presença é a da conta diária
// dos faltosos (planoDiario.js): a maior entre a do resumo da catraca no lead e
// a guardada em stronix_faltosos. Puro.
//
// Quem não tem registro nenhum (nunca passou e a conta diária também não o
// mede) não entra: o número deles sai à parte, em `semRegistro`, para a tela
// dizer. Trancado não entra, porque não é cliente ativo.
import { vigentesMaisRecentesAt } from '../../metas/medir.js';
import { getSafeDateOrNull } from '../../dates.js';
import { diaEmBrasilia, diaValido, diasEntre, hojeEmBrasilia, maiorDia, somarDias } from '../../faltosos/dias.js';
import { DIAS_SEM_VIR } from '../../riscoNaLista.js';
import { applyCut, cutCode, cutLabelOf, fmtDate } from '../leads/base.js';
import {
  nomesDosClientes, linhaDoCliente, passaNosFiltros, cortesDoCliente, porPlano, porConsultor, porProfessor, porTempo, porNome,
  dataDoDia, celulasDoCliente, COLUNAS_DO_CLIENTE, COLUNAS_DE_QUEM_CUIDA,
} from './comum.js';

export { DIAS_SEM_VIR };

const FAIXAS = Object.freeze([
  Object.freeze({ id: '8-a-14', name: '8 a 14 dias', ate: 14, tone: undefined }),
  Object.freeze({ id: '15-a-30', name: '15 a 30 dias', ate: 30, tone: 'amber' }),
  Object.freeze({ id: 'mais-30', name: 'Mais de 30 dias', ate: Infinity, tone: 'rose' }),
]);
const situacao = (id) => cutCode('situacao', id);
const SEM_CONTATO = situacao('sem-contato');

// O primeiro dia do histórico da catraca, a conta do api/_faltososDiario.js.
export const inicioDoHistorico = (integracao) => Object.keys(integracao?.contagens || {}).filter(diaValido).sort()[0] || null;

/**
 * O último contato de alguém da equipe com o aluno depois do dia `desde`: o
 * registro na ficha, a mensagem no Stronizap que respondeu o aluno (o último
 * sinal, sem ninguém esperando) ou o contato do professor pela Meta dele, que
 * não mexe no lead. Null quando não houve.
 */
export function contatoDepoisDe(lead, falta, desde) {
  const doZap = lead?.awaitingReplySince ? null : lead?.zapSignalAt;
  const doProfessor = [falta?.tarefa, falta?.ultimaFeita].filter((t) => t?.canal).map((t) => t.feitaEm);
  return [lead?.lastInteractionAt, doZap, ...doProfessor]
    .map(getSafeDateOrNull)
    .filter((d) => d && diaEmBrasilia(d) > desde)
    .sort((a, b) => b - a)[0] || null;
}

// Quantas vezes por semana vinha nas 4 semanas até a última presença. Quem
// começou há menos, ou veio antes do histórico da catraca, conta só o tempo que
// há para medir (no mínimo uma semana). Null sem o resumo da catraca.
export function vezesPorSemana(lead, ultima, comeco) {
  const p = lead?.presenca;
  if (!Array.isArray(p?.dias) || p.ultimoDia !== ultima) return null;
  const de = maiorDia(somarDias(ultima, -27), comeco) || ultima;
  const vezes = new Set(p.dias.filter((d) => diaValido(d) && d >= de && d <= ultima)).size;
  const semanas = Math.max(1, (diasEntre(de, ultima) + 1) / 7);
  return vezes ? vezes / semanas : null;
}
export const vezesTexto = (v) => {
  if (v == null) return '';
  if (v < 0.75) return 'menos de 1 vez';
  const n = Math.round(v);
  return n === 1 ? '1 vez' : `${n} vezes`;
};

export const SEM_VIR_COLUMNS = Object.freeze([
  ...COLUNAS_DO_CLIENTE,
  Object.freeze({ key: 'ultimaVez', label: 'Última vez' }),
  Object.freeze({ key: 'dias', label: 'Dias sem vir' }),
  Object.freeze({ key: 'vinha', label: 'Vinha por semana' }),
  Object.freeze({ key: 'contratoAte', label: 'Contrato até' }),
  ...COLUNAS_DE_QUEM_CUIDA,
  Object.freeze({ key: 'contato', label: 'Último contato desde a falta' }),
]);

/** De quem são os leads que o relatório lê: quem tem contrato valendo agora. */
export const leadIdsDosAtivos = (contracts, now) => vigentesMaisRecentesAt(contracts, now).map((c) => c.leadId).filter(Boolean);

export function semVirReport(ctx, { userIds = [], planoIds = [], profIds = [], recorte = null }) {
  const names = nomesDosClientes(ctx);
  const hoje = hojeEmBrasilia(ctx.now);
  const historico = inicioDoHistorico(ctx.catraca);
  const ativos = vigentesMaisRecentesAt(ctx.contracts, ctx.now)
    .map((c) => linhaDoCliente(c, { ctx, names, ate: ctx.now }))
    .filter(passaNosFiltros({ userIds, planoIds, profIds }));

  let semRegistro = 0;
  const todos = [];
  ativos.forEach((r) => {
    const falta = ctx.faltas?.get(r.leadId) || null;
    const passou = maiorDia(r.lead?.presenca?.ultimoDia);
    const ultima = maiorDia(passou, falta?.ultimaPresenca, falta?.inicioFalta);
    if (!ultima) { semRegistro += 1; return; }
    const dias = diasEntre(ultima, hoje);
    if (dias <= DIAS_SEM_VIR) return;
    // Quem nunca passou é medido do começo do contrato (ou do histórico da
    // catraca): o dia não é uma presença, e a lista não pode dizer que foi.
    const comeco = diaEmBrasilia(r.contract.startsAt);
    const nunca = !passou && (ultima === comeco || ultima === historico);
    const contato = contatoDepoisDe(r.lead, falta, ultima);
    const faixa = FAIXAS.find((f) => dias <= f.ate);
    todos.push({
      ...r,
      ultima: nunca ? null : dataDoDia(ultima),
      dias,
      vinha: vezesPorSemana(r.lead, ultima, maiorDia(historico, comeco < ultima ? comeco : null)),
      fim: r.contract.endsAt,
      contato,
      faixa: faixa.id,
      cuts: [...cortesDoCliente(r), situacao(faixa.id), ...(contato ? [] : [SEM_CONTATO])],
    });
  });
  todos.sort((a, b) => b.dias - a.dias || porNome(a, b));

  const cells = [
    ...FAIXAS.map((f) => ({ key: situacao(f.id), name: f.name, value: todos.filter((r) => r.faixa === f.id).length, tone: f.tone })),
    {
      key: SEM_CONTATO, name: 'Ninguém falou ainda', value: todos.filter((r) => !r.contato).length, tone: 'rose', note: 'sem contato desde a falta', rule: true,
    },
  ];
  const byProf = porProfessor(todos);
  const byPlan = porPlano(todos);
  const byOwner = porConsultor(todos, names);
  const byTempo = porTempo(todos);
  const items = [...cells, ...byProf, ...byPlan, ...byOwner, ...byTempo];
  const { cut, rows } = applyCut(todos, recorte, new Set(items.map((i) => i.key)));
  return {
    at: ctx.now,
    total: todos.length,
    ativos: ativos.length,
    semRegistro,
    pct: ativos.length ? Math.round((todos.length / ativos.length) * 100) : null,
    cells,
    byProf,
    byPlan,
    byOwner,
    byTempo,
    cut,
    cutLabel: cut ? cutLabelOf(cut, items) : null,
    baseTotal: todos.length,
    rows,
    exportColumns: SEM_VIR_COLUMNS,
    exportRows: rows.map((r) => ({
      ...celulasDoCliente(r, ctx.now),
      ultimaVez: fmtDate(r.ultima) || 'Ainda não veio',
      dias: r.dias,
      vinha: vezesTexto(r.vinha),
      contratoAte: fmtDate(r.fim),
      contato: fmtDate(r.contato) || 'Ninguém falou',
    })),
  };
}
