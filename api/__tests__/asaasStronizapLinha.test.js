// A mensalidade do Stronilead com a linha do Stronizap da Loja (Johnny,
// 11/12/2026: "A cobrança para quem aceita virá junto no mesmo boleto do
// stronilead", e "Entra sozinho" no fim do teste).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const docs = new Map();
vi.mock('../_firebaseAdmin.js', () => {
  const ref = (path) => ({
    get: async () => ({ exists: docs.has(path), data: () => docs.get(path), ref: ref(path) }),
    update: async (patch) => {
      const cur = structuredClone(docs.get(path) || {});
      for (const [k, v] of Object.entries(patch)) {
        const partes = k.split('.');
        let alvo = cur;
        for (const p of partes.slice(0, -1)) alvo = alvo[p] ??= {};
        alvo[partes.at(-1)] = v;
      }
      docs.set(path, cur);
    },
  });
  return {
    adminDb: { collection: (nome) => ({ doc: (id) => ref(`${nome}/${id}`), add: async () => ({}) }) },
    admin: { firestore: { FieldValue: { serverTimestamp: () => 'agora' } } },
  };
});
vi.mock('../_plans.js', () => ({
  getSeatUsage: async () => ({ extraConsultants: 0 }),
  loadPlans: async () => new Map([['pro', { priceMonthly: 147.9, priceAnnual: 1500, extraUserPrice: 30 }]]),
}));

process.env.ASAAS_API_KEY = '$aact_hmlg_teste';
const { syncSubscriptionValue } = await import('../_asaas.js');

const BLOCO = { cobranca: 'boleto', valorCentavos: 19700, testeAte: '2026-12-18', canceladoAte: null, linhaCobrada: 0 };
let enviados;
beforeEach(() => {
  docs.clear();
  enviados = [];
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T15:00:00Z'));
  vi.stubGlobal('fetch', async (url, opcoes) => {
    enviados.push(JSON.parse(opcoes.body));
    return { ok: true, status: 200, json: async () => ({}) };
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const semear = (extra) => docs.set('tenants/acad', { plan: 'pro', asaasSubscriptionId: 'sub_1', billingCycle: 'monthly', ...extra });

describe('syncSubscriptionValue com o Stronizap no boleto', () => {
  it('depois do teste, a mensalidade leva os R$ 197 e grava a linha cobrada', async () => {
    semear({ stronizap: BLOCO });
    const r = await syncSubscriptionValue('acad');
    expect(enviados[0].value).toBe(344.9);
    expect(r.stronizapCentavos).toBe(19700);
    expect(docs.get('tenants/acad').stronizap.linhaCobrada).toBe(19700);
  });

  it('cancelado: a linha sai', async () => {
    semear({ stronizap: { ...BLOCO, canceladoAte: '2027-01-09', linhaCobrada: 19700 } });
    await syncSubscriptionValue('acad');
    expect(enviados[0].value).toBe(147.9);
    expect(docs.get('tenants/acad').stronizap.linhaCobrada).toBe(0);
  });

  it('preço negociado: soma a linha por cima; sem o Stronizap, não mexe', async () => {
    semear({ monthlyPrice: 99, stronizap: BLOCO });
    await syncSubscriptionValue('acad');
    expect(enviados[0].value).toBe(296);
    enviados = [];
    semear({ monthlyPrice: 99 });
    expect(await syncSubscriptionValue('acad')).toBeNull();
    expect(enviados).toHaveLength(0);
  });

  it('academia sem o Stronizap segue o catálogo, como antes', async () => {
    semear({});
    const r = await syncSubscriptionValue('acad');
    expect(enviados[0].value).toBe(147.9);
    expect(docs.get('tenants/acad').stronizap).toBeUndefined();
    expect(r.stronizapCentavos).toBe(0);
  });
});
