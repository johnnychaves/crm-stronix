// As grades de horários da academia, ao vivo (spec 2026-12-03-agendas).
// `active` junta o portão de ociosidade do App e o módulo. Devolve { grades,
// erro }: `grades` é null enquanto carrega. O estado leva a academia junto,
// para a troca de academia sem recarregar não mostrar a lista da anterior.
// Por padrão vêm só as grades de aulas: as de aula experimental e de visita
// (src/lib/agenda/grades.js, tipoDaGrade) não viram aula da Agenda, da
// Ocupação nem da ficha. A Grade de horários e o App pedem todas (`soAulas: false`).
import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { appId, GRADES_PATH } from '../lib/firebase.js';
import { ehGradeDeAula } from '../lib/agenda/grades.js';

export function useGrades({ db, active = true, soAulas = true }) {
  const chave = appId;
  const [estado, setEstado] = useState({ chave: null, grades: null, erro: false });
  useEffect(() => {
    if (!db || !active) return undefined;
    return onSnapshot(
      collection(db, 'artifacts', appId, 'public', 'data', GRADES_PATH),
      (snap) => setEstado({ chave, grades: snap.docs.map((d) => ({ id: d.id, ...d.data() })), erro: false }),
      (e) => { console.error('useGrades', e); setEstado({ chave, grades: [], erro: true }); }
    );
  }, [db, active, chave]);
  const daAcademia = estado.chave === chave;
  const grades = useMemo(() => {
    if (!daAcademia || !estado.grades) return null;
    return soAulas ? estado.grades.filter(ehGradeDeAula) : estado.grades;
  }, [daAcademia, estado.grades, soAulas]);
  return daAcademia ? { grades, erro: estado.erro } : { grades: null, erro: false };
}
