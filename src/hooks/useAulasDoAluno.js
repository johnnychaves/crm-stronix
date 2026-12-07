// As aulas da agenda em que o aluno está marcado (`alunoIds` array-contains),
// ao vivo, para a aba Frequência da ficha. Estado chaveado pela academia e pelo
// lead: trocar de ficha nunca mostra as aulas da anterior.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, AGENDA_AULAS_PATH } from '../lib/firebase.js';

export function useAulasDoAluno({ db, leadId, active = true }) {
  const chave = `${appId}|${leadId}`;
  const [estado, setEstado] = useState({ chave: null, aulas: null, erro: false });
  useEffect(() => {
    if (!db || !leadId || !active) return undefined;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', AGENDA_AULAS_PATH), where('alunoIds', 'array-contains', leadId));
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, aulas: snap.docs.map((d) => ({ id: d.id, ...d.data() })), erro: false }),
      (e) => { console.error('useAulasDoAluno', e); setEstado({ chave, aulas: null, erro: true }); }
    );
  }, [db, leadId, active, chave]);
  return estado.chave === chave ? { aulas: estado.aulas, erro: estado.erro } : { aulas: null, erro: false };
}
