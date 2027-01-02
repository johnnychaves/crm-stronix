// src/lib/agenda/semana.js
// A conta pura da Agenda da semana: os dias, a chave e o instante de cada aula,
// a conciliação do horário fixo e as aulas da semana que a tela desenha.
// Spec: docs/superpowers/specs/2026-12-03-agendas-design.md (seções 4, 5 e 12).
// Só importa conta pura: nada de Firestore nem de tela.
import { instanteDeBrasilia, diaDaSemanaDoDia } from '../../../api/_horarioDeBrasilia.js';
import { ddmm, numeroDoDia, somarDias, diaValido } from '../faltosos/dias.js';
import { DIAS_DA_SEMANA, ehGradeDeAula } from './grades.js';
import { duracaoDoHorario } from './quadro.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const OCUPA = new Set(['marcada', 'presente', 'faltou']);

// 1 a 7, segunda = 1, como em DIAS_DA_SEMANA.
const diaSemanaDe = (dia) => {
  const n = numeroDoDia(dia);
  return Number.isFinite(n) ? ((diaDaSemanaDoDia(n) + 6) % 7) + 1 : null;
};

// A segunda-feira da semana do dia (semana de segunda a domingo), ou null.
export function segundaDe(dia) {
  const ds = diaSemanaDe(dia);
  return ds ? somarDias(dia, 1 - ds) : null;
}

export function diasDaSemana(segunda) {
  const s = segundaDe(segunda);
  return s ? Array.from({ length: 7 }, (_, i) => ({ dia: somarDias(s, i), diaSemana: i + 1 })) : [];
}

export const chaveDaAula = (gradeId, dia, inicio) => `${gradeId}_${dia}_${String(inicio ?? '').replace(':', '')}`;

// O instante do início da aula no horário de Brasília, ou null.
export const instanteDaAula = (dia, inicio) => instanteDeBrasilia(dia, inicio);

// O fixo vale de `desde` até o dia antes de `ate`. O `ate` é gravado ao tirar o
// fixo (agendaWrites.js): a primeira aula que ainda não tinha começado. As aulas
// de antes continuam com o aluno (spec §12: pôr e tirar mexe só nas futuras).
export const ehFixoNoDia = (aluno, dia) => diaValido(aluno?.desde) && aluno.desde <= dia && !(diaValido(aluno.ate) && aluno.ate <= dia);

// Quem ainda é fixo do horário (sem `ate`): é quem ocupa vaga de fixo e quem
// pode ser tirado. O retirado fica no documento só como histórico.
export const fixosVigentes = (fixosDoc) => lista(fixosDoc?.alunos).filter((a) => a?.leadId && !a.ate);

const tempo = (agora) => (agora instanceof Date ? agora.getTime() : Number.isFinite(agora) ? agora : Date.now());
// A aula que ainda não começou segue a grade de agora (spec §2); a que já começou fica com o que foi gravado.
export const aulaFutura = (dia, inicio, agora) => (instanteDaAula(dia, inicio)?.getTime() ?? -Infinity) > tempo(agora);
export const camposDaGrade = (grade, horario) => ({
  professorId: grade?.professorId ?? null,
  professorName: grade?.professorName ?? null,
  vagas: Number(horario?.vagas),
  duracaoMin: duracaoDoHorario(horario),
});

// O horário da grade ativa que dá esta aula (mesmo dia da semana e mesma chave),
// ou null. Sem ele a aula é órfã e não se concilia com os fixos: é a regra da
// tela e da gravação (agendaWrites.js).
export function horarioDaAula(grade, dia, chave) {
  if (!grade || grade.ativo === false) return null;
  const ds = diaSemanaDe(dia);
  return lista(grade.horarios).find((h) => Number(h?.diaSemana) === ds && chaveDaAula(grade.id, dia, h.inicio) === chave) ?? null;
}

// A reserva com `fora` (aluno trancado ou sem contrato numa aula futura) não
// ocupa vaga. A chave só existe nas aulas montadas para a tela.
export const ocupadasDe = (reservas) => lista(reservas).filter((r) => OCUPA.has(r?.status) && !r.fora).length;

// O documento de fixos é a fonte do horário fixo (decisão 3 do plano): entra quem
// é fixo no dia e não tem reserva valendo (a avulsa cancelada não segura, só a
// fixa cancelada, que é o histórico de quem cancelou o fixo naquele dia), sai a
// fixa marcada de quem deixou de ser fixo, e o resto fica como está.
export function conciliarFixos(reservas, fixosDoc, dia) {
  const atuais = lista(reservas);
  const fixosNoDia = lista(fixosDoc?.alunos).filter((a) => a?.leadId && ehFixoNoDia(a, dia));
  const fixos = new Set(fixosNoDia.map((a) => a.leadId));
  const comReserva = new Set(atuais.filter((r) => r?.status !== 'cancelada' || r.origem === 'fixo').map((r) => r?.leadId));
  const novas = [];
  for (const a of fixosNoDia) {
    if (comReserva.has(a.leadId)) continue;
    comReserva.add(a.leadId);
    novas.push({ leadId: a.leadId, nome: a.nome ?? null, contractId: null, origem: 'fixo', status: 'marcada' });
  }
  const mantidas = atuais.filter((r) => !(r?.origem === 'fixo' && r.status === 'marcada' && !fixos.has(r.leadId)));
  return [...novas, ...mantidas];
}

// `conciliar: false` é a aula órfã (sem horário na grade de hoje): mostra só o
// que está gravado, porque o fixo daquele horário não vale mais para ela. A
// aula cancelada também não concilia: o fixo posto depois não entra numa aula
// que não acontece.
function montarAula({ chave, dia, base, doc, fixosDoc, conciliar: concilia = true, agora, foraDe = null, foraNoPassado = false }) {
  const conciliar = concilia && doc?.status !== 'cancelada';
  // A aula gravada que ainda não começou fica com professor, vagas e duração da grade.
  const d = doc && conciliar && base.vagas != null && aulaFutura(dia, doc.inicio ?? base.inicio, agora)
    ? { ...doc, professorId: base.professorId ?? null, professorName: base.professorName ?? null, vagas: base.vagas, duracaoMin: base.duracaoMin }
    : (doc ?? {});
  let reservas = conciliar ? conciliarFixos(d.reservas, fixosDoc, dia) : lista(d.reservas);
  const modalidadeId = d.modalidadeId ?? base.modalidadeId ?? null;
  if (foraDe && (d.status ?? 'aberta') === 'aberta' && (foraNoPassado || aulaFutura(dia, d.inicio ?? base.inicio, agora))) {
    reservas = reservas.map((r) => {
      const fora = r?.status === 'marcada' ? foraDe(r.leadId, modalidadeId, dia) : null;
      return fora ? { ...r, fora } : r;
    });
  }
  return {
    chave,
    gradeId: base.gradeId ?? d.gradeId,
    horarioId: base.horarioId ?? d.horarioId,
    modalidadeId,
    unitId: d.unitId ?? base.unitId ?? null,
    professorId: d.professorId ?? base.professorId ?? null,
    professorName: d.professorName ?? base.professorName ?? null,
    gradeName: base.gradeName ?? null,
    dia,
    diaSemana: diaSemanaDe(dia),
    inicio: d.inicio ?? base.inicio,
    duracaoMin: d.duracaoMin ?? base.duracaoMin ?? duracaoDoHorario(d),
    vagas: d.vagas ?? base.vagas,
    status: d.status ?? 'aberta',
    reservas,
    ocupadas: ocupadasDe(reservas),
    fila: lista(d.fila),
    gravada: Boolean(doc),
    prazos: base.prazos ?? null,
    // Quem confirmou a presença, e quando (presenca.js).
    ...(d.concluidaEm ? { concluidaEm: d.concluidaEm, concluidaPor: d.concluidaPor ?? null } : {}),
    // Para a gaveta da aula cancelada dizer quem, quando e por quê (decisão 21).
    ...(d.status === 'cancelada' ? { canceladaPor: d.canceladaPor ?? null, canceladaMotivo: d.canceladaMotivo ?? null, atualizadoEm: d.atualizadoEm ?? null } : {}),
  };
}

// Uma aula por horário de cada grade ativa em cada dia da semana, mais as aulas
// gravadas cuja grade ficou inativa ou sumiu, ou cujo horário saiu da grade, para
// não esconder aluno marcado. Ordem: dia, depois a hora de início.
// `foraDe(leadId, modalidadeId, dia)` (foraDaAgenda, em aluno.js) marca quem não
// ocupa vaga; sem ele, como no PR 2, ninguém fica fora. A tela marca só a aula
// futura; o saldo de reposição pede `foraNoPassado` para marcar também a que passou.
export function aulasDaSemana({ grades, fixos, docs, segunda, agora, foraDe = null, foraNoPassado = false } = {}) {
  const dias = diasDaSemana(segunda);
  const naSemana = new Set(dias.map((d) => d.dia));
  const fixosPor = new Map(lista(fixos).map((f) => [`${f.gradeId}_${f.horarioId}`, f]));
  const docsPor = new Map(lista(docs).filter((d) => naSemana.has(d?.dia))
    .map((d) => [d.id ?? chaveDaAula(d.gradeId, d.dia, d.inicio), d]));
  const gradesPor = new Map(lista(grades).map((g) => [g.id, g]));
  const aulas = [];

  for (const g of lista(grades)) {
    // A grade de aula experimental e a de visita dão só os horários do Agendar.
    if (!g || g.ativo === false || !ehGradeDeAula(g)) continue;
    for (const h of lista(g.horarios)) {
      for (const { dia, diaSemana } of dias) {
        if (Number(h.diaSemana) !== diaSemana) continue;
        const chave = chaveDaAula(g.id, dia, h.inicio);
        const doc = docsPor.get(chave);
        docsPor.delete(chave);
        const base = {
          gradeId: g.id, horarioId: h.id, modalidadeId: g.modalidadeId, unitId: g.unitId,
          professorId: g.professorId, professorName: g.professorName, gradeName: g.name,
          inicio: h.inicio, duracaoMin: duracaoDoHorario(h), vagas: h.vagas, prazos: g.prazos,
        };
        aulas.push(montarAula({ chave, dia, base, doc, fixosDoc: fixosPor.get(`${g.id}_${h.id}`), agora, foraDe, foraNoPassado }));
      }
    }
  }

  // Sobraram as gravadas sem aula na grade de hoje.
  for (const [chave, doc] of docsPor) {
    const g = gradesPor.get(doc.gradeId);
    const h = horarioDaAula(g, doc.dia, chave);
    const base = { gradeId: doc.gradeId, horarioId: doc.horarioId, gradeName: g?.name, prazos: g?.prazos };
    aulas.push(montarAula({ chave, dia: doc.dia, base, doc, fixosDoc: h && fixosPor.get(`${g.id}_${h.id}`), conciliar: Boolean(h), agora, foraDe, foraNoPassado }));
  }

  return aulas.sort((a, b) => a.dia.localeCompare(b.dia) || String(a.inicio).localeCompare(String(b.inicio)));
}

const DIA_NOME = (dia) => (DIAS_DA_SEMANA.find((x) => x.id === diaSemanaDe(dia))?.nome ?? '').toLowerCase();

// A primeira aula futura gravada de um horário da grade com mais alunos marcados
// que as vagas do rascunho, ou null: { field, message, horarioId }. A aula futura
// segue as vagas da grade, e a regra (ocupadas <= vagas) a travaria. `aulas` são
// os documentos gravados da grade (com `id`), `fixos` os documentos de fixos.
export function problemaDeVagasComAulas({ grade, aulas, fixos, agora } = {}) {
  if (!grade?.id || grade.ativo === false) return null;
  const achadas = [];
  for (const a of lista(aulas)) {
    const chave = a?.id ?? chaveDaAula(a?.gradeId, a?.dia, a?.inicio);
    const h = horarioDaAula(grade, a?.dia, chave);
    if (!h || (a.status ?? 'aberta') !== 'aberta' || !aulaFutura(a.dia, a.inicio, agora)) continue;
    const fixosDoc = lista(fixos).find((f) => f?.gradeId === grade.id && f?.horarioId === h.id);
    const n = ocupadasDe(conciliarFixos(a.reservas, fixosDoc, a.dia));
    if (n > Number(h.vagas)) achadas.push({ a, h, n });
  }
  achadas.sort((x, y) => x.a.dia.localeCompare(y.a.dia) || String(x.a.inicio).localeCompare(String(y.a.inicio)));
  const p = achadas[0];
  if (!p) return null;
  const quantos = p.n === 1 ? '1 aluno marcado' : `${p.n} alunos marcados`;
  return {
    field: 'horarios',
    message: `A aula de ${DIA_NOME(p.a.dia)}, ${ddmm(p.a.dia)} às ${p.a.inicio} já tem ${quantos}. Baixe as vagas depois dessa aula, ou cancele algum aluno.`,
    horarioId: p.h.id,
  };
}
