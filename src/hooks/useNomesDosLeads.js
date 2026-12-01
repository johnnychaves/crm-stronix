// O nome do cliente da cobrança avulsa no aviso "Parcela vencida" (Início e
// sino). O título da avulsa não guarda o nome (a regra de stronix_titulos não
// aceita) e não tem contrato de onde tirá-lo, então lemos os leads por id, em
// lotes de 30, uma vez por conjunto de ids e só com o portão de ociosidade
// aberto. Devolve { leadId: nome }; o último lido continua valendo enquanto um
// conjunto novo carrega, para o nome não piscar de volta para "Cliente".
import { useEffect, useState } from 'react';
import { collection, documentId, getDocs, query, where } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { chunk } from '../lib/operacional/queries.js';

const VAZIO = Object.freeze({});

export function useNomesDosLeads({ db, ids, active }) {
  const lista = [...new Set((ids || []).filter(Boolean))].sort().join(',');
  const chave = active && lista ? `${appId}|${lista}` : null;
  const [lido, setLido] = useState({ tenant: null, nomes: VAZIO });
  useEffect(() => {
    if (!db || !chave) return undefined;
    let vivo = true;
    const tenant = appId;
    const col = collection(db, 'artifacts', tenant, 'public', 'data', LEADS_PATH);
    Promise.all(chunk(lista.split(',')).map((part) => getDocs(query(col, where(documentId(), 'in', part)))))
      .then((snaps) => {
        if (!vivo) return;
        const nomes = {};
        snaps.forEach((s) => s.docs.forEach((d) => { const n = d.data()?.name; if (n) nomes[d.id] = n; }));
        setLido({ tenant, nomes });
      })
      // Sem o nome, o aviso mostra "Cliente" e segue inteiro.
      .catch((e) => console.error('useNomesDosLeads', e));
    return () => { vivo = false; };
  }, [db, chave, lista]);
  return lido.tenant === appId ? lido.nomes : VAZIO;
}
