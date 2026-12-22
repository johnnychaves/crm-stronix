import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';

// O STRONIX Pay do lado do servidor (api/_pay.js e api/_asaasPay.js), com o
// Firestore trocado pelo banco em memória (ver _catracaBanco.js) e o Asaas
// trocado por um fetch falso: o link da parcela (a cobrança), o aviso de
// cobrança paga com a baixa no nome "Asaas", o "A conferir" e as recusas.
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
const asaas = await import('../_asaasPay.js');
const { handlePay, handlePayAviso, PAY_ACADEMIAS, COLECOES, formasDoPedido, parcelaDoPedido, baixaDoLink, reaproveitavel } = pay;

const ACAD = PAY_ACADEMIAS[0];
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const lista = (nome) => ctx.banco.listar(`artifacts/${ACAD}/public/data/${nome}`).map((c) => ctx.banco.ler(c));
const CHAVE = `$aact_hmlg_${'MzY4ZTQ1'.repeat(6)}`;
const ENV = { PAY_ASAAS_API_KEY: CHAVE };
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
    integrations: { pay: { ligado, avisoTokenHash: HASH, webhookId: 'wh_Antigo123', ...payExtra } },
  });
  ctx.banco.semear(A(COLECOES.titulos, 't1'), { ...TITULO, ...titulo });
  ctx.banco.semear(A(COLECOES.leads, 'l1'), { ...LEAD, ...lead });
  ctx.banco.semear(A(COLECOES.contratos, 'k1'), { leadId: 'l1', planName: 'Clube+ Flow', value: 2739 });
  ctx.banco.semear(A(COLECOES.config, 'financeiro'), { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 });
}

// O Asaas falso: responde por método e caminho, e guarda os pedidos.
function asaasFalso(respostas) {
  const pedidos = [];
  const fetchImpl = async (url, o) => {
    const caminho = url.replace(/^https:\/\/[^/]+\/v3/, '');
    pedidos.push({ url, metodo: o.method, caminho, corpo: o.body ? JSON.parse(o.body) : null, chave: o.headers.access_token });
    const r = respostas[`${o.method} ${caminho}`] ?? respostas[`${o.method} ${caminho.split('?')[0]}`];
    const [status, dados] = typeof r === 'function' ? r() : (r || [404, { errors: [{ code: 'not_found' }] }]);
    return { ok: status >= 200 && status < 300, status, json: async () => dados };
  };
  return { pedidos, opts: { env: ENV, fetchImpl } };
}

async function chamar(action, corpo = {}, opts) {
  const req = { method: 'POST', headers: { authorization: 'Bearer x', host: 'gestao.exemplo.com.br' }, body: { action, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handlePay(req, res, { opts });
  return saida;
}

async function aviso(corpo, opts, { academia = ACAD, segredo = SEGREDO } = {}) {
  const req = { method: 'POST', headers: { 'asaas-access-token': segredo }, query: { acao: 'pay-aviso', academia }, body: corpo };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handlePayAviso(req, res, { agora: AGORA, opts });
  return saida;
}

const CLIENTE_ACHADO = [200, { data: [{ id: 'cus_Carla12345' }] }];
const COBRANCA_CRIADA = [200, { id: 'pay_AbCdEf123456', invoiceUrl: 'https://sandbox.asaas.com/i/AbCdEf123456', status: 'PENDING' }];

beforeEach(() => {
  ctx.banco.limpar();
  ctx.erros = [];
  ctx.auth = { uid: 'u-gestor', tenantId: ACAD };
  ctx.quem = GESTOR;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
});

describe('_asaasPay', () => {
  it('a chave do sandbox fala com o ambiente de testes, e sem chave nada sai', async () => {
    expect(asaas.configDoAsaas(ENV)).toMatchObject({ ambiente: 'teste', base: 'https://api-sandbox.asaas.com/v3' });
    expect(asaas.configDoAsaas({ PAY_ASAAS_API_KEY: `$aact_prod_${'z9'.repeat(12)}` })).toMatchObject({ ambiente: 'producao', base: 'https://api.asaas.com/v3' });
    expect(asaas.configDoAsaas({})).toBeNull();
    expect(asaas.configDoAsaas({ ASAAS_API_KEY: CHAVE })).toBeNull();
    const r = await asaas.chamarAsaas('GET', '/payments', null, { env: {}, fetchImpl: () => { throw new Error('não devia chamar'); } });
    expect(r).toMatchObject({ ok: false, erro: 'sem_chave' });
  });

  it('o aviso só dá o id da cobrança paga, no formato do Asaas', () => {
    expect(asaas.cobrancaDoAviso({ event: 'PAYMENT_RECEIVED', payment: { id: 'pay_Abc12345678' } })).toBe('pay_Abc12345678');
    expect(asaas.cobrancaDoAviso({ event: 'PAYMENT_CONFIRMED', payment: { id: 'pay_Abc12345678' } })).toBe('pay_Abc12345678');
    expect(asaas.cobrancaDoAviso({ event: 'PAYMENT_CREATED', payment: { id: 'pay_Abc12345678' } })).toBeNull();
    expect(asaas.cobrancaDoAviso({ event: 'PAYMENT_RECEIVED', payment: { id: '../../x' } })).toBeNull();
  });

  it('a frase da recusa sai sem nada com cara de chave', () => {
    expect(asaas.motivoDoAsaas({ errors: [{ code: 'invalid_access_token', description: 'A chave de API fornecida é inválida' }] }))
      .toBe('invalid_access_token: A chave de API fornecida é inválida');
    expect(asaas.motivoDoAsaas({ errors: [{ description: `chave ${CHAVE} ruim` }] })).toBe('chave [chave] ruim');
    expect(asaas.motivoDoAsaas(null)).toBeNull();
  });
});

describe('contas puras', () => {
  it('formas: só Pix e cartão, sem repetir, na ordem da casa', () => {
    expect(formasDoPedido(['cartao', 'pix', 'pix'])).toEqual(['pix', 'cartao']);
    expect(formasDoPedido(['boleto'])).toEqual([]);
    expect(formasDoPedido('pix')).toEqual([]);
  });

  it('reaproveita só o link ativo, no prazo, com o mesmo valor e as mesmas formas', () => {
    const link = { id: 'pay_x', status: 'ativo', expiraEm: '2026-12-19T23:59:59-03:00', valorCentavos: 100, formas: ['pix', 'cartao'] };
    expect(reaproveitavel(link, { valorCentavos: 100, formas: ['cartao', 'pix'], hoje: '2026-12-16' })).toBe(true);
    expect(reaproveitavel(link, { valorCentavos: 101, formas: ['pix', 'cartao'], hoje: '2026-12-16' })).toBe(false);
    expect(reaproveitavel(link, { valorCentavos: 100, formas: ['pix'], hoje: '2026-12-16' })).toBe(false);
    expect(reaproveitavel(link, { valorCentavos: 100, formas: ['pix', 'cartao'], hoje: '2026-12-20' })).toBe(false);
  });

  it('a parcela da cobrança: pelo link gravado; sem ele, a do externalReference', () => {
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

  it('o endereço do aviso leva o segredo do bypass só no preview', () => {
    const req = { headers: { host: 'x.vercel.app' } };
    expect(pay.enderecoDoAviso(req, ACAD, { VERCEL_ENV: 'preview', VERCEL_AUTOMATION_BYPASS_SECRET: 'abc' }))
      .toBe(`https://x.vercel.app/api/zap?acao=pay-aviso&academia=${ACAD}&x-vercel-protection-bypass=abc`);
    expect(pay.enderecoDoAviso(req, ACAD, { VERCEL_ENV: 'production', VERCEL_AUTOMATION_BYPASS_SECRET: 'abc' }))
      .toBe(`https://x.vercel.app/api/zap?acao=pay-aviso&academia=${ACAD}`);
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
      link: { id: 'pay_x123456', principalCentavos: 27390, multaCentavos: 548, jurosCentavos: 55, valorCentavos: 27993 },
      pago: { forma: 'Pix', vezesCartao: null, valorCentavos: 27993, data: '2026-12-16', pedidoId: 'pay_x123456' },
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
  it('cria a cobrança no Asaas com o valor do dia e grava na parcela', async () => {
    semear();
    const p = asaasFalso({ 'GET /customers': CLIENTE_ACHADO, 'POST /payments': COBRANCA_CRIADA });
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    expect(r.status).toBe(200);
    expect(r.corpo.reaproveitado).toBe(false);
    expect(p.pedidos[0]).toMatchObject({ metodo: 'GET', caminho: '/customers?cpfCnpj=52998224725&limit=1', chave: CHAVE });
    const enviado = p.pedidos[1];
    expect(enviado.url).toBe('https://api-sandbox.asaas.com/v3/payments');
    // 6 dias de atraso: multa de 2% (548) e juros de 1% ao mês pelos dias (55).
    expect(enviado.corpo).toEqual({
      customer: 'cus_Carla12345', billingType: 'UNDEFINED', value: 279.93, dueDate: '2026-12-19',
      description: 'Parcela 3 de 10 · Clube+ Flow', externalReference: 't1', fine: { value: 0 }, interest: { value: 0 },
    });
    const link = ctx.banco.ler(A(COLECOES.titulos, 't1')).pagamentoLink;
    expect(link).toMatchObject({
      id: 'pay_AbCdEf123456', url: 'https://sandbox.asaas.com/i/AbCdEf123456', expiraEm: '2026-12-19T23:59:59-03:00',
      valorCentavos: 27993, principalCentavos: 27390, multaCentavos: 548, jurosCentavos: 55, formas: ['pix', 'cartao'],
      status: 'ativo', porId: 'g1', porNome: 'Ana Gestora', ambiente: 'teste',
    });
  });

  it('cliente novo no Asaas: criado com o CPF de quem paga e sem as notificações do Asaas', async () => {
    semear();
    const p = asaasFalso({ 'GET /customers': [200, { data: [] }], 'POST /customers': [200, { id: 'cus_Novo1234567' }], 'POST /payments': COBRANCA_CRIADA });
    await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, p.opts);
    expect(p.pedidos[1].corpo).toEqual({
      name: 'Carla Menezes', cpfCnpj: '52998224725', notificationDisabled: true, email: 'carla@exemplo.com', mobilePhone: '51999887766',
    });
    expect(p.pedidos[2].corpo).toMatchObject({ customer: 'cus_Novo1234567', billingType: 'PIX' });
  });

  it('sem CPF de quem paga não chama o Asaas', async () => {
    semear({ lead: { cpf: null } });
    const p = asaasFalso({});
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, p.opts);
    expect(r.corpo.error).toBe('sem_cpf');
    expect(p.pedidos).toHaveLength(0);
  });

  it('pedir de novo no mesmo dia devolve o mesmo link, sem chamar o Asaas', async () => {
    semear();
    const p = asaasFalso({ 'GET /customers': CLIENTE_ACHADO, 'POST /payments': COBRANCA_CRIADA });
    await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    expect(r.corpo.reaproveitado).toBe(true);
    expect(p.pedidos).toHaveLength(2);
  });

  it('outras formas cancelam a cobrança de antes antes de criar a nova', async () => {
    semear({ titulo: { pagamentoLink: { id: 'pay_Velho1234567', status: 'ativo', expiraEm: '2026-12-19T23:59:59-03:00', valorCentavos: 27993, formas: ['pix'] } } });
    const p = asaasFalso({ 'GET /customers': CLIENTE_ACHADO, 'DELETE /payments/pay_Velho1234567': [200, { deleted: true }], 'POST /payments': COBRANCA_CRIADA });
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    expect(r.status).toBe(200);
    expect(p.pedidos.map((x) => `${x.metodo} ${x.caminho.split('?')[0]}`)).toEqual(['GET /customers', 'DELETE /payments/pay_Velho1234567', 'POST /payments']);
  });

  it('recusa: academia fora, Pay desligado, sem chave, parcela paga e "Só os dele"', async () => {
    semear({ ligado: false });
    const p = asaasFalso({ 'GET /customers': CLIENTE_ACHADO, 'POST /payments': COBRANCA_CRIADA });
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

  it('a chave recusada pelo Asaas diz isso', async () => {
    semear();
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, asaasFalso({ 'GET /customers': [401, {}] }).opts);
    expect(r.corpo.error).toBe('chave_recusada');
  });

  it('a parcela recebida enquanto o Asaas criava: a cobrança nova é cancelada', async () => {
    semear();
    const p = asaasFalso({
      'GET /customers': CLIENTE_ACHADO,
      'POST /payments': () => { ctx.banco.semear(A(COLECOES.titulos, 't1'), { ...TITULO, status: 'pago' }); return COBRANCA_CRIADA; },
      'DELETE /payments/pay_AbCdEf123456': [200, { deleted: true }],
    });
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, p.opts);
    expect(r.corpo.error).toBe('mudou');
    expect(p.pedidos.at(-1)).toMatchObject({ metodo: 'DELETE', caminho: '/payments/pay_AbCdEf123456' });
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).pagamentoLink).toBeUndefined();
  });
});

describe('pay-link-cancelar', () => {
  const ATIVO = { id: 'pay_Ativo1234567', status: 'ativo', expiraEm: '2026-12-19T23:59:59-03:00', valorCentavos: 27993, formas: ['pix'] };

  it('o Receber à mão cancela o link da parcela que já não está em aberto, e só dela', async () => {
    semear({ titulo: { status: 'pago', pagamentoLink: ATIVO } });
    ctx.banco.semear(A(COLECOES.titulos, 't2'), { ...TITULO, pagamentoLink: { ...ATIVO, id: 'pay_Outro1234567' } });
    const p = asaasFalso({ 'DELETE /payments/pay_Ativo1234567': [200, { deleted: true }] });
    const r = await chamar('pay-link-cancelar', { tituloIds: ['t1', 't2'], motivo: 'parcela-mudou' }, p.opts);
    expect(r.corpo.cancelados).toEqual(['t1']);
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).pagamentoLink).toMatchObject({ status: 'cancelado', canceladoPor: 'Ana Gestora' });
    expect(ctx.banco.ler(A(COLECOES.titulos, 't2')).pagamentoLink.status).toBe('ativo');
  });

  it('o "Cancelar link" da equipe cancela o ativo da parcela em aberto', async () => {
    semear({ titulo: { pagamentoLink: ATIVO } });
    const p = asaasFalso({ 'DELETE /payments/pay_Ativo1234567': [200, { deleted: true }] });
    const r = await chamar('pay-link-cancelar', { tituloIds: ['t1'], motivo: 'equipe' }, p.opts);
    expect(r.corpo.cancelados).toEqual(['t1']);
  });
});

describe('o aviso de cobrança paga', () => {
  const LINK = {
    id: 'pay_AbCdEf123456', url: 'https://sandbox.asaas.com/i/AbCdEf123456', expiraEm: '2026-12-19T23:59:59-03:00',
    valorCentavos: 27993, principalCentavos: 27390, multaCentavos: 548, jurosCentavos: 55, formas: ['pix', 'cartao'], status: 'ativo',
  };
  const COBRANCA = (extra = {}) => ({
    object: 'payment', id: 'pay_AbCdEf123456', status: 'CONFIRMED', billingType: 'CREDIT_CARD', value: 279.93, netValue: 271.04,
    externalReference: 't1', confirmedDate: '2026-12-16', clientPaymentDate: '2026-12-16', installmentNumber: null,
    creditCard: { creditCardBrand: 'VISA', creditCardNumber: '1234' },
    ...extra,
  });
  const EVENTO = { id: 'evt_1', event: 'PAYMENT_CONFIRMED', payment: { id: 'pay_AbCdEf123456', status: 'CONFIRMED' } };
  const LER = 'GET /payments/pay_AbCdEf123456';

  it('dá baixa no nome "Asaas": recebimento com a taxa do Asaas, linha do tempo, comprovante e Registro geral', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const p = asaasFalso({ [LER]: [200, COBRANCA()] });
    const r = await aviso(EVENTO, p.opts);
    expect(r).toMatchObject({ status: 200, corpo: { resultado: 'pago' } });
    const t = ctx.banco.ler(A(COLECOES.titulos, 't1'));
    expect(t.status).toBe('pago');
    expect(t.recebimento).toMatchObject({
      forma: 'Cartão de crédito', vezesCartao: 1, bandeira: 'Visa', autorizacao: null, nsu: null, data: '2026-12-16',
      porId: 'asaas', porNome: 'Asaas', valorCentavos: 27390, multaCentavos: 548, jurosCentavos: 55, taxaCentavos: 889, restanteId: null,
    });
    expect(t.pagamentoLink).toMatchObject({ status: 'pago', pedido: { id: 'pay_AbCdEf123456', data: '2026-12-16', forma: 'Cartão de crédito' } });
    const [inter] = lista(COLECOES.interacoes);
    expect(inter).toMatchObject({ leadId: 'l1', type: 'financeiro', tituloId: 't1', consultantName: 'Asaas', via: 'asaas' });
    expect(inter.text).toContain('Pago pelo link de pagamento.');
    const [comp] = lista(COLECOES.comprovantes);
    expect(comp).toMatchObject({ leadId: 'l1', recebidoPorNome: 'Asaas', totalCentavos: 27993, plano: 'Clube+ Flow', status: 'valido' });
    const [reg] = lista(COLECOES.registro);
    expect(reg).toMatchObject({ tipo: 'parcela_recebida', porNome: 'Asaas', porAuthUid: null, origem: 'sistema', leadId: 'l1' });
    // O "recebido" que chega depois para o mesmo cartão não grava nada.
    const n = ctx.banco.gravacoes.length;
    expect((await aviso({ ...EVENTO, event: 'PAYMENT_RECEIVED' }, asaasFalso({ [LER]: [200, COBRANCA({ status: 'RECEIVED' })] }).opts)).corpo.resultado).toBe('ja');
    expect(ctx.banco.gravacoes.length).toBe(n);
  });

  it('o Pix recebido vira recebimento em Pix', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const p = asaasFalso({ [LER]: [200, COBRANCA({ status: 'RECEIVED', billingType: 'PIX', creditCard: null, netValue: 278.94 })] });
    expect((await aviso({ ...EVENTO, event: 'PAYMENT_RECEIVED' }, p.opts)).corpo.resultado).toBe('pago');
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).recebimento).toMatchObject({ forma: 'Pix', vezesCartao: null, bandeira: null, taxaCentavos: 99 });
  });

  it('sem o segredo certo no cabeçalho, nada é lido nem gravado', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const p = asaasFalso({ [LER]: [200, COBRANCA()] });
    expect((await aviso(EVENTO, p.opts, { segredo: 'c'.repeat(64) })).status).toBe(401);
    expect((await aviso(EVENTO, p.opts, { segredo: '' })).status).toBe(401);
    expect(p.pedidos).toHaveLength(0);
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).status).toBe('aberto');
  });

  it('pago por um link antigo da parcela vai para "A conferir"', async () => {
    semear({ titulo: { pagamentoLink: { ...LINK, id: 'pay_Novo12345678' } } });
    const p = asaasFalso({ [LER]: [200, COBRANCA()] });
    expect((await aviso(EVENTO, p.opts)).corpo.resultado).toBe('conferir');
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).pagamentoLink.conferir).toContain('link antigo');
  });

  it('parcela já paga à mão: o link vai para "A conferir", sem segundo recebimento', async () => {
    semear({ titulo: { status: 'pago', recebimento: { porNome: 'Bruno' }, pagamentoLink: { ...LINK, status: 'cancelado' } } });
    const p = asaasFalso({ [LER]: [200, COBRANCA()] });
    expect((await aviso(EVENTO, p.opts)).corpo.resultado).toBe('conferir');
    const t = ctx.banco.ler(A(COLECOES.titulos, 't1'));
    expect(t.recebimento).toEqual({ porNome: 'Bruno' });
    expect(t.pagamentoLink).toMatchObject({ status: 'conferir', conferir: 'A parcela já estava paga quando o aluno pagou o link.', pedido: { id: 'pay_AbCdEf123456' } });
    expect(lista(COLECOES.comprovantes)).toHaveLength(0);
  });

  it('valor que não bate vai para "A conferir"', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const p = asaasFalso({ [LER]: [200, COBRANCA({ value: 1 })] });
    expect((await aviso(EVENTO, p.opts)).corpo.resultado).toBe('conferir');
  });

  it('o corpo do aviso não vale nada sozinho: a cobrança não paga no Asaas não dá baixa', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const p = asaasFalso({ [LER]: [200, COBRANCA({ status: 'PENDING' })] });
    expect((await aviso(EVENTO, p.opts)).corpo.ignorado).toBe('nao_pago');
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).status).toBe('aberto');
  });

  it('Asaas fora devolve 502 para ele repetir; academia fora da lista é 404; Pay desligado ignora', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    expect((await aviso(EVENTO, asaasFalso({ [LER]: [500, {}] }).opts)).status).toBe(502);
    expect((await aviso(EVENTO, asaasFalso({}).opts, { academia: 'outra' })).status).toBe(404);
    semear({ ligado: false, titulo: { pagamentoLink: LINK } });
    expect((await aviso(EVENTO, asaasFalso({}).opts)).corpo.ignorado).toBe('desligado');
  });

  it('cobrança paga sem parcela achada vai ao Sentry só com o id da cobrança', async () => {
    semear();
    const p = asaasFalso({ [LER]: [200, COBRANCA({ externalReference: 'nao-existe' })] });
    expect((await aviso(EVENTO, p.opts)).corpo.achado).toBe(false);
    expect(ctx.erros).toEqual(['pay-aviso: cobrança paga sem parcela (pay_AbCdEf123456)']);
  });
});

describe('Conexões', () => {
  it('ligar confere a chave, cria o webhook com um segredo novo e guarda só o hash', async () => {
    semear({ ligado: false, pay: { webhookId: null, avisoTokenHash: null } });
    const p = asaasFalso({ 'GET /customers': [200, { data: [] }], 'POST /webhooks': [200, { id: 'wh_Novo12345' }] });
    const r = await chamar('pay-ligar', {}, p.opts);
    expect(r.corpo).toEqual({ ligado: true, ambiente: 'teste' });
    const wh = p.pedidos[1].corpo;
    expect(wh).toMatchObject({
      name: 'STRONIX Pay', url: `https://gestao.exemplo.com.br/api/zap?acao=pay-aviso&academia=${ACAD}`, email: 'ana@exemplo.com',
      enabled: true, interrupted: false, sendType: 'SEQUENTIALLY', events: ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'],
    });
    expect(wh.authToken).toMatch(/^[0-9a-f]{64}$/);
    const gravado = ctx.banco.ler(`tenants/${ACAD}`).integrations.pay;
    expect(gravado).toMatchObject({ ligado: true, ambiente: 'teste', webhookId: 'wh_Novo12345', ligadoPorNome: 'Ana Gestora' });
    expect(gravado.avisoTokenHash).toBe(crypto.createHash('sha256').update(wh.authToken).digest('hex'));
    expect(JSON.stringify(gravado)).not.toContain(wh.authToken);
    const s = await chamar('pay-situacao', {}, p.opts);
    expect(s.corpo).toMatchObject({ chave: true, ambiente: 'teste', ligado: true, aviso: true });
    expect(JSON.stringify(s.corpo)).not.toContain('aact');
  });

  it('ligar de novo troca o webhook antigo', async () => {
    semear({ ligado: true });
    const p = asaasFalso({ 'GET /customers': [200, { data: [] }], 'DELETE /webhooks/wh_Antigo123': [200, {}], 'POST /webhooks': [200, { id: 'wh_Novo12345' }] });
    await chamar('pay-ligar', {}, p.opts);
    expect(p.pedidos.map((x) => `${x.metodo} ${x.caminho.split('?')[0]}`)).toEqual(['GET /customers', 'DELETE /webhooks/wh_Antigo123', 'POST /webhooks']);
  });

  it('chave recusada pelo Asaas não liga', async () => {
    semear({ ligado: false });
    const r = await chamar('pay-ligar', {}, asaasFalso({ 'GET /customers': [401, {}] }).opts);
    expect(r.corpo.error).toBe('chave_recusada');
    expect(ctx.banco.ler(`tenants/${ACAD}`).integrations.pay.ligado).toBe(false);
  });

  it('desligar remove o webhook e apaga o hash do segredo', async () => {
    semear({ ligado: true });
    const p = asaasFalso({ 'DELETE /webhooks/wh_Antigo123': [200, {}] });
    expect((await chamar('pay-desligar', {}, p.opts)).corpo).toEqual({ ligado: false });
    expect(ctx.banco.ler(`tenants/${ACAD}`).integrations.pay).toMatchObject({ ligado: false, webhookId: null, avisoTokenHash: null });
    expect(p.pedidos[0]).toMatchObject({ metodo: 'DELETE', caminho: '/webhooks/wh_Antigo123' });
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
