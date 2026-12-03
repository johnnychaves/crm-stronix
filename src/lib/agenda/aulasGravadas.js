// Decisão 4 do plano do PR 2: antes de pôr um horário fixo, as chaves das aulas
// já gravadas daquele horário a partir do início, que o porFixo relê na
// transação para conferir a vaga. Um campo só na consulta, sem índice composto.
// A gaveta da aula ainda faz a mesma consulta dentro dela e pode importar daqui.
import { collection, getDocs, query, where } from 'firebase/firestore';
import { appId, AGENDA_AULAS_PATH } from '../firebase.js';

export async function aulasGravadasDoHorario({ db, gradeId, horarioId, desde }) {
  const snap = await getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', AGENDA_AULAS_PATH), where('gradeId', '==', gradeId)));
  return snap.docs
    .filter((d) => { const x = d.data(); return x.horarioId === horarioId && x.dia >= desde; })
    .map((d) => d.id);
}
