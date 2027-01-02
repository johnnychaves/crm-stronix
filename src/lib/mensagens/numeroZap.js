// O WhatsApp das mensagens automáticas (parte 3): os pedidos da tela ao
// servidor (ações mensagens-zap-* do api/zap.js) e as contas puras da tela.
// A escolha é gravada nos ajustes (escolherNumero, mensagensWrites.js).
import { auth } from '../firebase.js';

// De quanto em quanto tempo a janela do QR pergunta se o número conectou.
export const QR_INTERVALO_MS = 4000;
// Depois disso sem conectar, a janela oferece gerar outro código.
export const QR_PACIENCIA_MS = 90 * 1000;

export async function pedirAoZap(action, extra = {}) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Entre de novo na Gestão.');
  let r;
  try {
    r = await fetch('/api/zap', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...extra }),
    });
  } catch {
    const e = new Error('Sem conexão com a Gestão agora. Confira a internet e tente de novo.');
    e.code = 'sem_internet';
    throw e;
  }
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(typeof dados.message === 'string' ? dados.message : 'O Stronizap não respondeu. Tente de novo daqui a pouco.');
    e.code = typeof dados.error === 'string' ? dados.error : 'erro';
    throw e;
  }
  return dados;
}

// "5551999990000" → "(51) 99999-0000"; o que não é celular do Brasil vai como veio.
export function telefoneTexto(t) {
  const d = String(t || '').replace(/\D/g, '');
  const n = d.length >= 12 && d.startsWith('55') ? d.slice(2) : d;
  if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
  if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return d ? `+${d}` : '';
}

// A situação do canal em palavras e o tom (o texto sempre diz; a cor só reforça).
export function situacaoDoCanal(c) {
  if (!c) return { texto: 'Não existe mais', tom: 'erro' };
  if (c.conectado) return { texto: 'Conectado', tom: 'ok' };
  if (c.status === 'AWAITING_QR') return { texto: 'Esperando ler o QR', tom: 'alerta' };
  return { texto: 'Desconectado', tom: 'alerta' };
}

// O que a linha do WhatsApp diz, com o escolhido e a lista lida (null
// enquanto lê ou quando não deu para ler). Serve aos Ajustes dos alunos e às
// réguas dos leads (`quem: 'lead'`, com a escolha em "Preços e passes").
export function resumoDoNumero(ajustes, canais, { quem = 'aluno' } = {}) {
  const id = ajustes?.zapCanalId || null;
  if (!id) {
    return { escolhido: null, aviso: null, texto: `Sem número fixo: sai pelo WhatsApp em que o ${quem === 'lead' ? 'lead' : 'aluno'} já conversa ou, sem conversa, pelo primeiro conectado.` };
  }
  const canal = Array.isArray(canais) ? canais.find((c) => c.id === id) ?? null : undefined;
  const nome = canal?.nome || ajustes.zapCanalNome || 'WhatsApp';
  if (canal === undefined) return { escolhido: { id, nome }, aviso: null, texto: `Sai só pelo número ${nome}.` };
  if (!canal) {
    return {
      escolhido: { id, nome },
      aviso: 'Esse WhatsApp não existe mais no Stronizap. Nenhuma mensagem sai pelo WhatsApp até você escolher outro.',
      texto: `Sai só pelo número ${nome}.`,
    };
  }
  return {
    escolhido: canal,
    aviso: canal.conectado ? null : 'Esse WhatsApp está desconectado. As mensagens esperam até ele voltar, sem sair por outro número.',
    texto: `Sai só pelo número ${nome}${canal.telefone ? `, ${telefoneTexto(canal.telefone)}` : ''}.`,
  };
}
