// Tempo até o primeiro contato (spec §4): do cadastro até a primeira interação
// registrada do lead. Quem chama passa o limite: o fim do mês seguinte ao do
// cadastro, ou o corte pró-rata. Puro.

import { isRegistrationNote, isZapSignalInteraction, PRESENCE_RETURN_TYPE, AGENDA_FIXO_TYPE, ABSENCE_CONTACT_TYPE, COORDENACAO_TYPE, FINANCEIRO_TYPE, ZAP_SIGNUP_TYPE } from '../leads.js';
import { medianWithMissing } from './stats.js';

// A troca de responsável é registro administrativo, não contato. Vai como
// status_change sem toStatus, com o texto "Responsável alterado de [X] para
// [Y]." (ownerChangeNote, em clientRegistration.js).
const isOwnerChange = (i) => i.type === 'status_change' && typeof i.toStatus !== 'string'
  && typeof i.text === 'string' && i.text.startsWith('Responsável alterado');

// Não contam como contato: a observação do cadastro, o marco do cadastro pelo
// Stronizap, a linha de sinal da conversa (o lead escreveu, a equipe enviou), a
// indicação, a importação, a volta a treinar que a importação da Next Fit grava,
// a troca de responsável e o recebimento do Financeiro. Qualquer outra
// interação registrada conta, inclusive a de quem já saiu da equipe, porque o
// contato aconteceu.
export const isContactInteraction = (i) => Boolean(i)
  && i.type !== 'referral'
  && i.type !== `import` // com crase: o leitor de imports dos testes lê a aspa como import
  && i.type !== ZAP_SIGNUP_TYPE
  && i.type !== PRESENCE_RETURN_TYPE
  && i.type !== ABSENCE_CONTACT_TYPE
  && i.type !== COORDENACAO_TYPE
  && i.type !== AGENDA_FIXO_TYPE
  && i.type !== FINANCEIRO_TYPE
  && !isZapSignalInteraction(i)
  && !(i.type === 'note' && isRegistrationNote(i.text))
  && !isOwnerChange(i);

// leadId → instantes (ms) das interações que contam como contato, em ordem.
export function contactTimesByLead(interactions) {
  const map = new Map();
  const seen = new Set();
  (interactions || []).forEach((i) => {
    if (!i?.leadId || !(i.createdAt instanceof Date) || !isContactInteraction(i)) return;
    if (i.id) {
      if (seen.has(i.id)) return;
      seen.add(i.id);
    }
    const list = map.get(i.leadId) || [];
    list.push(i.createdAt.getTime());
    map.set(i.leadId, list);
  });
  map.forEach((list) => list.sort((a, b) => a - b));
  return map;
}

// Limites das faixas do primeiro contato, em minutos corridos: até 1 hora e até
// 24 horas. O painel e os Relatórios contam as faixas por aqui.
export const FIRST_CONTACT_LIMITS = Object.freeze({ h1: 60, h24: 1440 });

// Minutos corridos do cadastro ao primeiro contato de cada lead da safra, só
// com interação em [cadastro, limit). Sem interação no prazo: sem contato. Dos
// sem contato, `noneLate` conta os que já tinham mais de 24 horas no limite:
// eles também passaram de 24 horas sem primeiro contato.
export function firstContactOf(cohort, { contactTimes, limit }) {
  const list = cohort || [];
  const values = list.map((l) => firstContactMinutesOf(l, { contactTimes, limit }));
  const waitedLong = (l) => l.createdAt instanceof Date
    && (limit - l.createdAt.getTime()) / 60000 > FIRST_CONTACT_LIMITS.h24;
  return {
    total: values.length,
    h1: values.filter((v) => v != null && v <= FIRST_CONTACT_LIMITS.h1).length,
    h24: values.filter((v) => v != null && v > FIRST_CONTACT_LIMITS.h1 && v <= FIRST_CONTACT_LIMITS.h24).length,
    over: values.filter((v) => v != null && v > FIRST_CONTACT_LIMITS.h24).length,
    none: values.filter((v) => v == null).length,
    noneLate: list.filter((l, idx) => values[idx] == null && waitedLong(l)).length,
    // O sem contato que chegou há menos de 24 horas ainda está no prazo: fica
    // fora da mediana, em vez de entrar como "nunca atendido" e apagar o número
    // do mês em andamento. Quem espera há mais de um dia segue no fim da fila.
    median: medianWithMissing(values.filter((v, idx) => v != null || waitedLong(list[idx])))
  };
}

// Minutos corridos do cadastro ao primeiro contato de um lead, só com
// interação em [cadastro, limit). Sem interação no prazo, ou sem data de
// cadastro: null. É a regra de cada lead do firstContactOf, que os Relatórios
// mostram lead por lead.
export function firstContactMinutesOf(l, { contactTimes, limit }) {
  if (!(l?.createdAt instanceof Date)) return null;
  const from = l.createdAt.getTime();
  const t = (contactTimes.get(l.id) || []).find((x) => x >= from && x < limit);
  return t == null ? null : (t - from) / 60000;
}
