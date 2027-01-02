// As leituras do Contas a pagar, ao vivo e só com a tela aberta: as contas que
// vencem no mês, as em aberto de qualquer mês, as pagas no mês ou no dia, os
// fornecedores, as que se repetem e as categorias. Só usam o índice automático
// de um campo. `active` é o portão de ociosidade do App.
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { appId, CONFIG_CONTAS_PAGAR_ID, CONFIG_PATH, CONTAS_PAGAR_PATH, FORNECEDORES_PATH, PAGAR_RECORRENTES_PATH } from '../lib/firebase.js';
import { STATUS_CONTA, categoriasDe } from '../lib/contasPagar/contas.js';

// { contas, erro }: contas é null enquanto carrega e na falha, nunca uma lista
// vazia, para a tela não dizer que não há nada a pagar. O estado guarda a chave
// da consulta, para a troca de mês não mostrar o mês de antes.
function useAoVivo(db, wheres, active, caminho = CONTAS_PAGAR_PATH) {
  const chave = wheres ? JSON.stringify(wheres) : null;
  const [estado, setEstado] = useState({ chave: null, contas: null, erro: false });
  useEffect(() => {
    if (!db || !chave || !active) return undefined;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', caminho), ...JSON.parse(chave).map(([f, op, v]) => where(f, op, v)));
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, contas: snap.docs.map((d) => ({ ...d.data(), id: d.id })), erro: false }),
      (e) => { console.error('contas a pagar: leitura', e?.code); setEstado({ chave, contas: null, erro: true }); },
    );
  }, [db, chave, active, caminho]);
  return estado.chave === chave ? { contas: estado.contas, erro: estado.erro } : { contas: null, erro: false };
}

const doMes = (campo, mes) => (mes ? [[campo, '>=', `${mes}-01`], [campo, '<=', `${mes}-31`]] : null);

export const useContasDoMes = ({ db, mes, active = true }) => useAoVivo(db, doMes('vencimento', mes), active);
export const useContasAbertas = ({ db, active = true }) => useAoVivo(db, [['status', '==', STATUS_CONTA.ABERTO]], active);
export const useContasPagasNoDia = ({ db, dia, active = true }) => useAoVivo(db, dia ? [['pagamento.data', '==', dia]] : null, active);
export const useContasPagasNoMes = ({ db, mes, active = true }) => useAoVivo(db, doMes('pagamento.data', mes), active);
// As contas que o fechamento das comissões de um mês criou, pelo começo do id: a
// competência pode ser mudada na conta, o id não.
export const useContasDaComissao = ({ db, mes, active = true }) => useAoVivo(db, mes ? [['__name__', '>=', `com-${mes}-`], ['__name__', '<', `com-${mes}.`]] : null, active);

const TODOS = [];
export function useFornecedores({ db, active = true }) {
  const { contas, erro } = useAoVivo(db, TODOS, active, FORNECEDORES_PATH);
  return { fornecedores: contas, erro };
}
export function useRecorrentes({ db, active = true }) {
  const { contas, erro } = useAoVivo(db, TODOS, active, PAGAR_RECORRENTES_PATH);
  return { modelos: contas, erro };
}

// As categorias da academia. Até chegar, e na falha, valem as padrão; `pronta`
// diz se dá para mudar a lista sem apagar o que está gravado.
export function useCategoriasDoPagar({ db, active = true }) {
  const [estado, setEstado] = useState({ gravadas: null, pronta: false, erro: false });
  useEffect(() => {
    if (!db || !active) return undefined;
    return onSnapshot(
      doc(db, 'artifacts', appId, 'public', 'data', CONFIG_PATH, CONFIG_CONTAS_PAGAR_ID),
      (snap) => setEstado({ gravadas: snap.data()?.categorias ?? null, pronta: true, erro: false }),
      (e) => { console.error('categorias do contas a pagar: leitura', e?.code); setEstado({ gravadas: null, pronta: false, erro: true }); },
    );
  }, [db, active]);
  const categorias = useMemo(() => categoriasDe(estado.gravadas), [estado.gravadas]);
  return { categorias, pronta: estado.pronta, erro: estado.erro };
}
