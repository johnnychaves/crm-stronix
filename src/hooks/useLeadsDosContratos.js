// Os leads dos contratos que um relatório de Clientes lista (o consultor, o
// professor e o contato moram no lead, não no contrato), por id, em lotes de 30
// e uma vez por id na sessão do navegador (leadsPorIdDaSessao, a mesma memória
// do Gerencial e do Operacional).
//
// Ao contrário do useLeadsPorId, diz quando terminou: metade dos leads daria
// clientes sem professor e no consultor errado, então a tela espera todos. O
// lead excluído conta como lido (o contrato fica, e a linha usa o nome dele).
// Lote que falha tenta de novo com espera crescente e, se ainda falhar, avisa.
import { useEffect, useMemo, useRef, useState } from 'react';
import { documentId, query, where } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { normalizeLeadDoc } from '../lib/leads.js';
import { chunk, retryWithBackoff } from '../lib/operacional/queries.js';
import { colRef, serverDocs, leadsPorIdDaSessao } from './monthSources.js';

export function useLeadsDosContratos({ db, ids, liveLeads, enabled = true }) {
  const [seed] = useState(() => new Map(leadsPorIdDaSessao.get(appId)));
  // id para o lead, ou null quando o lead não existe mais.
  const [lidos, setLidos] = useState(seed);
  const [failed, setFailed] = useState(false);
  const askedRef = useRef(new Set());
  // Texto em ordem, para a lista nova a cada render não refazer o effect.
  const texto = [...new Set((ids || []).filter(Boolean))].sort().join(',');
  const vivos = useMemo(() => new Map((liveLeads || []).filter((l) => l?.id).map((l) => [l.id, l])), [liveLeads]);

  useEffect(() => {
    if (!db || !enabled || !texto) return undefined;
    const tenant = appId;
    const novos = texto.split(',').filter((id) => !vivos.has(id) && !seed.has(id) && !askedRef.current.has(id));
    if (!novos.length) return undefined;
    novos.forEach((id) => askedRef.current.add(id));
    chunk(novos).forEach((part) => {
      retryWithBackoff(() => serverDocs(query(colRef(db, LEADS_PATH), where(documentId(), 'in', part))))
        .then((snapDocs) => {
          const docs = snapDocs.map(normalizeLeadDoc);
          if (!leadsPorIdDaSessao.has(tenant)) leadsPorIdDaSessao.set(tenant, new Map());
          docs.forEach((l) => leadsPorIdDaSessao.get(tenant).set(l.id, l));
          setLidos((prev) => {
            const next = new Map(prev);
            part.forEach((id) => next.set(id, null));
            docs.forEach((l) => next.set(l.id, l));
            return next;
          });
        })
        .catch((e) => {
          part.forEach((id) => askedRef.current.delete(id));
          console.error('relatórios: leads dos contratos', e);
          setFailed(true);
        });
    });
    return undefined;
  }, [db, enabled, texto, vivos, seed]);

  const byId = useMemo(() => {
    const map = new Map([...lidos].filter(([, l]) => l));
    vivos.forEach((l, id) => map.set(id, l));
    return map;
  }, [lidos, vivos]);
  const ready = useMemo(
    () => !texto || texto.split(',').every((id) => vivos.has(id) || lidos.has(id)),
    [texto, vivos, lidos]
  );
  return { byId, ready, failed };
}
