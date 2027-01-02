import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, auth } from '../lib/firebase.js';
import { CLUBE_PATHS } from '../lib/clube/caminhos.js';
import { premiosDe } from '../lib/clube/premios.js';
import { PIX, RESGATE } from '../lib/clube/pontos.js';

// O que a tela Clube lê ao vivo: os códigos que esperam a retirada, os
// entregues hoje (para o Desfazer), o Pix a pagar e os prêmios. Tudo por um
// campo só, sem índice composto. As assinaturas param com o portão de
// ociosidade e guardam o último valor.
const lista = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

function useAoVivo(db, ligado, path, campo, valor) {
  const chave = `${path}:${campo ?? ''}:${valor ?? ''}`;
  const [estado, setEstado] = useState(null);
  useEffect(() => {
    if (!db || !ligado) return undefined;
    const ref = collection(db, 'artifacts', appId, 'public', 'data', path);
    return onSnapshot(
      campo ? query(ref, where(campo, '==', valor)) : ref,
      (snap) => setEstado({ chave, lista: lista(snap), erro: null }),
      (err) => {
        console.error('useClube', path, err);
        setEstado({ chave, lista: [], erro: err });
      },
    );
  }, [db, ligado, chave, path, campo, valor]);
  // A resposta de outro dia não vale para hoje.
  return estado?.chave === chave ? estado : null;
}

export function useClube({ db, hojeDia, listenersActive }) {
  const abertos = useAoVivo(db, listenersActive, CLUBE_PATHS.RESGATES, 'status', RESGATE.ABERTO);
  const deHoje = useAoVivo(db, listenersActive, CLUBE_PATHS.RESGATES, 'entregueDia', hojeDia);
  const pix = useAoVivo(db, listenersActive, CLUBE_PATHS.PIX, 'status', PIX.A_PAGAR);
  const docs = useAoVivo(db, listenersActive, CLUBE_PATHS.PREMIOS);
  const premios = useMemo(() => (docs && !docs.erro ? premiosDe(docs.lista) : null), [docs]);
  const entregues = useMemo(() => (deHoje?.lista ?? []).filter((r) => r.status === RESGATE.ENTREGUE), [deHoje]);
  return {
    abertos: abertos?.lista ?? null,
    entregues,
    pix: pix?.lista ?? null,
    premios,
    erro: abertos?.erro || deHoje?.erro || pix?.erro || docs?.erro || null,
  };
}

// As ações clube-* do /api/zap (api/_clube.js), com o ID token de quem está
// logado. Entregar, desfazer, cancelar e marcar o Pix mexem em pontos, então só
// o servidor grava.
export async function chamarClube(acao, extra = {}) {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch('/api/zap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ ...extra, action: acao }),
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) {
    const erro = new Error(dados?.message || 'Não deu para falar com o servidor. Tente de novo daqui a pouco.');
    erro.code = dados?.error || 'erro';
    throw erro;
  }
  return dados;
}

// Os números do mês, lidos ao abrir a tela e depois de cada ação.
export function useResumoDoClube() {
  const [estado, setEstado] = useState({ dados: null, erro: false });
  const pedido = useRef(0);
  const reler = useCallback(async () => {
    const n = ++pedido.current;
    try {
      const dados = await chamarClube('clube-resumo');
      if (n === pedido.current) setEstado({ dados, erro: false });
    } catch (e) {
      console.error('clube-resumo', e?.code);
      if (n === pedido.current) setEstado((antes) => ({ ...antes, erro: true }));
    }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- leitura única do servidor ao abrir
  useEffect(() => { reler(); return () => { pedido.current += 1; }; }, [reler]);
  return { ...estado, reler };
}
