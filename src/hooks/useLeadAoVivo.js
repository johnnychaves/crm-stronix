// Um lead ao vivo, pelo id, lido como a ficha lê (normalizeLeadDoc). Para quem
// grava a partir de outra tela (a gaveta do horário da Agenda diária agenda
// sem abrir a ficha). Devolve undefined enquanto carrega, null quando o lead
// não existe ou a leitura falha, e o lead quando chega. O componente que usa
// remonta por lead (key), então o hook não reseta entre leads.
import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { normalizeLeadDoc } from '../lib/leads.js';

export function useLeadAoVivo({ db, leadId, active = true }) {
  const [lead, setLead] = useState(undefined);
  useEffect(() => {
    if (!db || !leadId || !active) return undefined;
    return onSnapshot(
      doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, leadId),
      (s) => setLead(s.exists() ? normalizeLeadDoc(s) : null),
      (e) => { console.error('useLeadAoVivo', e); setLead(null); },
    );
  }, [db, leadId, active]);
  return lead;
}
