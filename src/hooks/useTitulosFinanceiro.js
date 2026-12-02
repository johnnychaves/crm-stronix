// A leitura da tela Financeiro (spec 2026-12-01-financeiro-contas-a-receber,
// "Leitura"). Três listas ao vivo (as vencidas, as em aberto de uma janela e
// as pagas num dia) e a soma do que está em aberto, pelo
// getAggregateFromServer. As vencidas e a janela usam o índice (status,
// vencimento), que já existe; o dia usa o índice automático de campo único.
// `active` é o portão de ociosidade do App: com ele fechado, nada é lido.
import { useEffect, useState } from 'react';
import { collection, count, getAggregateFromServer, onSnapshot, query, sum, where } from 'firebase/firestore';
import { appId, TITULOS_PATH } from '../lib/firebase.js';

const col = (db) => collection(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH);

// Uma assinatura por consulta, descrita por [campo, operador, valor]. O estado
// guarda a chave da consulta, para a troca de janela não mostrar a lista de
// antes. Devolve { titulos, erro }: titulos é null enquanto carrega e na falha.
function useAoVivo(db, wheres, active) {
  const chave = wheres ? JSON.stringify(wheres) : null;
  const [estado, setEstado] = useState({ chave: null, titulos: null, erro: false });
  useEffect(() => {
    if (!db || !chave || !active) return undefined;
    const q = query(col(db), ...JSON.parse(chave).map(([f, op, v]) => where(f, op, v)));
    return onSnapshot(
      q,
      // O id do documento vence um campo `id` que o dado traga.
      (snap) => setEstado({ chave, titulos: snap.docs.map((d) => ({ ...d.data(), id: d.id })), erro: false }),
      (e) => { console.error('financeiro: leitura dos títulos', e); setEstado({ chave, titulos: null, erro: true }); },
    );
  }, [db, chave, active]);
  return estado.chave === chave ? { titulos: estado.titulos, erro: estado.erro } : { titulos: null, erro: false };
}

export const useTitulosVencidos = ({ db, hoje, active = true }) =>
  useAoVivo(db, hoje ? [['status', '==', 'aberto'], ['vencimento', '<', hoje]] : null, active);

export const useTitulosAbertosEntre = ({ db, de, ate, active = true }) =>
  useAoVivo(db, de && ate ? [['status', '==', 'aberto'], ['vencimento', '>=', de], ['vencimento', '<=', ate]] : null, active);

// O título desfeito volta a aberto e perde o recebimento, então sai daqui sozinho.
export const useTitulosPagosNoDia = ({ db, dia, active = true }) =>
  useAoVivo(db, dia ? [['recebimento.data', '==', dia]] : null, active);

// A soma e a contagem de tudo o que está em aberto na academia. Relê a cada
// `versao` (a tela soma 1 a cada gravação), a cada `assinatura` nova (o texto
// que muda quando as listas ao vivo mudam, por gravação de outra aba ou pessoa)
// e a cada volta do portão. Devolve
// null enquanto a primeira resposta não chega, { erro: true } na falha e
// { centavos, qtd } no resto.
export function useTotaisAReceber({ db, active = true, versao = 0, assinatura = '' }) {
  const [estado, setEstado] = useState(null);
  useEffect(() => {
    if (!db || !active) return undefined;
    let vivo = true;
    getAggregateFromServer(query(col(db), where('status', '==', 'aberto')), { centavos: sum('valorCentavos'), qtd: count() })
      .then((snap) => { if (vivo) setEstado(snap.data()); })
      .catch((e) => { console.error('financeiro: soma do que está em aberto', e); if (vivo) setEstado({ erro: true }); });
    return () => { vivo = false; };
  }, [db, active, versao, assinatura]);
  return estado;
}
