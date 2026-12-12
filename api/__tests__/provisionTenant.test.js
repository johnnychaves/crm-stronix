import { describe, it, expect, vi, beforeEach } from 'vitest';
import handler from '../provision-tenant.js';
import { PASSWORD_REJECTED_ERROR } from '../../src/lib/passwordPolicy.js';
import { recusaDaPolitica } from './_recusaDaPolitica.js';

// O provisionamento é a autoridade sobre o identificador da academia: é o
// único ponto que cria tenants/{id}. Palavra reservada (pipeline, console...)
// vira academia só se passar por aqui, então a recusa mora aqui, antes de
// qualquer leitura.

const banco = vi.hoisted(() => ({ tenants: {}, leituras: [], criados: {} }));
const contas = vi.hoisted(() => ({ createUser: vi.fn() }));

vi.mock('../_firebaseAdmin.js', () => {
  const ref = (caminho) => ({
    collection: (nome) => ref([...caminho, nome]),
    doc: (id) => ref([...caminho, id]),
    get: async () => {
      banco.leituras.push(caminho.join('/'));
      const dados = caminho[0] === 'tenants' ? banco.tenants[caminho[1]] : undefined;
      return { id: caminho.at(-1), exists: dados != null, data: () => dados };
    },
    create: async (dados) => { banco.criados[caminho.join('/')] = dados; },
    set: async () => {},
  });
  return {
    adminDb: ref([]),
    adminAuth: contas,
    admin: { firestore: {
      FieldValue: { serverTimestamp: () => 'agora' },
      Timestamp: { fromMillis: (ms) => ({ ms }) },
    } },
    // Só o super-admin chega ao POST.
    verifyRequest: async () => ({ uid: 'super-1', superAdmin: true }),
  };
});

vi.mock('../_audit.js', () => ({ logAudit: async () => {} }));
vi.mock('../_tenantPrivate.js', () => ({ writeTenantPrivate: async () => [] }));

vi.mock('../_plans.js', () => ({
  loadPlans: async () => { banco.leituras.push('plans'); return new Map(); },
}));

const pedido = (tenantId) => ({
  method: 'POST',
  headers: { authorization: 'Bearer x' },
  body: { tenantId, displayName: 'Academia Nova', adminEmail: 'dono@academia.com' },
});
const resposta = () => ({
  statusCode: 0,
  body: undefined,
  status(c) { this.statusCode = c; return this; },
  json(b) { this.body = b; return this; },
});

describe('POST /api/provision-tenant: identificador', () => {
  beforeEach(() => {
    banco.tenants = {};
    banco.leituras = [];
  });

  it('palavra reservada é recusada antes de qualquer leitura', async () => {
    const res = resposta();
    await handler(pedido('pipeline'), res);
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('O identificador "pipeline" é usado pelo sistema. Escolha outro.');
    expect(banco.leituras).toEqual([]);
  });

  it('a recusa vale depois de aparar e passar para minúsculas', async () => {
    const res = resposta();
    await handler(pedido('  Console '), res);
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('O identificador "console" é usado pelo sistema. Escolha outro.');
  });

  it('formato inválido mantém a mensagem de hoje', async () => {
    const res = resposta();
    await handler(pedido('ab'), res);
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('Identificador inválido. Use minúsculas, números e hífen (3–40 caracteres).');
    expect(banco.leituras).toEqual([]);
  });

  it('identificador livre passa da validação e chega à checagem de duplicado', async () => {
    banco.tenants['academia-nova'] = { displayName: 'Já existe' };
    const res = resposta();
    await handler(pedido('academia-nova'), res);
    expect(res.statusCode).toBe(409);
    expect(banco.leituras).toEqual(['plans', 'tenants/academia-nova']);
  });
});

// Modo "Senha manual" do Console. A política de senha do Firebase vale também
// para o createUser do Admin SDK, e a recusa dele chegava na tela como "Erro
// interno ao provisionar organização.".
const pedidoComSenha = (adminPassword) => ({
  method: 'POST',
  headers: { authorization: 'Bearer x' },
  body: {
    tenantId: 'dorinha-vianna', displayName: 'Dorinha Vianna',
    adminEmail: 'dono@academia.com', adminName: 'Dorinha', adminPassword,
  },
});

describe('POST /api/provision-tenant: senha manual', () => {
  beforeEach(() => {
    banco.tenants = {};
    banco.leituras = [];
    contas.createUser.mockReset();
    contas.createUser.mockRejectedValue(recusaDaPolitica());
  });

  it('senha só de minúsculas é recusada com a regra, antes de criar a conta', async () => {
    const res = resposta();
    await handler(pedidoComSenha('academianova'), res);
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('A senha precisa ter letra maiúscula, número e símbolo (como ! @ # $).');
    expect(contas.createUser).not.toHaveBeenCalled();
    expect(banco.leituras).toEqual([]);
  });

  it('recusa do Firebase a uma senha que a regra do app aceitou vira 400, não erro interno', async () => {
    // É o que acontece se a política mudar no console e src/lib/passwordPolicy.js
    // ficar para trás.
    const res = resposta();
    await handler(pedidoComSenha('Academia@2026'), res);
    expect(contas.createUser).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe(PASSWORD_REJECTED_ERROR);
  });
});

// Divisão Stronilead e STRONIX Gestão: o Console pergunta o sistema. A Gestão
// nasce com o módulo e, sem cobrança por enquanto (semCobranca), ativa direto.
const pedidoDoSistema = (extra) => ({
  method: 'POST',
  headers: { authorization: 'Bearer x' },
  body: {
    tenantId: 'academia-nova', displayName: 'Academia Nova', adminEmail: 'dono@academia.com',
    trialDays: 14, monthlyPrice: 150, ...extra,
  },
});

describe('POST /api/provision-tenant: sistema da academia', () => {
  beforeEach(() => {
    banco.tenants = {};
    banco.leituras = [];
    banco.criados = {};
  });

  it('STRONIX Gestão: nasce com o módulo, ativa, sem teste e sem preço negociado', async () => {
    const res = resposta();
    await handler(pedidoDoSistema({ produto: 'gestao' }), res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ status: 'active', modules: ['faltosos'] });
    const doc = banco.criados['tenants/academia-nova'];
    expect(doc).toMatchObject({ status: 'active', trialEndsAt: null, modules: ['faltosos'] });
    expect(doc).not.toHaveProperty('monthlyPrice');
  });

  it('Stronilead: como sempre, com o teste e o preço, sem módulo', async () => {
    const res = resposta();
    await handler(pedidoDoSistema({ produto: 'stronilead' }), res);
    expect(res.statusCode).toBe(200);
    const doc = banco.criados['tenants/academia-nova'];
    expect(doc).toMatchObject({ status: 'trial', monthlyPrice: 150 });
    expect(doc.trialEndsAt).toEqual({ ms: expect.any(Number) });
    expect(doc).not.toHaveProperty('modules');
  });

  it('sem o campo, Stronilead (o Console antigo continua criando como antes)', async () => {
    const res = resposta();
    await handler(pedidoDoSistema({}), res);
    expect(res.statusCode).toBe(200);
    expect(banco.criados['tenants/academia-nova']).toMatchObject({ status: 'trial' });
    expect(banco.criados['tenants/academia-nova']).not.toHaveProperty('modules');
  });

  it('sistema desconhecido é recusado sem criar nada', async () => {
    const res = resposta();
    await handler(pedidoDoSistema({ produto: 'stronix-2' }), res);
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('Sistema inválido: use stronilead ou gestao.');
    expect(banco.criados).toEqual({});
  });
});
