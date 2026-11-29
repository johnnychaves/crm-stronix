// Os títulos do Financeiro da pessoa, ao vivo, para a aba Financeiro da ficha
// (spec 2026-11-29-financeiro-do-cliente, seção 4). `active` junta o portão de
// ociosidade do App, o módulo, quem vende e a aba aberta: fora disso, nada é
// lido. A ficha remonta por lead, então o hook não reseta entre leads. Devolve
// null até o primeiro retorno (e [] se a leitura falhar).
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, TITULOS_PATH } from '../lib/firebase.js';

export function useLeadTitulos({ db, leadId, active = true }) {
  const [titulos, setTitulos] = useState(null);
  useEffect(() => {
    if (!db || !leadId || !active) return undefined;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH), where('leadId', '==', leadId));
    return onSnapshot(
      q,
      (snap) => setTitulos(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (e) => { console.error('useLeadTitulos', e); setTitulos([]); }
    );
  }, [db, leadId, active]);
  return titulos;
}
