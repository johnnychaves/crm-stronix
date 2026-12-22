// Os pedidos da nota fiscal ao servidor (ações nota-* do api/zap.js, em
// api/_notaFiscal.js). O navegador nunca grava a nota nem fala com o emissor:
// pede aqui e vê o resultado chegar pela leitura ao vivo.
import { auth } from './firebase.js';

// A resposta do servidor, ou um erro com a frase dele.
export async function pedirNota(action, dados = {}) {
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
  if (!r.ok) {
    const erro = new Error(typeof corpo.message === 'string' ? corpo.message : 'Não deu para falar com o emissor agora. Tente de novo.');
    erro.codigo = corpo.error || null;
    throw erro;
  }
  return corpo;
}

// Logo depois do Receber e do Desfazer: pede para o servidor acertar as notas
// daquele recebimento. Nunca atrapalha quem está no caixa: com a emissão
// desligada nem sai pedido, e a falha fica para a tarefa de hora em hora.
export function acertarNotasDoRecebimento(cfg, tituloIds) {
  if (!cfg?.ligada) return;
  const [tituloId] = [].concat(tituloIds || []).filter(Boolean);
  if (!tituloId) return;
  pedirNota('nota-recebimento', { tituloId }).catch(() => {});
}

// A frase de depois do Emitir e do Tentar de novo, pela situação que voltou.
export function resultadoDaNota(nota) {
  switch (nota?.status) {
    case 'autorizada': return { ok: true, texto: nota.numero ? `Nota nº ${nota.numero} emitida.` : 'Nota emitida.' };
    case 'erro': return { ok: false, texto: `A nota não saiu. ${nota.erro || 'Tente de novo.'}` };
    case 'processando': return { ok: true, texto: 'A nota foi para a prefeitura. A resposta aparece aqui.' };
    default: return { ok: true, texto: 'A nota está na fila e sai em até uma hora.' };
  }
}
