// As chamadas da transferência de carteira ao /api/admin-users (ações
// carteira-transferir, carteira-desfazer e carteira-recentes, no
// api/_transferencia.js). Nunca lançam: devolvem { erro } na falha.
import { auth } from '../firebase.js';

async function enviar(body) {
  try {
    const res = await fetch('/api/admin-users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? data : { erro: data.error || 'Não deu para concluir. Tente de novo.' };
  } catch (e) {
    console.error('transferencia', e?.code || e?.name);
    return { erro: 'Não deu para falar com o servidor. Confira a carteira antes de tentar de novo.' };
  }
}

export const transferirCarteira = ({ tipo, de, itens }) => enviar({ action: 'carteira-transferir', tipo, de, itens });
export const desfazerTransferencia = (transferenciaId) => enviar({ action: 'carteira-desfazer', transferenciaId });
export const transferenciasRecentes = () => enviar({ action: 'carteira-recentes' });
