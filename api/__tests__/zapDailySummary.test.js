import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';

// A rota roda na Vercel com o processo em UTC (ver zapRoute.test.js).
const fusoDaMaquina = vi.hoisted(() => {
  const antes = process.env.TZ;
  process.env.TZ = 'UTC';
  return antes;
});

import { generateZapKey } from '../_zapAuth.js';
import handler from '../zap.js';

// Firestore falso mínimo, só com leitura: artifacts/{academia}/public/data/{coleção}[/{id}] e tenants/{id}.
// Imita o SDK de servidor: `snap.exists` é propriedade, não função.
const banco = vi.hoisted(() => ({ tenants: {}, colecoes: {} }));

vi.mock('../_firebaseAdmin.js', () => {
  const ref = (caminho) => ({
    collection: (nome) => ref([...caminho, nome]),
    doc: (id) => ref([...caminho, id]),
    get: async () => {
      if (caminho[0] === 'tenants') {
        const dados = banco.tenants[caminho[1]];
        return { id: caminho[1], exists: dados != null, data: () => dados };
      }
      const [, academia, , , nome, id] = caminho;
      const lista = banco.colecoes[academia]?.[nome] ?? [];
      if (id) {
        const linha = lista.find((l) => l.id === id);
        return { id, exists: Boolean(linha), data: () => linha && Object.fromEntries(Object.entries(linha).filter(([k]) => k !== 'id')) };
      }
      return { docs: lista.map(({ id: i, ...dados }) => ({ id: i, data: () => dados })) };
    },
  });
  return { adminDb: ref([]), adminAuth: {}, admin: {}, verifyRequest: async () => null };
});
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => false }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: true }), clientIp: () => '127.0.0.1' }));

afterAll(() => {
  if (fusoDaMaquina === undefined) delete process.env.TZ;
  else process.env.TZ = fusoDaMaquina;
});

const TENANT = 'stronix-crm-app';
let chave;

const resposta = () => ({
  statusCode: 0, body: undefined, headers: {},
  status(c) { this.statusCode = c; return this; },
  json(b) { this.body = b; return this; },
  setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
});

function prepararAcademia(colecoes) {
  const gerada = generateZapKey();
  chave = gerada.key;
  banco.tenants[TENANT] = {
    displayName: 'STRONIX',
    integrations: { zap: { keyHash: gerada.keyHash, keyPrefix: gerada.keyPrefix, revokedAt: null } },
  };
  banco.colecoes[TENANT] = colecoes;
}

async function chamar(body, { comChave = true } = {}) {
  const res = resposta();
  await handler({ method: 'POST', headers: comChave ? { 'x-stronizap-key': chave } : {}, body }, res);
  return res;
}

beforeEach(() => {
  banco.tenants = {};
  banco.colecoes = {};
});

describe('POST /api/zap daily-summary', () => {
  it('recusa sem a chave', async () => {
    prepararAcademia({});
    const res = await chamar({ action: 'daily-summary', tenant: TENANT, dia: '2026-11-30', conversas: [] }, { comChave: false });
    expect(res.statusCode).toBe(401);
  });

  it('recusa dia inválido e lista grande demais', async () => {
    prepararAcademia({});
    expect((await chamar({ action: 'daily-summary', tenant: TENANT, dia: '30/11', conversas: [] })).statusCode).toBe(400);
    expect((await chamar({ action: 'daily-summary', tenant: TENANT, dia: '2026-02-31', conversas: [] })).statusCode).toBe(400);
    const muitas = Array.from({ length: 2001 }, (_, i) => ({ telefone: `55519${String(i).padStart(8, '0')}`, email: null }));
    expect((await chamar({ action: 'daily-summary', tenant: TENANT, dia: '2026-11-30', conversas: muitas })).statusCode).toBe(400);
  });

  it('recusa ate no começo do dia ou antes e corta a janela no ate de dentro do dia', async () => {
    prepararAcademia({
      stronix_users: [{ id: 'u-c', name: 'Ana', email: 'ana@x.com', role: 'consultant', active: true }],
      stronix_contratos: [
        { id: 'k1', consultantId: 'u-c', value: 100, createdAt: new Date('2026-11-30T12:00:00Z') },
        { id: 'k2', consultantId: 'u-c', value: 100, createdAt: new Date('2026-11-30T20:00:00Z') },
      ],
    });
    const base = { action: 'daily-summary', tenant: TENANT, dia: '2026-11-30', conversas: [] };
    expect((await chamar({ ...base, ate: '2026-11-30T03:00:00Z' })).statusCode).toBe(400);
    expect((await chamar({ ...base, ate: '2026-11-29T10:00:00Z' })).statusCode).toBe(400);
    const res = await chamar({ ...base, ate: '2026-11-30T15:00:00Z' });
    expect(res.statusCode).toBe(200);
    expect(res.body.totais.vendas).toBe(1);
  });

  it('devolve o resumo do dia com a equipe e sem dado de cliente', async () => {
    prepararAcademia({
      stronix_users: [
        { id: 'u-c', name: 'Ana Souza', email: 'ana@x.com', role: 'consultant', active: true },
        { id: 'u-p', name: 'Prof', email: 'p@x.com', role: 'professor', active: true },
      ],
      stronix_equipe: [{ id: 'f1', userId: 'u-c', celular: '51999990000' }],
      stronix_leads: [{ id: 'l1', name: 'Lead Secreto', zapMatchKey: '5199990001', lifecycleStage: 'lead', status: 'Novo' }],
      stronix_contratos: [{ id: 'k1', leadId: 'l1', consultantId: 'u-c', value: 100, createdAt: new Date('2026-11-30T15:00:00Z') }],
      stronix_aulas: [{ id: 'a1', type: 'aula', leadId: 'l1', consultantId: 'u-c', status: 'agendada', createdAt: new Date('2026-11-30T13:00:00Z'), scheduledFor: new Date('2026-12-02T13:00:00Z') }],
      stronix_metas: [{ id: '2026-11', metas: [{ id: 'm1', tipo: 'faturamento', alvo: 1000000, divisao: [{ userId: 'u-c', alvo: 500000 }] }] }],
    });
    const res = await chamar({ action: 'daily-summary', tenant: TENANT, dia: '2026-11-30', conversas: [{ telefone: '5551999990001', email: 'ana@x.com' }] });
    expect(res.statusCode).toBe(200);
    expect(res.body.dia).toBe('2026-11-30');
    expect(res.body.academia).toMatchObject({ nome: 'STRONIX', slug: TENANT });
    expect(res.body.totais.conversas.total).toBe(1);
    expect(res.body.totais).toMatchObject({ experimentais: 1, vendas: 1 });
    expect(res.body.pessoas).toHaveLength(1);
    expect(res.body.pessoas[0]).toMatchObject({ userId: 'u-c', telefone: '5551999990000', papel: 'consultor' });
    expect(res.body.pessoas[0].bloco.conversas.leads).toBe(1);
    expect(res.body.pessoas[0].bloco).toMatchObject({ experimentais: 1, vendas: 1 });
    expect(res.body.metas[0]).toMatchObject({ tipo: 'faturamento', percentual: 1 });
    expect(JSON.stringify(res.body)).not.toContain('Lead Secreto');
  });
});
