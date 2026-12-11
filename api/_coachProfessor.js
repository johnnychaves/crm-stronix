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

// O lote de trocas do Coach (coach-alunos-professor), da transferência de
// carteira feita lá (proposta de 11/12/2026). Até TROCAS_MAX por pedido.
export const TROCAS_MAX = 500;
export function lerTrocasDeProfessor(corpo) {
  const trocas = corpo?.trocas;
  if (!Array.isArray(trocas) || !trocas.length || trocas.length > TROCAS_MAX) return null;
  const lidas = trocas.map(lerTrocaDeProfessor);
  if (lidas.some((t) => !t)) return null;
  if (new Set(lidas.map((t) => t.leadId)).size !== lidas.length) return null;
  return lidas;
}
