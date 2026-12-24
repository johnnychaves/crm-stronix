// Os leads com a marca do bloqueio da Next Fit (src/lib/bloqueioNextFit.js), ao
// vivo. Uma consulta de um campo só, sem índice novo; o Liberar apaga o campo e
// a pessoa sai daqui. Devolve { leads, erro }: leads é null até chegar.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';

export function useBloqueadosNextFit({ db, active = true }) {
  const [estado, setEstado] = useState({ leads: null, erro: false });
  useEffect(() => {
    if (!db || !active) return undefined;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', LEADS_PATH), where('bloqueioNextFit.ativo', '==', true));
    return onSnapshot(
      q,
      (snap) => setEstado({ leads: snap.docs.map((d) => ({ id: d.id, ...d.data() })), erro: false }),
      (e) => { console.error('useBloqueadosNextFit', e?.code); setEstado({ leads: null, erro: true }); },
    );
  }, [db, active]);
  return estado;
}
