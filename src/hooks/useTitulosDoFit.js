// As mensalidades do STRONIX Fit (stronix_titulos, origem 'fit') de um intervalo
// de dias, ao vivo. A consulta é pelo fitData, que só elas têm: o índice
// automático de um campo basta, e a academia sem o Fit lê zero documentos. Quem
// só vê "Só os dele" no Financeiro não pode fazer esta leitura (as regras
// recusam): quem chama desliga pelo `active`.
// Devolve null enquanto carrega e também quando a leitura falha, como o
// useTitulosPagosDoMes: lista vazia diria que ninguém pagou.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, TITULOS_PATH } from '../lib/firebase.js';
import { useSemTitulosDeTeste } from './useSemTitulosDeTeste.js';

export function useTitulosDoFit({ db, desde, ate = null, active = true }) {
  const chave = `${appId}:${desde}:${ate || ''}`;
  const [estado, setEstado] = useState({ chave: null, titulos: null });
  useEffect(() => {
    if (!db || !desde || !active) return undefined;
    const q = query(
      collection(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH),
      where('fitData', '>=', desde),
      ...(ate ? [where('fitData', '<=', ate)] : [])
    );
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, titulos: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }),
      (e) => { console.error('useTitulosDoFit', e); setEstado({ chave, titulos: null }); }
    );
  }, [db, desde, ate, active, chave]);
  return useSemTitulosDeTeste(estado.chave === chave ? estado.titulos : null);
}
