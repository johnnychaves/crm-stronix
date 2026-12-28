// Os leads dos contratos que um relatório de Clientes lista (o consultor, o
// professor e o contato moram no lead, não no contrato), por id, em lotes de 30
// e uma vez por id na sessão do navegador (leadsPorIdDaSessao, a mesma memória
// do Gerencial e do Operacional).
//
// Ao contrário do useLeadsPorId, diz quem já chegou (tem): metade dos leads daria
// clientes sem professor e no consultor errado, então a tela espera todos. O
// lead excluído conta como lido (o contrato fica, e a linha usa o nome dele).
// Lote que falha tenta de novo com espera crescente e, se ainda falhar, avisa.
//
// `geracao` é para o retrato de agora (Sem vir e Bloqueados): a presença e o
// último contato mudam o dia todo, e a memória da sessão pode ser de ontem. Com
// ela, a primeira leitura ignora a memória, e cada geração nova relê tudo.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { documentId, query, where } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { normalizeLeadDoc } from '../lib/leads.js';
import { chunk, retryWithBackoff } from '../lib/operacional/queries.js';
import { colRef, serverDocs, leadsPorIdDaSessao } from './monthSources.js';

const NENHUM = new Map();

export function useLeadsDosContratos({ db, ids, liveLeads, enabled = true, geracao = null }) {
  const [seed] = useState(() => new Map(leadsPorIdDaSessao.get(appId)));
  // id para o lead, ou null quando o lead não existe mais.
  const [lido, setLido] = useState({ geracao: null, map: seed });
  const [falhou, setFalhou] = useState(undefined);
  const failed = falhou === geracao;
  const vazio = geracao === null ? seed : NENHUM;
  const lidos = lido.geracao === geracao ? lido.map : vazio;
  const askedRef = useRef({ geracao: null, ids: new Set() });
  // Texto em ordem, para a lista nova a cada render não refazer o effect.
  const texto = [...new Set((ids || []).filter(Boolean))].sort().join(',');
  const vivos = useMemo(() => new Map((liveLeads || []).filter((l) => l?.id).map((l) => [l.id, l])), [liveLeads]);

  useEffect(() => {
    if (!db || !enabled || !texto) return undefined;
    const tenant = appId;
    if (askedRef.current.geracao !== geracao) askedRef.current = { geracao, ids: new Set() };
    const pedidos = askedRef.current.ids;
    const novos = texto.split(',').filter((id) => !vivos.has(id) && !(geracao === null && seed.has(id)) && !pedidos.has(id));
    if (!novos.length) return undefined;
    novos.forEach((id) => pedidos.add(id));
    chunk(novos).forEach((part) => {
      retryWithBackoff(() => serverDocs(query(colRef(db, LEADS_PATH), where(documentId(), 'in', part))))
        .then((snapDocs) => {
          const docs = snapDocs.map(normalizeLeadDoc);
          if (!leadsPorIdDaSessao.has(tenant)) leadsPorIdDaSessao.set(tenant, new Map());
          docs.forEach((l) => leadsPorIdDaSessao.get(tenant).set(l.id, l));
          // A resposta de uma geração que já passou não entra na de agora.
          if (askedRef.current.geracao !== geracao) return;
          setLido((prev) => {
            const map = new Map(prev.geracao === geracao ? prev.map : vazio);
            part.forEach((id) => map.set(id, null));
            docs.forEach((l) => map.set(l.id, l));
            return { geracao, map };
          });
        })
        .catch((e) => {
          part.forEach((id) => pedidos.delete(id));
          console.error('relatórios: leads dos contratos', e);
          setFalhou(geracao);
        });
    });
    return undefined;
  }, [db, enabled, texto, vivos, seed, vazio, geracao]);

  const byId = useMemo(() => {
    const map = new Map([...lidos].filter(([, l]) => l));
    vivos.forEach((l, id) => map.set(id, l));
    return map;
  }, [lidos, vivos]);
  // Quem pede de vários relatórios de uma vez pergunta por id: um fica pronto antes do outro.
  const tem = useCallback((id) => vivos.has(id) || lidos.has(id), [vivos, lidos]);
  return { byId, failed, tem };
}
