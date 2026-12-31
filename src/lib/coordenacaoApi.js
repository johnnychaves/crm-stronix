// Os pedidos da Meta da coordenação e do gestor à `api/zap.js`. O erro sobe já
// com a frase que a pessoa lê.
import { auth } from './firebase.js';

export async function pedir(action, dados = {}, naFalha = 'Não deu para gravar agora. Tente de novo.') {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Entre de novo na Gestão.');
  let r;
  try {
    r = await fetch('/api/zap', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...dados }),
    });
  } catch { throw new Error('Sem conexão agora. Tente de novo.'); }
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(typeof corpo.message === 'string' ? corpo.message : naFalha), { mudou: r.status === 409 });
  return corpo;
}

export const lerMetaDaCoordenacao = () => pedir('meta-coordenacao', {}, 'Não deu para ler agora. Tente de novo.');
export const registrarConversa = (dados) => pedir('meta-coordenacao-contato', dados);
export const decidirPedido = (dados) => pedir('meta-coordenacao-decidir', dados);
