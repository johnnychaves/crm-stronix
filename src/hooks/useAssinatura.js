import { useEffect, useState } from 'react';
import { auth } from '../lib/firebase.js';

// O contrato para assinar fala com o servidor pelas ações assinatura-* do
// /api/zap (api/_assinatura.js), com o ID token de quem está logado.
export async function chamarAssinatura(acao, extra = {}) {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch('/api/zap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ ...extra, action: acao }),
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) {
    const erro = new Error(dados?.message || 'Não deu para falar com o servidor. Tente de novo em instantes.');
    erro.code = dados?.error || 'erro';
    erro.dados = dados;
    throw erro;
  }
  return dados;
}

// O que a venda vai mandar para assinar (assinatura-previa), lido quando o
// plano escolhido tem modelo. `null` enquanto lê; `{ erro }` na falha.
// `versao` faz ler de novo (depois de completar o cadastro, por exemplo).
export function usePreviaDaAssinatura({ leadId, planoId, ativo, versao = 0 }) {
  const chave = ativo && leadId && planoId ? `${leadId}|${planoId}|${versao}` : null;
  const [lido, setLido] = useState({ chave: null, previa: null });
  useEffect(() => {
    if (!chave) return undefined;
    let cancelado = false;
    chamarAssinatura('assinatura-previa', { leadId, planoId })
      .then((previa) => { if (!cancelado) setLido({ chave, previa }); })
      .catch((e) => { if (!cancelado) setLido({ chave, previa: { erro: e.message || 'Não deu para ler o modelo.' } }); });
    return () => { cancelado = true; };
  }, [chave, leadId, planoId]);
  return lido.chave === chave ? lido.previa : null;
}
