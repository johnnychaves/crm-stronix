// O que cada cartão do Pipeline da Gestão diz: a frase da situação, o símbolo e
// a cor, o silêncio e a linha de baixo. Puro, sem desenho: as telas ficam em
// src/views/pipeline/. Vermelho é o que passou da hora, amarelo é o que está sem
// próximo passo, verde é a venda (decisão do Johnny em 27/12/2026).
import { calendarDaysBetween, getSafeDateOrNull } from './dates.js';
import { fmtMoney } from './format.js';
import { isOverdueLead, silenceDaysOf } from './kanban.js';
import { daysToExpiryOf } from './renewalGoal.js';

// Silêncio só vira aviso a partir daqui: antes disso é o ritmo normal da conversa.
export const DIAS_DE_SILENCIO = 4;

// O nome de Venda e de Perda em cada funil, e a pergunta da janela do motivo.
export const SAIDAS = {
  lead: { vende: 'Matricular', perde: 'Marcar perda', pergunta: 'Por que não fechou?' },
  renewal: { vende: 'Renovar', perde: 'Não vai renovar', pergunta: 'Por que não vai renovar?' },
  expired: { vende: 'Matricular de novo', perde: 'Não volta', pergunta: 'Por que não volta?' },
  upgrade: { vende: 'Fechar o upgrade', perde: 'Não quis o upgrade', pergunta: 'Por que não quis?' },
};

const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const CONTATOS = {
  'Ligação': { nome: 'Ligação', icone: 'ligacao' },
  Presencial: { nome: 'Visita', icone: 'visita' },
  Visita: { nome: 'Visita', icone: 'visita' },
  'Aula Experimental': { nome: 'Aula', icone: 'aula' },
  'Aula experimental': { nome: 'Aula', icone: 'aula' },
};
const MENSAGEM = { nome: 'Mensagem', icone: 'mensagem' };

const dois = (n) => String(n).padStart(2, '0');
const hora = (d) => `${dois(d.getHours())}:${dois(d.getMinutes())}`;
const diaMes = (d) => `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`;
const dataValida = (d) => d instanceof Date && !isNaN(d.getTime());
const dias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

// `tom`: 'grave', 'atencao', 'tranquilo', 'normal' ou 'apagado'.
export function situacaoDoCartao(lead, now) {
  if (lead.status === 'Venda') {
    const fechou = getSafeDateOrNull(lead.convertedAt);
    if (!fechou) return { texto: 'Matriculado', icone: 'venda', tom: 'tranquilo' };
    const atras = calendarDaysBetween(fechou, now);
    return { texto: `Fechou ${atras === 0 ? 'hoje' : atras === 1 ? 'ontem' : `em ${diaMes(fechou)}`}`, icone: 'venda', tom: 'tranquilo' };
  }
  if (lead.status === 'Perda') {
    return { texto: lead.lossReason || lead.renewalDeclineReason || 'Sem motivo', icone: 'perda', tom: 'apagado' };
  }
  if (lead._renewalCard) {
    const faltam = calendarDaysBetween(now, lead.currentContractEndsAt);
    if (faltam === null) return { texto: 'Contrato vencendo', icone: null, tom: 'normal' };
    return {
      texto: faltam <= 0 ? 'Vence hoje' : faltam === 1 ? 'Vence amanhã' : `Vence em ${dias(faltam)}`,
      icone: faltam <= 7 ? 'alerta' : null,
      tom: faltam <= 7 ? 'grave' : faltam <= 30 ? 'atencao' : 'normal',
    };
  }
  const quando = lead.nextFollowUp;
  if (!dataValida(quando)) return { texto: 'Sem próximo passo', icone: 'alerta', tom: 'atencao' };

  const { nome, icone } = CONTATOS[lead.nextFollowUpType] || MENSAGEM;
  const faltam = calendarDaysBetween(now, quando);
  if (isOverdueLead(lead, now)) {
    const texto = faltam === 0 ? `${nome} atrasada, era às ${hora(quando)}`
      : faltam === -1 ? `${nome} atrasada desde ontem`
        : `${nome} atrasada há ${dias(-faltam)}`;
    return { texto, icone, tom: 'grave' };
  }
  const dia = faltam === 0 ? 'hoje' : faltam === 1 ? 'amanhã' : faltam < 7 ? SEMANA[quando.getDay()] : diaMes(quando);
  return { texto: `${nome} ${dia}, ${hora(quando)}`, icone, tom: faltam === 0 ? 'normal' : 'apagado' };
}

// A segunda linha: o silêncio de quem está em aberto ou, em Renovações, se o
// contato do marco já foi feito. null quando não há o que avisar.
export function avisoDoCartao(lead, lastMs, now) {
  if (lead.status === 'Venda' || lead.status === 'Perda') return null;
  if (lead._renewalCard) {
    return lead.renewalHandledCheckpoints?.includes(lead._renewalDays) ? 'Contato já feito' : 'Aguardando contato';
  }
  const quieto = silenceDaysOf(lastMs === null ? null : new Date(lastMs), now);
  if (quieto === null) return 'Ninguém falou ainda';
  return quieto >= DIAS_DE_SILENCIO ? `Sem contato há ${dias(quieto)}` : null;
}

// A linha de baixo: de onde veio e o que quer (lead) ou o plano e o valor
// (cliente). Na Venda o valor fica à parte, em destaque.
export function detalheDoCartao(lead, funilDeClientes) {
  const partes = lead.status === 'Venda' ? [lead.currentPlanName]
    : funilDeClientes ? [lead.currentPlanName, valorDoContrato(lead)]
      : [lead.source, lead.modalidade || lead.appointmentModality || lead.dor];
  return partes.filter(Boolean).join(' · ');
}

const valorNumero = (lead) => {
  const v = lead.currentContractValue;
  return v != null && Number.isFinite(Number(v)) ? Number(v) : null;
};

export function valorDoContrato(lead) {
  const v = valorNumero(lead);
  return v ? fmtMoney(v) : '';
}

// A soma da coluna Venda, sem o contrato que não tem valor (como no Gerencial).
export const somaDosContratos = (leads) => (leads || []).reduce((soma, l) => soma + (valorNumero(l) || 0), 0);

// Quantos clientes de Renovações vencem em até 30 dias.
export const vencendoEm30 = (leads, now) => (leads || [])
  .filter((l) => { const d = daysToExpiryOf(l.currentContractEndsAt, now); return d !== null && d <= 30; }).length;

// A frase embaixo do nome do funil. `parts` são as etapas com a contagem
// (stageParts); `vencendo` só existe em Renovações.
export function fraseDoQuadro(parts, { clientes = false, vencendo = null } = {}) {
  const lista = parts || [];
  const total = lista.reduce((soma, p) => soma + p.count, 0);
  const [um, varios] = clientes ? ['cliente', 'clientes'] : ['lead', 'leads'];
  if (!total) return `Nenhum ${um} em aberto.`;
  const cabeca = `${total} ${total === 1 ? um : varios} em aberto`;
  if (vencendo !== null) return `${cabeca}, ${vencendo} com o contrato vencendo em até 30 dias.`;
  if (lista.length < 2) return `${cabeca}.`;
  const cheia = lista.reduce((maior, p) => (p.count > maior.count ? p : maior), lista[0]);
  return `${cabeca}, mais em ${cheia.name}.`;
}
