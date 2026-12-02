// Os estados de falta de um professor e os leads deles, para a Meta do
// professor. Ao vivo, com o portão de ociosidade. A academia vai junto do que
// foi lido, para o "Acessar como" não mostrar a lista da academia anterior.
// Traz os estados de falta e os de risco de abandono (status 'risco'); quem
// separa é a regra da Meta (ehPendente e ehPendenteDeRisco, metaProfessor.js).
// shortcut: lê todo o histórico do professor (inclusive quem voltou) e filtra no
// navegador, sem índice composto; com muitos alunos, trocar por status in
// ['faltando', 'risco'] mais professorId e criar o índice.
import { useEffect, useState } from 'react';
import { collection, documentId, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { appId, FALTOSOS_PATH, LEADS_PATH } from '../lib/firebase.js';
import { normalizeLeadDoc } from '../lib/leads.js';
import { chunk } from '../lib/operacional/queries.js';

const EMPTY = new Map();
const col = (db, path) => collection(db, 'artifacts', appId, 'public', 'data', path);
// O lead é relido quando o estado dele muda (a conta da manhã abriu um risco,
// trocou a tarefa, o aluno voltou): a aba fica aberta de um dia para o outro, e
// o lead lido ontem traria o risco, a presença e o telefone de ontem.
const sigDe = (e) => [e.status, e.tarefa?.tipo, e.tarefa?.criadaEm, e.tarefa?.status, e.atualizadoNaContaDe, e.atualizadoNaImportacao]
  .map((v) => String(v ?? '')).join('|');

// `comLeads: false` (o Início) lê só os estados: os leads de todo o histórico
// do professor só servem à Meta dele.
export function useFaltososDoProfessor({ db, professorId, listenersActive = true, comLeads = true }) {
  const [lido, setLido] = useState({ chave: null, estados: [], erro: false });
  const [lidos, setLidos] = useState({ chave: null, map: new Map(), sigs: new Map(), erro: false });
  const chave = professorId ? `${appId}:${professorId}` : null;
  // Os leads são da academia e do professor lidos: trocar um dos dois nunca mostra os de antes.
  const leads = lidos.chave === chave ? lidos.map : EMPTY;
  const sigs = lidos.chave === chave ? lidos.sigs : EMPTY;

  useEffect(() => {
    if (!db || !professorId || !listenersActive) return undefined;
    return onSnapshot(
      query(col(db, FALTOSOS_PATH), where('professorId', '==', professorId)),
      (snap) => setLido({
        chave,
        // 'estimate': o feitaEm recém gravado ainda é pendente do servidor e, sem isso,
        // chegaria nulo e a tarefa sumiria de "Feitos nesta semana" até o ack.
        estados: snap.docs.map((d) => ({ id: d.id, leadId: d.id, ...d.data({ serverTimestamps: 'estimate' }) })),
        erro: false,
      }),
      () => setLido({ chave, estados: [], erro: true }),
    );
  }, [db, professorId, listenersActive, chave]);

  const estados = lido.chave === chave ? lido.estados : [];
  // "id=assinatura" de quem falta ler ou mudou desde a leitura.
  const faltam = estados.filter((e) => !leads.has(e.id) || sigs.get(e.id) !== sigDe(e))
    .map((e) => `${e.id}=${sigDe(e)}`).sort().join(',');

  useEffect(() => {
    if (!db || !faltam || !comLeads) return undefined;
    let vivo = true;
    const pedidos = faltam.split(',').map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)]);
    Promise.all(chunk(pedidos.map(([id]) => id), 30).map((ids) => getDocs(query(col(db, LEADS_PATH), where(documentId(), 'in', ids)))))
      .then((snaps) => {
        if (!vivo) return;
        setLidos((antes) => {
          const nova = new Map(antes.chave === chave ? antes.map : undefined);
          const novasSigs = new Map(antes.chave === chave ? antes.sigs : undefined);
          snaps.forEach((s) => s.docs.forEach((d) => nova.set(d.id, normalizeLeadDoc(d))));
          // Até o lead que não voltou (apagado) ganha a assinatura, para não ser pedido de novo.
          pedidos.forEach(([id, sig]) => novasSigs.set(id, sig));
          return { chave, map: nova, sigs: novasSigs, erro: false };
        });
      })
      .catch(() => {
        if (vivo) setLidos((antes) => ({ ...(antes.chave === chave ? antes : { map: new Map(), sigs: new Map() }), chave, erro: true }));
      });
    return () => { vivo = false; };
  }, [db, faltam, chave, comLeads]);

  return {
    estados,
    leadsById: leads,
    carregando: Boolean(chave) && lido.chave !== chave,
    erro: lido.chave === chave && lido.erro,
    erroLeads: lidos.chave === chave && lidos.erro,
  };
}
