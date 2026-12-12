import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';

// A rota roda na Vercel com o processo em UTC (ver zapRoute.test.js).
const fusoDaMaquina = vi.hoisted(() => {
  const antes = process.env.TZ;
  process.env.TZ = 'UTC';
  return antes;
});

import { generateZapKey } from '../_zapAuth.js';
import handler from '../zap.js';
import { lerPedidoDoPainel, caminhoDasConversas, agendamentosDoStronizap } from '../_zapPainel.js';
import { normalizeContracts } from '../../src/lib/operacional/base.js';

// Firestore falso só de leitura, com o `where` de igualdade que a ação usa nas interações.
// Imita o SDK de servidor: `snap.exists` é propriedade, não função.
const banco = vi.hoisted(() => ({ tenants: {}, colecoes: {} }));

vi.mock('../_firebaseAdmin.js', () => {
  const ref = (caminho, filtros = []) => ({
    collection: (nome) => ref([...caminho, nome]),
    doc: (id) => ref([...caminho, id]),
    where: (campo, op, valor) => ref(caminho, [...filtros, { campo, op, valor }]),
    get: async () => {
      if (caminho[0] === 'tenants') {
        const dados = banco.tenants[caminho[1]];
        return { id: caminho[1], exists: dados != null, data: () => dados };
      }
      const [, academia, , , nome, id] = caminho;
      const lista = (banco.colecoes[academia]?.[nome] ?? [])
        .filter((l) => filtros.every((f) => f.op === '==' && l[f.campo] === f.valor));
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
const limite = vi.hoisted(() => ({ ok: true }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: limite.ok }), clientIp: () => '127.0.0.1' }));

afterAll(() => {
  if (fusoDaMaquina === undefined) delete process.env.TZ;
  else process.env.TZ = fusoDaMaquina;
});

const DE = new Date('2026-11-01T03:00:00Z');
const ATE = new Date('2026-12-01T03:00:00Z');
const dia = (iso) => new Date(iso);

describe('lerPedidoDoPainel', () => {
  const base = { de: DE.toISOString(), ate: ATE.toISOString(), conversas: [] };

  it('aceita o período e limpa conversas, equipe e pessoa', () => {
    const p = lerPedidoDoPainel({
      ...base,
      conversas: [{ telefone: '5551999990001', email: ' ANA@x.com ' }, { telefone: 5551 }, null],
      equipe: ['Bia@x.com', 'bia@x.com', ''],
      pessoa: 'Ana@X.com',
    });
    expect(p.conversas).toEqual([{ telefone: '5551999990001', email: 'ana@x.com' }]);
    expect(p.equipe).toEqual(['bia@x.com']);
    expect(p.pessoa).toBe('ana@x.com');
    expect(p.canal).toBeNull();
  });

  it('recusa período invertido, longo demais ou datas ruins, e listas grandes demais', () => {
    expect(lerPedidoDoPainel({ ...base, de: base.ate, ate: base.de })).toBeNull();
    expect(lerPedidoDoPainel({ ...base, de: '2026-09-01T03:00:00Z' })).toBeNull();
    expect(lerPedidoDoPainel({ ...base, de: 'ontem' })).toBeNull();
    expect(lerPedidoDoPainel({ ...base, conversas: Array.from({ length: 2001 }, () => ({ telefone: '1' })) })).toBeNull();
    expect(lerPedidoDoPainel({ ...base, equipe: Array.from({ length: 201 }, (_, i) => `p${i}@x.com`) })).toBeNull();
    expect(lerPedidoDoPainel({ ...base, pessoa: 42 })).toBeNull();
  });
});

describe('caminhoDasConversas', () => {
  const leads = [
    { id: 'novo', zapMatchKey: '5199990001' },
    { id: 'veio', zapMatchKey: '5199990002' },
    { id: 'aluno', zapMatchKey: '5199990003' },
    { id: 'menor', guardianZapMatchKey: '5199990004' },
    { id: 'cancelou', zapMatchKey: '5199990005' },
  ];
  const aulas = [
    { id: 'a1', leadId: 'veio', status: 'attended', createdAt: dia('2026-11-05T12:00:00Z') },
    { id: 'a2', leadId: 'menor', status: 'agendada', createdAt: dia('2026-11-20T12:00:00Z') },
    { id: 'a3', leadId: 'cancelou', status: 'cancelled', createdAt: dia('2026-11-10T12:00:00Z') },
    // Marcada antes do período: não conta.
    { id: 'a4', leadId: 'novo', status: 'attended', createdAt: dia('2026-10-20T12:00:00Z') },
  ];
  const contratos = normalizeContracts([
    // Já era aluno no começo do período: sai do caminho.
    { id: 'k0', leadId: 'aluno', value: 100, createdAt: dia('2026-06-01T12:00:00Z'), startsAt: dia('2026-06-01T12:00:00Z'), endsAt: dia('2027-06-01T12:00:00Z') },
    // Matriculou no período.
    { id: 'k1', leadId: 'veio', value: 100, createdAt: dia('2026-11-06T12:00:00Z'), startsAt: dia('2026-11-06T12:00:00Z'), endsAt: dia('2027-11-06T12:00:00Z') },
  ]);

  it('conta cada telefone uma vez, sem quem já era aluno, com o menor pelo responsável', () => {
    const conversas = ['5551999990001', '5551999990002', '5551999990002', '5551999990003', '5551999990004', '5551999990005', '5551988887777']
      .map((telefone) => ({ telefone, email: null }));
    const r = caminhoDasConversas({ conversas, leads, aulas, contratos, de: DE, ate: ATE });
    // 6 telefones diferentes, menos o aluno; o sem cadastro conta como oportunidade.
    expect(r).toEqual({ oportunidades: 5, agendaram: 2, vieram: 1, matricularam: 1 });
  });
});

describe('agendamentosDoStronizap', () => {
  const agora = dia('2026-11-25T12:00:00Z');
  const nota = (id, leadId, volumeKind, createdAt, extra = {}) => ({ id, leadId, type: 'note', via: 'stronizap', volumeKind, createdAt: dia(createdAt), ...extra });
  const interacoes = [
    nota('i1', 'l1', 'aula_experimental', '2026-11-03T12:00:00Z', { byAi: true, zapChannelName: 'Recepção', actorId: 'u-ana' }),
    nota('i2', 'l2', 'visita', '2026-11-04T12:00:00Z', { zapChannelName: 'Recepção', actorId: 'u-bia' }),
    nota('i3', 'l3', 'aula_experimental', '2026-11-05T12:00:00Z', { zapChannelName: 'Vendas', actorId: 'u-ana' }),
    nota('i4', 'l4', 'visita', '2026-11-06T12:00:00Z', { actorId: 'u-ana' }),
    nota('i5', 'l5', 'aula_experimental', '2026-11-07T12:00:00Z', { actorId: 'u-ana' }),
    // Mensagem agendada, fora do período e outro tipo: não contam.
    nota('i6', 'l1', 'mensagem', '2026-11-08T12:00:00Z'),
    nota('i7', 'l1', 'visita', '2026-10-08T12:00:00Z'),
    { id: 'i8', leadId: 'l1', type: 'freepass', via: 'stronizap', createdAt: dia('2026-11-03T12:00:00Z') },
  ];
  const aulas = [
    { id: 'r1', leadId: 'l1', type: 'aula', status: 'attended', createdAt: dia('2026-11-03T12:00:00Z'), scheduledFor: dia('2026-11-04T12:00:00Z') },
    // Registro antigo sem tipo vale aula; o mais novo até o agendamento é o que conta.
    { id: 'r3a', leadId: 'l3', status: 'attended', createdAt: dia('2026-09-01T12:00:00Z') },
    { id: 'r3', leadId: 'l3', status: 'no_show', createdAt: dia('2026-11-05T12:00:00Z'), scheduledFor: dia('2026-11-06T12:00:00Z') },
    // Visita reaproveitada (criada antes, sem desfecho e no futuro): aguardando.
    { id: 'r2', leadId: 'l2', type: 'visita', status: 'agendada', createdAt: dia('2026-10-30T12:00:00Z'), scheduledFor: dia('2026-11-30T12:00:00Z') },
    { id: 'r4', leadId: 'l4', type: 'visita', status: 'cancelled', createdAt: dia('2026-11-06T12:00:00Z') },
    // Passou da hora sem desfecho.
    { id: 'r5', leadId: 'l5', type: 'aula', status: 'agendada', createdAt: dia('2026-11-07T12:00:00Z'), scheduledFor: dia('2026-11-08T12:00:00Z') },
  ];

  it('conta os marcados pelo Stronizap com o desfecho do registro, sem os cancelados', () => {
    const r = agendamentosDoStronizap({ interacoes, aulas, de: DE, ate: ATE, agora });
    expect(r).toEqual({ marcados: 4, pelaIa: 1, vieram: 1, faltaram: 1, aguardando: 1, cancelados: 1, comparecimento: 50 });
  });

  it('filtra pelo canal e por quem agendou', () => {
    expect(agendamentosDoStronizap({ interacoes, aulas, de: DE, ate: ATE, agora, canal: 'Recepção' }).marcados).toBe(2);
    expect(agendamentosDoStronizap({ interacoes, aulas, de: DE, ate: ATE, agora, actorId: 'u-bia' }).marcados).toBe(1);
  });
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
  limite.ok = true;
});

describe('POST /api/zap dashboard-summary', () => {
  const pedido = { action: 'dashboard-summary', tenant: TENANT, de: DE.toISOString(), ate: ATE.toISOString(), conversas: [] };

  it('recusa sem a chave, com pedido inválido e acima do limite', async () => {
    prepararAcademia({});
    expect((await chamar(pedido, { comChave: false })).statusCode).toBe(401);
    expect((await chamar({ ...pedido, de: 'x' })).statusCode).toBe(400);
    limite.ok = false;
    const res = await chamar(pedido);
    expect(res.statusCode).toBe(429);
    expect(res.body.error).toBe('limite');
  });

  it('devolve o caminho, os agendamentos, as metas e a equipe, sem dado de cliente nem o de teste', async () => {
    prepararAcademia({
      stronix_users: [
        { id: 'u-ana', name: 'Ana Souza', email: 'ana@x.com', role: 'consultant', active: true },
        { id: 'u-bia', name: 'Bia Lima', email: 'bia@x.com', role: 'consultant', active: true },
      ],
      stronix_leads: [
        { id: 'l1', name: 'Lead Secreto', zapMatchKey: '5199990001', lifecycleStage: 'lead', status: 'Novo' },
        { id: 'lt', name: 'Cliente de Teste', zapMatchKey: '5199990009', teste: true },
      ],
      stronix_contratos: [
        { id: 'k1', leadId: 'l1', consultantId: 'u-ana', value: 100, createdAt: dia('2026-11-20T15:00:00Z'), startsAt: dia('2026-11-20T15:00:00Z'), endsAt: dia('2027-11-20T15:00:00Z') },
        { id: 'kt', leadId: 'lt', consultantId: 'u-ana', value: 100, teste: true, createdAt: dia('2026-11-21T15:00:00Z'), startsAt: dia('2026-11-21T15:00:00Z'), endsAt: dia('2027-11-21T15:00:00Z') },
      ],
      stronix_aulas: [
        { id: 'a1', type: 'aula', leadId: 'l1', consultantId: 'u-ana', status: 'attended', createdAt: dia('2026-11-10T13:00:00Z'), scheduledFor: dia('2026-11-12T13:00:00Z') },
        { id: 'at', type: 'aula', leadId: 'lt', consultantId: 'u-ana', status: 'attended', createdAt: dia('2026-11-11T13:00:00Z'), scheduledFor: dia('2026-11-12T13:00:00Z') },
      ],
      stronix_interactions: [
        { id: 'i1', leadId: 'l1', type: 'note', via: 'stronizap', volumeKind: 'aula_experimental', byAi: true, actorId: 'u-ana', createdAt: dia('2026-11-10T13:00:00Z') },
        { id: 'it', leadId: 'lt', type: 'note', via: 'stronizap', volumeKind: 'aula_experimental', actorId: 'u-ana', createdAt: dia('2026-11-11T13:00:00Z') },
        { id: 'i2', leadId: 'l1', type: 'note', volumeKind: 'visita', createdAt: dia('2026-11-10T13:00:00Z') },
      ],
      stronix_metas: [{ id: '2026-11', metas: [{ id: 'm1', tipo: 'faturamento', alvo: 1000000, divisao: [{ userId: 'u-ana', alvo: 500000 }] }] }],
    });
    const conversas = [
      { telefone: '5551999990001', email: 'ana@x.com' },
      { telefone: '5551999990009', email: 'ana@x.com' },
    ];
    const res = await chamar({ ...pedido, conversas, equipe: ['bia@x.com', 'fora@x.com'] });
    expect(res.statusCode).toBe(200);
    expect(res.body.conversaram).toMatchObject({ total: 2, leads: 1, semCadastro: 1 });
    expect(res.body.caminho).toEqual({ oportunidades: 2, agendaram: 1, vieram: 1, matricularam: 1 });
    expect(res.body.agendamentos).toMatchObject({ marcados: 1, pelaIa: 1, vieram: 1, comparecimento: 100 });
    expect(res.body.metas[0]).toMatchObject({ tipo: 'faturamento', percentual: 1 });
    expect(res.body.porPessoa).toEqual({ 'ana@x.com': { agendou: 1, vendeu: 1 }, 'bia@x.com': { agendou: 0, vendeu: 0 } });
    expect(res.body.linkDashboard).toContain('/visao-geral/crm');
    expect(JSON.stringify(res.body)).not.toContain('Lead Secreto');
    expect(JSON.stringify(res.body)).not.toContain('5199990001');
  });

  it('com a pessoa, só os agendamentos e as metas dela', async () => {
    prepararAcademia({
      stronix_users: [
        { id: 'u-ana', name: 'Ana', email: 'ana@x.com', role: 'consultant', active: true },
        { id: 'u-bia', name: 'Bia', email: 'bia@x.com', role: 'consultant', active: true },
      ],
      stronix_interactions: [
        { id: 'i1', leadId: 'l1', type: 'note', via: 'stronizap', volumeKind: 'visita', actorId: 'u-ana', createdAt: dia('2026-11-10T13:00:00Z') },
        { id: 'i2', leadId: 'l2', type: 'note', via: 'stronizap', volumeKind: 'visita', actorId: 'u-bia', createdAt: dia('2026-11-10T13:00:00Z') },
      ],
      stronix_metas: [{ id: '2026-11', metas: [{ id: 'm1', tipo: 'faturamento', alvo: 1000000, divisao: [{ userId: 'u-ana', alvo: 500000 }] }] }],
    });
    const daBia = await chamar({ ...pedido, pessoa: 'bia@x.com' });
    expect(daBia.body.agendamentos.marcados).toBe(1);
    expect(daBia.body.metas).toEqual([]);
    const daAna = await chamar({ ...pedido, pessoa: 'ana@x.com' });
    expect(daAna.body.metas).toHaveLength(1);
    // E-mail que não é da equipe não vê nada de ninguém.
    expect((await chamar({ ...pedido, pessoa: 'fora@x.com' })).body.agendamentos.marcados).toBe(0);
  });
});
