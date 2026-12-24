// Quem está bloqueado por inadimplência agora (bloqueioInadimplencia.js), ao
// vivo: as parcelas vencidas e, por id, os leads de quem passou da folga. Os
// leads não vêm da memória da sessão (useLeadsPorId), porque liberar e bloquear
// de novo mudam o lead com a tela aberta.
// `active` é o portão de ociosidade; com o bloqueio desligado nada é lido.
import { useEffect, useMemo, useState } from 'react';
import { collection, documentId, onSnapshot, query, where } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { normalizeLeadDoc } from '../lib/leads.js';
import { chunk } from '../lib/operacional/queries.js';
import { bloqueioDoCliente, vencidasPorCliente } from '../lib/bloqueioInadimplencia.js';
import { useTitulosVencidos } from './useTitulosFinanceiro.js';

// Um Map de id para lead, ao vivo, em lotes de 30 (o limite do `in`). null até
// todos os lotes chegarem: metade da lista daria gente sem nome.
function useLeadsAoVivo({ db, ids, active }) {
  const chave = [...ids].sort().join(',');
  const [estado, setEstado] = useState({ chave: null, lotes: {}, erro: false });
  useEffect(() => {
    if (!db || !active || !chave) return undefined;
    const saidas = chunk(chave.split(',')).map((lote, i) => onSnapshot(
      query(collection(db, 'artifacts', appId, 'public', 'data', LEADS_PATH), where(documentId(), 'in', lote)),
      (snap) => setEstado((e) => ({
        chave,
        lotes: { ...(e.chave === chave ? e.lotes : {}), [i]: snap.docs.map(normalizeLeadDoc) },
        erro: e.chave === chave && e.erro,
      })),
      (err) => {
        console.error('bloqueio: leitura dos clientes', err?.code);
        setEstado((e) => ({ chave, lotes: e.chave === chave ? e.lotes : {}, erro: true }));
      },
    ));
    return () => saidas.forEach((sair) => sair());
  }, [db, chave, active]);
  return useMemo(() => {
    if (!chave) return { leads: new Map(), erro: false };
    const total = chunk(chave.split(',')).length;
    const lotes = estado.chave === chave ? Object.values(estado.lotes) : [];
    return {
      leads: lotes.length === total ? new Map(lotes.flat().map((l) => [l.id, l])) : null,
      erro: estado.chave === chave && estado.erro,
    };
  }, [estado, chave]);
}

/**
 * @returns {{linhas: {lead, bloqueio, centavos, parcelas}[]|null, erro: boolean}}
 *   Do atraso maior para o menor, com os liberados juntos (`bloqueio.bloqueado`
 *   diz quem é quem). null enquanto carrega; lista vazia com o bloqueio desligado.
 */
export function useBloqueadosPorInadimplencia({ db, config, hoje, dono = null, active = true, comTeste = false }) {
  const ligado = Boolean(config?.bloqueio?.ligado);
  const { titulos, erro } = useTitulosVencidos({ db, hoje: ligado ? hoje : null, dono, active: active && ligado, comTeste });
  const devendo = useMemo(() => [...vencidasPorCliente(titulos, hoje)]
    .filter(([, v]) => bloqueioDoCliente({ maisAntiga: v.maisAntiga, config, hoje })), [titulos, hoje, config]);
  const ids = useMemo(() => devendo.map(([id]) => id), [devendo]);
  const { leads, erro: erroLeads } = useLeadsAoVivo({ db, ids, active: active && ligado });
  const linhas = useMemo(() => {
    if (!ligado) return [];
    if (!titulos || !leads) return null;
    return devendo.flatMap(([id, v]) => {
      const lead = leads.get(id);
      // A parcela de um lead excluído não tem quem bloquear.
      return lead ? [{ lead, bloqueio: bloqueioDoCliente({ maisAntiga: v.maisAntiga, lead, config, hoje }), centavos: v.centavos, parcelas: v.parcelas }] : [];
    }).sort((a, b) => b.bloqueio.atraso - a.bloqueio.atraso || String(a.lead.name || '').localeCompare(String(b.lead.name || ''), 'pt-BR'));
  }, [ligado, titulos, leads, devendo, config, hoje]);
  return { linhas, erro: ligado && (erro || erroLeads) };
}
