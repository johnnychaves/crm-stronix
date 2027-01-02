// Leads e clientes que outra pessoa passou pra SUA carteira. Alimenta o grupo
// "Transferência de carteira" do sino e o pop-up.
//
// Por que uma consulta própria em vez de filtrar o que está em memória: a
// assinatura ao vivo só carrega o balde ATIVO (App.jsx, flip do G1), então
// cliente reatribuído nunca apareceria. É ao vivo desde 24/12/2026, porque o
// pop-up avisa na hora, presa ao portão de ociosidade, limitada a 30 docs e à
// janela de 30 dias. A transferência em lote carimba só alguns leads, com o total
// (consultantChangedLote), então um lote grande não enche os 30.
//
// O `where` em consultantChangedAt exclui de graça todo lead que nunca trocou
// de dono (documento sem o campo não entra em where — a armadilha de sempre,
// aqui a nosso favor).

import { useState, useEffect } from 'react';
import { collection, query, where, orderBy, limit, onSnapshot, Timestamp } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { normalizeLeadDoc } from '../lib/leads.js';

const WINDOW_DAYS = 30;
const MAX = 30;
const NADA = Object.freeze([]);

export function useHandoffs({ db, appUser, enabled = true, listenersActive = true }) {
  // Com o portão fechado fica o último lido da mesma pessoa: senão o grupo
  // sumia do sino durante a ociosidade. A academia vai junto por causa do
  // "Acessar como".
  const base = enabled && appUser?.id ? `${appId}:${appUser.id}` : null;
  const chave = listenersActive ? base : null;
  const uid = appUser?.id;
  const [lido, setLido] = useState({ chave: null, items: NADA });

  useEffect(() => {
    if (!db || !chave) return undefined;
    const cutoff = Timestamp.fromMillis(Date.now() - WINDOW_DAYS * 86_400_000);
    return onSnapshot(
      query(
        collection(db, 'artifacts', appId, 'public', 'data', LEADS_PATH),
        where('consultantId', '==', uid),
        where('consultantChangedAt', '>=', cutoff),
        orderBy('consultantChangedAt', 'desc'),
        limit(MAX)
      ),
      (snap) => setLido({ chave, items: snap.docs.map(normalizeLeadDoc) }),
      (e) => { console.error('useHandoffs', e); },
    );
  }, [db, chave, uid]);

  return base && lido.chave === base ? lido.items : NADA;
}
