// As parcelas com um recebimento desfeito no mês (stronix_titulos com o mês em
// `estornadoMeses`), ao vivo, para a comissão no recebimento descontar o
// recebimento de um mês já fechado (calcularComissoes, `estornados`). Sem o
// filtro de dono é o índice automático do array-contains; com "Só os dele", o
// composto donoAuthUid + estornadoMeses do firestore.indexes.json. Devolve null
// enquanto carrega e quando a leitura falha, como o useTitulosPagosDoMes: lista
// vazia diria "nada foi desfeito" e o fechamento congelaria a comissão sem o
// desconto.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, TITULOS_PATH } from '../lib/firebase.js';
import { useSemTitulosDeTeste } from './useSemTitulosDeTeste.js';

export function useTitulosEstornadosDoMes({ db, mes, dono = null, active = true }) {
  const chave = `${appId}:${mes}:${dono || ''}`;
  const [estado, setEstado] = useState({ chave: null, titulos: null });
  useEffect(() => {
    if (!db || !mes || !active) return undefined;
    const q = query(
      collection(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH),
      ...(dono ? [where('donoAuthUid', '==', dono)] : []),
      where('estornadoMeses', 'array-contains', mes)
    );
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, titulos: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }),
      (e) => { console.error('useTitulosEstornadosDoMes', e); setEstado({ chave, titulos: null }); }
    );
  }, [db, mes, dono, active, chave]);
  return useSemTitulosDeTeste(estado.chave === chave ? estado.titulos : null);
}
