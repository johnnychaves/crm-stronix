import { describe, it, expect } from 'vitest';
import { buildContractEdit } from '../contracts.js';

const D = (y, m, d) => new Date(y, m - 1, d);
const linha = { id: 'ad-musc', nome: 'Musculação', modalidadeId: 'm-musc', valorMensalTabela: 9.9, valorMensal: 9.9, meses: 12, total: 118.8, totalTabela: 118.8 };
const plan = { id: 'flow', name: 'Flow', value: 2760, durationMonths: 12 };
const contract = {
  id: 'k1', planId: 'flow', planName: 'Flow', value: 2878.8, listValue: 2878.8, durationMonths: 12, status: 'ativo',
  startsAt: D(2026, 10, 11), endsAt: D(2027, 10, 11), discountMode: 'nenhum', adicionais: [linha]
};
const edit = (extra) => buildContractEdit({ contract, plan, value: 2760, startsAt: D(2026, 10, 11), discountReason: 'Campanha', ...extra });

describe('buildContractEdit: o motivo do preço do adicional', () => {
  it('adicional de 9,90 que passa a 12,00, sem desconto no plano, grava o motivo escolhido', () => {
    const w = edit({ adicionais: [{ ...linha, valorMensal: 12 }] });
    expect(w.contractPatch.discountReason).toBe('Campanha');
  });

  it('adicional abaixo do gravado também grava o motivo', () => {
    expect(edit({ adicionais: [{ ...linha, valorMensal: 5 }] }).contractPatch.discountReason).toBe('Campanha');
  });

  it('adicional novo fora da tabela grava o motivo', () => {
    const w = buildContractEdit({
      contract: { ...contract, adicionais: undefined, value: 2760, listValue: 2760 }, plan, value: 2760, startsAt: D(2026, 10, 11), discountReason: 'Campanha',
      adicionais: [{ ...linha, valorMensal: 5 }]
    });
    expect(w.contractPatch.discountReason).toBe('Campanha');
  });

  it('sem mudança de preço e sem desconto, continua null', () => {
    expect(edit({ adicionais: [linha] }).contractPatch.discountReason).toBe(null);
    expect(edit({}).contractPatch.discountReason).toBe(null);
  });
});
