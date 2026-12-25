// Quem assina o STRONIX Fit entre os alunos da academia (ação fit-situacao do
// api/zap.js, que pergunta ao STRONIX Coach). Nada disso é gravado aqui. A
// resposta vale por 5 minutos na aba do navegador, para abrir várias fichas
// seguidas sem perguntar de novo; a falha não fica guardada.
import { useCallback, useEffect, useState } from 'react';
import { appId, auth } from '../lib/firebase.js';

const VALE_MS = 5 * 60 * 1000;
let guardado = { academia: null, em: 0, pedido: null };

async function perguntar() {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Entre de novo na Gestão.');
  let r;
  try {
    r = await fetch('/api/zap', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'fit-situacao' }),
    });
  } catch {
    throw new Error('Sem conexão agora. Tente de novo.');
  }
  const corpo = await r.json().catch(() => null);
  if (!r.ok || !Array.isArray(corpo?.assinantes)) throw new Error(typeof corpo?.message === 'string' ? corpo.message : 'Não deu para ler quem assina. Tente de novo.');
  return corpo;
}

function pedir(novo) {
  const vale = guardado.academia === appId && Date.now() - guardado.em < VALE_MS;
  if (guardado.pedido && vale && !novo) return guardado.pedido;
  const pedido = perguntar();
  guardado = { academia: appId, em: Date.now(), pedido };
  pedido.catch(() => { if (guardado.pedido === pedido) guardado = { academia: null, em: 0, pedido: null }; });
  return pedido;
}

// { fit, erro, tentar }: `fit` é null enquanto carrega e na falha, e `erro` é a frase.
export function useFitDaAcademia({ active = true }) {
  const [estado, setEstado] = useState({ fit: null, erro: '' });
  const [vez, setVez] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    let vivo = true;
    pedir(vez > 0)
      .then((fit) => { if (vivo) setEstado({ fit, erro: '' }); })
      .catch((e) => { if (vivo) setEstado({ fit: null, erro: e.message }); });
    return () => { vivo = false; };
  }, [active, vez]);
  const tentar = useCallback(() => { setEstado({ fit: null, erro: '' }); setVez((v) => v + 1); }, []);
  return { ...estado, tentar };
}
