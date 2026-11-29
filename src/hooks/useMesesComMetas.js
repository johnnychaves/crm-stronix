// Os meses de um ano que têm metas, para o ponto no balão de mês e ano das
// Metas da academia (pedido do Johnny, 29/11/2026). Uma leitura só, com o balão
// aberto: os documentos de stronix_metas com o `mes` entre AAAA-01 e AAAA-12
// (um campo só, no índice automático). Devolve um Set de chaves AAAA-MM com
// alguma meta, ou null enquanto a leitura não chega.
import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { appId, METAS_PATH } from '../lib/firebase.js';

export function useMesesComMetas({ db, ano, active = true }) {
  const chave = active && ano ? `${appId}:${ano}` : null;
  const [lido, setLido] = useState({ chave: null, meses: null });

  useEffect(() => {
    if (!db || !chave) return undefined;
    let vivo = true;
    getDocs(query(
      collection(db, 'artifacts', appId, 'public', 'data', METAS_PATH),
      where('mes', '>=', `${ano}-01`),
      where('mes', '<=', `${ano}-12`),
    ))
      .then((snap) => {
        if (vivo) setLido({ chave, meses: new Set(snap.docs.filter((d) => (d.data().metas || []).length > 0).map((d) => d.id)) });
      })
      .catch((e) => {
        console.error('useMesesComMetas', e);
        if (vivo) setLido({ chave, meses: new Set() });
      });
    return () => { vivo = false; };
  }, [db, chave, ano]);

  return lido.chave === chave ? lido.meses : null;
}
