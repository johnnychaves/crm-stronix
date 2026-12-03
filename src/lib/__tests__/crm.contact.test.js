import { describe, it, expect } from 'vitest';
import { isContactInteraction, contactTimesByLead, firstContactOf, firstContactMinutesOf } from '../crm/contact.js';

const T = (d, h = 10, min = 0) => new Date(2026, 8, d, h, min);

import { ABSENCE_CONTACT_TYPE, AGENDA_FIXO_TYPE } from '../leads.js';

describe('interação que conta como contato', () => {
  it('o contato de falta do professor não é primeiro contato', () => {
    expect(isContactInteraction({ type: ABSENCE_CONTACT_TYPE })).toBe(false);
  });

  it('a observação do cadastro, a indicação e a importação não contam', () => {
    expect(isContactInteraction({ type: 'note', text: 'OBSERVAÇÃO DO CADASTRO: veio pelo site' })).toBe(false);
    expect(isContactInteraction({ type: 'referral' })).toBe(false);
    expect(isContactInteraction({ type: 'import' })).toBe(false);
    expect(isContactInteraction({ type: 'note', text: 'Liguei, vai pensar' })).toBe(true);
    expect(isContactInteraction({ type: 'status_change' })).toBe(true);
    expect(isContactInteraction({ type: 'daily_goal_done' })).toBe(true);
  });

  it('a linha de sinal da conversa pelo Stronizap não é contato da equipe', () => {
    expect(isContactInteraction({ type: 'zap_signal', signal: 'lead_escreveu', text: 'Lead escreveu: “oi”' })).toBe(false);
    expect(isContactInteraction({ type: 'zap_signal', signal: 'pessoa_enviou', text: 'Resposta de Ana Souza.' })).toBe(false);
  });

  it('a troca de responsável é registro administrativo, não contato; a troca de etapa antiga, sem toStatus, segue contando', () => {
    expect(isContactInteraction({ type: 'status_change', text: 'Responsável alterado de [Ana] para [Diego].' })).toBe(false);
    expect(isContactInteraction({ type: 'status_change', text: 'Movido para a etapa [Contato feito] via Kanban.' })).toBe(true);
  });
});

describe('índice de contatos por lead', () => {
  it('em ordem, sem repetir id e sem data inválida', () => {
    const map = contactTimesByLead([
      { id: '2', leadId: 'a', type: 'note', text: 'b', createdAt: T(3) },
      { id: '1', leadId: 'a', type: 'note', text: 'a', createdAt: T(2) },
      { id: '1', leadId: 'a', type: 'note', text: 'a', createdAt: T(2) },
      { id: '3', leadId: 'a', type: 'referral', createdAt: T(1) },
      { id: '4', leadId: 'b', type: 'note', text: 'x', createdAt: null }
    ]);
    expect(map.get('a')).toEqual([T(2).getTime(), T(3).getTime()]);
    expect(map.has('b')).toBe(false);
  });
});

describe('tempo até o primeiro contato', () => {
  const lead = (id) => ({ id, createdAt: T(1, 10) });
  const contactTimes = contactTimesByLead([
    { id: 'i1', leadId: 'a', type: 'note', text: 'oi', createdAt: T(1, 11) },
    { id: 'i2', leadId: 'b', type: 'note', text: 'oi', createdAt: T(1, 11, 1) },
    { id: 'i3', leadId: 'c', type: 'note', text: 'oi', createdAt: T(2, 10) },
    { id: 'i4', leadId: 'd', type: 'note', text: 'oi', createdAt: T(2, 10, 1) },
    { id: 'i5', leadId: 'e', type: 'note', text: 'OBSERVAÇÃO DO CADASTRO: x', createdAt: T(1, 10, 5) },
    { id: 'i6', leadId: 'f', type: 'note', text: 'depois do prazo', createdAt: T(20, 10) }
  ]);
  const cohort = ['a', 'b', 'c', 'd', 'e', 'f'].map(lead);
  const limit = T(15).getTime();

  it('faixas de até 1 hora, até 24 horas, mais de 24 horas e sem contato', () => {
    expect(firstContactOf(cohort, { contactTimes, limit })).toMatchObject({ total: 6, h1: 1, h24: 2, over: 1, none: 2 });
  });

  it('a mediana põe os sem contato no fim da fila', () => {
    // 60, 61, 1440, 1441, sem, sem: o meio fica entre 1440 e 1441.
    expect(firstContactOf(cohort, { contactTimes, limit }).median).toBe(1440.5);
    // Com mais dois sem contato, o meio cai num sem contato: não há mediana.
    expect(firstContactOf([...cohort, lead('g'), lead('h')], { contactTimes, limit }).median).toBeNull();
  });

  it('quem chegou há menos de um dia e ainda espera fica fora da mediana', () => {
    // a: 60 min. Os três recentes, sem contato há 10 minutos, ainda estão no prazo.
    const recentes = ['r1', 'r2', 'r3'].map((id) => ({ id, createdAt: T(10, 11, 50) }));
    const r = firstContactOf([lead('a'), ...recentes], { contactTimes, limit: T(10, 12).getTime() });
    expect(r).toMatchObject({ none: 3, noneLate: 0, median: 60 });
  });

  it('dos sem contato, os que já tinham mais de 24 horas no limite', () => {
    const recent = { id: 'recente', createdAt: T(10, 11) };
    const old = { id: 'antigo', createdAt: T(7, 12) };
    expect(firstContactOf([lead('a'), recent, old], { contactTimes, limit: T(10, 12).getTime() }))
      .toMatchObject({ total: 3, h1: 1, none: 2, noneLate: 1 });
  });

  it('com o limite mais longe, a interação passa a contar', () => {
    expect(firstContactOf([lead('f')], { contactTimes, limit: T(30).getTime() })).toMatchObject({ total: 1, over: 1, none: 0 });
  });
});

describe('linha de sinal da conversa pelo Stronizap no tempo até o primeiro contato', () => {
  const lead = { id: 'a', createdAt: T(1, 10) };
  const nota = { id: 'n1', leadId: 'a', type: 'note', text: 'oi', createdAt: T(1, 12) };
  const sinal = { id: 's1', leadId: 'a', type: 'zap_signal', signal: 'lead_escreveu', text: 'Lead escreveu: “oi”', createdAt: T(1, 10, 5) };
  const limit = T(15).getTime();

  it('o índice de contatos fica igual ao de sem a linha', () => {
    expect(contactTimesByLead([sinal, nota])).toEqual(contactTimesByLead([nota]));
    expect(contactTimesByLead([sinal]).size).toBe(0);
  });

  it('o primeiro contato continua sendo o da equipe, e quem só tem a linha segue sem contato', () => {
    const comLinha = contactTimesByLead([sinal, nota]);
    const semLinha = contactTimesByLead([nota]);
    expect(firstContactMinutesOf(lead, { contactTimes: comLinha, limit })).toBe(firstContactMinutesOf(lead, { contactTimes: semLinha, limit }));
    expect(firstContactMinutesOf(lead, { contactTimes: comLinha, limit })).toBe(120);
    expect(firstContactMinutesOf(lead, { contactTimes: contactTimesByLead([sinal]), limit })).toBeNull();
  });
});

describe('marco do cadastro pelo Stronizap', () => {
  const MARCO = { id: 'z1', leadId: 'a', type: 'zap_signup', text: 'Cadastrado pelo Stronizap por Ana Souza. Canal Recepção.', createdAt: T(1, 10, 1) };

  it('não conta como contato', () => {
    expect(isContactInteraction(MARCO)).toBe(false);
  });

  it('não vira o primeiro contato do lead: sem outra interação, o lead fica sem contato', () => {
    const contactTimes = contactTimesByLead([MARCO]);
    expect(contactTimes.has('a')).toBe(false);
    expect(firstContactOf([{ id: 'a', createdAt: T(1, 10) }], { contactTimes, limit: T(15).getTime() }))
      .toMatchObject({ total: 1, none: 1, h1: 0 });
  });
});

describe('minutos até o primeiro contato de um lead', () => {
  it('a mesma regra das faixas, lead por lead', () => {
    const contactTimes = contactTimesByLead([{ id: 'c1', leadId: 'a', type: 'note', text: 'oi', createdAt: T(1, 10, 30) }]);
    const limit = T(15).getTime();
    expect(firstContactMinutesOf({ id: 'a', createdAt: T(1, 10) }, { contactTimes, limit })).toBe(30);
    expect(firstContactMinutesOf({ id: 'b', createdAt: T(1, 10) }, { contactTimes, limit })).toBeNull();
    expect(firstContactMinutesOf({ id: 'a', createdAt: null }, { contactTimes, limit })).toBeNull();
    expect(firstContactMinutesOf({ id: 'a', createdAt: T(1, 10) }, { contactTimes, limit: T(1, 10, 15).getTime() })).toBeNull();
  });
});

describe('volta a treinar da importação da Next Fit', () => {
  const VOLTA = { id: 'v1', leadId: 'a', type: 'presence_return', text: 'Voltou a treinar em 03/10', createdAt: T(3, 9) };

  it('não conta como contato', () => {
    expect(isContactInteraction(VOLTA)).toBe(false);
  });

  it('não vira o primeiro contato do lead', () => {
    expect(contactTimesByLead([VOLTA]).has('a')).toBe(false);
  });
});

describe('horário fixo da Agenda (type agenda_fixo)', () => {
  const FIXO = { id: 'f1', leadId: 'a', type: AGENDA_FIXO_TYPE, text: 'Horário fixo: quinta às 18:00, Funcional, a partir de 10/12.', createdAt: T(3, 9) };

  it('não conta como contato nem como primeiro contato', () => {
    expect(isContactInteraction(FIXO)).toBe(false);
    expect(contactTimesByLead([FIXO]).has('a')).toBe(false);
  });
});
