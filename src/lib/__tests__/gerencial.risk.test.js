import { describe, it, expect } from 'vitest';
import { expiryHorizons, expiredWithoutSuccessor, exitsInWindow } from '../gerencial/risk.js';
import { normalizeContracts } from '../operacional/base.js';

const D = (y, m, d) => new Date(y, m - 1, d);
const now = D(2026, 9, 17);
const c = (over) => ({ id: 'c', personKey: 'p', value: 1200, durationMonths: 12, startsAt: D(2025, 10, 1), endsAt: D(2026, 10, 1), pauses: [], ...over });

describe('expiryHorizons', () => {
  it('separa 30, 60 e 90 dias e soma o valor por mês', () => {
    const list = [
      c({ id: 'a', endsAt: D(2026, 10, 1) }),
      c({ id: 'b', personKey: 'p2', endsAt: D(2026, 11, 1) }),
      c({ id: 'd', personKey: 'p3', endsAt: D(2026, 12, 10) })
    ];
    const h = expiryHorizons(list, now);
    expect(h.map((x) => x.count)).toEqual([1, 1, 1]);
    expect(h[0].v).toBe(100);
  });

  it('contrato sem valor entra em blind, nunca no valor', () => {
    const h = expiryHorizons([c({ value: 0, durationMonths: 0 })], now);
    expect(h[0].blind).toBe(1);
    expect(h[0].count).toBe(0);
    expect(h[0].v).toBe(0);
  });

  it('trancado não vence', () => {
    const h = expiryHorizons([c({ pauses: [{ from: D(2026, 8, 1), to: null }] })], now);
    expect(h[0].count).toBe(0);
  });

  it('o que vence depois de 90 dias fica fora', () => {
    expect(expiryHorizons([c({ endsAt: D(2027, 3, 1) })], now).every((h) => h.count === 0)).toBe(true);
  });
});

describe('expiredWithoutSuccessor', () => {
  it('conta quem passou do fim sem contrato seguinte', () => {
    const r = expiredWithoutSuccessor([c({ endsAt: D(2026, 7, 1) })], now);
    expect(r.count).toBe(1);
  });

  it('com renovação ligada, não conta', () => {
    const list = [c({ id: 'a', endsAt: D(2026, 7, 1) }), c({ id: 'b', renewedFromId: 'a', startsAt: D(2026, 7, 1), endsAt: D(2027, 7, 1) })];
    expect(expiredWithoutSuccessor(list, now).count).toBe(0);
  });

  it('com outro contrato da pessoa começando depois, não conta', () => {
    const list = [c({ id: 'a', endsAt: D(2026, 7, 1) }), c({ id: 'b', startsAt: D(2026, 8, 1), endsAt: D(2027, 8, 1) })];
    expect(expiredWithoutSuccessor(list, now).count).toBe(0);
  });

  it('contrato paralelo que acaba antes não é sucessor', () => {
    // Start até 01/07 e um Pilates de 01/03 a 01/06, junto com ele: ninguém renovou.
    const list = [c({ id: 'a', endsAt: D(2026, 7, 1) }), c({ id: 'b', startsAt: D(2026, 3, 1), endsAt: D(2026, 6, 1) })];
    expect(expiredWithoutSuccessor(list, now).count).toBe(1);
    const vence = [c({ id: 'a', endsAt: D(2026, 10, 1) }), c({ id: 'b', startsAt: D(2026, 3, 1), endsAt: D(2026, 8, 31) })];
    expect(expiryHorizons(vence, now)[0].count).toBe(1);
  });

  it('dentro da tolerância ainda não é vencido, como no Operacional', () => {
    const list = [c({ endsAt: D(2026, 9, 10) })]; // agora é 17/09
    expect(expiredWithoutSuccessor(list, now, { graceDays: 15 }).count).toBe(0);
    expect(expiredWithoutSuccessor(list, now, { graceDays: 5 }).count).toBe(1);
  });

  it('só os que venceram nos últimos 90 dias', () => {
    const list = [c({ id: 'recente', endsAt: D(2026, 7, 1) }), c({ id: 'antigo', personKey: 'p2', endsAt: D(2026, 5, 1) })];
    expect(expiredWithoutSuccessor(list, now).count).toBe(1);
  });

  it('trancado com o fim antigo já passado não conta: segue na carteira', () => {
    const list = normalizeContracts([{
      id: 't', leadId: 'p', value: 1200, durationMonths: 12, status: 'trancado', pauseReason: 'Viagem',
      createdAt: D(2025, 10, 1), startsAt: D(2025, 10, 1), endsAt: D(2026, 9, 1), pausedAt: D(2026, 8, 1)
    }]);
    expect(expiredWithoutSuccessor(list, now).count).toBe(0);
  });
});

describe('exitsInWindow', () => {
  const start = D(2026, 9, 1);
  const end = D(2026, 10, 1);

  it('trancado e cancelado no mesmo mês conta só como cancelamento', () => {
    const both = c({ cancelledAt: D(2026, 9, 20), pauses: [{ from: D(2026, 9, 5), to: null }] });
    const r = exitsInWindow([both], { start, end });
    expect(r.items.map((i) => i.count)).toEqual([1, 0]);
    expect(r.total).toBe(100);
  });

  it('cancelamento do mês, com o valor mensal', () => {
    const r = exitsInWindow([c({ cancelledAt: D(2026, 9, 5) })], { start, end });
    expect(r.items[0]).toMatchObject({ kind: 'cancelamento', count: 1, v: 100 });
  });

  it('trancamento do mês entra como parada', () => {
    const r = exitsInWindow([c({ pauses: [{ from: D(2026, 9, 3), to: null }] })], { start, end });
    expect(r.items[1]).toMatchObject({ kind: 'trancamento', count: 1, v: 100 });
  });

  it('cancelamento e pausa vindos da importação não contam', () => {
    const r = exitsInWindow([
      c({ cancelledAt: D(2026, 9, 5), cancelFromImport: true }),
      c({ id: 'b', personKey: 'p2', pauses: [{ from: D(2026, 9, 3), to: null, fromImport: true }] })
    ], { start, end });
    expect(r.total).toBe(0);
  });
});

// Regra descoberta na ligação da tela: o cartão diz "o que sai da carteira se
// ninguém renovar", então quem já renovou não pode contar como risco.
describe('expiryHorizons e quem já renovou', () => {
  const D2 = (y, m, d) => new Date(y, m - 1, d);
  const hoje = D2(2026, 9, 17);
  const base = { id: 'a', personKey: 'p', value: 1200, durationMonths: 12, startsAt: D2(2025, 10, 1), endsAt: D2(2026, 10, 1), pauses: [] };

  it('contrato com renovação ligada sai do risco', () => {
    const list = [base, { ...base, id: 'b', renewedFromId: 'a', startsAt: D2(2026, 10, 1), endsAt: D2(2027, 10, 1) }];
    expect(expiryHorizons(list, hoje)[0].count).toBe(0);
  });

  it('contrato sem sucessor continua no risco', () => {
    expect(expiryHorizons([base], hoje)[0].count).toBe(1);
  });
});

// Renovação desfeita antes de começar: o contrato renovado voltou ao fim
// original e a renovação ficou cancelada antes do início. Ela nunca valeu, não
// tira o contrato renovado do risco e não sai da carteira, porque nunca entrou.
describe('renovação que nunca valeu', () => {
  const raw = (id, over) => ({ id, leadId: 'P', value: 1200, durationMonths: 12, status: 'ativo', startsAt: D(2025, 10, 11), createdAt: D(2025, 10, 11), ...over });
  const desistiu = {
    status: 'cancelado', renewedFromId: 'k1', startsAt: D(2026, 9, 28), endsAt: D(2027, 9, 28), createdAt: D(2026, 9, 15), cancelledAt: D(2026, 9, 20), cancelReason: 'Financeiro'
  };
  const SEP = { start: D(2026, 9, 1), end: D(2026, 10, 1) };
  const list = normalizeContracts([raw('k1', { endsAt: D(2026, 10, 11) }), raw('k2', desistiu)]);

  it('o contrato renovado volta ao risco e, vencido, aparece sem sucessor', () => {
    expect(expiryHorizons(list, D(2026, 9, 25))[0]).toMatchObject({ count: 1, v: 100 });
    expect(expiredWithoutSuccessor(list, D(2026, 10, 20)).count).toBe(1);
  });

  it('não é cancelamento do mês', () => {
    expect(exitsInWindow(list, SEP).items[0]).toMatchObject({ kind: 'cancelamento', count: 0, v: 0 });
  });

  it('nem trancamento, se foi trancada antes de começar', () => {
    const parada = normalizeContracts([
      raw('k1', { endsAt: D(2026, 10, 11) }),
      raw('k2', { ...desistiu, pausedAt: D(2026, 9, 18), pauseReason: 'Viagem' })
    ]);
    expect(exitsInWindow(parada, SEP).total).toBe(0);
    expect(exitsInWindow(parada, SEP).items[1]).toMatchObject({ kind: 'trancamento', count: 0 });
  });
});
