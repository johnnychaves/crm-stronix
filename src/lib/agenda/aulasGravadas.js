// Decisão 4 do plano do PR 2: antes de pôr um horário fixo, as chaves das aulas
// já gravadas daquele horário a partir do início, que o porFixo relê na
// transação para conferir a vaga. Um campo só na consulta, sem índice composto.
// A gaveta da aula ainda faz a mesma consulta dentro dela e pode importar daqui.
import { collection, getDocs, query, where } from 'firebase/firestore';
import { appId, AGENDA_AULAS_PATH } from '../firebase.js';
import { somarDias } from '../faltosos/dias.js';

// Todas as aulas gravadas de uma grade, com o id. A gaveta da grade usa para não
// baixar as vagas de um horário abaixo dos marcados de uma aula futura.
export async function aulasGravadasDaGrade({ db, gradeId }) {
  const snap = await getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', AGENDA_AULAS_PATH), where('gradeId', '==', gradeId)));
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}

export async function aulasGravadasDoHorario({ db, gradeId, horarioId, desde }) {
  const aulas = await aulasGravadasDaGrade({ db, gradeId });
  return aulas.filter((x) => x.horarioId === horarioId && x.dia >= desde).map((x) => x.id);
}

// As aulas gravadas em que o aluno tem reserva (o alunoIds guarda também as
// canceladas), com o id. A gaveta usa para o saldo de reposição, e o
// cancelamento do contrato para as chaves da cascata.
export async function aulasDoAluno({ db, leadId }) {
  const snap = await getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', AGENDA_AULAS_PATH), where('alunoIds', 'array-contains', leadId)));
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}

// As aulas gravadas da semana que começa na `segunda` (a mesma consulta do
// useAulasDaSemana, uma vez só). A aba Frequência da ficha usa no Cancelar com fila,
// para saber quem da fila cabe na semana.
export async function aulasGravadasDaSemana({ db, segunda }) {
  const snap = await getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', AGENDA_AULAS_PATH), where('dia', '>=', segunda), where('dia', '<=', somarDias(segunda, 6))));
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}
