// A leitura ao vivo das notas fiscais (stronix_notas, que só o servidor grava).
// `dono`: com "Só os dele" no Financeiro, só as notas da pessoa, que é o que a
// regra deixa ler. `active` junta o portão de ociosidade e a emissão já ligada
// alguma vez (temNotaFiscal). Cada hook devolve { notas, erro }: notas é null
// enquanto carrega e na falha.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, NOTAS_PATH } from '../lib/firebase.js';
import { janelaDoMes } from '../lib/notaFiscalMes.js';

function useNotas(db, wheres, active) {
  const chave = wheres ? JSON.stringify(wheres) : null;
  const [estado, setEstado] = useState({ chave: null, notas: null, erro: false });
  useEffect(() => {
    if (!db || !chave || !active) return undefined;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', NOTAS_PATH), ...JSON.parse(chave).map(([f, op, v]) => where(f, op, v)));
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, notas: snap.docs.map((d) => ({ ...d.data(), id: d.id })), erro: false }),
      (e) => { console.error('notas fiscais: leitura', e); setEstado({ chave, notas: null, erro: true }); },
    );
  }, [db, chave, active]);
  return estado.chave === chave ? { notas: estado.notas, erro: estado.erro } : { notas: null, erro: false };
}

const comDono = (dono, wheres) => (dono ? [['donoAuthUid', '==', dono], ...wheres] : wheres);

// As notas de um mês, pelo dia em que cada uma sai. Com dono, usa o índice
// (donoAuthUid, emitirEm).
export function useNotasDoMes({ db, mes, dono = null, active = true }) {
  const { de, ate } = janelaDoMes(mes);
  return useNotas(db, comDono(dono, [['emitirEm', '>=', de], ['emitirEm', '<=', ate]]), active);
}

// As que precisam de alguém, de qualquer mês: um erro de outro mês não pode
// ficar escondido. Só igualdades, sem índice composto.
export const useNotasPendentes = ({ db, dono = null, active = true }) =>
  useNotas(db, comDono(dono, [['status', 'in', ['erro', 'aguardando']]]), active);

export const useNotasDoLead = ({ db, leadId, dono = null, active = true }) =>
  useNotas(db, leadId ? comDono(dono, [['leadId', '==', leadId]]) : null, active);
