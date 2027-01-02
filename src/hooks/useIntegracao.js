// A ligação da academia com outro sistema (Stronizap, Catraca, Coach, TV): lê
// tenants/{id}.integrations.<qual> e manda as ações para a api/zap.js, que é
// quem grava. A chave em claro só passa pelo navegador na resposta do gerar.
import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth } from '../lib/firebase.js';
import { useToast } from '../contexts/ToastContext.jsx';

export async function chamarIntegracao(action, corpo = {}) {
  const res = await fetch('/api/zap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
    body: JSON.stringify({ action, ...corpo }),
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(dados?.message || dados?.error || 'Não foi possível falar com a integração.');
  return dados;
}

export function useIntegracao({ db, tenantId, qual, ativa = true }) {
  const toast = useToast();
  const [dados, setDados] = useState(null);
  const [lido, setLido] = useState(false);
  // Leitura que falhou: o estado da ligação é desconhecido. Sem isso a tela
  // diria "sem chave" e ofereceria gerar outra, derrubando a que está em uso.
  const [falhou, setFalhou] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!db || !tenantId || !ativa) return undefined;
    return onSnapshot(
      doc(db, 'tenants', tenantId),
      (snap) => { setDados(snap.exists() ? snap.data()?.integrations?.[qual] || null : null); setFalhou(false); setLido(true); },
      (err) => { console.error('integração', qual, err); setFalhou(true); setLido(true); },
    );
  }, [db, tenantId, qual, ativa]);

  // Devolve true quando deu certo. `sucesso` é o aviso, ou null para calar.
  const executar = async (fazer, sucesso) => {
    setOcupado(true);
    try {
      await fazer();
      if (sucesso) toast.success(sucesso);
      return true;
    } catch (err) {
      console.error(err);
      toast.error(err.message);
      return false;
    } finally {
      setOcupado(false);
    }
  };

  return { dados, lido, falhou, ocupado, executar };
}

// As ligações da academia de uma vez, para a lista das Configurações dizer o que
// está ligado. null enquanto não leu ou quando a leitura falhou.
export function useLigacoes({ db, tenantId, ativa = true }) {
  const [ligacoes, setLigacoes] = useState(null);
  useEffect(() => {
    if (!db || !tenantId || !ativa) return undefined;
    return onSnapshot(
      doc(db, 'tenants', tenantId),
      (snap) => setLigacoes(snap.data()?.integrations || {}),
      (err) => { console.error('integrações', err); setLigacoes(null); },
    );
  }, [db, tenantId, ativa]);
  return ligacoes;
}
