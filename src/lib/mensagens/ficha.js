// A mensagem automática na Linha do tempo da ficha: a das réguas dos leads e a
// das automações dos alunos, pelo WhatsApp, pelo e-mail e pelo app (Johnny,
// 22/12/2026: "mostrar também na linha do tempo do cliente ou do lead").
//
// É uma linha de sinal (type zap_signal), então não conta como contato da
// equipe em lugar nenhum. A do WhatsApp nasce quando o Stronizap aceita o texto
// (`entrega: 'saindo'`), e a rodada seguinte a regrava com a hora em que saiu
// ('enviada') ou com o motivo ('falhou'). A do e-mail e a do app já nascem com
// o fim. O id é fixo, então regravar nunca duplica.
//
// Puro e sem pacote: a api/ lê este arquivo.
import { ZAP_SIGNAL_TYPE, ZAP_VIA, getInteractionSecurityFields } from '../leads.js';
import { agoraEmBrasilia, motivoTexto } from './fila.js';

export const SINAL_DA_REGUA = 'regua_enviou';
export const SINAL_DA_AUTOMACAO = 'automacao_enviou';

const CANAIS = new Set(['zap', 'email', 'app']);

// { id, doc } da linha, ou null sem lead, canal ou hora. A da régua usa o id
// zap-<lead>-<AAAA-MM-DD>-regua (no máximo uma mensagem por dia); a da
// automação, auto-<id do item da fila>, porque o aluno pode receber mais de uma.
export function linhaDaMensagem({ item, lead, em, entrega = 'enviada', motivo = null }) {
  const quando = em instanceof Date ? em : new Date(em);
  if (!item?.leadId || !lead || !CANAIS.has(item.canal || 'zap') || Number.isNaN(quando.getTime())) return null;
  const canal = item.canal || 'zap';
  const daRegua = item.gatilho === 'regua';
  if (!daRegua && !item.id) return null;
  const dia = item.dia || agoraEmBrasilia(quando).dia;
  return {
    id: daRegua ? `zap-${item.leadId}-${dia}-regua` : `auto-${item.id}`,
    doc: {
      leadId: item.leadId,
      leadName: lead.name || null,
      consultantName: null,
      ...getInteractionSecurityFields(lead, null),
      actorId: null,
      actorAuthUid: null,
      type: ZAP_SIGNAL_TYPE,
      signal: daRegua ? SINAL_DA_REGUA : SINAL_DA_AUTOMACAO,
      answering: false,
      text: String(item.texto || '').slice(0, 1000),
      ...(canal === 'zap' ? { via: ZAP_VIA } : {}),
      canal,
      dia,
      entrega,
      motivo: entrega === 'falhou' ? motivoTexto(motivo) : null,
      filaId: item.id || null,
      createdAt: quando,
      ...(daRegua ? {
        reguaId: String(item.automacaoId || '').replace(/^regua:/, '') || null,
        reguaNome: String(item.automacaoNome || '').replace(/^Régua:\s*/, '').trim() || null,
        etapaN: Number.isInteger(item.etapaN) ? item.etapaN : null,
        etapaTotal: Number.isInteger(item.etapaTotal) ? item.etapaTotal : null,
      } : {
        automacaoId: item.automacaoId || null,
        automacaoNome: String(item.automacaoNome || '').trim() || null,
        assunto: item.assunto || null,
      }),
    },
  };
}
