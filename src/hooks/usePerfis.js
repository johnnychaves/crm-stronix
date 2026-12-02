// Os perfis da academia, ao vivo, presos ao portão de ociosidade. Devolve
// { perfis, erro }, com `perfis` null enquanto carrega. Sem o módulo, nada é
// lido (a regra de stronix_perfis recusaria).
import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { appId } from '../lib/firebase.js';
import { PERFIS_PATH, listaDePerfis } from '../lib/perfis.js';

export function usePerfis({ db, enabled, listenersActive = true }) {
  const [lido, setLido] = useState({ chave: null, perfis: null, erro: false });
  const chave = enabled ? appId : null;
  useEffect(() => {
    if (!db || !enabled || !listenersActive) return undefined;
    return onSnapshot(
      collection(db, 'artifacts', appId, 'public', 'data', PERFIS_PATH),
      (snap) => setLido({ chave: appId, perfis: listaDePerfis(snap.docs.map((d) => ({ id: d.id, data: d.data() }))), erro: false }),
      (err) => { console.error('usePerfis', err?.code); setLido({ chave: appId, perfis: null, erro: true }); },
    );
  }, [db, enabled, listenersActive]);
  if (!enabled) return { perfis: null, erro: false };
  return lido.chave === chave ? { perfis: lido.perfis, erro: lido.erro } : { perfis: null, erro: false };
}
