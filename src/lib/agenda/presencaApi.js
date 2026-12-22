// Os pedidos da presença na aula ao servidor (ações aula-* do api/zap.js, em
// api/_aulaPresenca.js). O navegador não grava a presença: pede aqui, e o
// resultado chega pela leitura ao vivo da Agenda.
import { auth } from '../firebase.js';

async function pedir(action, dados) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Entre de novo na Gestão.');
  let r;
  try {
    r = await fetch('/api/zap', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...dados }),
    });
  } catch {
    throw new Error('Sem conexão agora. Tente de novo.');
  }
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof corpo.message === 'string' ? corpo.message : 'Não deu para gravar a presença agora. Tente de novo.');
  return corpo;
}

export const lerChegadas = (chave) => pedir('aula-chegadas', { chave });
export const confirmarPresenca = (dados) => pedir('aula-confirmar', dados);
