// Logo e cor de destaque pelo admin da própria academia (api/asaas.js, rota de
// self-service). A ação updateBranding grava em tenants/{id}.settings, que o link
// de indicação e a pesquisa de NPS leem. O arquivo sobe pelo navegador, no Storage
// da academia, e a ação confere a URL antes de gravar.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import handler from '../asaas.js';

const banco = vi.hoisted(() => ({ tenants: {}, papel: 'admin', gravacoes: [], auditoria: [], sessao: null }));

vi.mock('../_firebaseAdmin.js', () => {
  const ref = (caminho) => ({
    collection: (nome) => ref([...caminho, nome]),
    doc: (id) => ref([...caminho, id]),
    get: async () => {
      if (caminho[0] === 'artifacts') return { exists: true, data: () => ({ role: banco.papel }) };
      const dados = caminho[0] === 'tenants' && caminho.length === 2 ? banco.tenants[caminho[1]] : undefined;
      return { id: caminho.at(-1), exists: dados != null, data: () => dados };
    },
    set: async (dados, opcoes) => { banco.gravacoes.push({ caminho: caminho.join('/'), dados, opcoes }); },
    add: async (dados) => { banco.auditoria.push({ caminho: caminho.join('/'), ...dados }); },
  });
  return {
    adminDb: ref([]),
    admin: { firestore: { FieldValue: { serverTimestamp: () => 'agora' }, Timestamp: { fromDate: (d) => d } } },
    verifyRequest: async () => banco.sessao,
  };
});
vi.mock('../_plans.js', () => ({
  loadPlans: async () => new Map(),
  effectivePrice: () => 0,
  getSeatUsage: async () => ({}),
  extraConsultantsCharge: () => 0,
  planSeatLimits: () => null,
}));
vi.mock('../_asaas.js', () => ({
  isAsaasConfigured: () => false,
  findOrCreateCustomer: vi.fn(), createSubscription: vi.fn(), updateSubscription: vi.fn(),
  cancelSubscription: vi.fn(), listSubscriptionPayments: vi.fn(), listCustomerPayments: vi.fn(),
}));
vi.mock('../_tenantPrivate.js', () => ({
  readTenantPrivate: async () => ({ profile: null, responsiblePhone: '' }),
  writeTenantPrivate: async () => [],
}));
vi.mock('../_sentry.js', () => ({ withSentry: (fn) => fn }));

const T = 'stronix-crm-app';
const urlDe = (path) =>
  `https://firebasestorage.googleapis.com/v0/b/crm-stronix.firebasestorage.app/o/${encodeURIComponent(path)}?alt=media&token=3f1c9e52-0a64-4d7e-9a53-1c0d5e1b7a11`;
const LOGO = urlDe(`tenants/${T}/logo/escuro-m3x9k2.png`);

const resposta = () => ({
  statusCode: 0,
  body: undefined,
  status(c) { this.statusCode = c; return this; },
  json(b) { this.body = b; return this; },
});
const chamar = async (req) => {
  const res = resposta();
  await handler({ headers: { authorization: 'Bearer x' }, ...req }, res);
  return res;
};
const enviar = (body) => chamar({ method: 'POST', body: { action: 'updateBranding', ...body } });
const gravadoNaAcademia = () => banco.gravacoes.filter((g) => g.caminho === `tenants/${T}`);

beforeEach(() => {
  banco.tenants = { [T]: { displayName: 'STRONIX', settings: { city: 'Porto Alegre', state: 'RS' } } };
  banco.papel = 'admin';
  banco.gravacoes = [];
  banco.auditoria = [];
  banco.sessao = { uid: 'u-admin', tenantId: T };
});

describe('POST /api/asaas updateBranding', () => {
  it('o admin grava o logo e a cor na própria academia, em merge, só dentro de settings', async () => {
    const res = await enviar({ logoFundoEscuroUrl: LOGO, accentColor: '#ea5636' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, settings: { logoFundoEscuroUrl: LOGO, accentColor: '#EA5636' } });
    expect(gravadoNaAcademia()).toEqual([{
      caminho: `tenants/${T}`,
      dados: { settings: { logoFundoEscuroUrl: LOGO, accentColor: '#EA5636' }, updatedAt: 'agora' },
      opcoes: { merge: true },
    }]);
  });

  it('registra na auditoria como o salvar do perfil, só com os nomes dos campos', async () => {
    await enviar({ logoUrl: urlDe(`tenants/${T}/logo/claro-1.png`), accentColor: '#2B59FF' });
    expect(banco.auditoria).toHaveLength(1);
    expect(banco.auditoria[0]).toMatchObject({
      caminho: 'superadmin_audit', action: 'tenant.profile.self', tenantId: T, actorUid: 'u-admin',
      details: { changed: ['settings.logoUrl', 'settings.accentColor'] },
    });
    expect(JSON.stringify(banco.auditoria[0])).not.toContain('firebasestorage');
  });

  it('o valor vazio remove o logo e a cor', async () => {
    const res = await enviar({ logoFundoEscuroUrl: '', logoUrl: '', accentColor: '' });
    expect(res.statusCode).toBe(200);
    expect(gravadoNaAcademia()[0].dados.settings).toEqual({ logoFundoEscuroUrl: '', logoUrl: '', accentColor: '' });
  });

  it('recusa o logo que está na pasta de outra academia e não grava nada', async () => {
    const res = await enviar({ logoFundoEscuroUrl: urlDe('tenants/outra-academia/logo/escuro-1.png'), accentColor: '#EA5636' });
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ field: 'logoFundoEscuroUrl' });
    expect(banco.gravacoes).toEqual([]);
    expect(banco.auditoria).toEqual([]);
  });

  it('recusa URL que não é do Storage e arquivo que não é logo', async () => {
    for (const url of ['https://exemplo.com/logo.png', urlDe(`tenants/${T}/leads/L1/avatar.jpg`), 'javascript:alert(1)']) {
      const res = await enviar({ logoUrl: url });
      expect(res.statusCode).toBe(400);
    }
    expect(banco.gravacoes).toEqual([]);
  });

  it('recusa a cor inválida e não grava nada', async () => {
    const res = await enviar({ logoFundoEscuroUrl: LOGO, accentColor: 'azul' });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: 'Use uma cor no formato #RRGGBB, como #EA5636.', field: 'accentColor' });
    expect(banco.gravacoes).toEqual([]);
  });

  it('recusa o pedido sem logo nem cor', async () => {
    const res = await enviar({ city: 'Canoas' });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('Nada para atualizar.');
    expect(banco.gravacoes).toEqual([]);
  });

  it('consultor não grava: só o admin da academia mexe na identidade visual', async () => {
    banco.papel = 'consultant';
    const res = await enviar({ accentColor: '#EA5636' });
    expect(res.statusCode).toBe(403);
    expect(banco.gravacoes).toEqual([]);
  });

  it('sem sessão responde 401 e não grava', async () => {
    banco.sessao = null;
    const res = await enviar({ accentColor: '#EA5636' });
    expect(res.statusCode).toBe(401);
    expect(banco.gravacoes).toEqual([]);
  });

  it('grava na academia da sessão, mesmo que o pedido traga outro tenantId', async () => {
    banco.tenants.outra = { displayName: 'Outra' };
    await enviar({ tenantId: 'outra', accentColor: '#EA5636' });
    expect(banco.gravacoes.map((g) => g.caminho)).toEqual([`tenants/${T}`]);
  });
});

describe('GET /api/asaas: o perfil traz o logo e a cor', () => {
  it('devolve os dois logos e a cor gravados, e vazio quando não há', async () => {
    banco.tenants[T].settings = { city: 'Porto Alegre', state: 'RS', logoFundoEscuroUrl: LOGO, accentColor: '#EA5636' };
    const res = await chamar({ method: 'GET' });
    expect(res.statusCode).toBe(200);
    expect(res.body.settings).toEqual({
      city: 'Porto Alegre', state: 'RS', logoFundoEscuroUrl: LOGO, logoUrl: '', accentColor: '#EA5636',
    });
  });
});
