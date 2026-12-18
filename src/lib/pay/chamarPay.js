// O STRONIX Pay fala com o servidor pelas ações pay-* do /api/zap
// (api/_pay.js), com o ID token de quem está logado. A chave do Pagar.me nunca
// passa pelo navegador.
import { auth } from '../firebase.js';

export async function chamarPay(acao, extra = {}) {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch('/api/zap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ ...extra, action: acao }),
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) {
    const erro = new Error(dados?.message || 'Não deu para falar com o Pagar.me. Tente de novo em alguns minutos.');
    erro.code = dados?.error || 'erro';
    erro.dados = dados;
    throw erro;
  }
  return dados;
}

// Cancela no Pagar.me os links ativos das parcelas que acabaram de ser
// recebidas, canceladas ou renegociadas à mão. Nunca falha para quem chama:
// se o link ficar ativo e o aluno pagar, o aviso marca o pagamento para
// conferir.
export async function cancelarLinksDasParcelas(titulos) {
  const ids = (titulos || []).filter((t) => t?.pagamentoLink?.status === 'ativo').map((t) => t.id);
  if (ids.length === 0) return;
  try { await chamarPay('pay-link-cancelar', { tituloIds: ids, motivo: 'parcela-mudou' }); } catch { /* o aviso cuida */ }
}
