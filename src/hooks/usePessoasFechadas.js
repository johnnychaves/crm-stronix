// Os documentos das pessoas do fechamento de uma lista de meses (spec
// 2026-11-29-comissoes, seções 2 e 5), ao vivo: os do mês fechado que a conta
// usa para os descontos e o do consultor no mês aberto da prévia. Sem `userId`,
// lê todas as pessoas de cada mês (o gestor); com ele, só o documento da pessoa
// (o consultor, que as regras deixam ler só o dele). Devolve a lista, null
// enquanto algum mês carrega, [] sem mês nenhum e undefined quando a leitura de
// algum mês falhou: sem os descontos dele, a conta sairia maior do que é.
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { appId, COMISSAO_FECHAMENTOS_PATH } from '../lib/firebase.js';
import { pessoaFechada } from '../lib/comissoes/fechamento.js';

const NENHUMA = Object.freeze([]);

export function usePessoasFechadas({ db, meses, userId = null, active = true }) {
  const chave = `${userId || ''}|${(meses || []).join(',')}`;
  const [estado, setEstado] = useState({ chave: null, porMes: {} });
  useEffect(() => {
    const [uid, texto] = chave.split('|');
    const lista = texto ? texto.split(',') : [];
    if (!db || !active || !lista.length) return undefined;
    const porMes = {};
    const parar = lista.map((mes) => {
      const base = ['artifacts', appId, 'public', 'data', COMISSAO_FECHAMENTOS_PATH, mes, 'pessoas'];
      const marcar = (pessoas) => { porMes[mes] = pessoas; setEstado({ chave, porMes: { ...porMes } }); };
      const falhou = (e) => { console.error('usePessoasFechadas', e); marcar(undefined); };
      return uid
        ? onSnapshot(doc(db, ...base, uid), (s) => marcar(s.exists() ? [pessoaFechada(s.id, s.data())] : []), falhou)
        : onSnapshot(collection(db, ...base), (s) => marcar(s.docs.map((d) => pessoaFechada(d.id, d.data()))), falhou);
    });
    return () => parar.forEach((p) => p());
  }, [db, active, chave]);
  const quantos = (meses || []).length;
  return useMemo(() => {
    if (!quantos) return NENHUMA;
    if (estado.chave !== chave || Object.keys(estado.porMes).length < quantos) return null;
    const lidos = Object.values(estado.porMes);
    return lidos.includes(undefined) ? undefined : lidos.flat();
  }, [estado, chave, quantos]);
}
