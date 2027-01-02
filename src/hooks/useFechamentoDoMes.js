// O fechamento de um mês das Comissões (spec 2026-11-29-comissoes, seção 4),
// para o gestor: o documento do mês e as pessoas, ao vivo. Devolve
// { fechamento, pessoas, carregado, erro }: `fechamento` é null quando o mês
// nunca fechou. O estado leva o mês junto, para a troca de mês não mostrar um instante
// o fechamento do anterior. Só o gestor lê o documento do mês (as regras do
// Firestore); a leitura que falha não diz se o mês está fechado, e
// a tela avisa (`erro`).
import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { appId, COMISSAO_FECHAMENTOS_PATH } from '../lib/firebase.js';
import { fechamentoLido, pessoaFechada } from '../lib/comissoes/fechamento.js';

const SEM = { fechamento: undefined, pessoas: null, erro: false };

export function useFechamentoDoMes({ db, mes, active = true }) {
  const [estado, setEstado] = useState({ mes: null, ...SEM });
  useEffect(() => {
    if (!db || !mes || !active) return undefined;
    const base = ['artifacts', appId, 'public', 'data', COMISSAO_FECHAMENTOS_PATH, mes];
    const junta = (parte) => setEstado((e) => ({ ...(e.mes === mes ? e : SEM), mes, ...parte }));
    const falhou = (e) => { console.error('useFechamentoDoMes', e); junta({ erro: true }); };
    const parar = [
      onSnapshot(doc(db, ...base), (snap) => junta({ fechamento: snap.exists() ? fechamentoLido(snap.data()) : null }), falhou),
      onSnapshot(collection(db, ...base, 'pessoas'), (snap) => junta({ pessoas: snap.docs.map((d) => pessoaFechada(d.id, d.data())) }), falhou),
    ];
    return () => parar.forEach((p) => p());
  }, [db, mes, active]);
  const atual = estado.mes === mes ? estado : SEM;
  return { ...atual, carregado: atual.fechamento !== undefined && atual.pessoas != null };
}
