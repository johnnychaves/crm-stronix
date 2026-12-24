// O que os relatórios Sem vir e Clientes bloqueados leem além dos contratos e
// dos leads, só na Gestão e só com o relatório aberto:
// - a integração da catraca, em tenants/{id} (os avisos da recepção e desde
//   quando há histórico), o mesmo documento da tela de Conexões;
// - os alunos faltando agora (stronix_faltosos), que dizem a última presença da
//   importação e o contato do professor. Só status == 'faltando', um campo só,
//   sem índice novo.
// Cada um devolve o valor (null enquanto carrega) e `erro`.
import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { appId, FALTOSOS_PATH } from '../lib/firebase.js';

const VAZIO = Object.freeze({ valor: null, erro: false });

export function useIntegracaoDaCatraca({ db, active = true }) {
  const [estado, setEstado] = useState(VAZIO);
  useEffect(() => {
    if (!db || !active) return undefined;
    return onSnapshot(
      doc(db, 'tenants', appId),
      (snap) => setEstado({ valor: snap.data()?.integrations?.catraca ?? {}, erro: false }),
      (e) => { console.error('relatórios: catraca', e); setEstado({ valor: null, erro: true }); },
    );
  }, [db, active]);
  return { integracao: estado.valor, erro: estado.erro };
}

export function useFaltandoAgora({ db, active = true }) {
  const [estado, setEstado] = useState(VAZIO);
  useEffect(() => {
    if (!db || !active) return undefined;
    return onSnapshot(
      query(collection(db, 'artifacts', appId, 'public', 'data', FALTOSOS_PATH), where('status', '==', 'faltando')),
      (snap) => setEstado({ valor: new Map(snap.docs.map((d) => [d.id, d.data({ serverTimestamps: 'estimate' })])), erro: false }),
      (e) => { console.error('relatórios: faltosos', e); setEstado({ valor: null, erro: true }); },
    );
  }, [db, active]);
  return { faltas: estado.valor, erro: estado.erro };
}
