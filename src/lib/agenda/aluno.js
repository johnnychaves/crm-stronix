// src/lib/agenda/aluno.js
// O que o aluno pode na Agenda: o contrato que vale no dia, a conta da semana,
// marcar, o prazo, o horário fixo e as próximas aulas.
// Plano: docs/superpowers/plans/2026-12-03-agendas-02-agenda.md (decisões 1, 2, 6, 7 e 8).
// Só importa conta pura: contracts.js chega só a arquivos de src/lib, sem pacote.
import { horaDeBrasilia } from '../../../api/_horarioDeBrasilia.js';
import { CONTRACT_STATUS, deriveContractStatus, neverTookEffect, pauseSuccessorStartOf } from '../contracts.js';
import { getSafeDateOrNull } from '../dates.js';
import { ddmm, diaEmBrasilia, diasEntre, somarDias } from '../faltosos/dias.js';
import { PRAZOS_PADRAO } from './grades.js';
import { nomeDoPeriodo } from './periodo.js';
import { agendaDoContrato } from './regra.js';
import { aulasDaSemana, fixosVigentes, instanteDaAula, segundaDe } from './semana.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const CONTA = new Set(['marcada', 'presente', 'faltou']);
const MIN_MS = 60000;
const AVISO_EQUIPE = 'A equipe pode marcar mesmo assim, o prazo só barra quem marca pelo app.';

const fimMs = (c) => getSafeDateOrNull(c?.endsAt)?.getTime() ?? -Infinity;
const nomeDaModalidade = (modalities, id) => lista(modalities).find((m) => m?.id === id)?.name ?? null;
const reservasDe = (aula, leadId) => lista(aula?.reservas).filter((r) => r?.leadId === leadId);
// A que vale primeiro: a fixa cancelada antes e a avulsa marcada depois são a avulsa.
const reservaDe = (aula, leadId) => { const rs = reservasDe(aula, leadId); return rs.find((r) => r.status !== 'cancelada') ?? rs[0] ?? null; };
const minutosDe = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const OCUPA_O_ALUNO = new Set(['marcada', 'presente']);

// Outra aula do aluno no mesmo dia cujo horário cruza o desta (Johnny,
// 12/12/2026: "não tem como ele estar em dois horários"), mesmo de outra
// modalidade. Conta a reserva marcada ou presente que ocupa vaga; a cancelada,
// a de quem não ocupa vaga (`fora`) e a aula cancelada pela academia não contam.
// Sem duração, a aula dura 60 minutos.
export function aulaNoMesmoHorario({ aula, aulas, leadId } = {}) {
  const ini = minutosDe(aula?.inicio);
  if (ini == null || !leadId) return null;
  const fim = ini + (Number(aula.duracaoMin) > 0 ? Number(aula.duracaoMin) : 60);
  return lista(aulas).find((a) => {
    if (!a || a.chave === aula.chave || a.dia !== aula.dia || a.status === 'cancelada') return false;
    const i = minutosDe(a.inicio);
    if (i == null) return false;
    const f = i + (Number(a.duracaoMin) > 0 ? Number(a.duracaoMin) : 60);
    if (!(i < fim && ini < f)) return false;
    return reservasDe(a, leadId).some((r) => !r.fora && OCUPA_O_ALUNO.has(r.status));
  }) ?? null;
}

function regraDoContrato(c, planos, modalidadeId) {
  const plano = lista(planos).find((p) => p?.id === c?.planId);
  return agendaDoContrato(c, plano)[modalidadeId] ?? null;
}

// Vale do dia do início ao dia do fim, inclusive, em Brasília, seja qual for a
// hora gravada. Pelo instante da aula, o último dia do contrato dava vencido e o
// contrato que começa à tarde não servia na aula da manhã do mesmo dia. O
// cancelado vale até o dia do cancelamento (o aviso prévio da recorrência é aula
// de verdade), e o trancado até a véspera do trancamento. Sem a data, nenhum dos
// dois vale. A renovação cancelada antes de começar nunca valeu (neverTookEffect).
function valeNoDia(c, dia) {
  if (!dia || neverTookEffect(c)) return false;
  const fim = diaEmBrasilia(c?.endsAt);
  const ini = diaEmBrasilia(c?.startsAt);
  if (!fim || dia > fim || (ini && dia < ini)) return false;
  if (c?.status === CONTRACT_STATUS.CANCELADO) {
    const ate = diaEmBrasilia(c.cancelledAt);
    return Boolean(ate) && dia <= ate;
  }
  if (c?.status === CONTRACT_STATUS.TRANCADO) {
    const desde = diaEmBrasilia(c.pausedAt);
    return Boolean(desde) && dia < desde;
  }
  return true;
}

// O trancamento não tem fim marcado: do dia do trancamento em diante, até
// reativar ou até o início do sucessor (pauseSuccessorStartOf, a regra do
// Operacional e da aba Contratos). O fim do contrato não conta, porque anda na
// reativação. `doAluno` são os contratos do aluno.
const trancadoNoDia = (c, dia, doAluno) => {
  if (c?.status !== CONTRACT_STATUS.TRANCADO) return false;
  const desde = diaEmBrasilia(c.pausedAt);
  if (desde && desde > dia) return false;
  const sucessor = diaEmBrasilia(pauseSuccessorStartOf(c, c.pausedAt, doAluno));
  return !sucessor || sucessor > dia;
};

const venceuAntes = (c, dia) => {
  if (c?.status === CONTRACT_STATUS.CANCELADO || c?.status === CONTRACT_STATUS.TRANCADO) return false;
  const fim = diaEmBrasilia(c?.endsAt);
  return Boolean(fim) && fim < dia;
};

// O contrato do aluno que vale no dia da aula (`dia`, ou o dia de Brasília do
// `instante`) e tem a modalidade com aulas por semana (decisão 6). Entre dois,
// o de fim mais distante.
export function contratoDoDia({ contratos, planos, leadId, modalidadeId, instante, dia } = {}) {
  const d = dia ?? diaEmBrasilia(instante);
  let melhor = null;
  for (const c of lista(contratos)) {
    if (c?.leadId !== leadId || !valeNoDia(c, d)) continue;
    const regra = regraDoContrato(c, planos, modalidadeId);
    if (!(regra?.aulasSemana > 0)) continue;
    if (!melhor || fimMs(c) > fimMs(melhor.contrato)) melhor = { contrato: c, regra };
  }
  return melhor;
}

// Por que o aluno não tem contrato para a modalidade no dia, ou o contrato.
// O vencido que tinha a modalidade vem antes do "não tem": com o Flow valendo e
// o Move vencido, a aula de funcional pede renovar o Move. O trancado no dia
// vem antes do vencido; o cancelado fica na frase geral.
function contratoOuMotivo({ contratos, planos, leadId, modalidadeId, dia, modalities }) {
  const achado = contratoDoDia({ contratos, planos, leadId, modalidadeId, dia });
  if (achado) return achado;
  const doAluno = lista(contratos).filter((c) => c?.leadId === leadId);
  if (doAluno.some((c) => trancadoNoDia(c, dia, doAluno) && regraDoContrato(c, planos, modalidadeId))) {
    return { motivo: 'trancado', texto: 'Contrato trancado' };
  }
  const vencido = doAluno
    .filter((c) => venceuAntes(c, dia) && regraDoContrato(c, planos, modalidadeId))
    .sort((a, b) => fimMs(b) - fimMs(a))[0];
  if (vencido) return { motivo: 'sem-contrato', texto: `Contrato vencido em ${ddmm(diaEmBrasilia(vencido.endsAt))}` };
  if (doAluno.some((c) => valeNoDia(c, dia))) {
    const nome = nomeDaModalidade(modalities, modalidadeId);
    return { motivo: 'sem-modalidade', texto: nome ? `O contrato não tem ${nome}` : 'O contrato não tem esta modalidade' };
  }
  return { motivo: 'sem-contrato', texto: `Sem contrato valendo em ${ddmm(dia)}` };
}

// A situação do aluno na modalidade no dia: 'vale', 'trancado' (um contrato
// trancado no dia tem a modalidade) ou 'sem-contrato'.
export function situacaoNoDia({ contratos, planos, leadId, modalidadeId, dia } = {}) {
  if (contratoDoDia({ contratos, planos, leadId, modalidadeId, dia })) return 'vale';
  const doAluno = lista(contratos).filter((c) => c?.leadId === leadId);
  const trancado = doAluno.some((c) => trancadoNoDia(c, dia, doAluno) && regraDoContrato(c, planos, modalidadeId));
  return trancado ? 'trancado' : 'sem-contrato';
}

// `foraDe(leadId, modalidadeId, dia)`: null para quem vale e 'trancado' ou
// 'sem-contrato' para quem não ocupa vaga. Guarda cada resposta, porque a
// semana pergunta a mesma coisa várias vezes.
export function foraDaAgenda({ contratos, planos } = {}) {
  const porLead = new Map();
  for (const c of lista(contratos)) {
    if (!c?.leadId) continue;
    if (!porLead.has(c.leadId)) porLead.set(c.leadId, []);
    porLead.get(c.leadId).push(c);
  }
  const memo = new Map();
  return (leadId, modalidadeId, dia) => {
    const k = `${leadId}|${modalidadeId}|${dia}`;
    if (!memo.has(k)) {
      const s = situacaoNoDia({ contratos: porLead.get(leadId) ?? [], planos, leadId, modalidadeId, dia });
      memo.set(k, s === 'vale' ? null : s);
    }
    return memo.get(k);
  };
}

// Quantas aulas da semana contam para o aluno na modalidade (decisão 8). A
// cancelada fora do prazo conta; a aula cancelada pela academia, não. A reserva
// com `fora` (trancado ou sem contrato no dia) também não.
export function usoNaSemana({ aulas, leadId, modalidadeId } = {}) {
  return lista(aulas).filter((a) => {
    if (a?.modalidadeId !== modalidadeId || a.status === 'cancelada') return false;
    return reservasDe(a, leadId).some((r) => !r.fora && (CONTA.has(r.status) || (r.status === 'cancelada' && r.canceladaNoPrazo === false)));
  }).length;
}

// `saldo` é o saldoDeReposicao para a aula (reposicao.js), null sem contrato, ou
// undefined enquanto a tela não leu as aulas do aluno: aí o limite não decide
// entre reposição e exceção.
export function situacaoParaMarcar({ aula, aluno, contratos, planos, aulas, modalities, saldo } = {}) {
  const leadId = aluno?.leadId;
  const nao = (motivo, texto, extra = {}) => ({ pode: false, motivo, texto, contrato: null, uso: null, limite: null, ...extra });
  const r = reservaDe(aula, leadId);
  if (r && r.status !== 'cancelada') return nao('ja-marcado', 'Já está nesta aula');

  const c = contratoOuMotivo({ contratos, planos, leadId, modalidadeId: aula?.modalidadeId, dia: aula?.dia, modalities });
  if (!c.contrato) return nao(c.motivo, c.texto);

  const cruza = aulaNoMesmoHorario({ aula, aulas, leadId });
  if (cruza) {
    const nome = nomeDaModalidade(modalities, cruza.modalidadeId);
    return nao('mesmo-horario', `Já está na aula${nome ? ` de ${nome}` : ''} das ${cruza.inicio}, no mesmo horário`);
  }

  // Só a semana da aula, e sem a própria aula: remarcar quem cancelou fora do
  // prazo não soma aula, então não pode barrar pelo limite.
  const semana = segundaDe(aula.dia);
  const daSemana = lista(aulas).filter((a) => a?.chave !== aula.chave && segundaDe(a?.dia) === semana);
  const uso = usoNaSemana({ aulas: daSemana, leadId, modalidadeId: aula.modalidadeId });
  const limite = c.regra.aulasSemana;
  const dados = { contrato: c.contrato, uso, limite };
  const lotada = Number(aula.ocupadas) >= Number(aula.vagas);
  if (uso >= limite) {
    const base = `Já fez ${uso} de ${limite} nesta semana`;
    // A exceção nunca passa por cima da vaga (decisão 4).
    const extra = { ...dados, saldo: saldo ?? null, podeExcecao: !lotada };
    if (saldo === undefined) return nao('limite', base, extra);
    if (lotada) return nao('lotada', 'Aula lotada', extra);
    if (saldo?.proximo) {
      return { pode: true, motivo: 'reposicao', origem: 'reposicao', creditoUsado: saldo.proximo, texto: 'Passa do limite da semana. Entra como reposição.', ...extra };
    }
    if (saldo?.motivo === 'reposicoes-usadas') {
      const quais = saldo.quantidade === 1 ? 'a reposição' : `as ${saldo.quantidade} reposições`;
      return nao('reposicoes-usadas', `${base} e usou ${quais} ${nomeDoPeriodo(saldo.periodo, saldo.dia)}.`, extra);
    }
    return nao('sem-credito', `${base} e não tem crédito de reposição.`, extra);
  }
  if (lotada) return nao('lotada', 'Aula lotada', dados);
  return { pode: true, motivo: null, texto: `${uso} de ${limite} nesta semana`, ...dados };
}

export const prazoDe = (prazos, k) => (Number.isInteger(prazos?.[k]) && prazos[k] >= 0 ? prazos[k] : PRAZOS_PADRAO[k]);

// O prazo só avisa a equipe (decisão 1). O check-in abre à meia-noite de
// Brasília do dia da aula menos N dias: "abre 3 dias antes" de uma aula na
// quinta quer dizer a segunda inteira, e não a segunda na hora da aula.
export function avisoDePrazo({ aula, prazos, agora, acao } = {}) {
  const inicio = instanteDaAula(aula?.dia, aula?.inicio);
  const t = getSafeDateOrNull(agora)?.getTime() ?? Date.now();
  if (!inicio) return { texto: null, noPrazo: true };
  const p = prazos ?? aula?.prazos;

  if (acao === 'cancelar') {
    const ate = new Date(inicio.getTime() - prazoDe(p, 'cancelaAteMin') * MIN_MS);
    if (t <= ate.getTime()) return { texto: null, noPrazo: true };
    return { texto: `Fora do prazo de cancelamento (até ${horaDeBrasilia(ate)}). A aula vai contar como feita.`, noPrazo: false };
  }

  const diaQueAbre = somarDias(aula.dia, -prazoDe(p, 'checkinAbreDias'));
  if (t < instanteDaAula(diaQueAbre, '00:00').getTime()) {
    return { texto: `O check-in desta aula só abre em ${ddmm(diaQueAbre)}. ${AVISO_EQUIPE}`, noPrazo: false };
  }
  const fecha = new Date(inicio.getTime() - prazoDe(p, 'checkinFechaMin') * MIN_MS);
  if (t > fecha.getTime()) {
    return { texto: `O check-in desta aula fechou às ${horaDeBrasilia(fecha)}. ${AVISO_EQUIPE}`, noPrazo: false };
  }
  return { texto: null, noPrazo: true };
}

// Os horários fixos do aluno, por modalidade, em ordem de dia e hora.
export function fixosDoAluno({ fixos, grades, leadId } = {}) {
  const gradesPor = new Map(lista(grades).map((g) => [g?.id, g]));
  const porMod = {};
  for (const f of lista(fixos)) {
    const aluno = fixosVigentes(f).find((a) => a.leadId === leadId);
    const g = gradesPor.get(f?.gradeId);
    const h = lista(g?.horarios).find((x) => x?.id === f?.horarioId);
    if (!aluno || !h) continue;
    const modalidadeId = f.modalidadeId ?? g.modalidadeId ?? null;
    // O fixo de grade inativa fica na lista, para a aba Frequência poder tirá-lo.
    (porMod[modalidadeId] ??= []).push({
      gradeId: g.id, horarioId: h.id, modalidadeId, gradeName: g.name ?? null,
      diaSemana: Number(h.diaSemana), inicio: h.inicio, desde: aluno.desde ?? null, ativa: g.ativo !== false,
    });
  }
  Object.values(porMod).forEach((l) => l.sort((a, b) => a.diaSemana - b.diaSemana || String(a.inicio).localeCompare(String(b.inicio))));
  return porMod;
}

// O fixo sem contrato valendo (`semContrato`, os leadId) não segura a vaga de
// fixo; o trancado segura (decisão 10 do plano do PR 3).
export const vagasDeFixo = ({ horario, fixosDoc, semContrato = [] } = {}) =>
  Math.max(0, (Number(horario?.vagas) || 0) - fixosVigentes(fixosDoc).filter((a) => !semContrato.includes(a.leadId)).length);

// O primeiro dia a partir de `desde` que cai no dia da semana do horário.
function primeiroDia(desde, diaSemana) {
  const ds = diasEntre(segundaDe(desde), desde);
  return ds == null ? null : somarDias(desde, (Number(diaSemana) - 1 - ds + 7) % 7);
}

export function situacaoParaFixo({ aluno, grade, horario, fixos, grades, contratos, planos, desde, modalities, foraDe = null } = {}) {
  const leadId = aluno?.leadId;
  const nao = (motivo, texto) => ({ pode: false, motivo, texto });
  const doc = lista(fixos).find((f) => f?.gradeId === grade?.id && f?.horarioId === horario?.id);
  if (fixosVigentes(doc).some((a) => a.leadId === leadId)) return nao('ja-fixo', 'Já é fixo neste horário');

  const modalidadeId = grade?.modalidadeId;
  const dia = primeiroDia(desde, horario?.diaSemana);
  const c = contratoOuMotivo({ contratos, planos, leadId, modalidadeId, dia, modalities });
  if (!c.contrato) return nao(c.motivo, c.texto);

  // O fixo de grade inativa não gera aula, então não conta no limite.
  const tem = lista(fixosDoAluno({ fixos, grades, leadId })[modalidadeId]).filter((f) => f.ativa).length;
  if (tem >= c.regra.aulasSemana) {
    const nome = nomeDaModalidade(modalities, modalidadeId);
    return nao('limite-fixos', `Já tem ${tem} de ${c.regra.aulasSemana} horários fixos ${nome ? `de ${nome}` : 'nesta modalidade'}`);
  }
  const semContrato = foraDe ? fixosVigentes(doc).filter((a) => foraDe(a.leadId, modalidadeId, dia) === 'sem-contrato').map((a) => a.leadId) : [];
  if (vagasDeFixo({ horario, fixosDoc: doc, semContrato }) <= 0) return nao('sem-vaga', 'Sem vaga de fixo');
  return { pode: true, motivo: null, texto: null };
}

// As aulas do aluno de `hoje` até `hoje + dias - 1`, pela conta da semana:
// ela já junta as fixas (só grade ativa e a partir do desde) e as gravadas, com
// a gravada vencendo a fixa da mesma chave. Com `agora`, sai a aula de hoje que
// já começou. A aula cancelada pela academia em que o aluno tinha reserva fica,
// com `cancelada: true`, para a ficha mostrar "Cancelada pela academia".
// `foraDe` (o da aba) tira a aula em que o aluno está trancado ou sem contrato.
export function proximasAulasDoAluno({ leadId, fixos, grades, docs, hoje, dias = 14, agora = null, foraDe = null } = {}) {
  const fim = somarDias(hoje, dias - 1);
  const t = getSafeDateOrNull(agora)?.getTime() ?? null;
  const saida = [];
  if (!fim) return saida;
  for (let segunda = segundaDe(hoje); segunda && segunda <= fim; segunda = somarDias(segunda, 7)) {
    for (const a of aulasDaSemana({ grades, fixos, docs, segunda, agora, foraDe })) {
      if (a.dia < hoje || a.dia > fim) continue;
      if (t != null && a.dia === hoje && (instanteDaAula(a.dia, a.inicio)?.getTime() ?? Infinity) <= t) continue;
      const cancelada = a.status === 'cancelada';
      const r = cancelada ? reservasDe(a, leadId).find((x) => x.creditoDaAcademia === true) : reservaDe(a, leadId);
      if (!r || r.fora || (!cancelada && r.status === 'cancelada')) continue;
      saida.push({
        chave: a.chave, gradeId: a.gradeId, horarioId: a.horarioId, modalidadeId: a.modalidadeId,
        dia: a.dia, inicio: a.inicio, origem: r.origem ?? null, gradeName: a.gradeName,
        ...(cancelada ? { cancelada: true } : {}),
      });
    }
  }
  return saida;
}

// A aba Frequência da ficha (antes Aulas) (Tarefa 10): todos os contratos do aluno, com a situação
// e as modalidades de agenda de cada um. O vencido e o cancelado entram para o
// fixo preso a eles poder ser tirado. Ordem: os que valem hoje, o trancado, o
// agendado e depois os que acabaram; em cada grupo, o de fim mais distante.
const ORDEM_NA_ABA = [CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER, CONTRACT_STATUS.TRANCADO, CONTRACT_STATUS.AGENDADO, CONTRACT_STATUS.VENCIDO, CONTRACT_STATUS.CANCELADO];
const ordemNaAba = (st) => { const i = ORDEM_NA_ABA.indexOf(st); return i === 1 ? 0 : i < 0 ? ORDEM_NA_ABA.length : i; };
// Só com contrato que vale hoje ou vai valer dá para pôr horário fixo.
export const PERMITE_POR_FIXO = new Set([CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER, CONTRACT_STATUS.AGENDADO]);
export function contratosDaAgenda({ contratos, planos, leadId, agora } = {}) {
  return lista(contratos)
    .filter((c) => c?.leadId === leadId)
    .map((c) => ({ c, st: deriveContractStatus(c, agora) }))
    .sort((a, b) => ordemNaAba(a.st) - ordemNaAba(b.st) || fimMs(b.c) - fimMs(a.c))
    .map(({ c, st }) => ({ contrato: c, situacao: st, regras: agendaDoContrato(c, lista(planos).find((p) => p?.id === c.planId)) }));
}

// A próxima aula do horário a partir de `hoje` (o `desde` do Pôr horário fixo):
// a de hoje só se ainda não começou. `aPartirDe` (o início do contrato agendado)
// empurra a busca para depois de hoje.
export function proximoDiaDoHorario({ horario, hoje, agora, aPartirDe = null } = {}) {
  const base = aPartirDe && aPartirDe > hoje ? aPartirDe : hoje;
  const segunda = segundaDe(base);
  if (!segunda) return null;
  const dia = somarDias(segunda, Number(horario?.diaSemana) - 1);
  const inicio = instanteDaAula(dia, horario?.inicio)?.getTime() ?? -Infinity;
  const t = getSafeDateOrNull(agora)?.getTime() ?? Date.now();
  return dia < base || inicio <= t ? somarDias(dia, 7) : dia;
}
