// Os envios do contrato para assinar de um contrato vendido (etapa 2 dos
// modelos de contrato), ao vivo, só com a janela "Assinatura" aberta. Devolve
// { docs, erro }: docs é null até o primeiro retorno e na falha.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, ASSINATURAS_PATH } from '../lib/firebase.js';

export function useAssinaturasDoContrato({ db, contratoId, active = true }) {
  const [estado, setEstado] = useState({ chave: null, docs: null, erro: false });
  const chave = db && contratoId && active ? contratoId : null;
  useEffect(() => {
    if (!chave) return undefined;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', ASSINATURAS_PATH), where('contratoId', '==', chave));
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, docs: snap.docs.map((d) => ({ id: d.id, ...d.data() })), erro: false }),
      (e) => { console.error('useAssinaturasDoContrato', e); setEstado({ chave, docs: null, erro: true }); },
    );
  }, [db, chave]);
  return estado.chave === chave ? estado : { docs: null, erro: false };
}
