// Os pedidos da Agenda ao servidor (api/_aulaDaEquipe.js, pelo api/zap.js): o que
// o professor faz nas turmas dele, o Reagendar e o recado da aula experimental.
// O resultado chega pela leitura ao vivo da Agenda.
import { auth } from '../firebase.js';
import { DO_SERVIDOR } from './errosDaAgenda.js';

const erro = (message, extra) => Object.assign(new Error(message), { code: DO_SERVIDOR }, extra);

async function pedir(action, dados) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw erro('Entre de novo na Gestão.');
  let r;
  try {
    r = await fetch('/api/zap', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...dados }),
    });
  } catch {
    throw erro('Sem conexão agora. Tente de novo.');
  }
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw erro(typeof corpo.message === 'string' ? corpo.message : 'Não deu para gravar agora. Tente de novo.', { motivo: corpo.error ?? null });
  return corpo;
}

// { chave, leadId, motivo? }
export const pedirMarcar = (dados) => pedir('aula-marcar', dados);
// { chave, leadId, foraDoPrazo? }
export const pedirCancelar = (dados) => pedir('aula-cancelar', dados);
// { chave, leadId, segunda? }: as aulas para onde a pessoa pode ir naquela semana.
export const lerDestinos = (dados) => pedir('aula-destinos', dados);
// { chave, para, leadId, foraDoPrazo? }
export const pedirReagendar = (dados) => pedir('aula-reagendar', dados);
// { id, veio, como? }
export const mandarRecado = (dados) => pedir('aula-experimental', dados);
