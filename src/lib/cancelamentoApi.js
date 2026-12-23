// O "Quer cancelar" da ficha vai ao servidor (ação cancelamento-marcar do
// api/zap.js, em api/_coordenacao.js), que abre a conversa da coordenação no
// lead e grava a linha do tempo juntos. O navegador não grava a conversa.
import { auth } from './firebase.js';

export async function marcarQuerCancelar(dados) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Entre de novo na Gestão.');
  let r;
  try {
    r = await fetch('/api/zap', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'cancelamento-marcar', ...dados }),
    });
  } catch {
    throw new Error('Sem conexão agora. Tente de novo.');
  }
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof corpo.message === 'string' ? corpo.message : 'Não deu para gravar agora. Tente de novo.');
  return corpo;
}
