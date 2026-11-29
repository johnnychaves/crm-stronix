// Os leads com o professor no cadastro (professorId), para a turma do Início
// (spec 2026-11-29-inicio; leitura nova aprovada em 29/11/2026). Um where de um
// campo, no índice automático, ao vivo e preso ao portão de ociosidade. Quem já
// saiu da turma não vem, então a série dos meses antigos não conta essa pessoa.
// Devolve null enquanto a primeira leitura não chega.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { normalizeLeadDoc } from '../lib/leads.js';

export function useClientesDoProfessor({ db, professorId, active = true }) {
  const chave = professorId ? `${appId}:${professorId}` : null;
  const [lido, setLido] = useState({ chave: null, leads: null });

  useEffect(() => {
    if (!db || !professorId || !active) return undefined;
    return onSnapshot(
      query(collection(db, 'artifacts', appId, 'public', 'data', LEADS_PATH), where('professorId', '==', professorId)),
      (snap) => setLido({ chave, leads: snap.docs.map(normalizeLeadDoc) }),
      (e) => { console.error('useClientesDoProfessor', e); setLido({ chave, leads: [] }); },
    );
  }, [db, professorId, active, chave]);

  return lido.chave === chave ? lido.leads : null;
}
