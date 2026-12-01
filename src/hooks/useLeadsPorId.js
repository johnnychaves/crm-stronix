// Os leads dos títulos da tela Financeiro (o nome e o telefone moram no lead,
// não no título), por id, em lotes de 30 e uma vez por id na sessão do
// navegador (leadsPorIdDaSessao, a mesma memória do Gerencial e do
// Operacional). Resposta que veio do cache do aparelho não entra na memória
// (serverDocs recusa), e o lote que falhou volta a ser pedido na próxima
// mudança da lista. Devolve um Map de id para lead.
// O useNomesDosLeads (aviso da avulsa) fica à parte: lê só o nome e relê a
// cada conjunto de ids, sem a memória da sessão.
import { useEffect, useRef, useState } from 'react';
import { documentId, query, where } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { normalizeLeadDoc } from '../lib/leads.js';
import { chunk } from '../lib/operacional/queries.js';
import { colRef, serverDocs, leadsPorIdDaSessao } from './monthSources.js';

export function useLeadsPorId({ db, ids, enabled = true }) {
  const [seed] = useState(() => new Map(leadsPorIdDaSessao.get(appId)));
  const [fetched, setFetched] = useState(seed);
  const askedRef = useRef(new Set());
  // Texto em ordem, para a lista nova a cada render não refazer o effect.
  const texto = [...new Set((ids || []).filter(Boolean))].sort().join(',');

  useEffect(() => {
    if (!db || !enabled || !texto) return undefined;
    const tenant = appId;
    const novos = texto.split(',').filter((id) => !seed.has(id) && !askedRef.current.has(id));
    if (!novos.length) return undefined;
    novos.forEach((id) => askedRef.current.add(id));
    chunk(novos).forEach((part) => {
      serverDocs(query(colRef(db, LEADS_PATH), where(documentId(), 'in', part)))
        .then((snapDocs) => {
          const docs = snapDocs.map(normalizeLeadDoc);
          if (!leadsPorIdDaSessao.has(tenant)) leadsPorIdDaSessao.set(tenant, new Map());
          docs.forEach((l) => leadsPorIdDaSessao.get(tenant).set(l.id, l));
          setFetched((prev) => {
            const next = new Map(prev);
            docs.forEach((l) => next.set(l.id, l));
            return next;
          });
        })
        .catch((e) => {
          part.forEach((id) => askedRef.current.delete(id));
          console.error('financeiro: leads dos títulos', e);
        });
    });
    return undefined;
  }, [db, enabled, texto, seed]);

  return fetched;
}
