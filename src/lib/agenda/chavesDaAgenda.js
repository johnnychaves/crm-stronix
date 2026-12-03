// As chaves que o firestore.rules aceita em stronix_agenda_fixos e
// stronix_agenda_aulas (spec 2026-12-03-agendas). A gravação usa estas listas
// para gravar só o que a regra aceita, e o agendaRules.test.js confere que o
// texto das regras tem exatamente estas listas.
export const CHAVES_FIXOS = [
  'tenantId', 'gradeId', 'horarioId', 'modalidadeId', 'alunos', 'alunoIds', 'atualizadoPorId', 'atualizadoEm',
];

export const CHAVES_AULA_OBRIGATORIAS = [
  'tenantId', 'gradeId', 'horarioId', 'modalidadeId', 'unitId', 'professorId', 'professorName',
  'dia', 'inicio', 'duracaoMin', 'vagas', 'status', 'ocupadas', 'reservas', 'fila', 'alunoIds',
  'atualizadoPorId', 'atualizadoEm',
];

// As quatro de fora só entram quando o PR 3 (cancelada) e o PR 4 (concluida) abrirem o status.
export const CHAVES_AULA = [
  ...CHAVES_AULA_OBRIGATORIAS, 'canceladaPor', 'canceladaMotivo', 'concluidaPor', 'concluidaEm',
];
