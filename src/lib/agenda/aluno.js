// src/lib/agenda/aluno.js
// O que o aluno pode na Agenda: o contrato que vale no dia, a conta da semana,
// marcar, o prazo, o horário fixo e as próximas aulas.
// Plano: docs/superpowers/plans/2026-12-03-agendas-02-agenda.md (decisões 1, 2, 6, 7 e 8).
// Só importa conta pura: contracts.js chega só a arquivos de src/lib, sem pacote.
import { horaDeBrasilia } from '../../../api/_horarioDeBrasilia.js';
import { CONTRACT_STATUS, deriveContractStatus } from '../contracts.js';
import { getSafeDateOrNull } from '../dates.js';
import { ddmm, diaEmBrasilia, diasEntre, somarDias } from '../faltosos/dias.js';
import { PRAZOS_PADRAO } from './grades.js';
import { agendaDoContrato } from './regra.js';
import { aulasDaSemana, instanteDaAula, segundaDe } from './semana.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const CONTA = new Set(['marcada', 'presente', 'faltou']);
const VALENDO = new Set([CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER]);
const MIN_MS = 60000;
const AVISO_EQUIPE = 'A equipe pode marcar mesmo assim, o prazo só barra quem marca pelo app.';

const fimMs = (c) => getSafeDateOrNull(c?.endsAt)?.getTime() ?? -Infinity;
const nomeDaModalidade = (modalities, id) => lista(modalities).find((m) => m?.id === id)?.name ?? null;
const reservaDe = (aula, leadId) => lista(aula?.reservas).find((r) => r?.leadId === leadId) ?? null;

function regraDoContrato(c, planos, modalidadeId) {
  const plano = lista(planos).find((p) => p?.id === c?.planId);
  return agendaDoContrato(c, plano)[modalidadeId] ?? null;
}

// O contrato do aluno que vale no instante e tem a modalidade com aulas por
// semana (decisão 6). Entre dois, o de fim mais distante.
export function contratoDoDia({ contratos, planos, leadId, modalidadeId, instante } = {}) {
  let melhor = null;
  for (const c of lista(contratos)) {
    if (c?.leadId !== leadId || !VALENDO.has(deriveContractStatus(c, instante))) continue;
    const regra = regraDoContrato(c, planos, modalidadeId);
    if (!(regra?.aulasSemana > 0)) continue;
    if (!melhor || fimMs(c) > fimMs(melhor.contrato)) melhor = { contrato: c, regra };
  }
  return melhor;
}

// Por que o aluno não tem contrato para a modalidade no instante, ou o contrato.
// "Contrato vencido" só quando o vencido tinha a modalidade: é a frase que diz o
// que fazer (renovar); o cancelado e o trancado ficam na frase geral.
function contratoOuMotivo({ contratos, planos, leadId, modalidadeId, instante, dia, modalities }) {
  const achado = contratoDoDia({ contratos, planos, leadId, modalidadeId, instante });
  if (achado) return achado;
  const doAluno = lista(contratos).filter((c) => c?.leadId === leadId);
  if (doAluno.some((c) => VALENDO.has(deriveContractStatus(c, instante)))) {
    const nome = nomeDaModalidade(modalities, modalidadeId);
    return { motivo: 'sem-modalidade', texto: nome ? `O contrato não tem ${nome}` : 'O contrato não tem esta modalidade' };
  }
  const vencido = doAluno
    .filter((c) => deriveContractStatus(c, instante) === CONTRACT_STATUS.VENCIDO && regraDoContrato(c, planos, modalidadeId))
    .sort((a, b) => fimMs(b) - fimMs(a))[0];
  const fim = vencido && diaEmBrasilia(vencido.endsAt);
  return { motivo: 'sem-contrato', texto: fim ? `Contrato vencido em ${ddmm(fim)}` : `Sem contrato valendo em ${ddmm(dia)}` };
}

// Quantas aulas da semana contam para o aluno na modalidade (decisão 8). A
// cancelada fora do prazo conta; a aula cancelada pela academia, não.
export function usoNaSemana({ aulas, leadId, modalidadeId } = {}) {
  return lista(aulas).filter((a) => {
    if (a?.modalidadeId !== modalidadeId || a.status === 'cancelada') return false;
    const r = reservaDe(a, leadId);
    return Boolean(r) && (CONTA.has(r.status) || (r.status === 'cancelada' && r.canceladaNoPrazo === false));
  }).length;
}

export function situacaoParaMarcar({ aula, aluno, contratos, planos, aulas, modalities } = {}) {
  const leadId = aluno?.leadId;
  const nao = (motivo, texto, extra = {}) => ({ pode: false, motivo, texto, contrato: null, uso: null, limite: null, ...extra });
  const r = reservaDe(aula, leadId);
  if (r && r.status !== 'cancelada') return nao('ja-marcado', 'Já está nesta aula');

  const c = contratoOuMotivo({
    contratos, planos, leadId, modalidadeId: aula?.modalidadeId,
    instante: instanteDaAula(aula?.dia, aula?.inicio), dia: aula?.dia, modalities,
  });
  if (!c.contrato) return nao(c.motivo, c.texto);

  const uso = usoNaSemana({ aulas, leadId, modalidadeId: aula.modalidadeId });
  const limite = c.regra.aulasSemana;
  const dados = { contrato: c.contrato, uso, limite };
  if (uso >= limite) return nao('limite', `Já fez ${uso} de ${limite} nesta semana`, dados);
  if (Number(aula.ocupadas) >= Number(aula.vagas)) return nao('lotada', 'Aula lotada', dados);
  return { pode: true, motivo: null, texto: `${uso} de ${limite} nesta semana`, ...dados };
}

const prazoDe = (prazos, k) => (Number.isInteger(prazos?.[k]) && prazos[k] >= 0 ? prazos[k] : PRAZOS_PADRAO[k]);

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
    const aluno = lista(f?.alunos).find((a) => a?.leadId === leadId);
    const g = gradesPor.get(f?.gradeId);
    const h = lista(g?.horarios).find((x) => x?.id === f?.horarioId);
    if (!aluno || !h) continue;
    const modalidadeId = f.modalidadeId ?? g.modalidadeId ?? null;
    (porMod[modalidadeId] ??= []).push({
      gradeId: g.id, horarioId: h.id, modalidadeId, gradeName: g.name ?? null,
      diaSemana: Number(h.diaSemana), inicio: h.inicio, desde: aluno.desde ?? null,
    });
  }
  Object.values(porMod).forEach((l) => l.sort((a, b) => a.diaSemana - b.diaSemana || String(a.inicio).localeCompare(String(b.inicio))));
  return porMod;
}

export const vagasDeFixo = ({ horario, fixosDoc } = {}) => Math.max(0, (Number(horario?.vagas) || 0) - lista(fixosDoc?.alunos).length);

// O primeiro dia a partir de `desde` que cai no dia da semana do horário.
function primeiroDia(desde, diaSemana) {
  const ds = diasEntre(segundaDe(desde), desde);
  return ds == null ? null : somarDias(desde, (Number(diaSemana) - 1 - ds + 7) % 7);
}

export function situacaoParaFixo({ aluno, grade, horario, fixos, grades, contratos, planos, desde, modalities } = {}) {
  const leadId = aluno?.leadId;
  const nao = (motivo, texto) => ({ pode: false, motivo, texto });
  const doc = lista(fixos).find((f) => f?.gradeId === grade?.id && f?.horarioId === horario?.id);
  if (lista(doc?.alunos).some((a) => a?.leadId === leadId)) return nao('ja-fixo', 'Já é fixo neste horário');

  const modalidadeId = grade?.modalidadeId;
  const dia = primeiroDia(desde, horario?.diaSemana);
  const c = contratoOuMotivo({ contratos, planos, leadId, modalidadeId, instante: instanteDaAula(dia, horario?.inicio), dia, modalities });
  if (!c.contrato) return nao(c.motivo, c.texto);

  const tem = lista(fixosDoAluno({ fixos, grades, leadId })[modalidadeId]).length;
  if (tem >= c.regra.aulasSemana) {
    const nome = nomeDaModalidade(modalities, modalidadeId);
    return nao('limite-fixos', `Já tem ${tem} de ${c.regra.aulasSemana} horários fixos ${nome ? `de ${nome}` : 'nesta modalidade'}`);
  }
  if (vagasDeFixo({ horario, fixosDoc: doc }) <= 0) return nao('sem-vaga', 'Sem vaga de fixo');
  return { pode: true, motivo: null, texto: null };
}

// As aulas do aluno de `hoje` até `hoje + dias - 1`, pela conta da semana:
// ela já junta as fixas (só grade ativa e a partir do desde) e as gravadas, com
// a gravada vencendo a fixa da mesma chave.
export function proximasAulasDoAluno({ leadId, fixos, grades, docs, hoje, dias = 14 } = {}) {
  const fim = somarDias(hoje, dias - 1);
  const saida = [];
  if (!fim) return saida;
  for (let segunda = segundaDe(hoje); segunda && segunda <= fim; segunda = somarDias(segunda, 7)) {
    for (const a of aulasDaSemana({ grades, fixos, docs, segunda })) {
      if (a.dia < hoje || a.dia > fim || a.status === 'cancelada') continue;
      const r = reservaDe(a, leadId);
      if (!r || r.status === 'cancelada') continue;
      saida.push({
        chave: a.chave, gradeId: a.gradeId, horarioId: a.horarioId, modalidadeId: a.modalidadeId,
        dia: a.dia, inicio: a.inicio, origem: r.origem ?? null, gradeName: a.gradeName,
      });
    }
  }
  return saida;
}
