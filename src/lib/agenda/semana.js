// src/lib/agenda/semana.js
// A conta pura da Agenda da semana: os dias, a chave e o instante de cada aula,
// a conciliação do horário fixo e as aulas da semana que a tela desenha.
// Spec: docs/superpowers/specs/2026-12-03-agendas-design.md (seções 4, 5 e 12).
// Só importa conta pura: nada de Firestore nem de tela.
import { instanteDeBrasilia, diaDaSemanaDoDia } from '../../../api/_horarioDeBrasilia.js';
import { numeroDoDia, somarDias, diaValido } from '../faltosos/dias.js';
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

export const ehFixoNoDia = (aluno, dia) => diaValido(aluno?.desde) && aluno.desde <= dia;

// O horário da grade ativa que dá esta aula (mesmo dia da semana e mesma chave),
// ou null. Sem ele a aula é órfã e não se concilia com os fixos: é a regra da
// tela e da gravação (agendaWrites.js).
export function horarioDaAula(grade, dia, chave) {
  if (!grade || grade.ativo === false) return null;
  const ds = diaSemanaDe(dia);
  return lista(grade.horarios).find((h) => Number(h?.diaSemana) === ds && chaveDaAula(grade.id, dia, h.inicio) === chave) ?? null;
}

export const ocupadasDe = (reservas) => lista(reservas).filter((r) => OCUPA.has(r?.status)).length;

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
// que está gravado, porque o fixo daquele horário não vale mais para ela.
function montarAula({ chave, dia, base, doc, fixosDoc, conciliar = true }) {
  const d = doc ?? {};
  const reservas = conciliar ? conciliarFixos(d.reservas, fixosDoc, dia) : lista(d.reservas);
  return {
    chave,
    gradeId: base.gradeId ?? d.gradeId,
    horarioId: base.horarioId ?? d.horarioId,
    modalidadeId: d.modalidadeId ?? base.modalidadeId ?? null,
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
  };
}

// Uma aula por horário de cada grade ativa em cada dia da semana, mais as aulas
// gravadas cuja grade ficou inativa ou sumiu, ou cujo horário saiu da grade, para
// não esconder aluno marcado. Ordem: dia, depois a hora de início.
export function aulasDaSemana({ grades, fixos, docs, segunda } = {}) {
  const dias = diasDaSemana(segunda);
  const naSemana = new Set(dias.map((d) => d.dia));
  const fixosPor = new Map(lista(fixos).map((f) => [`${f.gradeId}_${f.horarioId}`, f]));
  const docsPor = new Map(lista(docs).filter((d) => naSemana.has(d?.dia))
    .map((d) => [d.id ?? chaveDaAula(d.gradeId, d.dia, d.inicio), d]));
  const gradesPor = new Map(lista(grades).map((g) => [g.id, g]));
  const aulas = [];

  for (const g of lista(grades)) {
    if (!g || g.ativo === false) continue;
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
        aulas.push(montarAula({ chave, dia, base, doc, fixosDoc: fixosPor.get(`${g.id}_${h.id}`) }));
      }
    }
  }

  // Sobraram as gravadas sem aula na grade de hoje.
  for (const [chave, doc] of docsPor) {
    const g = gradesPor.get(doc.gradeId);
    const h = horarioDaAula(g, doc.dia, chave);
    const base = { gradeId: doc.gradeId, horarioId: doc.horarioId, gradeName: g?.name, prazos: g?.prazos };
    aulas.push(montarAula({ chave, dia: doc.dia, base, doc, fixosDoc: h && fixosPor.get(`${g.id}_${h.id}`), conciliar: Boolean(h) }));
  }

  return aulas.sort((a, b) => a.dia.localeCompare(b.dia) || String(a.inicio).localeCompare(String(b.inicio)));
}
