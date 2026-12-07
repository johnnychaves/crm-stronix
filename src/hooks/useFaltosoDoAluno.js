// O estado de falta de um aluno (stronix_faltosos/{leadId}), ao vivo, para a
// faixa "Sem vir" e o ponto da aba Frequência da ficha (2C). `active` junta o
// portão de ociosidade, o módulo e o cliente: fora disso, nada é lido. A ficha
// remonta por lead, então o hook não reseta entre leads. Devolve null sem
// documento, até o primeiro retorno e se a leitura falhar.
import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { appId, FALTOSOS_PATH } from '../lib/firebase.js';

export function useFaltosoDoAluno({ db, leadId, active = true }) {
  const [estado, setEstado] = useState(null);
  useEffect(() => {
    if (!db || !leadId || !active) return undefined;
    try {
      return onSnapshot(
        doc(db, 'artifacts', appId, 'public', 'data', FALTOSOS_PATH, leadId),
        (snap) => setEstado(snap.exists() ? { id: snap.id, ...snap.data({ serverTimestamps: 'estimate' }) } : null),
        (e) => { console.error('useFaltosoDoAluno', e); setEstado(null); },
      );
    } catch (e) {
      // A faixa é um extra: uma falha aqui não pode derrubar a ficha.
      console.error('useFaltosoDoAluno', e);
      return undefined;
    }
  }, [db, leadId, active]);
  return estado;
}
