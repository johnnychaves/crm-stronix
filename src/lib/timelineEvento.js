// O que cada evento do registro da ficha quer dizer, sem desenho nenhum. Usam as
// duas fichas, a do Stronilead (TimelineEvent) e a da STRONIX Gestão
// (HistoricoDaFicha): mexeu numa regra, ela muda nas duas.
import {
  contractEventOf, extractStageNameFromInteractionText, isOwnerChangeText, ownerChangeText, parseAppointment,
} from './timeline.js';

// Eventos de contrato que ganham destaque: os que mudam a situação do cliente.
// Trancamento, reativação e correção seguem como linha comum.
const CONTRACT_MILESTONE_KINDS = new Set(['matricula', 'renovacao', 'cancelamento']);

export function leituraDoEvento(i) {
  const author = i.consultantName || 'Sistema';
  const appt = i._kind === 'appointment' ? parseAppointment(i) : null;
  const stageName = i._kind === 'status' ? extractStageNameFromInteractionText(i.text) : '';
  // Troca de responsável: linha simples com o texto sem colchetes, nunca
  // mudança de fase nem perda (isOwnerChangeText, em lib/timeline.js).
  const ownerChange = i._kind === 'status' && isOwnerChangeText(i.text);
  // O evento de contrato vem do próprio texto: tipo, plano e valor dele, e não
  // os do contrato de hoje (contractEventOf, em lib/timeline.js).
  const contractEvent = i._kind === 'contract' ? contractEventOf(i.text) : null;
  const isContractMilestone = Boolean(contractEvent && CONTRACT_MILESTONE_KINDS.has(contractEvent.kind));
  const contractCancel = contractEvent?.kind === 'cancelamento';
  const lowerText = String(i.text || '').toLowerCase();
  // Perda: o status_change que encerra a oportunidade não traz etapa entre
  // colchetes, vem como "Lead perdido. Motivo: ...". Evento do funil Upgrade
  // nunca é perda de lead, mesmo que o motivo configurado diga "Perda de contato".
  const isLoss = i._kind === 'status' && !stageName && !ownerChange && !/^upgrade: /.test(lowerText) && /perdid|perda/i.test(lowerText);
  const isWin = i._kind === 'status' && /^venda$/i.test(stageName);

  // Corpo limpo: tira os prefixos que o compositor injeta (📲 e 📞 das
  // conversas, "Obs:" das notas, ✅, 🔄 e 🔔 dos eventos de sistema). O tipo no
  // cabeçalho já diz o que a linha é.
  const cleanBody = ownerChange ? ownerChangeText(i.text) : String(i.text || '')
    .replace(/^📲\s*Mensagem WhatsApp enviada:\s*/i, '')
    .replace(/^📞\s*Ligação:\s*/i, '')
    .replace(/^OBSERVAÇÃO DO CADASTRO:\s*/i, '')
    .replace(/^Obs:\s*/i, '')
    .replace(/^[✅🔄🔔]\s*/u, '')
    .trim();

  const lossReason = isLoss ? (String(i.text || '').match(/motivo:\s*([^.·\n]+)/i)?.[1] || '').trim() : '';
  const title = isLoss
    ? `Oportunidade encerrada${lossReason ? ` · ${lossReason}` : ''}`
    : isWin
      ? 'Virou cliente, etapa Venda'
      : contractCancel
        ? (/^renova/i.test(cleanBody) ? 'Renovação cancelada' : 'Contrato cancelado')
        : contractEvent?.kind === 'renovacao' ? 'Contrato renovado'
          : (contractEvent?.planName || 'Matrícula fechada');
  const milestone = isContractMilestone || isWin || isLoss ? {
    title,
    subtitle: isWin ? `Fase alterada por ${author}` : cleanBody,
    // Valor só na matrícula e na renovação, e o do próprio evento.
    value: isContractMilestone && !contractCancel ? contractEvent.value : null,
  } : null;

  return { author, appt, stageName, ownerChange, contractCancel, isLoss, isWin, cleanBody, milestone };
}

// Quanto tempo a pessoa ficou na etapa anterior, ou null sem a conta.
export const tempoNaEtapa = (t = {}) => (t.days == null
  ? null
  : t.fromCreation
    ? `após ${t.days}d desde o cadastro`
    : t.from ? `após ${t.days}d em ${t.from}` : null);
