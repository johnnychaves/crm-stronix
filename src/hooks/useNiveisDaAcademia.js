// Os níveis de meta da academia (stronix_config/metas.niveis), ao vivo (spec
// 2026-11-29-niveis-de-meta, seção 1). `active` junta o portão de ociosidade do
// App e o módulo. Devolve { niveis, carregado, erro }: até a primeira leitura, e
// quando ela falha, `niveis` é só a Meta (niveisDaAcademia), que é o que toda
// academia sem lista gravada tem.
import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { appId, CONFIG_METAS_ID, CONFIG_PATH } from '../lib/firebase.js';
import { niveisDaAcademia } from '../lib/metas/niveis.js';

const SO_A_META = niveisDaAcademia(null);

export function useNiveisDaAcademia({ db, active = true }) {
  // A academia vai junto do que foi lido: o "Acessar como" troca sem desmontar.
  const tenant = appId;
  const [estado, setEstado] = useState({ tenant: null, niveis: SO_A_META, carregado: false, erro: false });
  useEffect(() => {
    if (!db || !active) return undefined;
    return onSnapshot(
      doc(db, 'artifacts', appId, 'public', 'data', CONFIG_PATH, CONFIG_METAS_ID),
      (snap) => setEstado({ tenant, niveis: niveisDaAcademia(snap.data()), carregado: true, erro: false }),
      (e) => { console.error('useNiveisDaAcademia', e); setEstado({ tenant, niveis: SO_A_META, carregado: true, erro: true }); }
    );
  }, [db, active, tenant]);
  return estado.tenant === tenant ? estado : { niveis: SO_A_META, carregado: false, erro: false };
}
