// Os alunos de horário fixo (stronix_agenda_fixos), ao vivo: um documento por
// horário com aluno, coleção pequena, lida inteira. Estado chaveado pela
// academia, para a troca de academia não mostrar os da anterior.
import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { appId, AGENDA_FIXOS_PATH } from '../lib/firebase.js';

export function useFixos({ db, active = true }) {
  const chave = appId;
  const [estado, setEstado] = useState({ chave: null, fixos: null, erro: false });
  useEffect(() => {
    if (!db || !active) return undefined;
    return onSnapshot(
      collection(db, 'artifacts', appId, 'public', 'data', AGENDA_FIXOS_PATH),
      (snap) => setEstado({ chave, fixos: snap.docs.map((d) => ({ id: d.id, ...d.data() })), erro: false }),
      (e) => { console.error('useFixos', e); setEstado({ chave, fixos: null, erro: true }); }
    );
  }, [db, active, chave]);
  return estado.chave === chave ? { fixos: estado.fixos, erro: estado.erro } : { fixos: null, erro: false };
}
