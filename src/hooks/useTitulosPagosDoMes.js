// Os títulos recebidos num mês (stronix_titulos, recebimento.data no mês), ao
// vivo, para a meta de Receita das Metas da academia (spec 2026-11-29-
// comissao-no-contrato-e-metas, "Leitura"). É um intervalo num campo só, que o
// índice automático de campo único cobre, sem índice composto. `active` junta
// o portão de ociosidade, o módulo e a existência de uma meta de Receita.
// Devolve null enquanto carrega e também quando a leitura falha: lista vazia
// diria "ninguém recebeu nada" e o fechamento de Comissões congelaria zero.
// O estado leva o mês junto, para a troca de mês não mostrar os títulos do
// anterior.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, TITULOS_PATH } from '../lib/firebase.js';
import { useSemTitulosDeTeste } from './useSemTitulosDeTeste.js';

// `dono`: com "Só os dele" no Financeiro, só as parcelas da pessoa (perfis de
// acesso, PR 5; índice composto donoAuthUid + recebimento.data).
export function useTitulosPagosDoMes({ db, mes, dono = null, active = true }) {
  const chave = `${appId}:${mes}:${dono || ''}`;
  const [estado, setEstado] = useState({ chave: null, titulos: null });
  useEffect(() => {
    if (!db || !mes || !active) return undefined;
    const q = query(
      collection(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH),
      ...(dono ? [where('donoAuthUid', '==', dono)] : []),
      where('recebimento.data', '>=', `${mes}-01`),
      where('recebimento.data', '<=', `${mes}-31`)
    );
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, titulos: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }),
      (e) => { console.error('useTitulosPagosDoMes', e); setEstado({ chave, titulos: null }); }
    );
  }, [db, mes, dono, active, chave]);
  // As parcelas do cliente de teste não entram nas contas (clienteTeste.js).
  return useSemTitulosDeTeste(estado.chave === chave ? estado.titulos : null);
}
