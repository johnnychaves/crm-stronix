// A troca do professor de um aluno feita no STRONIX Coach (coach-aluno-professor).
// Decisão do Johnny (07/12/2026): o professor do aluno se troca tanto aqui
// quanto no Coach, e a troca do Coach vem para cá, senão a sincronização a
// desfaz. Puro: recebe objetos simples e não toca o banco (a gravação mora no
// _coachDados.js). Quem pode trocar (dono e coordenação) o Coach confere antes.

export const PROFESSOR_MENSAGENS = Object.freeze({
  pedido: 'Pedido inválido.',
  aluno: 'Esse aluno não está mais entre os clientes da academia.',
  professor: 'Esse professor não está ativo no STRONIX 2.0.',
  bloqueada: 'O acesso desta academia está pausado. Fale com o gestor.',
});

// Um id de documento simples, para não virar caminho.
const idValido = (v) => typeof v === 'string' && v.length > 0 && v.length <= 200 && !v.includes('/');

// { leadId, professorId } do corpo, com professorId null para "sem professor",
// ou null quando o pedido não serve.
export function lerTrocaDeProfessor(corpo) {
  const leadId = corpo?.leadId;
  const professorId = corpo?.professorId ?? null;
  if (!idValido(leadId)) return null;
  if (professorId !== null && !idValido(professorId)) return null;
  return { leadId, professorId };
}

// O aluno que o Coach conhece: o lead que é cliente (o mesmo recorte do coach-alunos).
export const alunoDoCoach = (lead) => !!lead && lead.lifecycleBucket === 'cliente';

// O professor que pode receber aluno: cadastrado e ativo.
export const professorServe = (prof) => !!prof && prof.ativo !== false;
