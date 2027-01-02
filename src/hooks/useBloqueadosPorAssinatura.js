// Os envios do contrato para assinar que ainda esperam a assinatura (tela
// Clientes bloqueados). Uma consulta de um campo só (status == 'enviado'), sem
// índice novo: o assinado e o trocado saem dela, então a lista não cresce com o
// tempo. Quem passou do prazo e quem passa logo é decidido na tela
// (listaDeBloqueados). Devolve { docs, erro }: docs é null até chegar.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, ASSINATURAS_PATH } from '../lib/firebase.js';

export function useBloqueadosPorAssinatura({ db, active = true }) {
  const [estado, setEstado] = useState({ docs: null, erro: false });
  useEffect(() => {
    if (!db || !active) return undefined;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', ASSINATURAS_PATH), where('status', '==', 'enviado'));
    return onSnapshot(
      q,
      (snap) => setEstado({ docs: snap.docs.map((d) => ({ id: d.id, ...d.data() })), erro: false }),
      (e) => { console.error('useBloqueadosPorAssinatura', e); setEstado({ docs: null, erro: true }); },
    );
  }, [db, active]);
  return estado;
}
