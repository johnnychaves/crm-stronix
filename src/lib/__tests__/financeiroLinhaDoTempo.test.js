// src/lib/__tests__/financeiroLinhaDoTempo.test.js
// O recebimento do Financeiro na linha do tempo (spec
// 2026-11-29-financeiro-do-cliente, seção 3): a interação `financeiro` cai no
// balde Contrato, com o rótulo Financeiro, e não é contato com a pessoa.
import { describe, it, expect } from 'vitest';
import { FINANCEIRO_TYPE, hasActiveInteractionToday } from '../leads.js';
import { classifyInteraction, timelineTypeLabel } from '../timeline.js';
import { isContactInteraction } from '../crm/contact.js';
import { lastRecordOf } from '../lastRecord.js';
import { clientTouchCount } from '../dailyGoal.js';

const hoje = new Date(2026, 10, 29, 0, 0);
const recebimento = { id: 'i1', leadId: 'l1', type: FINANCEIRO_TYPE, text: 'Parcela 2 de 10 recebida: R$ 273,90 no Pix.', createdAt: new Date(2026, 10, 29, 10, 0), actorId: 'c1' };

describe('a interação do Financeiro', () => {
  it('a cobrança lançada, a troca de vencimento e a renegociação também caem no balde Contrato e não são contato', () => {
    for (const text of [
      'Cobrança lançada: Reavaliação física, R$ 69,00, vence 01/12.',
      'Vencimento da parcela 3 de 10 trocado de 10/11 para 10/12. Motivo: x.',
      'Renegociação de 2 parcelas (R$ 241,76) em 3x (R$ 80,60 e 2x de R$ 80,58), a primeira em 05/12. Motivo: x.',
    ]) {
      const i = { ...recebimento, text };
      expect(classifyInteraction(i)).toBe('contract');
      expect(isContactInteraction(i)).toBe(false);
    }
  });

  it('cai no balde Contrato, com o rótulo Financeiro', () => {
    expect(classifyInteraction(recebimento)).toBe('contract');
    expect(timelineTypeLabel({ ...recebimento, _kind: 'contract' })).toBe('Financeiro');
  });

  it('não é contato: fica fora do "Já interagido hoje", do primeiro contato, do último registro e do clientTouchCount', () => {
    expect(hasActiveInteractionToday({ id: 'l1' }, [recebimento], hoje)).toBe(false);
    expect(isContactInteraction(recebimento)).toBe(false);
    expect(lastRecordOf([{ ...recebimento, _kind: classifyInteraction(recebimento) }])).toBe(null);
    expect(clientTouchCount([recebimento], new Set(['l1']), new Set(), 'c1')).toBe(0);
  });
});
