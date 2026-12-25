import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';

// O STRONIX Pay do lado do servidor (api/_pay.js e api/_stripePay.js), com o
// Firestore trocado pelo banco em memória (ver _catracaBanco.js) e a Stripe
// trocada por um fetch falso: o link da parcela (Payment Link), o aviso de
// sessão paga com a baixa no nome "Stripe", o "A conferir" e as recusas.
const ctx = vi.hoisted(() => ({ banco: null, auth: null, quem: null, erros: [] }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async (e) => { ctx.erros.push(e.message); } }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ctx.quem }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: true }) }));

const pay = await import('../_pay.js');
const stripe = await import('../_stripePay.js');
const { handlePay, handlePayAviso, PAY_ACADEMIAS, COLECOES, formasDoPedido, parcelaDoPedido, baixaDoLink, reaproveitavel } = pay;

const ACAD = PAY_ACADEMIAS[0];
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const lista = (nome) => ctx.banco.listar(`artifacts/${ACAD}/public/data/${nome}`).map((c) => ctx.banco.ler(c));
const CHAVE = `sk_test_51${'Ab3dEf7h'.repeat(6)}`;
const ENV = { PAY_STRIPE_SECRET_KEY: CHAVE };
const SEGREDO = 'b'.repeat(64);
const HASH = crypto.createHash('sha256').update(SEGREDO).digest('hex');
const AGORA = new Date('2026-12-16T15:00:00Z'); // 12h em Brasília
const GESTOR = { pode: true, gestor: true, membro: { id: 'g1', role: 'admin', name: 'Ana Gestora', email: 'ana@exemplo.com' } };
const SO_OS_DELE = { pode: false, gestor: false, membro: { id: 'c1', role: 'consultor', name: 'Bruno', acesso: { permissoes: ['fin.receber'], alcance: { financeiro: 'meu' } } } };

const TITULO = {
  tenantId: ACAD, leadId: 'l1', contratoId: 'k1', rotulo: 'Parcela 3 de 10', ordem: 2, valorCentavos: 27390,
  vencimento: '2026-12-10', status: 'aberto', donoAuthUid: 'u-dono', criadoPorId: 'g1', criadoPorNome: 'Ana Gestora',
};
const LEAD = { name: 'Carla Menezes', whatsapp: '51999887766', cpf: '52998224725', email: 'carla@exemplo.com', consultantId: 'c1', consultantAuthUid: 'u-dono' };

function semear({ ligado = true, titulo = {}, modulos = ['faltosos'], lead = {}, pay: payExtra = {} } = {}) {
  ctx.banco.semear(`tenants/${ACAD}`, {
    modules: modulos, displayName: 'STRONIX Academia',
    integrations: { pay: { ligado, avisoTokenHash: HASH, webhookId: 'we_Antigo123', ...payExtra } },
  });
  ctx.banco.semear(A(COLECOES.titulos, 't1'), { ...TITULO, ...titulo });
  ctx.banco.semear(A(COLECOES.leads, 'l1'), { ...LEAD, ...lead });
  ctx.banco.semear(A(COLECOES.contratos, 'k1'), { leadId: 'l1', planName: 'Clube+ Flow', value: 2739 });
  ctx.banco.semear(A(COLECOES.config, 'financeiro'), { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 });
}

// A Stripe falsa: responde por método e caminho (sem a query), e guarda os
// pedidos com o corpo em formulário já lido.
function stripeFalsa(respostas) {
  const pedidos = [];
  const fetchImpl = async (url, o) => {
    const caminho = url.replace(/^https:\/\/api\.stripe\.com\/v1/, '');
    const corpo = o.body ? Object.fromEntries(new URLSearchParams(o.body)) : null;
    pedidos.push({ url, metodo: o.method, caminho, corpo, auth: o.headers.Authorization, idem: o.headers['Idempotency-Key'] || null, versao: o.headers['Stripe-Version'] });
    const r = respostas[`${o.method} ${caminho}`] ?? respostas[`${o.method} ${caminho.split('?')[0]}`];
    const [status, dados] = typeof r === 'function' ? r() : (r || [404, { error: { code: 'resource_missing' } }]);
    return { ok: status >= 200 && status < 300, status, json: async () => dados };
  };
  return { pedidos, opts: { env: ENV, fetchImpl } };
}
const rota = (x) => `${x.metodo} ${x.caminho.split('?')[0]}`;

async function chamar(action, corpo = {}, opts) {
  const req = { method: 'POST', headers: { authorization: 'Bearer x', host: 'gestao.exemplo.com.br' }, body: { action, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handlePay(req, res, { opts });
  return saida;
}

async function aviso(corpo, opts, { academia = ACAD, segredo = SEGREDO } = {}) {
  const req = { method: 'POST', headers: {}, query: { acao: 'pay-aviso', academia, s: segredo }, body: corpo };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handlePayAviso(req, res, { agora: AGORA, opts });
  return saida;
}

const LINK_CRIADO = [200, { id: 'plink_AbCdEf123456', url: 'https://buy.stripe.com/test_AbCdEf123456', active: true }];
const TESTE_DA_CHAVE = [200, { object: 'list', data: [] }];

beforeEach(() => {
  ctx.banco.limpar();
  ctx.erros = [];
  ctx.auth = { uid: 'u-gestor', tenantId: ACAD };
  ctx.quem = GESTOR;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
});

describe('_stripePay', () => {
  it('a chave de teste fala com o modo de teste, e sem chave nada sai', async () => {
    expect(stripe.configDaStripe(ENV)).toMatchObject({ ambiente: 'teste' });
    expect(stripe.configDaStripe({ PAY_STRIPE_SECRET_KEY: `sk_live_${'z9'.repeat(12)}` })).toMatchObject({ ambiente: 'producao' });
    expect(stripe.configDaStripe({ PAY_STRIPE_SECRET_KEY: `rk_test_${'z9'.repeat(12)}` })).toMatchObject({ ambiente: 'teste' });
    expect(stripe.configDaStripe({ PAY_STRIPE_SECRET_KEY: `pk_test_${'z9'.repeat(12)}` })).toBeNull();
    expect(stripe.configDaStripe({})).toBeNull();
    expect(stripe.configDaStripe({ PAGARME_SECRET_KEY: CHAVE })).toBeNull();
    const r = await stripe.chamarStripe('GET', '/payment_links', null, { env: {}, fetchImpl: () => { throw new Error('não devia chamar'); } });
    expect(r).toMatchObject({ ok: false, erro: 'sem_chave' });
  });

  it('o formulário da Stripe: objetos viram a[b] e listas a[0], sem os nulos', () => {
    const f = stripe.formulario({ a: 1, b: { c: 'x', d: null }, e: ['pix', 'card'], g: [{ h: 2 }] }).toString();
    expect(decodeURIComponent(f)).toBe('a=1&b[c]=x&e[0]=pix&e[1]=card&g[0][h]=2');
  });

  it('o aviso só dá o id da sessão paga, no formato da Stripe', () => {
    const ev = (type, id) => ({ type, data: { object: { id } } });
    expect(stripe.sessaoDoAviso(ev('checkout.session.completed', 'cs_test_Abc12345678'))).toBe('cs_test_Abc12345678');
    expect(stripe.sessaoDoAviso(ev('checkout.session.async_payment_succeeded', 'cs_live_Abc12345678'))).toBe('cs_live_Abc12345678');
    expect(stripe.sessaoDoAviso(ev('checkout.session.expired', 'cs_test_Abc12345678'))).toBeNull();
    expect(stripe.sessaoDoAviso(ev('checkout.session.completed', '../../x'))).toBeNull();
  });

  it('a frase da recusa sai sem nada com cara de chave', () => {
    expect(stripe.motivoDaStripe({ error: { code: 'api_key_expired', message: 'Expired API Key provided' } }))
      .toBe('api_key_expired: Expired API Key provided');
    expect(stripe.motivoDaStripe({ error: { message: `Invalid API Key provided: ${CHAVE}` } })).toBe('Invalid API Key provided: [chave]');
    expect(stripe.motivoDaStripe(null)).toBeNull();
  });
});

describe('contas puras', () => {
  it('formas: só Pix e cartão, sem repetir, na ordem da casa', () => {
    expect(formasDoPedido(['cartao', 'pix', 'pix'])).toEqual(['pix', 'cartao']);
    expect(formasDoPedido(['boleto'])).toEqual([]);
    expect(formasDoPedido('pix')).toEqual([]);
  });

  it('reaproveita só o link ativo, no prazo, com o mesmo valor e as mesmas formas', () => {
    const link = { id: 'plink_x', status: 'ativo', expiraEm: '2026-12-19T23:59:59-03:00', valorCentavos: 100, formas: ['pix', 'cartao'] };
    expect(reaproveitavel(link, { valorCentavos: 100, formas: ['cartao', 'pix'], hoje: '2026-12-16' })).toBe(true);
    expect(reaproveitavel(link, { valorCentavos: 101, formas: ['pix', 'cartao'], hoje: '2026-12-16' })).toBe(false);
    expect(reaproveitavel(link, { valorCentavos: 100, formas: ['pix'], hoje: '2026-12-16' })).toBe(false);
    expect(reaproveitavel(link, { valorCentavos: 100, formas: ['pix', 'cartao'], hoje: '2026-12-20' })).toBe(false);
  });

  it('a parcela da sessão: pelo link gravado; sem ele, a da metadata', () => {
    const t = (id) => ({ id });
    expect(parcelaDoPedido({ porLink: [t('a')], porReferencia: t('b') }).id).toBe('a');
    expect(parcelaDoPedido({ porLink: [t('a'), t('b')] })).toBeNull();
    expect(parcelaDoPedido({ porLink: [], porReferencia: t('c') }).id).toBe('c');
    expect(parcelaDoPedido({})).toBeNull();
  });

  it('o segredo do aviso confere pelo hash', () => {
    expect(pay.segredoConfere(SEGREDO, HASH)).toBe(true);
    expect(pay.segredoConfere('c'.repeat(64), HASH)).toBe(false);
    expect(pay.segredoConfere(undefined, HASH)).toBe(false);
    expect(pay.segredoConfere(SEGREDO, null)).toBe(false);
  });

  it('o endereço do aviso leva o segredo do aviso e, só no preview, o do bypass', () => {
    const req = { headers: { host: 'x.vercel.app' } };
    expect(pay.enderecoDoAviso(req, ACAD, 'seg', { VERCEL_ENV: 'preview', VERCEL_AUTOMATION_BYPASS_SECRET: 'abc' }))
      .toBe(`https://x.vercel.app/api/zap?acao=pay-aviso&academia=${ACAD}&s=seg&x-vercel-protection-bypass=abc`);
    expect(pay.enderecoDoAviso(req, ACAD, 'seg', { VERCEL_ENV: 'production', VERCEL_AUTOMATION_BYPASS_SECRET: 'abc' }))
      .toBe(`https://x.vercel.app/api/zap?acao=pay-aviso&academia=${ACAD}&s=seg`);
  });

  // Paridade com o Receber da tela (receberTitulos) e com as regras: a parcela
  // paga pelo link tem as mesmas chaves no recebimento e o comprovante cabe na
  // lista da regra de stronix_comprovantes. Mudou um lado, muda o outro.
  it('payBaixaParidade: o recebimento e o comprovante têm as chaves das regras', () => {
    const regras = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
    // A lista do hasOnly que começa em `trecho` (o trecho inclui o "hasOnly([").
    const chavesDe = (trecho) => {
      const i = regras.indexOf(trecho) + trecho.indexOf('[');
      return JSON.parse(`${regras.slice(i, regras.indexOf(']', i) + 1)}`.replace(/'/g, '"'));
    };
    const doRecebimento = chavesDe('recebimento.keys().hasOnly([');
    const doComprovante = chavesDe("hasOnly(['tenantId', 'leadId', 'contratoId', 'codigo'");
    const b = baixaDoLink({
      titulo: { id: 't1', ...TITULO },
      link: { id: 'plink_x123456', principalCentavos: 27390, multaCentavos: 548, jurosCentavos: 55, valorCentavos: 27993 },
      pago: { forma: 'Pix', vezesCartao: null, valorCentavos: 27993, data: '2026-12-16', pedidoId: 'cs_test_x123456', linkId: 'plink_x123456' },
      lead: { id: 'l1', ...LEAD }, plano: 'Clube+ Flow', comprovanteId: 'cmp1', tenantId: ACAD, hoje: '2026-12-16', carimbo: 'TS',
    });
    expect(Object.keys(b.tituloPatch.recebimento).sort()).toEqual([...doRecebimento].sort());
    for (const k of Object.keys(b.comprovante)) expect(doComprovante).toContain(k);
    const src = readFileSync(new URL('../../src/lib/financeiro/titulosWrites.js', import.meta.url), 'utf8');
    // As chaves do `comum` do receberTitulos também estão aqui.
    const comum = src.split('const comum = {')[1].split('};')[0];
    for (const k of comum.match(/^\s+(\w+):/gm).map((x) => x.trim().slice(0, -1))) expect(b.tituloPatch.recebimento).toHaveProperty(k);
  });
});

describe('pay-link-criar', () => {
  it('cria o link na Stripe com o valor do dia e grava na parcela', async () => {
    semear();
    const p = stripeFalsa({ 'POST /payment_links': LINK_CRIADO });
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    expect(r.status).toBe(200);
    expect(r.corpo.reaproveitado).toBe(false);
    expect(p.pedidos).toHaveLength(1);
    const enviado = p.pedidos[0];
    expect(enviado).toMatchObject({ url: 'https://api.stripe.com/v1/payment_links', auth: `Bearer ${CHAVE}` });
    expect(enviado.idem).toMatch(/^pay-.+-t1-novo-27993-pix\.cartao$/);
    // 6 dias de atraso: multa de 2% (548) e juros de 1% ao mês pelos dias (55).
    expect(enviado.corpo).toMatchObject({
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'brl',
      'line_items[0][price_data][unit_amount]': '27993',
      'line_items[0][price_data][product_data][name]': 'Parcela 3 de 10 · Clube+ Flow',
      'payment_method_types[0]': 'pix',
      'payment_method_types[1]': 'card',
      'restrictions[completed_sessions][limit]': '1',
      'metadata[tituloId]': 't1',
      'payment_intent_data[metadata][tituloId]': 't1',
      submit_type: 'pay',
    });
    // Nada do aluno vai à Stripe: nem nome, nem CPF, nem telefone.
    expect(JSON.stringify(enviado.corpo)).not.toMatch(/Carla|52998224725|51999887766/);
    const link = ctx.banco.ler(A(COLECOES.titulos, 't1')).pagamentoLink;
    expect(link).toMatchObject({
      id: 'plink_AbCdEf123456', url: 'https://buy.stripe.com/test_AbCdEf123456', expiraEm: '2026-12-19T23:59:59-03:00',
      valorCentavos: 27993, principalCentavos: 27390, multaCentavos: 548, jurosCentavos: 55, formas: ['pix', 'cartao'],
      status: 'ativo', porId: 'g1', porNome: 'Ana Gestora', ambiente: 'teste',
    });
  });

  it('só o Pix: o link sai só com o Pix, e sem CPF no cadastro também sai', async () => {
    semear({ lead: { cpf: null } });
    const p = stripeFalsa({ 'POST /payment_links': LINK_CRIADO });
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, p.opts);
    expect(r.status).toBe(200);
    expect(p.pedidos[0].versao).toBe('2026-12-16.endive');
    expect(p.pedidos[0].corpo['payment_method_types[0]']).toBe('pix');
    expect(p.pedidos[0].corpo['payment_method_types[1]']).toBeUndefined();
  });

  it('pedir de novo no mesmo dia devolve o mesmo link, sem chamar a Stripe', async () => {
    semear();
    const p = stripeFalsa({ 'POST /payment_links': LINK_CRIADO });
    await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    expect(r.corpo.reaproveitado).toBe(true);
    expect(p.pedidos).toHaveLength(1);
  });

  it('outras formas desativam o link de antes antes de criar o novo', async () => {
    semear({ titulo: { pagamentoLink: { id: 'plink_Velho1234567', status: 'ativo', expiraEm: '2026-12-19T23:59:59-03:00', valorCentavos: 27993, formas: ['pix'] } } });
    const p = stripeFalsa({ 'POST /payment_links/plink_Velho1234567': [200, { active: false }], 'POST /payment_links': LINK_CRIADO });
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    expect(r.status).toBe(200);
    expect(p.pedidos.map(rota)).toEqual(['POST /payment_links/plink_Velho1234567', 'POST /payment_links']);
    expect(p.pedidos[0].corpo).toEqual({ active: 'false' });
  });

  it('o link de antes que venceu também é desativado (o da Stripe não vence sozinho)', async () => {
    semear({ titulo: { pagamentoLink: { id: 'plink_Velho1234567', status: 'ativo', expiraEm: '2026-12-12T23:59:59-03:00', valorCentavos: 27993, formas: ['pix', 'cartao'] } } });
    const p = stripeFalsa({ 'POST /payment_links/plink_Velho1234567': [200, { active: false }], 'POST /payment_links': LINK_CRIADO });
    await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    expect(p.pedidos.map(rota)).toEqual(['POST /payment_links/plink_Velho1234567', 'POST /payment_links']);
  });

  it('o link de antes que a Stripe não desativou segura o novo', async () => {
    semear({ titulo: { pagamentoLink: { id: 'plink_Velho1234567', status: 'ativo', expiraEm: '2026-12-19T23:59:59-03:00', valorCentavos: 27993, formas: ['pix'] } } });
    const p = stripeFalsa({ 'POST /payment_links/plink_Velho1234567': [500, {}], 'POST /payment_links': LINK_CRIADO });
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    expect(r.corpo.error).toBe('anterior_preso');
    expect(p.pedidos.map(rota)).toEqual(['POST /payment_links/plink_Velho1234567']);
  });

  it('recusa: academia fora, Pay desligado, sem chave, parcela paga e "Só os dele"', async () => {
    semear({ ligado: false });
    const p = stripeFalsa({ 'POST /payment_links': LINK_CRIADO });
    expect((await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, p.opts)).corpo.error).toBe('desligado');
    semear();
    expect((await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, { env: {} })).corpo.error).toBe('sem_chave');
    semear({ titulo: { status: 'pago' } });
    expect((await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, p.opts)).status).toBe(409);
    semear();
    ctx.quem = SO_OS_DELE;
    ctx.auth = { uid: 'u-outro', tenantId: ACAD };
    expect((await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, p.opts)).corpo.error).toBe('outro_dono');
    ctx.quem = GESTOR;
    ctx.auth = { uid: 'u', tenantId: 'outra-academia' };
    ctx.banco.semear('tenants/outra-academia', { modules: ['faltosos'], integrations: { pay: { ligado: true } } });
    expect((await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, p.opts)).corpo.error).toBe('academia');
    expect(p.pedidos).toHaveLength(0);
  });

  it('a chave recusada pela Stripe diz isso, e a forma desligada na conta também', async () => {
    semear();
    let r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, stripeFalsa({ 'POST /payment_links': [401, {}] }).opts);
    expect(r.corpo.error).toBe('chave_recusada');
    r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, stripeFalsa({ 'POST /payment_links': [400, { error: { code: 'payment_method_unactivated' } }] }).opts);
    expect(r.corpo.error).toBe('forma_desligada');
    r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, stripeFalsa({ 'POST /payment_links': [503, {}] }).opts);
    expect(r.corpo.error).toBe('stripe_fora');
  });

  it('a parcela recebida enquanto a Stripe criava: o link novo é desativado', async () => {
    semear();
    const p = stripeFalsa({
      'POST /payment_links': () => { ctx.banco.semear(A(COLECOES.titulos, 't1'), { ...TITULO, status: 'pago' }); return LINK_CRIADO; },
      'POST /payment_links/plink_AbCdEf123456': [200, { active: false }],
    });
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, p.opts);
    expect(r.corpo.error).toBe('mudou');
    expect(p.pedidos.at(-1)).toMatchObject({ metodo: 'POST', caminho: '/payment_links/plink_AbCdEf123456', corpo: { active: 'false' } });
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).pagamentoLink).toBeUndefined();
  });
});

describe('pay-link-cancelar', () => {
  const ATIVO = { id: 'plink_Ativo1234567', status: 'ativo', expiraEm: '2026-12-19T23:59:59-03:00', valorCentavos: 27993, formas: ['pix'] };

  it('o Receber à mão desativa o link da parcela que já não está em aberto, e só dela', async () => {
    semear({ titulo: { status: 'pago', pagamentoLink: ATIVO } });
    ctx.banco.semear(A(COLECOES.titulos, 't2'), { ...TITULO, pagamentoLink: { ...ATIVO, id: 'plink_Outro1234567' } });
    const p = stripeFalsa({ 'POST /payment_links/plink_Ativo1234567': [200, { active: false }] });
    const r = await chamar('pay-link-cancelar', { tituloIds: ['t1', 't2'], motivo: 'parcela-mudou' }, p.opts);
    expect(r.corpo.cancelados).toEqual(['t1']);
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).pagamentoLink).toMatchObject({ status: 'cancelado', canceladoPor: 'Ana Gestora' });
    expect(ctx.banco.ler(A(COLECOES.titulos, 't2')).pagamentoLink.status).toBe('ativo');
  });

  it('o "Cancelar link" da equipe desativa o ativo da parcela em aberto', async () => {
    semear({ titulo: { pagamentoLink: ATIVO } });
    const p = stripeFalsa({ 'POST /payment_links/plink_Ativo1234567': [200, { active: false }] });
    const r = await chamar('pay-link-cancelar', { tituloIds: ['t1'], motivo: 'equipe' }, p.opts);
    expect(r.corpo.cancelados).toEqual(['t1']);
  });
});

describe('o aviso de sessão paga', () => {
  const LINK = {
    id: 'plink_AbCdEf123456', url: 'https://buy.stripe.com/test_AbCdEf123456', expiraEm: '2026-12-19T23:59:59-03:00',
    valorCentavos: 27993, principalCentavos: 27390, multaCentavos: 548, jurosCentavos: 55, formas: ['pix', 'cartao'], status: 'ativo',
  };
  const CRIADA = Math.floor(AGORA.getTime() / 1000);
  const CARTAO = { type: 'card', card: { brand: 'visa', funding: 'credit', authorization_code: 'a1b2c3', installments: null } };
  const SESSAO = ({ metodo = CARTAO, taxa = 1156, ...extra } = {}) => ({
    object: 'checkout.session', id: 'cs_test_Sessao123456', status: 'complete', payment_status: 'paid', amount_total: 27993,
    payment_link: 'plink_AbCdEf123456', metadata: { tituloId: 't1' }, created: CRIADA,
    payment_intent: {
      id: 'pi_123', metadata: { tituloId: 't1' },
      latest_charge: { id: 'ch_123', created: CRIADA, payment_method_details: metodo, balance_transaction: { id: 'txn_1', fee: taxa } },
    },
    ...extra,
  });
  const EVENTO = { id: 'evt_1', type: 'checkout.session.completed', data: { object: { id: 'cs_test_Sessao123456' } } };
  const LER = 'GET /checkout/sessions/cs_test_Sessao123456';

  // O aviso atrasado (a Stripe repete por 3 dias) não pode dar como paga a
  // parcela cujo dinheiro já voltou para o aluno.
  it('o pagamento já devolvido inteiro não dá baixa', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const s = SESSAO();
    Object.assign(s.payment_intent.latest_charge, { amount_captured: 27993, amount_refunded: 27993 });
    const r = await aviso(EVENTO, stripeFalsa({ [LER]: [200, s] }).opts);
    expect(r.status).toBe(200);
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).status).toBe('aberto');
    expect(lista(COLECOES.comprovantes)).toHaveLength(0);
  });

  it('dá baixa no nome "Stripe": recebimento com a taxa da Stripe, linha do tempo, comprovante e Registro geral', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const p = stripeFalsa({ [LER]: [200, SESSAO()] });
    const r = await aviso(EVENTO, p.opts);
    expect(r).toMatchObject({ status: 200, corpo: { resultado: 'pago' } });
    expect(p.pedidos[0].caminho).toContain('expand[]=payment_intent.latest_charge.balance_transaction');
    const t = ctx.banco.ler(A(COLECOES.titulos, 't1'));
    expect(t.status).toBe('pago');
    expect(t.recebimento).toMatchObject({
      forma: 'Cartão de crédito', vezesCartao: 1, bandeira: 'Visa', autorizacao: 'A1B2C3', nsu: null, data: '2026-12-16',
      porId: 'stripe', porNome: 'Stripe', valorCentavos: 27390, multaCentavos: 548, jurosCentavos: 55, taxaCentavos: 1156, restanteId: null,
    });
    expect(t.pagamentoLink).toMatchObject({ status: 'pago', pedido: { id: 'cs_test_Sessao123456', data: '2026-12-16', forma: 'Cartão de crédito' } });
    const [inter] = lista(COLECOES.interacoes);
    expect(inter).toMatchObject({ leadId: 'l1', type: 'financeiro', tituloId: 't1', consultantName: 'Stripe', via: 'stripe' });
    expect(inter.text).toContain('Pago pelo link de pagamento.');
    const [comp] = lista(COLECOES.comprovantes);
    expect(comp).toMatchObject({ leadId: 'l1', recebidoPorNome: 'Stripe', totalCentavos: 27993, plano: 'Clube+ Flow', status: 'valido' });
    const [reg] = lista(COLECOES.registro);
    expect(reg).toMatchObject({ tipo: 'parcela_recebida', porNome: 'Stripe', porAuthUid: null, origem: 'sistema', leadId: 'l1' });
    // O aviso repetido (ou o async_payment_succeeded da mesma sessão) não grava nada.
    const n = ctx.banco.gravacoes.length;
    const repetido = { ...EVENTO, type: 'checkout.session.async_payment_succeeded' };
    expect((await aviso(repetido, stripeFalsa({ [LER]: [200, SESSAO()] }).opts)).corpo.resultado).toBe('ja');
    expect(ctx.banco.gravacoes.length).toBe(n);
  });

  it('o Pix pago vira recebimento em Pix; o cartão parcelado guarda as vezes', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    let p = stripeFalsa({ [LER]: [200, SESSAO({ metodo: { type: 'pix', pix: {} }, taxa: 333 })] });
    expect((await aviso(EVENTO, p.opts)).corpo.resultado).toBe('pago');
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).recebimento).toMatchObject({ forma: 'Pix', vezesCartao: null, bandeira: null, autorizacao: null, taxaCentavos: 333 });
    ctx.banco.limpar();
    semear({ titulo: { pagamentoLink: LINK } });
    const parcelado = { type: 'card', card: { brand: 'mastercard', funding: 'credit', installments: { plan: { count: 3, interval: 'month', type: 'fixed_count' } } } };
    p = stripeFalsa({ [LER]: [200, SESSAO({ metodo: parcelado })] });
    expect((await aviso(EVENTO, p.opts)).corpo.resultado).toBe('pago');
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).recebimento).toMatchObject({ forma: 'Cartão de crédito', vezesCartao: 3, bandeira: 'Mastercard' });
  });

  it('sem o segredo certo no endereço, nada é lido nem gravado', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const p = stripeFalsa({ [LER]: [200, SESSAO()] });
    expect((await aviso(EVENTO, p.opts, { segredo: 'c'.repeat(64) })).status).toBe(401);
    expect((await aviso(EVENTO, p.opts, { segredo: '' })).status).toBe(401);
    expect(p.pedidos).toHaveLength(0);
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).status).toBe('aberto');
  });

  it('pago por um link antigo da parcela vai para "A conferir"', async () => {
    semear({ titulo: { pagamentoLink: { ...LINK, id: 'plink_Novo12345678' } } });
    const p = stripeFalsa({ [LER]: [200, SESSAO()] });
    expect((await aviso(EVENTO, p.opts)).corpo.resultado).toBe('conferir');
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).pagamentoLink.conferir).toContain('link antigo');
  });

  it('parcela já paga à mão: o link vai para "A conferir", sem segundo recebimento', async () => {
    semear({ titulo: { status: 'pago', recebimento: { porNome: 'Bruno' }, pagamentoLink: { ...LINK, status: 'cancelado' } } });
    const p = stripeFalsa({ [LER]: [200, SESSAO()] });
    expect((await aviso(EVENTO, p.opts)).corpo.resultado).toBe('conferir');
    const t = ctx.banco.ler(A(COLECOES.titulos, 't1'));
    expect(t.recebimento).toEqual({ porNome: 'Bruno' });
    expect(t.pagamentoLink).toMatchObject({ status: 'conferir', conferir: 'A parcela já estava paga quando o aluno pagou o link.', pedido: { id: 'cs_test_Sessao123456' } });
    expect(lista(COLECOES.comprovantes)).toHaveLength(0);
  });

  it('valor que não bate vai para "A conferir"', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const p = stripeFalsa({ [LER]: [200, SESSAO({ amount_total: 100 })] });
    expect((await aviso(EVENTO, p.opts)).corpo.resultado).toBe('conferir');
  });

  it('o corpo do aviso não vale nada sozinho: a sessão não paga na Stripe não dá baixa', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const p = stripeFalsa({ [LER]: [200, SESSAO({ payment_status: 'unpaid' })] });
    expect((await aviso(EVENTO, p.opts)).corpo.ignorado).toBe('nao_pago');
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).status).toBe('aberto');
  });

  it('Stripe fora devolve 502 para ela repetir; academia fora da lista é 404; Pay desligado ignora', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    expect((await aviso(EVENTO, stripeFalsa({ [LER]: [500, {}] }).opts)).status).toBe(502);
    expect((await aviso(EVENTO, stripeFalsa({}).opts, { academia: 'outra' })).status).toBe(404);
    semear({ ligado: false, titulo: { pagamentoLink: LINK } });
    expect((await aviso(EVENTO, stripeFalsa({}).opts)).corpo.ignorado).toBe('desligado');
  });

  it('sessão paga sem parcela achada vai ao Sentry só com o id da sessão', async () => {
    semear();
    const p = stripeFalsa({ [LER]: [200, SESSAO({ payment_link: 'plink_Outro1234567', metadata: { tituloId: 'nao-existe' }, payment_intent: { latest_charge: { payment_method_details: CARTAO } } })] });
    expect((await aviso(EVENTO, p.opts)).corpo.achado).toBe(false);
    expect(ctx.erros).toEqual(['pay-aviso: sessão paga sem parcela (cs_test_Sessao123456)']);
  });
});

describe('Conexões', () => {
  it('ligar confere a chave, cria o webhook com um segredo novo no endereço e guarda só o hash', async () => {
    semear({ ligado: false, pay: { webhookId: null, avisoTokenHash: null } });
    const p = stripeFalsa({ 'GET /payment_links': TESTE_DA_CHAVE, 'POST /webhook_endpoints': [200, { id: 'we_Novo12345', secret: 'whsec_naoguarda' }] });
    const r = await chamar('pay-ligar', {}, p.opts);
    expect(r.corpo).toEqual({ ligado: true, ambiente: 'teste' });
    expect(p.pedidos.map(rota)).toEqual(['GET /payment_links', 'POST /webhook_endpoints']);
    const wh = p.pedidos[1].corpo;
    expect(wh).toMatchObject({
      'enabled_events[0]': 'checkout.session.completed', 'enabled_events[1]': 'checkout.session.async_payment_succeeded', description: 'STRONIX Pay',
    });
    const url = new URL(wh.url);
    expect(`${url.origin}${url.pathname}`).toBe('https://gestao.exemplo.com.br/api/zap');
    expect(url.searchParams.get('acao')).toBe('pay-aviso');
    expect(url.searchParams.get('academia')).toBe(ACAD);
    const segredo = url.searchParams.get('s');
    expect(segredo).toMatch(/^[0-9a-f]{64}$/);
    const gravado = ctx.banco.ler(`tenants/${ACAD}`).integrations.pay;
    expect(gravado).toMatchObject({ ligado: true, ambiente: 'teste', gateway: 'stripe', webhookId: 'we_Novo12345', ligadoPorNome: 'Ana Gestora' });
    expect(gravado.avisoTokenHash).toBe(crypto.createHash('sha256').update(segredo).digest('hex'));
    expect(JSON.stringify(gravado)).not.toContain(segredo);
    expect(JSON.stringify(gravado)).not.toContain('whsec_');
    const s = await chamar('pay-situacao', {}, p.opts);
    expect(s.corpo).toMatchObject({ chave: true, ambiente: 'teste', ligado: true, aviso: true });
    expect(JSON.stringify(s.corpo)).not.toContain('sk_');
  });

  it('ligar de novo troca o webhook antigo', async () => {
    semear({ ligado: true });
    const p = stripeFalsa({ 'GET /payment_links': TESTE_DA_CHAVE, 'DELETE /webhook_endpoints/we_Antigo123': [200, { deleted: true }], 'POST /webhook_endpoints': [200, { id: 'we_Novo12345' }] });
    await chamar('pay-ligar', {}, p.opts);
    expect(p.pedidos.map(rota)).toEqual(['GET /payment_links', 'DELETE /webhook_endpoints/we_Antigo123', 'POST /webhook_endpoints']);
  });

  it('chave recusada pela Stripe não liga', async () => {
    semear({ ligado: false });
    const r = await chamar('pay-ligar', {}, stripeFalsa({ 'GET /payment_links': [401, {}] }).opts);
    expect(r.corpo.error).toBe('chave_recusada');
    expect(ctx.banco.ler(`tenants/${ACAD}`).integrations.pay.ligado).toBe(false);
  });

  it('desligar remove o webhook e apaga o hash do segredo', async () => {
    semear({ ligado: true });
    const p = stripeFalsa({ 'DELETE /webhook_endpoints/we_Antigo123': [200, { deleted: true }] });
    expect((await chamar('pay-desligar', {}, p.opts)).corpo).toEqual({ ligado: false });
    expect(ctx.banco.ler(`tenants/${ACAD}`).integrations.pay).toMatchObject({ ligado: false, webhookId: null, avisoTokenHash: null });
    expect(p.pedidos[0]).toMatchObject({ metodo: 'DELETE', caminho: '/webhook_endpoints/we_Antigo123' });
  });
});

describe('ligação no api/zap.js', () => {
  it('o aviso vai pela query antes do login, e as ações pay-* pelo POST', () => {
    const src = readFileSync(new URL('../zap.js', import.meta.url), 'utf8');
    const aviso = src.indexOf("req.query?.acao === 'pay-aviso') return handlePayAviso(req, res)");
    expect(aviso).toBeGreaterThan(0);
    expect(aviso).toBeLessThan(src.indexOf("if (req.method === 'POST') return handlePost(req, res)"));
    expect(src).toContain("action.startsWith('pay-')) return handlePay(req, res)");
  });
});
