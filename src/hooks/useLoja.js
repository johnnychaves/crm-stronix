import { useCallback, useEffect, useRef, useState } from 'react';
import { auth } from '../lib/firebase.js';

// A Loja fala com o servidor pelas ações loja-* do /api/zap (api/_loja.js),
// sempre com o ID token de quem está logado. A chave do Stronizap nunca passa
// por aqui.
export async function chamarLoja(acao, extra = {}) {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch('/api/zap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ ...extra, action: acao }),
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) {
    const erro = new Error(dados?.message || 'Não deu para falar com o Stronizap. Tente de novo em alguns minutos.');
    erro.code = dados?.error || 'erro';
    erro.dados = dados;
    throw erro;
  }
  return dados;
}

// Abre o Stronizap numa aba nova, já logado, pelo link de uma vez só. A aba é
// aberta no clique, antes da resposta, porque o navegador bloqueia a aba
// aberta depois de uma espera.
export async function abrirStronizap() {
  const aba = window.open('', '_blank');
  if (aba) {
    try {
      aba.document.title = 'Abrindo o Stronizap…';
      aba.document.body.textContent = 'Abrindo o Stronizap…';
    } catch { /* a aba pode não deixar escrever; segue */ }
  }
  try {
    const { url } = await chamarLoja('loja-abrir');
    if (aba && !aba.closed) {
      aba.opener = null;
      aba.location.replace(url);
    } else {
      window.location.assign(url);
    }
  } catch (e) {
    if (aba && !aba.closed) aba.close();
    throw e;
  }
}

// A situação da Loja (plano, preço e a conta da academia no Stronizap), lida
// na abertura da tela. `recarregar` lê de novo depois de uma ação.
export function useLoja(tenantId) {
  const [estado, setEstado] = useState({ dados: null, carregando: true, erro: null });
  const pedido = useRef(0);

  const recarregar = useCallback(async () => {
    const n = ++pedido.current;
    setEstado((e) => ({ ...e, carregando: true }));
    try {
      const dados = await chamarLoja('loja-situacao');
      if (n === pedido.current) setEstado({ dados, carregando: false, erro: null });
    } catch (erro) {
      console.error('loja-situacao', erro?.code || erro);
      if (n === pedido.current) setEstado((e) => ({ ...e, carregando: false, erro }));
    }
  }, []);

  useEffect(() => {
    if (!tenantId) return undefined;
    recarregar();
    return () => { pedido.current += 1; };
  }, [tenantId, recarregar]);

  // Depois de uma ação, a resposta já traz a conta nova: entra sem esperar a
  // próxima leitura.
  const comConta = useCallback((conta, extra = {}) => {
    setEstado((e) => (e.dados ? { ...e, dados: { ...e.dados, ...extra, conta: conta ?? e.dados.conta } } : e));
  }, []);

  return { ...estado, recarregar, comConta };
}
