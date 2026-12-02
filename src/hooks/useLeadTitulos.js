// Os títulos do Financeiro da pessoa, ao vivo, para a ficha (spec
// 2026-11-29-financeiro-do-cliente, seção 4): a aba Financeiro, o aviso
// "Parcela vencida" do cabeçalho e o cancelamento do contrato. `active` junta
// o portão de ociosidade do App, o módulo e quem vende: fora disso, nada é
// lido. A ficha remonta por lead, então o hook não reseta entre leads. Devolve
// { titulos, erro }: titulos é null até o primeiro retorno e na falha, e erro
// diz que a leitura falhou (a falha não pode parecer "sem parcelas").
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, TITULOS_PATH } from '../lib/firebase.js';

// `dono`: com "Só os dele" no Financeiro, só as parcelas da pessoa (perfis de
// acesso, PR 5), que é o que a regra deixa ler.
export function useLeadTitulos({ db, leadId, dono = null, active = true }) {
  const [estado, setEstado] = useState({ titulos: null, erro: false });
  useEffect(() => {
    if (!db || !leadId || !active) return undefined;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH), where('leadId', '==', leadId), ...(dono ? [where('donoAuthUid', '==', dono)] : []));
    return onSnapshot(
      q,
      (snap) => setEstado({ titulos: snap.docs.map((d) => ({ id: d.id, ...d.data() })), erro: false }),
      (e) => { console.error('useLeadTitulos', e); setEstado({ titulos: null, erro: true }); }
    );
  }, [db, leadId, dono, active]);
  return estado;
}
