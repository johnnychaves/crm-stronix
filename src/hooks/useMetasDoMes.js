// O documento de um mês das Metas da academia (stronix_metas/AAAA-MM), ao vivo
// (spec 2026-11-29-comissao-no-contrato-e-metas, "Leitura"). `active` junta o
// portão de ociosidade do App e o módulo. Devolve { metas, erro }: `metas` é
// null enquanto carrega e [] quando o mês não tem documento. O estado leva o
// mês junto, para a troca de mês não mostrar um instante as metas do anterior.
import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { appId, METAS_PATH } from '../lib/firebase.js';

export function useMetasDoMes({ db, mes, active = true }) {
  const [estado, setEstado] = useState({ mes: null, metas: null, erro: false });
  useEffect(() => {
    if (!db || !mes || !active) return undefined;
    return onSnapshot(
      doc(db, 'artifacts', appId, 'public', 'data', METAS_PATH, mes),
      (snap) => setEstado({ mes, metas: snap.exists() ? snap.data().metas || [] : [], erro: false }),
      (e) => { console.error('useMetasDoMes', e); setEstado({ mes, metas: [], erro: true }); }
    );
  }, [db, mes, active]);
  return estado.mes === mes ? estado : { mes, metas: null, erro: false };
}
