// Os alunos que disseram "quer cancelar" nos últimos 30 dias, para o sino do
// gestor. Uma leitura na abertura, como o useHandoffs. O pedido mora no lead
// (ficha e Meta do Coach); o registrado pela Meta do professor daqui, só no
// estado de falta. O mesmo aluno vale uma vez, pelo do lead.
import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { appId, FALTOSOS_PATH, LEADS_PATH } from '../lib/firebase.js';
import { juntarPedidos } from '../lib/coordenacao.js';

export function useQuerCancelar({ db, enabled }) {
  const [itens, setItens] = useState([]);
  useEffect(() => {
    if (!db || !enabled) return undefined;
    let vivo = true;
    const desde = new Date(Date.now() - 30 * 86400000);
    const col = (caminho) => collection(db, 'artifacts', appId, 'public', 'data', caminho);
    const ler = (caminho, campo) => getDocs(query(col(caminho), where(campo, '>=', desde)))
      .then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []);
    Promise.all([ler(FALTOSOS_PATH, 'querCancelarEm'), ler(LEADS_PATH, 'pedidoCancelar.abertoEm')])
      .then(([estados, leads]) => { if (vivo) setItens(juntarPedidos(estados, leads)); });
    return () => { vivo = false; };
  }, [db, enabled]);
  return enabled ? itens : [];
}
