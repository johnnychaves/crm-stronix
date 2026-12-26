// As leituras do Contas a pagar, ao vivo e só com a tela aberta: as contas que
// vencem no mês, as em aberto de qualquer mês e as pagas no mês. As três usam o
// índice automático de um campo. `active` é o portão de ociosidade do App.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, CONTAS_PAGAR_PATH } from '../lib/firebase.js';
import { STATUS_CONTA } from '../lib/contasPagar/contas.js';

// { contas, erro }: contas é null enquanto carrega e na falha, nunca uma lista
// vazia, para a tela não dizer que não há nada a pagar. O estado guarda a chave
// da consulta, para a troca de mês não mostrar o mês de antes.
function useAoVivo(db, wheres, active) {
  const chave = wheres ? JSON.stringify(wheres) : null;
  const [estado, setEstado] = useState({ chave: null, contas: null, erro: false });
  useEffect(() => {
    if (!db || !chave || !active) return undefined;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', CONTAS_PAGAR_PATH), ...JSON.parse(chave).map(([f, op, v]) => where(f, op, v)));
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, contas: snap.docs.map((d) => ({ ...d.data(), id: d.id })), erro: false }),
      (e) => { console.error('contas a pagar: leitura', e?.code); setEstado({ chave, contas: null, erro: true }); },
    );
  }, [db, chave, active]);
  return estado.chave === chave ? { contas: estado.contas, erro: estado.erro } : { contas: null, erro: false };
}

const doMes = (campo, mes) => (mes ? [[campo, '>=', `${mes}-01`], [campo, '<=', `${mes}-31`]] : null);

export const useContasDoMes = ({ db, mes, active = true }) => useAoVivo(db, doMes('vencimento', mes), active);
export const useContasAbertas = ({ db, active = true }) => useAoVivo(db, [['status', '==', STATUS_CONTA.ABERTO]], active);
export const useContasPagasNoMes = ({ db, mes, active = true }) => useAoVivo(db, doMes('pagamento.data', mes), active);
