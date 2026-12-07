// As aulas da agenda (stronix_agenda_aulas) de uma semana, ao vivo. Um campo só
// (`dia`), sem índice composto. O estado leva a academia e a segunda junto: a
// semana nova nunca mostra as aulas da anterior, fica null até chegar.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, AGENDA_AULAS_PATH } from '../lib/firebase.js';
import { diaValido, somarDias } from '../lib/faltosos/dias.js';

export function useAulasDaSemana({ db, segunda, active = true }) {
  const chave = `${appId}|${segunda}`;
  const [estado, setEstado] = useState({ chave: null, aulas: null, erro: false });
  useEffect(() => {
    if (!db || !active || !diaValido(segunda)) return undefined;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', AGENDA_AULAS_PATH), where('dia', '>=', segunda), where('dia', '<=', somarDias(segunda, 6)));
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, aulas: snap.docs.map((d) => ({ id: d.id, ...d.data() })), erro: false }),
      (e) => { console.error('useAulasDaSemana', e); setEstado({ chave, aulas: null, erro: true }); }
    );
  }, [db, active, segunda, chave]);
  return estado.chave === chave ? { aulas: estado.aulas, erro: estado.erro } : { aulas: null, erro: false };
}
