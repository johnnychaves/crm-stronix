// Horários de aula experimental e de visita na ponte com o Stronizap (parte 4
// da entrega, pedido do Johnny de 10/12/2026): o balão e a IA só oferecem os
// horários da lista da academia, e o agendamento grava a vaga como a ficha.
//
// A conta do horário é a de src/lib/agenda/horariosExp.js (sem import), mas o
// dia e a hora são sempre os de Brasília (_horarioDeBrasilia.js): a função da
// Vercel roda em UTC, e o horariosExp.js lê o relógio do processo para montar
// o dia (inicioDoHorario, diaSemanaDe, chaveDoDia). Daqui só saem as contas
// que não dependem de fuso (registroOcupa, vagaParaGravar, que comparam
// instantes) e o cadastro.
//
// O firebase-admin passa por cima das regras do Firestore, então o que a regra
// de stronix_exp_vagas garante (regravar só a vaga vencida, no mesmo instante
// do registro) é refeito aqui, pelo vagaParaGravar, com os registros do dia e
// as vagas lidos na transação do agendamento.
//
// Os horários moram na Grade de horários, nas grades de aula experimental e de
// visita (src/lib/agenda/grades.js). `listas` é o que o horariosDasGrades tira
// delas: { horariosExperimental, horariosVisita }.
//
// Spec: docs/superpowers/specs/2026-12-10-horarios-experimental-design.md
import {
  TIPOS_DE_HORARIO, DIAS_NO_AGENDAR, normalizarHorariosExp, horariosPara, registroOcupa, vagaParaGravar, idDaVaga, VAGAS_LIDAS,
  horariosDasGrades
} from '../src/lib/agenda/horariosExp.js';
import { diaDeBrasilia, diaDaSemanaDoDia, isoDoDia, instanteDeBrasilia, meiaNoiteDoDia } from './_horarioDeBrasilia.js';
import { refusal } from './_zapLead.js';

// Até onde procurar os dias com horário (o DIAS_PROCURADOS do horariosExp.js).
export const DIAS_PROCURADOS = 21;

export const ZAP_HORARIOS_MESSAGES = Object.freeze({
  foraDaLista: 'Esse horário não está na lista de horários da academia. Escolha um dos horários oferecidos.',
  cheio: 'Esse horário acabou de ser ocupado. Escolha outro.'
});

// Dia da semana curto, sem "-feira": o balão do Stronizap tem 380px.
const WEEKDAY_LABEL = Object.freeze(['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']);

// "Hoje", "Amanhã" ou o dia da semana. `offset` é a distância de hoje em dias.
export function rotuloDoDia(dia, offset) {
  if (offset === 0) return 'Hoje';
  if (offset === 1) return 'Amanhã';
  return WEEKDAY_LABEL[diaDaSemanaDoDia(dia)];
}

// Segunda é 1 e domingo é 7, como no cadastro dos horários.
const semanaDoDia = (dia) => ((diaDaSemanaDoDia(dia) + 6) % 7) + 1;

// O tipo do horário pelo tipo do agendamento.
export const tipoDoHorario = (type) => (type === 'visita' ? TIPOS_DE_HORARIO.VISITA : TIPOS_DE_HORARIO.AULA);

// O instante do horário no dia (número do diaDeBrasilia), em Brasília.
const inicioNoDia = (dia, horario) => instanteDeBrasilia(isoDoDia(dia), horario.inicio);

// Os horários de um dia que ainda não passaram, com as vagas que sobram.
function linhasDoDia({ horarios, dia, registros, now, tipo, modalities, units }) {
  return horarios
    .filter((h) => h.diaSemana === semanaDoDia(dia))
    .map((h) => {
      const inicio = inicioNoDia(dia, h);
      const ocupam = registros.filter((r) => registroOcupa(r, { horario: h, inicio, tipo, modalities, units })).length;
      return { horario: h, inicio, livres: Math.max(0, h.vagas - ocupam) };
    })
    .filter((l) => l.inicio && l.inicio.getTime() > now.getTime())
    .sort((a, b) => a.inicio - b.inicio);
}

// Os próximos dias com horário de uma lista, até cinco, como o Agendar da
// ficha. O horário cheio vai junto, com `livres: 0`, para o balão mostrar
// fechado; o que já passou fica de fora.
function diasDaLista({ horarios, registros, now, tipo, modalities, units }) {
  const hoje = diaDeBrasilia(now);
  const out = [];
  for (let k = 0; out.length < DIAS_NO_AGENDAR && k < DIAS_PROCURADOS; k++) {
    const dia = hoje + k;
    const linhas = linhasDoDia({ horarios, dia, registros, now, tipo, modalities, units });
    if (!linhas.length) continue;
    out.push({
      date: isoDoDia(dia),
      label: rotuloDoDia(dia, k),
      times: linhas.map((l) => ({
        time: l.horario.inicio, durationMin: l.horario.duracaoMin, vagas: l.horario.vagas, livres: l.livres
      }))
    });
  }
  return out;
}

// A janela dos registros que o schedule-options lê para contar as vagas.
export function janelaDosHorarios(now = new Date()) {
  const hoje = diaDeBrasilia(now);
  return { de: meiaNoiteDoDia(hoje), ate: meiaNoiteDoDia(hoje + DIAS_PROCURADOS) };
}

// As listas a partir das grades lidas de stronix_grades.
export const listasDasGrades = (grades) => horariosDasGrades(grades);

// Há horário cadastrado? Sem nenhum, a rota nem lê os registros.
export function temHorarios(listas) {
  return normalizarHorariosExp(listas?.horariosExperimental, TIPOS_DE_HORARIO.AULA).length > 0
    || normalizarHorariosExp(listas?.horariosVisita, TIPOS_DE_HORARIO.VISITA).length > 0;
}

const nome = (v) => (typeof v === 'string' && v.trim() !== '' ? v : null);

// Os horários do balão: por modalidade (aula) e por unidade (visita), só as que
// têm horário, com os próximos dias. Modalidade ou unidade fora da lista
// continua com o dia e a hora livres de antes. `modalities` e `units` são os
// documentos dos catálogos; `registros`, os de stronix_aulas da janela.
export function horariosDaPonte({ listas, modalities = [], units = [], registros = [], now = new Date() }) {
  const aula = normalizarHorariosExp(listas?.horariosExperimental, TIPOS_DE_HORARIO.AULA);
  const visita = normalizarHorariosExp(listas?.horariosVisita, TIPOS_DE_HORARIO.VISITA);
  const porModalidade = modalities
    .filter((m) => nome(m.name))
    .map((m) => ({ m, hs: aula.filter((h) => h.modalidadeIds.includes(m.id)) }))
    .filter(({ hs }) => hs.length)
    .map(({ m, hs }) => ({
      modality: m.name,
      days: diasDaLista({ horarios: hs, registros, now, tipo: TIPOS_DE_HORARIO.AULA, modalities, units })
    }));
  const porUnidade = units
    .filter((u) => nome(u.name))
    .map((u) => ({ u, hs: visita.filter((h) => h.unidadeId === u.id) }))
    .filter(({ hs }) => hs.length)
    .map(({ u, hs }) => ({
      unit: u.name,
      days: diasDaLista({ horarios: hs, registros, now, tipo: TIPOS_DE_HORARIO.VISITA, modalities, units })
    }));
  return { aula: porModalidade, visita: porUnidade };
}

// O horário da lista que o pedido escolheu, conferido antes da transação:
//   - { horario: null } quando a modalidade (ou a unidade) não tem horário, e o
//     agendamento segue com o dia e a hora livres;
//   - { horario, tipo, dia } quando o dia e a hora batem com um horário;
//   - { refusal } quando a modalidade tem horários e o pedido está fora deles.
// Só a visita e a aula experimental passam aqui.
export function horarioDoPedido({ listas, schedule, at, modalities = [], units = [] }) {
  const tipo = tipoDoHorario(schedule.type);
  const lista = horariosPara({
    horarios: tipo === TIPOS_DE_HORARIO.VISITA ? listas?.horariosVisita : listas?.horariosExperimental,
    tipo, modalidade: schedule.modality, unidade: schedule.unit, modalities, units
  });
  if (!lista.length) return { horario: null };
  const dia = diaDeBrasilia(at);
  const horario = lista.find((h) => h.diaSemana === semanaDoDia(dia) && inicioNoDia(dia, h)?.getTime() === at.getTime());
  if (!horario) return { refusal: refusal(422, 'fora_dos_horarios', ZAP_HORARIOS_MESSAGES.foraDaLista, { field: 'time' }) };
  return { horario, tipo, dia };
}

// A recusa do horário que encheu entre o balão e a gravação.
export const horarioCheio = () => refusal(422, 'horario_cheio', ZAP_HORARIOS_MESSAGES.cheio, { field: 'time' });

// Os ids das vagas do horário no dia (n de 1 a VAGAS_LIDAS, e não só às vagas
// do horário: uma vaga antiga pode ter ficado presa), para a transação ler.
export function idsDasVagas({ horario, dia }) {
  return Array.from({ length: VAGAS_LIDAS }, (_, i) => idDaVaga(horario.id, isoDoDia(dia), i + 1));
}

// A janela dos registros do dia, para a transação ler.
export function janelaDoDia(dia) {
  return { de: meiaNoiteDoDia(dia), ate: meiaNoiteDoDia(dia + 1) };
}

// A vaga a gravar, com o que a transação leu: o documento (as chaves de
// CHAVES_DA_VAGA) e o id, { jaTem: true } quando o registro já segura uma vaga
// do horário, ou null quando o horário encheu.
// `registros` são os do dia, já como ficam depois desta gravação (o registro
// que fecha com o status novo); `vagas` são os documentos lidos (ou null), na
// ordem de idsDasVagas; `aulaId` é o registro deste agendamento.
export function vagaDoPedido({
  tenantId, horario, tipo, dia, at, registros, vagas, aulaId, porUid = null, em, modalities = [], units = []
}) {
  const escolha = vagaParaGravar({ horario, inicio: at, registros, vagas, aulaId, tipo, modalities, units });
  if (!escolha) return null;
  if (escolha.jaTem) return { jaTem: true };
  const diaIso = isoDoDia(dia);
  return {
    id: idDaVaga(horario.id, diaIso, escolha.n),
    doc: { tenantId, horarioId: horario.id, dia: diaIso, n: escolha.n, inicio: at, aulaId, porUid, em }
  };
}
