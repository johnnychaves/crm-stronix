// As linhas do Registro geral do lead, ao vivo, só com a gaveta aberta
// (`active`). Devolve { linhas, erro }: linhas é null até o primeiro retorno e
// na falha, e erro diz que a leitura falhou (a falha não pode parecer "nenhum
// registro"). A ordem é feita na tela, para a consulta não pedir índice.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, REGISTRO_PATH } from '../lib/firebase.js';

export function useRegistroDaFicha({ db, leadId, active = true }) {
  const [estado, setEstado] = useState({ linhas: null, erro: false });
  useEffect(() => {
    if (!db || !leadId || !active) return undefined;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', REGISTRO_PATH), where('leadId', '==', leadId));
    return onSnapshot(
      q,
      (snap) => setEstado({ linhas: snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })), erro: false }),
      (e) => { console.error('useRegistroDaFicha', e); setEstado({ linhas: null, erro: true }); }
    );
  }, [db, leadId, active]);
  return estado;
}
