import { useCallback, useEffect, useRef, useState } from 'react';
import { onSnapshot } from 'firebase/firestore';
import { auth } from '../lib/firebase.js';
import { configDaComunidadeRef } from '../lib/comunidadeWrites.js';
import { configDaComunidade } from '../lib/comunidade/config.js';

// A configuração da Comunidade, um documento só, ao vivo e só com a Loja aberta.
// Enquanto não chega, `pronta` é false e a tela não mostra a chave.
export function useConfigDaComunidade(db) {
  const [lido, setLido] = useState({ ...configDaComunidade(null), pronta: false, erro: false });
  useEffect(() => {
    if (!db) return undefined;
    return onSnapshot(
      configDaComunidadeRef(db),
      (snap) => setLido({ ...configDaComunidade(snap.exists() ? snap.data() : null), pronta: true, erro: false }),
      (err) => {
        console.error('useConfigDaComunidade', err);
        setLido((antes) => ({ ...antes, erro: true }));
      },
    );
  }, [db]);
  return lido;
}

// As ações comunidade-* do /api/zap (api/_comunidade.js), com o ID token.
export async function chamarComunidade(acao, extra = {}) {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch('/api/zap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ ...extra, action: acao }),
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(dados?.message || 'Não deu para falar com o servidor. Tente de novo daqui a pouco.'), { code: dados?.error || 'erro' });
  }
  return dados;
}

// A soma do mês e quem está sem o nome, lidos ao abrir a página.
export function useResumoDaComunidade() {
  const [estado, setEstado] = useState({ dados: null, erro: false });
  const pedido = useRef(0);
  const reler = useCallback(async () => {
    const n = ++pedido.current;
    try {
      const dados = await chamarComunidade('comunidade-resumo');
      if (n === pedido.current) setEstado({ dados, erro: false });
    } catch (e) {
      console.error('comunidade-resumo', e?.code);
      if (n === pedido.current) setEstado((antes) => ({ ...antes, erro: true }));
    }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- leitura única do servidor ao abrir
  useEffect(() => { reler(); return () => { pedido.current += 1; }; }, [reler]);
  return { ...estado, reler };
}
