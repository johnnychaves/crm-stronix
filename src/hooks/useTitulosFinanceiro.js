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

// `dono`: o uid de quem tem "Só os dele" no Financeiro (donoFiltro, em
// acesso.js); com ele, a consulta pede só as parcelas da pessoa, que é o que a
// regra deixa ler (perfis de acesso, PR 5). Sem ele, a academia inteira.
const comDono = (dono, wheres) => (wheres && dono ? [['donoAuthUid', '==', dono], ...wheres] : wheres);

export const useTitulosVencidos = ({ db, hoje, dono = null, active = true }) =>
  useAoVivo(db, comDono(dono, hoje ? [['status', '==', 'aberto'], ['vencimento', '<', hoje]] : null), active);

export const useTitulosAbertosEntre = ({ db, de, ate, dono = null, active = true }) =>
  useAoVivo(db, comDono(dono, de && ate ? [['status', '==', 'aberto'], ['vencimento', '>=', de], ['vencimento', '<=', ate]] : null), active);

// O título desfeito volta a aberto e perde o recebimento, então sai daqui sozinho.
export const useTitulosPagosNoDia = ({ db, dia, dono = null, active = true }) =>
  useAoVivo(db, comDono(dono, dia ? [['recebimento.data', '==', dia]] : null), active);

// A soma e a contagem de tudo o que está em aberto na academia. Relê a cada
// `versao` (a tela soma 1 a cada gravação), a cada `assinatura` nova (o texto
// que muda quando as listas ao vivo mudam, por gravação de outra aba ou pessoa)
// e a cada volta do portão. Devolve
// null enquanto a primeira resposta não chega, { erro: true } na falha e
// { centavos, qtd } no resto.
export function useTotaisAReceber({ db, dono = null, active = true, versao = 0, assinatura = '' }) {
  const [estado, setEstado] = useState(null);
  useEffect(() => {
    if (!db || !active) return undefined;
    let vivo = true;
    const filtros = [...(dono ? [where('donoAuthUid', '==', dono)] : []), where('status', '==', 'aberto')];
    getAggregateFromServer(query(col(db), ...filtros), { centavos: sum('valorCentavos'), qtd: count() })
      .then((snap) => { if (vivo) setEstado(snap.data()); })
      .catch((e) => { console.error('financeiro: soma do que está em aberto', e); if (vivo) setEstado({ erro: true }); });
    return () => { vivo = false; };
  }, [db, dono, active, versao, assinatura]);
  return estado;
}
