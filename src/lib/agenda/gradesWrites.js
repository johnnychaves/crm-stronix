// A gravação das grades de horários (spec 2026-12-03-agendas). Cada grade é um
// documento regravado inteiro. As chaves são as que a regra de stronix_grades
// aceita (gradesRules.test.js): mudou aqui, muda a regra e publica no console.
import { collection, deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, GRADES_PATH } from '../firebase.js';

const colecao = (db) => collection(db, 'artifacts', appId, 'public', 'data', GRADES_PATH);
const maiorOrder = (grades) => grades.reduce((mx, g) => Math.max(mx, Number(g.order) || 0), 0);

// `payload` vem do gradeDoRascunho. Devolve o id da grade.
export async function salvarGrade({ db, id = null, payload, grades: gradesOuNull = [], appUser }) {
  const grades = gradesOuNull ?? []; // useGrades devolve null enquanto carrega
  const ref = id ? doc(colecao(db), id) : doc(colecao(db));
  const atual = id ? grades.find((g) => g.id === id) : null;
  const order = atual && typeof atual.order === 'number' ? atual.order
    : id && typeof payload.order === 'number' ? payload.order
    : maiorOrder(grades) + 1;
  await setDoc(ref, {
    tenantId: appId,
    tipo: payload.tipo ?? 'aula',
    name: payload.name,
    modalidadeId: payload.modalidadeId,
    unitId: payload.unitId,
    professorId: payload.professorId,
    professorName: payload.professorName,
    ativo: payload.ativo,
    order,
    prazos: payload.prazos,
    horarios: payload.horarios,
    atualizadoPorId: appUser?.id ?? null,
    atualizadoEm: serverTimestamp(),
  });
  return ref.id;
}

export const excluirGrade = (db, id) => deleteDoc(doc(colecao(db), id));
