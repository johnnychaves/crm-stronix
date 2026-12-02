// O documento de um mês das Metas da academia (stronix_metas/AAAA-MM), ao vivo
// (spec 2026-11-29-comissao-no-contrato-e-metas, "Leitura"). `active` junta o
// portão de ociosidade do App e o módulo. Devolve { metas, erro }: `metas` é
// null enquanto carrega e [] quando o mês não tem documento. O estado leva o
// mês junto, para a troca de mês não mostrar um instante as metas do anterior.
import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { appId, METAS_PATH } from '../lib/firebase.js';

export function useMetasDoMes({ db, mes, active = true }) {
  // A academia vai na chave: o "Acessar como" troca de academia sem desmontar.
  const chave = `${appId}:${mes}`;
  const [estado, setEstado] = useState({ chave: null, metas: null, erro: false });
  useEffect(() => {
    if (!db || !mes || !active) return undefined;
    return onSnapshot(
      doc(db, 'artifacts', appId, 'public', 'data', METAS_PATH, mes),
      (snap) => setEstado({ chave, metas: snap.exists() ? snap.data().metas || [] : [], erro: false }),
      (e) => { console.error('useMetasDoMes', e); setEstado({ chave, metas: [], erro: true }); }
    );
  }, [db, mes, active, chave]);
  return estado.chave === chave ? { mes, metas: estado.metas, erro: estado.erro } : { mes, metas: null, erro: false };
}
