// A visita ou a aula de outro dia que ficou sem desfecho (Johnny, 22/12/2026:
// a aula das 6h sem desfecho até as 9h42). Na Meta e na ficha ela pede o
// desfecho, e a marca fecha o Atrasado.
import { describe, it, expect } from 'vitest';
import { desfechoAtrasadoOf, marcaDeOutroDia, nomeDoDesfecho, tipoDaTarefa } from '../desfechoAtrasado.js';
import { isMetaOverdue } from '../dailyGoal.js';
import { DAILY_GOAL_CATEGORIES as C } from '../leads.js';

const NOW = new Date(2026, 11, 23, 9, 42);
const ontem = new Date(2026, 11, 22, 6);
const LEAD = {
  id: 'l', status: 'Agendado', consultantId: 'ana', appointmentOwnerId: 'bia', appointmentOwnerName: 'Bia',
  appointmentType: 'aula_experimental', appointmentScheduledFor: ontem, nextFollowUp: ontem, nextFollowUpType: 'Aula Experimental',
};
const hoje = { ...LEAD, appointmentScheduledFor: new Date(2026, 11, 23, 6), nextFollowUp: new Date(2026, 11, 23, 6) };

describe('desfechoAtrasadoOf', () => {
  it('a aula e a visita de ontem sem desfecho, que a Meta cobra em Atrasados', () => {
    expect(desfechoAtrasadoOf(LEAD, NOW)).toEqual({ slug: C.AULA_HOJE, at: ontem });
    expect(desfechoAtrasadoOf({ ...LEAD, appointmentType: 'visita', nextFollowUpType: 'Visita' }, NOW)?.slug).toBe(C.VISITA_HOJE);
    expect(isMetaOverdue(LEAD, NOW)).toBe(true);
  });

  it('nada: hoje, com desfecho, cliente, Perda, contato marcado depois ou sem agendamento', () => {
    for (const lead of [
      hoje,
      { ...LEAD, appointmentOutcome: 'no_show' },
      { ...LEAD, lifecycleStage: 'cliente' },
      { ...LEAD, status: 'Perda' },
      { ...LEAD, nextFollowUp: new Date(2026, 11, 26, 9), nextFollowUpType: 'Mensagem' },
      { ...LEAD, nextFollowUp: null, nextFollowUpType: null },
      { id: 'x', status: 'Novo', nextFollowUp: ontem, nextFollowUpType: 'Mensagem' },
      null,
    ]) expect(desfechoAtrasadoOf(lead, NOW)).toBeNull();
  });
});

describe('tipoDaTarefa', () => {
  it('só o Atrasado que é um desfecho que falta vira visita ou aula', () => {
    expect(tipoDaTarefa({ slug: C.ATRASADO, lead: LEAD }, NOW)).toBe(C.AULA_HOJE);
    expect(tipoDaTarefa({ slug: C.ATRASADO, lead: { ...LEAD, appointmentOutcome: 'no_show' } }, NOW)).toBe(C.ATRASADO);
    expect(tipoDaTarefa({ slug: C.CONTATO_HOJE, lead: LEAD }, NOW)).toBe(C.CONTATO_HOJE);
  });
});

describe('a marca e o texto', () => {
  it('a de outro dia fecha o Atrasado do dono do lead, também com o desfecho já marcado (a correção)', () => {
    const marca = { dailyGoalCategory: C.ATRASADO, goalOwnerId: 'ana', outcomeCategory: C.AULA_HOJE };
    expect(marcaDeOutroDia(LEAD, C.AULA_HOJE, NOW)).toEqual(marca);
    expect(marcaDeOutroDia({ ...LEAD, appointmentOutcome: 'no_show' }, C.AULA_HOJE, NOW)).toEqual(marca);
    expect(nomeDoDesfecho(LEAD, C.AULA_HOJE, NOW)).toBe('Aula experimental de 22/12');
  });

  it('a de hoje e as outras categorias ficam como estavam', () => {
    expect(marcaDeOutroDia(hoje, C.AULA_HOJE, NOW)).toEqual({});
    expect(marcaDeOutroDia(LEAD, C.CONTATO_HOJE, NOW)).toEqual({});
    expect(nomeDoDesfecho(hoje, C.AULA_HOJE, NOW)).not.toContain('22/12');
  });
});
