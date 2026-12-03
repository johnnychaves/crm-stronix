// Testes de CARACTERIZAÇÃO de src/lib/leads.js — congelam o comportamento
// ATUAL dos helpers puros de lead (conversão, meta diária, comparecimento,
// campos de segurança). Cada caso asserta o que o código FAZ hoje; onde o
// comportamento é surpreendente, o teste documenta em comentário em vez de
// "corrigir". Datas construídas em horário LOCAL, como o app faz.

import { describe, it, expect } from 'vitest';
import {
  isConvertedStatusName,
  isLeadConverted,
  isClientLead,
  findLeadByPhoneDigits,
  hasGoalDoneToday,
  isLeadResolvedToday,
  isRegistrationNote,
  isRegistrationInteraction,
  ZAP_SIGNUP_TYPE,
  PRESENCE_RETURN_TYPE,
  ABSENCE_CONTACT_TYPE,
  ZAP_SIGNAL_TYPE,
  isZapSignalInteraction,
  hasActiveInteractionToday,
  isLeadAttended,
  getLeadAttendanceDate,
  getLeadOwnershipFields,
  getInteractionSecurityFields,
  getLeadConversionDate,
  getLeadConversionDateStrict,
  outcomeAppliesToAula,
  DAILY_GOAL_CATEGORIES,
  contactOwnerId,
  appointmentTaskOwnerId,
  APPOINTMENT_GOAL_CATEGORIES,
  TASK_OWNER_GOAL_CATEGORIES,
  goalOwnerFields,
  goalDoneOwnerId,
  hasGoalDoneTodayFor,
  canEditLead,
} from '../leads.js';

// 15 de julho de 2026 — dia de referência dos testes.
const TODAY_START = new Date(2026, 6, 15, 0, 0, 0, 0);
const TODAY_10H = new Date(2026, 6, 15, 10, 0);
const YESTERDAY_10H = new Date(2026, 6, 14, 10, 0);

// Timestamp "à la Firestore": objeto com toDate(), como chega cru do snapshot.
const ts = (date) => ({ toDate: () => date });

describe('isConvertedStatusName', () => {
  it("aceita o sentinel exato 'Venda' (case-sensitive)", () => {
    expect(isConvertedStatusName('Venda')).toBe(true);
    // 'venda' minúsculo NÃO é sentinel e não contém convertid/matricul.
    expect(isConvertedStatusName('venda')).toBe(false);
  });

  it("casa etapas customizadas por substring 'convertid'/'matricul', case-insensitive", () => {
    expect(isConvertedStatusName('Convertido')).toBe(true);
    expect(isConvertedStatusName('CONVERTIDA')).toBe(true);
    expect(isConvertedStatusName('Lead convertido em cliente')).toBe(true);
    expect(isConvertedStatusName('Matriculado')).toBe(true);
    expect(isConvertedStatusName('MATRICULADOS')).toBe(true);
  });

  it("NÃO casa 'Matrícula' acentuado — o í quebra a substring 'matricul' (comportamento atual)", () => {
    expect(isConvertedStatusName('Matrícula')).toBe(false);
    expect(isConvertedStatusName('Matrícula feita')).toBe(false);
  });

  it('retorna false para status comuns, vazio, null e undefined', () => {
    expect(isConvertedStatusName('Novo')).toBe(false);
    expect(isConvertedStatusName('Contato')).toBe(false);
    expect(isConvertedStatusName('')).toBe(false);
    expect(isConvertedStatusName(null)).toBe(false);
    expect(isConvertedStatusName(undefined)).toBe(false);
  });
});

describe('isLeadConverted', () => {
  it('true quando isConverted é true, mesmo com status não convertido', () => {
    expect(isLeadConverted({ id: 'l1', isConverted: true, status: 'Contato' })).toBe(true);
  });

  it('true quando o status é de matrícula (Venda ou variante)', () => {
    expect(isLeadConverted({ id: 'l1', status: 'Venda' })).toBe(true);
    expect(isLeadConverted({ id: 'l1', status: 'Matriculado' })).toBe(true);
  });

  it('false para lead em prospecção, null e undefined', () => {
    expect(isLeadConverted({ id: 'l1', status: 'Contato' })).toBe(false);
    expect(isLeadConverted(null)).toBe(false);
    expect(isLeadConverted(undefined)).toBe(false);
  });
});

describe('isClientLead', () => {
  it("true para cliente puro (lifecycleStage === 'cliente') mesmo sem status de venda", () => {
    expect(isClientLead({ id: 'l1', lifecycleStage: 'cliente', status: 'Contato' })).toBe(true);
  });

  it("true para lead 'Venda' legado sem lifecycleStage", () => {
    expect(isClientLead({ id: 'l1', status: 'Venda' })).toBe(true);
  });

  it('false para lead ativo em prospecção', () => {
    expect(isClientLead({ id: 'l1', status: 'Contato', lifecycleStage: undefined })).toBe(false);
  });

  it('false para null e undefined', () => {
    expect(isClientLead(null)).toBe(false);
    expect(isClientLead(undefined)).toBe(false);
  });
});

describe('findLeadByPhoneDigits', () => {
  const leads = [
    { id: 'l1', whatsapp: '(11) 98888-7777' },
    { id: 'l2', whatsapp: '21977776666' }
  ];

  it('acha lead comparando só os dígitos do whatsapp formatado', () => {
    expect(findLeadByPhoneDigits(leads, '11988887777')).toBe(leads[0]);
    expect(findLeadByPhoneDigits(leads, '21977776666')).toBe(leads[1]);
  });

  it('retorna undefined quando nenhum lead casa', () => {
    expect(findLeadByPhoneDigits(leads, '11900000000')).toBeUndefined();
  });

  it('é null-safe na lista', () => {
    expect(findLeadByPhoneDigits(null, '11988887777')).toBeUndefined();
    expect(findLeadByPhoneDigits(undefined, '11988887777')).toBeUndefined();
  });

  it("busca por '' casa o primeiro lead sem whatsapp — a guarda de tamanho mínimo fica no caller", () => {
    const comVazio = [{ id: 'l1', whatsapp: '(11) 98888-7777' }, { id: 'l2', whatsapp: null }];
    expect(findLeadByPhoneDigits(comVazio, '')).toBe(comVazio[1]);
  });
});

describe('hasGoalDoneToday', () => {
  const lead = { id: 'l1', status: 'Contato' };

  it('true com daily_goal_done de hoje via dailyGoalCategory', () => {
    const interactions = [
      { leadId: 'l1', type: 'daily_goal_done', dailyGoalCategory: 'atrasado', createdAt: TODAY_10H }
    ];
    expect(hasGoalDoneToday(lead, 'atrasado', interactions, TODAY_START)).toBe(true);
  });

  it('true via metadata.category (formato legado)', () => {
    const interactions = [
      { leadId: 'l1', type: 'daily_goal_done', metadata: { category: 'novo_24h' }, createdAt: TODAY_10H }
    ];
    expect(hasGoalDoneToday(lead, 'novo_24h', interactions, TODAY_START)).toBe(true);
  });

  it('false para categoria diferente, lead diferente ou tipo diferente', () => {
    const base = { leadId: 'l1', type: 'daily_goal_done', dailyGoalCategory: 'atrasado', createdAt: TODAY_10H };
    expect(hasGoalDoneToday(lead, 'visita_hoje', [base], TODAY_START)).toBe(false);
    expect(hasGoalDoneToday(lead, 'atrasado', [{ ...base, leadId: 'l2' }], TODAY_START)).toBe(false);
    expect(hasGoalDoneToday(lead, 'atrasado', [{ ...base, type: 'note' }], TODAY_START)).toBe(false);
  });

  it('false quando a interaction é de ontem', () => {
    const interactions = [
      { leadId: 'l1', type: 'daily_goal_done', dailyGoalCategory: 'atrasado', createdAt: YESTERDAY_10H }
    ];
    expect(hasGoalDoneToday(lead, 'atrasado', interactions, TODAY_START)).toBe(false);
  });

  it('exige createdAt Date real: Timestamp-like {toDate} NÃO conta (instanceof Date)', () => {
    const interactions = [
      { leadId: 'l1', type: 'daily_goal_done', dailyGoalCategory: 'atrasado', createdAt: ts(TODAY_10H) }
    ];
    expect(hasGoalDoneToday(lead, 'atrasado', interactions, TODAY_START)).toBe(false);
  });

  it('false quando falta lead, categoria, todayStart ou interactions', () => {
    const interactions = [
      { leadId: 'l1', type: 'daily_goal_done', dailyGoalCategory: 'atrasado', createdAt: TODAY_10H }
    ];
    expect(hasGoalDoneToday(null, 'atrasado', interactions, TODAY_START)).toBe(false);
    expect(hasGoalDoneToday(lead, null, interactions, TODAY_START)).toBe(false);
    expect(hasGoalDoneToday(lead, 'atrasado', interactions, null)).toBe(false);
    expect(hasGoalDoneToday(lead, 'atrasado', null, TODAY_START)).toBe(false);
  });
});

describe('isLeadResolvedToday', () => {
  it('true para Venda com convertedAt hoje (Date)', () => {
    expect(isLeadResolvedToday({ id: 'l1', status: 'Venda', convertedAt: TODAY_10H }, TODAY_START)).toBe(true);
  });

  it('true para Venda com convertedAt Timestamp-like {toDate()}', () => {
    expect(isLeadResolvedToday({ id: 'l1', status: 'Venda', convertedAt: ts(TODAY_10H) }, TODAY_START)).toBe(true);
  });

  it('true para Perda com lostAt hoje (Date e Timestamp-like)', () => {
    expect(isLeadResolvedToday({ id: 'l1', status: 'Perda', lostAt: TODAY_10H }, TODAY_START)).toBe(true);
    expect(isLeadResolvedToday({ id: 'l1', status: 'Perda', lostAt: ts(TODAY_10H) }, TODAY_START)).toBe(true);
  });

  it('false quando o carimbo é de ontem', () => {
    expect(isLeadResolvedToday({ id: 'l1', status: 'Venda', convertedAt: YESTERDAY_10H }, TODAY_START)).toBe(false);
    expect(isLeadResolvedToday({ id: 'l1', status: 'Perda', lostAt: YESTERDAY_10H }, TODAY_START)).toBe(false);
  });

  it('exige o PAR status+carimbo: convertedAt hoje sem status Venda não resolve', () => {
    expect(isLeadResolvedToday({ id: 'l1', status: 'Contato', convertedAt: TODAY_10H }, TODAY_START)).toBe(false);
    // status Venda sem carimbo também não.
    expect(isLeadResolvedToday({ id: 'l1', status: 'Venda' }, TODAY_START)).toBe(false);
  });

  it('false quando falta lead ou todayStart', () => {
    expect(isLeadResolvedToday(null, TODAY_START)).toBe(false);
    expect(isLeadResolvedToday({ id: 'l1', status: 'Venda', convertedAt: TODAY_10H }, null)).toBe(false);
  });
});

describe('isRegistrationNote', () => {
  it('true só quando o texto COMEÇA com o prefixo literal', () => {
    expect(isRegistrationNote('OBSERVAÇÃO DO CADASTRO: veio da bio do Instagram')).toBe(true);
    expect(isRegistrationNote('OBSERVAÇÃO DO CADASTRO:')).toBe(true);
  });

  it('false para prefixo no meio do texto, minúsculas ou texto comum', () => {
    expect(isRegistrationNote('Nota: OBSERVAÇÃO DO CADASTRO: x')).toBe(false);
    expect(isRegistrationNote('observação do cadastro: x')).toBe(false);
    expect(isRegistrationNote('Ligou pedindo horário')).toBe(false);
  });

  it('false para não-string', () => {
    expect(isRegistrationNote(null)).toBe(false);
    expect(isRegistrationNote(undefined)).toBe(false);
    expect(isRegistrationNote(123)).toBe(false);
  });
});

describe('hasActiveInteractionToday', () => {
  const lead = { id: 'l1', status: 'Contato' };

  it('true para nota comum criada hoje', () => {
    const interactions = [{ leadId: 'l1', type: 'note', text: 'Ligou', createdAt: TODAY_10H }];
    expect(hasActiveInteractionToday(lead, interactions, TODAY_START)).toBe(true);
  });

  it('exclui daily_goal_done e a observação automática do cadastro', () => {
    const interactions = [
      { leadId: 'l1', type: 'daily_goal_done', dailyGoalCategory: 'atrasado', createdAt: TODAY_10H },
      { leadId: 'l1', type: 'note', text: 'OBSERVAÇÃO DO CADASTRO: veio do site', createdAt: TODAY_10H }
    ];
    expect(hasActiveInteractionToday(lead, interactions, TODAY_START)).toBe(false);
  });

  it("exclui eventos de indicação (type 'referral'): o 🎉 no indicador não é contato real", () => {
    const interactions = [
      { leadId: 'l1', type: 'referral', text: '🎉 João que você indicou fechou matrícula', createdAt: TODAY_10H }
    ];
    expect(hasActiveInteractionToday(lead, interactions, TODAY_START)).toBe(false);
  });

  it('a linha de sinal da conversa pelo Stronizap não conta como atividade de hoje', () => {
    const sinal = { leadId: 'l1', type: ZAP_SIGNAL_TYPE, signal: 'lead_escreveu', text: 'Lead escreveu: “oi”', createdAt: TODAY_10H };
    const nota = { leadId: 'l1', type: 'note', text: 'Ligou', createdAt: TODAY_10H };
    // Só a linha: igual a não ter interação nenhuma.
    expect(hasActiveInteractionToday(lead, [sinal], TODAY_START)).toBe(hasActiveInteractionToday(lead, [], TODAY_START));
    expect(hasActiveInteractionToday(lead, [sinal], TODAY_START)).toBe(false);
    // Ao lado de uma nota real, o resultado é o de sem a linha.
    expect(hasActiveInteractionToday(lead, [sinal, nota], TODAY_START)).toBe(hasActiveInteractionToday(lead, [nota], TODAY_START));
    expect(hasActiveInteractionToday(lead, [sinal, nota], TODAY_START)).toBe(true);
  });

  it('false para interaction de ontem ou de outro lead', () => {
    expect(hasActiveInteractionToday(lead, [{ leadId: 'l1', type: 'note', createdAt: YESTERDAY_10H }], TODAY_START)).toBe(false);
    expect(hasActiveInteractionToday(lead, [{ leadId: 'l2', type: 'note', createdAt: TODAY_10H }], TODAY_START)).toBe(false);
  });

  it('exige createdAt Date real: Timestamp-like {toDate} NÃO conta (instanceof Date)', () => {
    const interactions = [{ leadId: 'l1', type: 'note', text: 'Ligou', createdAt: ts(TODAY_10H) }];
    expect(hasActiveInteractionToday(lead, interactions, TODAY_START)).toBe(false);
  });

  it('false quando falta lead, todayStart ou interactions', () => {
    expect(hasActiveInteractionToday(null, [], TODAY_START)).toBe(false);
    expect(hasActiveInteractionToday(lead, [], null)).toBe(false);
    expect(hasActiveInteractionToday(lead, null, TODAY_START)).toBe(false);
  });
});

describe('isLeadAttended', () => {
  it("true com appointmentOutcome 'attended'", () => {
    expect(isLeadAttended({ id: 'l1', status: 'Contato', appointmentOutcome: 'attended' })).toBe(true);
  });

  it('true para lead convertido, mesmo sem outcome', () => {
    expect(isLeadAttended({ id: 'l1', status: 'Venda' })).toBe(true);
    expect(isLeadAttended({ id: 'l1', status: 'Contato', isConverted: true })).toBe(true);
  });

  it('true para hasAttended === true legado; truthy não estrito NÃO conta', () => {
    expect(isLeadAttended({ id: 'l1', status: 'Contato', hasAttended: true })).toBe(true);
    expect(isLeadAttended({ id: 'l1', status: 'Contato', hasAttended: 'sim' })).toBe(false);
  });

  it("false para outros outcomes, lead comum e null", () => {
    expect(isLeadAttended({ id: 'l1', status: 'Contato', appointmentOutcome: 'no_show' })).toBe(false);
    expect(isLeadAttended({ id: 'l1', status: 'Contato' })).toBe(false);
    expect(isLeadAttended(null)).toBe(false);
  });
});

describe('getLeadAttendanceDate', () => {
  const OUTCOME_AT = new Date(2026, 6, 12, 9, 0);
  const ATTENDED_AT = new Date(2026, 6, 11, 18, 0);
  const CONVERTED_AT = new Date(2026, 6, 10, 14, 0);
  const CREATED_AT = new Date(2026, 6, 1, 8, 0);

  it('prioriza appointmentOutcomeAt sobre attendedAt legado', () => {
    const d = getLeadAttendanceDate({ appointmentOutcomeAt: OUTCOME_AT, attendedAt: ATTENDED_AT });
    expect(d.getTime()).toBe(OUTCOME_AT.getTime());
  });

  it('usa attendedAt legado quando não há appointmentOutcomeAt', () => {
    const d = getLeadAttendanceDate({ attendedAt: ATTENDED_AT });
    expect(d.getTime()).toBe(ATTENDED_AT.getTime());
  });

  it('para convertido sem carimbo de presença, cai na data de conversão (com fallback createdAt)', () => {
    const comCarimbo = getLeadAttendanceDate({ status: 'Venda', convertedAt: CONVERTED_AT, createdAt: CREATED_AT });
    expect(comCarimbo.getTime()).toBe(CONVERTED_AT.getTime());
    const semCarimbo = getLeadAttendanceDate({ status: 'Venda', createdAt: CREATED_AT });
    expect(semCarimbo.getTime()).toBe(CREATED_AT.getTime());
  });

  it('null para lead não convertido e sem carimbos, e para null', () => {
    expect(getLeadAttendanceDate({ status: 'Contato', createdAt: CREATED_AT })).toBeNull();
    expect(getLeadAttendanceDate(null)).toBeNull();
  });
});

describe('getLeadOwnershipFields', () => {
  it('shape exato: consultantId/consultantName/consultantAuthUid do user', () => {
    const user = { id: 'u1', name: 'Ana', authUid: 'auth-1', role: 'consultor' };
    expect(getLeadOwnershipFields(user)).toEqual({
      consultantId: 'u1',
      consultantName: 'Ana',
      consultantAuthUid: 'auth-1'
    });
  });

  it('user null/parcial vira nulls (nunca undefined)', () => {
    expect(getLeadOwnershipFields(null)).toEqual({
      consultantId: null,
      consultantName: null,
      consultantAuthUid: null
    });
    expect(getLeadOwnershipFields({ id: 'u1' })).toEqual({
      consultantId: 'u1',
      consultantName: null,
      consultantAuthUid: null
    });
  });
});

describe('getInteractionSecurityFields', () => {
  const user = { id: 'u9', name: 'Ana', authUid: 'auth-9' };

  it('shape exato: só leadConsultantId/leadConsultantAuthUid — consultantAuthUid NÃO é gravado na interação', () => {
    const lead = { id: 'l1', consultantId: 'u1', consultantAuthUid: 'auth-1' };
    expect(getInteractionSecurityFields(lead, user)).toEqual({
      leadConsultantId: 'u1',
      leadConsultantAuthUid: 'auth-1'
    });
  });

  it('cai no user campo a campo quando o lead não tem dono', () => {
    expect(getInteractionSecurityFields({ id: 'l1' }, user)).toEqual({
      leadConsultantId: 'u9',
      leadConsultantAuthUid: 'auth-9'
    });
    // fallback é independente por campo: lead com id mas sem authUid mistura.
    expect(getInteractionSecurityFields({ id: 'l1', consultantId: 'u1' }, user)).toEqual({
      leadConsultantId: 'u1',
      leadConsultantAuthUid: 'auth-9'
    });
  });

  it('sem lead e sem user, tudo null', () => {
    expect(getInteractionSecurityFields(null, null)).toEqual({
      leadConsultantId: null,
      leadConsultantAuthUid: null
    });
  });
});

describe('getLeadConversionDate vs getLeadConversionDateStrict', () => {
  const CONVERTED_AT = new Date(2026, 6, 10, 14, 0);
  const CREATED_AT = new Date(2026, 6, 1, 8, 0);

  it('ambas retornam convertedAt quando presente (Date ou Timestamp-like)', () => {
    const lead = { convertedAt: CONVERTED_AT, createdAt: CREATED_AT };
    expect(getLeadConversionDate(lead).getTime()).toBe(CONVERTED_AT.getTime());
    expect(getLeadConversionDateStrict(lead).getTime()).toBe(CONVERTED_AT.getTime());
    const comTs = { convertedAt: ts(CONVERTED_AT), createdAt: CREATED_AT };
    expect(getLeadConversionDate(comTs).getTime()).toBe(CONVERTED_AT.getTime());
    expect(getLeadConversionDateStrict(comTs).getTime()).toBe(CONVERTED_AT.getTime());
  });

  it('sem convertedAt: a padrão cai no createdAt, a strict retorna null', () => {
    const lead = { createdAt: CREATED_AT };
    expect(getLeadConversionDate(lead).getTime()).toBe(CREATED_AT.getTime());
    expect(getLeadConversionDateStrict(lead)).toBeNull();
  });

  it('sem nenhuma data (ou lead null), ambas retornam null', () => {
    expect(getLeadConversionDate({})).toBeNull();
    expect(getLeadConversionDate(null)).toBeNull();
    expect(getLeadConversionDateStrict(null)).toBeNull();
  });
});

describe('outcomeAppliesToAula', () => {
  it('só a categoria Aula Hoje propaga para o histórico de aulas', () => {
    expect(outcomeAppliesToAula(DAILY_GOAL_CATEGORIES.AULA_HOJE)).toBe(true);
  });
  it('visita, contato e demais categorias NÃO propagam', () => {
    expect(outcomeAppliesToAula(DAILY_GOAL_CATEGORIES.VISITA_HOJE)).toBe(false);
    expect(outcomeAppliesToAula(DAILY_GOAL_CATEGORIES.CONTATO_HOJE)).toBe(false);
    expect(outcomeAppliesToAula(DAILY_GOAL_CATEGORIES.ATRASADO)).toBe(false);
  });
  it('null/undefined/desconhecido não propaga', () => {
    expect(outcomeAppliesToAula(null)).toBe(false);
    expect(outcomeAppliesToAula(undefined)).toBe(false);
    expect(outcomeAppliesToAula('qualquer_coisa')).toBe(false);
  });
});

describe('contactOwnerId', () => {
  it('sem campo, a tarefa é do dono do lead', () => {
    expect(contactOwnerId({ consultantId: 'u1' })).toBe('u1');
  });
  it('com campo, a tarefa é de quem foi escolhido', () => {
    expect(contactOwnerId({ consultantId: 'u1', nextFollowUpOwnerId: 'u2' })).toBe('u2');
  });
  it('lead sem consultor e sem escolha devolve null', () => {
    expect(contactOwnerId({})).toBeNull();
    expect(contactOwnerId(null)).toBeNull();
  });

  it('não olha o dono da tarefa da visita ou da aula', () => {
    expect(contactOwnerId({ consultantId: 'u1', appointmentOwnerId: 'u3' })).toBe('u1');
  });
});

describe('appointmentTaskOwnerId', () => {
  it('sem campo, a tarefa da visita ou da aula é do dono do lead', () => {
    expect(appointmentTaskOwnerId({ consultantId: 'u1' })).toBe('u1');
    expect(appointmentTaskOwnerId({ consultantId: 'u1', appointmentOwnerId: null })).toBe('u1');
  });

  it('com campo, a tarefa é de quem agendou', () => {
    expect(appointmentTaskOwnerId({ consultantId: 'u1', appointmentOwnerId: 'u3' })).toBe('u3');
  });

  it('não olha o dono da tarefa de contato', () => {
    expect(appointmentTaskOwnerId({ consultantId: 'u1', nextFollowUpOwnerId: 'u2' })).toBe('u1');
  });

  it('lead sem consultor e sem dono da tarefa devolve null', () => {
    expect(appointmentTaskOwnerId({})).toBeNull();
    expect(appointmentTaskOwnerId(null)).toBeNull();
  });
});

// A marca do dia (daily_goal_done) da visita, da aula e do contato grava quem
// tinha a tarefa na hora da marcação (goalOwnerId), porque o dono da tarefa
// muda: a visita e a aula a cada agendamento novo, e o contato quando alguém o
// passa para outra pessoa ou o pega de volta. O crédito segue a marca. A marca
// de antes do campo segue, no contato, quem a gravou, e no resto o dono de
// agora.
describe('dono da tarefa na marca do dia da visita, da aula e do contato', () => {
  const VISITA = DAILY_GOAL_CATEGORIES.VISITA_HOJE;
  const AULA = DAILY_GOAL_CATEGORIES.AULA_HOJE;
  const CONTATO = DAILY_GOAL_CATEGORIES.CONTATO_HOJE;
  const marca = (over = {}) => ({ leadId: 'l1', type: 'daily_goal_done', dailyGoalCategory: VISITA, createdAt: TODAY_10H, ...over });

  it('as categorias do agendamento são só a visita e a aula experimental', () => {
    expect(APPOINTMENT_GOAL_CATEGORIES).toEqual([VISITA, AULA]);
  });

  it('as categorias com dono de tarefa próprio são a visita, a aula e o contato', () => {
    expect(TASK_OWNER_GOAL_CATEGORIES).toEqual([VISITA, AULA, CONTATO]);
  });

  it('goalOwnerFields grava o dono da tarefa de agora na visita e na aula', () => {
    expect(goalOwnerFields({ consultantId: 'u1' }, VISITA)).toEqual({ goalOwnerId: 'u1' });
    expect(goalOwnerFields({ consultantId: 'u1', appointmentOwnerId: 'u3' }, AULA)).toEqual({ goalOwnerId: 'u3' });
  });

  it('goalOwnerFields grava no contato quem tem o contato agora, e não o dono da visita', () => {
    expect(goalOwnerFields({ consultantId: 'u1' }, CONTATO)).toEqual({ goalOwnerId: 'u1' });
    expect(goalOwnerFields({ consultantId: 'u1', nextFollowUpOwnerId: 'u2' }, CONTATO)).toEqual({ goalOwnerId: 'u2' });
    expect(goalOwnerFields({ consultantId: 'u1', appointmentOwnerId: 'u3' }, CONTATO)).toEqual({ goalOwnerId: 'u1' });
    expect(goalOwnerFields({ consultantId: 'u1', nextFollowUpOwnerId: 'u2' }, VISITA)).toEqual({ goalOwnerId: 'u1' });
  });

  it('goalOwnerFields não grava nada nas outras categorias nem em lead sem dono', () => {
    for (const slug of [DAILY_GOAL_CATEGORIES.ATRASADO, DAILY_GOAL_CATEGORIES.NOVO_24H, DAILY_GOAL_CATEGORIES.RENOVACAO, DAILY_GOAL_CATEGORIES.VENCIDO]) {
      expect(goalOwnerFields({ consultantId: 'u1', appointmentOwnerId: 'u3', nextFollowUpOwnerId: 'u2' }, slug), slug).toEqual({});
    }
    expect(goalOwnerFields({}, VISITA)).toEqual({});
    expect(goalOwnerFields(null, CONTATO)).toEqual({});
  });

  it('goalDoneOwnerId: a marca com o campo vale para quem tinha a tarefa', () => {
    expect(goalDoneOwnerId({ consultantId: 'u1', appointmentOwnerId: 'u3' }, marca({ goalOwnerId: 'u2' }))).toBe('u2');
  });

  it('goalDoneOwnerId: a marca de antes do campo vale para o dono de agora', () => {
    expect(goalDoneOwnerId({ consultantId: 'u1', appointmentOwnerId: 'u3' }, marca())).toBe('u3');
    expect(goalDoneOwnerId({ consultantId: 'u1' }, marca())).toBe('u1');
  });

  // Só quem tem o contato o vê na Meta e o conclui, então quem gravou a marca
  // de contato (actorId) tinha o contato na hora.
  it('goalDoneOwnerId: no contato, a marca de antes do campo vale para quem a gravou', () => {
    const lead = { consultantId: 'u1', nextFollowUpOwnerId: 'u2', appointmentOwnerId: 'u3' };
    expect(goalDoneOwnerId(lead, marca({ dailyGoalCategory: CONTATO, actorId: 'u1' }))).toBe('u1');
    expect(goalDoneOwnerId(lead, marca({ dailyGoalCategory: CONTATO, actorId: 'u1', goalOwnerId: 'u4' }))).toBe('u4');
  });

  it('goalDoneOwnerId: no contato, a marca sem o campo e sem o autor vale para quem tem o contato agora', () => {
    const lead = { consultantId: 'u1', nextFollowUpOwnerId: 'u2', appointmentOwnerId: 'u3' };
    expect(goalDoneOwnerId(lead, marca({ dailyGoalCategory: CONTATO }))).toBe('u2');
    expect(goalDoneOwnerId(lead, marca({ dailyGoalCategory: CONTATO, actorId: null }))).toBe('u2');
    expect(goalDoneOwnerId({ consultantId: 'u1' }, marca({ dailyGoalCategory: CONTATO }))).toBe('u1');
  });

  // A Agenda de hoje é de todos: quem marca o desfecho da visita pode não ser
  // quem tem a tarefa.
  it('goalDoneOwnerId: na visita e na aula, quem gravou a marca não conta', () => {
    const lead = { consultantId: 'u1', appointmentOwnerId: 'u3' };
    expect(goalDoneOwnerId(lead, marca({ actorId: 'u5' }))).toBe('u3');
    expect(goalDoneOwnerId(lead, marca({ dailyGoalCategory: AULA, actorId: 'u5' }))).toBe('u3');
  });

  it('hasGoalDoneTodayFor: a visita feita conta só para quem tinha a tarefa na marcação', () => {
    const lead = { id: 'l1', consultantId: 'u1', appointmentOwnerId: 'u3' };
    const feita = [marca({ goalOwnerId: 'u2' })];
    expect(hasGoalDoneTodayFor(lead, VISITA, feita, TODAY_START, 'u2')).toBe(true);
    expect(hasGoalDoneTodayFor(lead, VISITA, feita, TODAY_START, 'u3')).toBe(false);
    expect(hasGoalDoneTodayFor(lead, VISITA, feita, TODAY_START, 'u1')).toBe(false);
  });

  it('hasGoalDoneTodayFor: a marca de antes do campo conta para o dono de agora', () => {
    const lead = { id: 'l1', consultantId: 'u1', appointmentOwnerId: 'u3' };
    expect(hasGoalDoneTodayFor(lead, AULA, [marca({ dailyGoalCategory: AULA })], TODAY_START, 'u3')).toBe(true);
    expect(hasGoalDoneTodayFor(lead, AULA, [marca({ dailyGoalCategory: AULA })], TODAY_START, 'u1')).toBe(false);
  });

  it('hasGoalDoneTodayFor: lead sem dono confere a marca sem dono, para a Agenda não repetir a marca', () => {
    expect(hasGoalDoneTodayFor({ id: 'l1' }, VISITA, [marca()], TODAY_START, null)).toBe(true);
  });

  it('hasGoalDoneTodayFor: o dia, o lead e a categoria continuam valendo', () => {
    const lead = { id: 'l1', consultantId: 'u1' };
    expect(hasGoalDoneTodayFor(lead, VISITA, [marca({ createdAt: YESTERDAY_10H })], TODAY_START, 'u1')).toBe(false);
    expect(hasGoalDoneTodayFor(lead, VISITA, [marca({ leadId: 'l2' })], TODAY_START, 'u1')).toBe(false);
    expect(hasGoalDoneTodayFor(lead, AULA, [marca()], TODAY_START, 'u1')).toBe(false);
  });

  it('hasGoalDoneTodayFor: o contato feito conta só para quem tinha o contato na marcação', () => {
    const lead = { id: 'l1', consultantId: 'u1', nextFollowUpOwnerId: null };
    const feito = [marca({ dailyGoalCategory: CONTATO, goalOwnerId: 'u2' })];
    expect(hasGoalDoneTodayFor(lead, CONTATO, feito, TODAY_START, 'u2')).toBe(true);
    expect(hasGoalDoneTodayFor(lead, CONTATO, feito, TODAY_START, 'u1')).toBe(false);
  });

  it('hasGoalDoneTodayFor: no contato, a marca de antes do campo conta para quem a gravou, mesmo com o contato passado a outra pessoa depois', () => {
    // O u1 concluiu o próprio contato numa aba com o código antigo e depois
    // passou o próximo contato ao u2.
    const lead = { id: 'l1', consultantId: 'u1', nextFollowUpOwnerId: 'u2' };
    const antiga = [marca({ dailyGoalCategory: CONTATO, actorId: 'u1' })];
    expect(hasGoalDoneTodayFor(lead, CONTATO, antiga, TODAY_START, 'u1')).toBe(true);
    expect(hasGoalDoneTodayFor(lead, CONTATO, antiga, TODAY_START, 'u2')).toBe(false);
  });

  it('hasGoalDoneTodayFor: no contato, a marca sem o campo e sem o autor conta para quem tem o contato agora', () => {
    const lead = { id: 'l1', consultantId: 'u1', nextFollowUpOwnerId: 'u2' };
    const antiga = [marca({ dailyGoalCategory: CONTATO })];
    expect(hasGoalDoneTodayFor(lead, CONTATO, antiga, TODAY_START, 'u2')).toBe(true);
    expect(hasGoalDoneTodayFor(lead, CONTATO, antiga, TODAY_START, 'u1')).toBe(false);
  });

  it('hasGoalDoneTodayFor: nas outras categorias o dono não conta, como no hasGoalDoneToday', () => {
    const lead = { id: 'l1', consultantId: 'u1' };
    const atrasado = [marca({ dailyGoalCategory: DAILY_GOAL_CATEGORIES.ATRASADO, goalOwnerId: 'u9' })];
    expect(hasGoalDoneTodayFor(lead, DAILY_GOAL_CATEGORIES.ATRASADO, atrasado, TODAY_START, 'u1')).toBe(true);
  });
});

describe('canEditLead', () => {
  const gestor = { id: 'u1', authUid: 'auth-1', role: 'admin' };
  const dono = { id: 'u2', authUid: 'auth-2', role: 'consultor' };
  const colega = { id: 'u3', authUid: 'auth-3', role: 'consultor' };
  const leadDoDono = { id: 'l1', consultantId: 'u2', consultantAuthUid: 'auth-2' };

  it('gestor e dono editam, como sempre', () => {
    expect(canEditLead(gestor)).toBe(true);
    expect(canEditLead(dono)).toBe(true);
  });

  it('consultor edita lead que não é dele — a base é compartilhada', () => {
    expect(canEditLead(colega)).toBe(true);
  });

  it('não depende do lead: mesma resposta para lead de outro, sem dono ou nulo', () => {
    expect(canEditLead(colega, leadDoDono)).toBe(true);
    expect(canEditLead(colega, { id: 'l2' })).toBe(true);
    expect(canEditLead(colega, null)).toBe(true);
  });

  it('usuário sem vínculo de authUid não escreve — é a chave que as rules exigem', () => {
    expect(canEditLead({ id: 'u4', role: 'consultor' })).toBe(false);
    expect(canEditLead(null)).toBe(false);
    expect(canEditLead(undefined)).toBe(false);
  });
});

describe('marco do cadastro pelo Stronizap (type zap_signup)', () => {
  const MARCO = { leadId: 'l1', type: 'zap_signup', text: 'Cadastrado pelo Stronizap por Ana Souza. Canal Recepção.', createdAt: TODAY_10H };

  it('o tipo tem nome fixo: é o que fica gravado na interação', () => {
    expect(ZAP_SIGNUP_TYPE).toBe('zap_signup');
  });

  it('isRegistrationInteraction: o marco e a observação do cadastro são registro, o resto não', () => {
    expect(isRegistrationInteraction(MARCO)).toBe(true);
    expect(isRegistrationInteraction({ type: 'note', text: 'OBSERVAÇÃO DO CADASTRO: veio do site' })).toBe(true);
    expect(isRegistrationInteraction({ type: 'note', text: 'Ligou pedindo horário' })).toBe(false);
    expect(isRegistrationInteraction({ type: 'status_change', text: 'Fase alterada para [Contato].' })).toBe(false);
    expect(isRegistrationInteraction(null)).toBe(false);
  });

  it('não acende o "Já interagido hoje"', () => {
    expect(hasActiveInteractionToday({ id: 'l1' }, [MARCO], TODAY_START)).toBe(false);
  });
});

describe('isZapSignalInteraction', () => {
  it('só o type zap_signal conta', () => {
    expect(isZapSignalInteraction({ type: ZAP_SIGNAL_TYPE })).toBe(true);
    expect(isZapSignalInteraction({ type: ZAP_SIGNUP_TYPE })).toBe(false);
    expect(isZapSignalInteraction({ type: 'note', text: 'zap_signal' })).toBe(false);
    expect(isZapSignalInteraction(null)).toBe(false);
    expect(isZapSignalInteraction(undefined)).toBe(false);
  });
});

describe('volta a treinar da importação da Next Fit (type presence_return)', () => {
  const VOLTA = { leadId: 'l1', type: 'presence_return', text: 'Voltou a treinar em 03/10', createdAt: TODAY_10H };

  it('o tipo tem nome fixo: é o que fica gravado na interação', () => {
    expect(PRESENCE_RETURN_TYPE).toBe('presence_return');
  });

  it('não acende o "Já interagido hoje": a planilha não é contato com a pessoa', () => {
    expect(hasActiveInteractionToday({ id: 'l1' }, [VOLTA], TODAY_START)).toBe(false);
    // Um contato de verdade no mesmo dia continua contando.
    const nota = { leadId: 'l1', type: 'note', text: 'Ligou', createdAt: TODAY_10H };
    expect(hasActiveInteractionToday({ id: 'l1' }, [VOLTA, nota], TODAY_START)).toBe(true);
  });

  it('não é registro do cadastro', () => {
    expect(isRegistrationInteraction(VOLTA)).toBe(false);
  });
});

describe('horário fixo da Agenda (type agenda_fixo)', () => {
  it('não acende o "Já interagido hoje"', () => {
    const fixo = { leadId: 'l1', type: 'agenda_fixo', text: 'Horário fixo: quinta às 18:00, Funcional.', createdAt: TODAY_10H };
    expect(hasActiveInteractionToday({ id: 'l1' }, [fixo], TODAY_START)).toBe(false);
  });
});

describe('contato de falta do professor (type absence_contact)', () => {
  it('não acende o "Já interagido hoje"', () => {
    const c = { leadId: 'l1', type: ABSENCE_CONTACT_TYPE, text: 'Contato de falta', createdAt: TODAY_10H };
    expect(hasActiveInteractionToday({ id: 'l1' }, [c], TODAY_START)).toBe(false);
  });
});
