import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

// O STRONIX Pay do lado do servidor (api/_pay.js e api/_pagarme.js), com o
// Firestore trocado pelo banco em memória (ver _catracaBanco.js) e o Pagar.me
// trocado por um fetch falso: o link da parcela, o aviso de pedido pago com a
// baixa no nome "Pagar.me", o "A conferir" e as recusas.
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
const pagarme = await import('../_pagarme.js');
const { handlePay, handlePayAviso, PAY_ACADEMIAS, COLECOES, formasDoPedido, parcelaDoPedido, baixaDoLink, reaproveitavel } = pay;

const ACAD = PAY_ACADEMIAS[0];
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const lista = (nome) => ctx.banco.listar(`artifacts/${ACAD}/public/data/${nome}`).map((c) => ctx.banco.ler(c));
const ENV = { PAGARME_SECRET_KEY: `sk_test_${'a1b2c3d4'.repeat(4)}` };
const AGORA = new Date('2026-12-16T15:00:00Z'); // 12h em Brasília
const GESTOR = { pode: true, gestor: true, membro: { id: 'g1', role: 'admin', name: 'Ana Gestora' } };
const SO_OS_DELE = { pode: false, gestor: false, membro: { id: 'c1', role: 'consultor', name: 'Bruno', acesso: { permissoes: ['fin.receber'], alcance: { financeiro: 'meu' } } } };

const TITULO = {
  tenantId: ACAD, leadId: 'l1', contratoId: 'k1', rotulo: 'Parcela 3 de 10', ordem: 2, valorCentavos: 27390,
  vencimento: '2026-12-10', status: 'aberto', donoAuthUid: 'u-dono', criadoPorId: 'g1', criadoPorNome: 'Ana Gestora',
};
const LEAD = { name: 'Carla Menezes', whatsapp: '51999887766', cpf: '52998224725', email: 'carla@exemplo.com', consultantId: 'c1', consultantAuthUid: 'u-dono' };

function semear({ ligado = true, titulo = {}, modulos = ['faltosos'] } = {}) {
  ctx.banco.semear(`tenants/${ACAD}`, {
    modules: modulos, displayName: 'STRONIX Academia', settings: { logoUrl: 'https://x/logo.png', accentColor: '#2B59FF' },
    integrations: { pay: { ligado } },
  });
  ctx.banco.semear(A(COLECOES.titulos, 't1'), { ...TITULO, ...titulo });
  ctx.banco.semear(A(COLECOES.leads, 'l1'), LEAD);
  ctx.banco.semear(A(COLECOES.contratos, 'k1'), { leadId: 'l1', planName: 'Clube+ Flow', value: 2739 });
  ctx.banco.semear(A(COLECOES.config, 'financeiro'), { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 });
}

// O Pagar.me falso: responde por método e caminho, e guarda os pedidos.
function pagarmeFalso(respostas) {
  const pedidos = [];
  const fetchImpl = async (url, o) => {
    const caminho = url.replace(/^https:\/\/[^/]+\/core\/v5/, '');
    pedidos.push({ url, metodo: o.method, caminho, corpo: o.body ? JSON.parse(o.body) : null, auth: o.headers.Authorization });
    const r = respostas[`${o.method} ${caminho}`] ?? respostas[`${o.method} ${caminho.split('?')[0]}`];
    const [status, dados] = typeof r === 'function' ? r() : (r || [404, { message: 'not found' }]);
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

async function aviso(corpo, opts, academia = ACAD) {
  const req = { method: 'POST', headers: {}, query: { acao: 'pay-aviso', academia }, body: corpo };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handlePayAviso(req, res, { agora: AGORA, opts });
  return saida;
}

const LINK_CRIADO = [200, { id: 'pl_AbCdEf123456', url: 'https://payment-link.pagar.me/pl_AbCdEf123456' }];

beforeEach(() => {
  ctx.banco.limpar();
  ctx.erros = [];
  ctx.auth = { uid: 'u-gestor', tenantId: ACAD };
  ctx.quem = GESTOR;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
});

describe('_pagarme', () => {
  it('a chave de teste fala com o ambiente de testes, e sem chave nada sai', async () => {
    expect(pagarme.configDoPagarme(ENV)).toMatchObject({ ambiente: 'teste', base: 'https://sdx-api.pagar.me/core/v5' });
    expect(pagarme.configDoPagarme({ PAGARME_SECRET_KEY: `sk_${'z9'.repeat(10)}` })).toMatchObject({ ambiente: 'producao', base: 'https://api.pagar.me/core/v5' });
    expect(pagarme.configDoPagarme({})).toBeNull();
    const r = await pagarme.chamarPagarme('GET', '/orders', null, { env: {}, fetchImpl: () => { throw new Error('não devia chamar'); } });
    expect(r).toMatchObject({ ok: false, erro: 'sem_chave' });
  });

  it('o aviso só dá o id do pedido pago, no formato do Pagar.me', () => {
    expect(pagarme.pedidoDoAviso({ type: 'order.paid', data: { id: 'or_Abc12345678' } })).toBe('or_Abc12345678');
    expect(pagarme.pedidoDoAviso({ type: 'charge.paid', data: { id: 'ch_x', order: { id: 'or_Abc12345678' } } })).toBe('or_Abc12345678');
    expect(pagarme.pedidoDoAviso({ type: 'order.created', data: { id: 'or_Abc12345678' } })).toBeNull();
    expect(pagarme.pedidoDoAviso({ type: 'order.paid', data: { id: '../../x' } })).toBeNull();
  });
});

describe('contas puras', () => {
  it('formas: só Pix e cartão, sem repetir, na ordem da casa', () => {
    expect(formasDoPedido(['cartao', 'pix', 'pix'])).toEqual(['pix', 'cartao']);
    expect(formasDoPedido(['boleto'])).toEqual([]);
    expect(formasDoPedido('pix')).toEqual([]);
  });

  it('reaproveita só o link ativo, no prazo, com o mesmo valor e as mesmas formas', () => {
    const link = { id: 'pl_x', status: 'ativo', expiraEm: '2026-12-19T23:59:59-03:00', valorCentavos: 100, formas: ['pix', 'cartao'] };
    expect(reaproveitavel(link, { valorCentavos: 100, formas: ['cartao', 'pix'], hoje: '2026-12-16' })).toBe(true);
    expect(reaproveitavel(link, { valorCentavos: 101, formas: ['pix', 'cartao'], hoje: '2026-12-16' })).toBe(false);
    expect(reaproveitavel(link, { valorCentavos: 100, formas: ['pix'], hoje: '2026-12-16' })).toBe(false);
    expect(reaproveitavel(link, { valorCentavos: 100, formas: ['pix', 'cartao'], hoje: '2026-12-20' })).toBe(false);
  });

  it('a parcela do pedido: pelo link citado; sem ele, a única do cliente com link do mesmo valor', () => {
    const t = (id, link) => ({ id, pagamentoLink: link });
    const pago = { valorCentavos: 500 };
    expect(parcelaDoPedido({ porLink: [t('a')], pago }).id).toBe('a');
    expect(parcelaDoPedido({ porLink: [t('a'), t('b')], pago })).toBeNull();
    const doLead = [t('a', { id: 'pl_1', status: 'ativo', valorCentavos: 500 }), t('b', { id: 'pl_2', status: 'ativo', valorCentavos: 900 }), t('c')];
    expect(parcelaDoPedido({ doLead, pago }).id).toBe('a');
    expect(parcelaDoPedido({ doLead: [...doLead, t('d', { id: 'pl_3', status: 'ativo', valorCentavos: 500 })], pago })).toBeNull();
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
      link: { id: 'pl_x', principalCentavos: 27390, multaCentavos: 548, jurosCentavos: 55, valorCentavos: 27993 },
      pago: { forma: 'Pix', vezesCartao: null, valorCentavos: 27993, data: '2026-12-16', pedidoId: 'or_x' },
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
  it('cria o link no Pagar.me com o valor do dia e grava na parcela', async () => {
    semear();
    const p = pagarmeFalso({ 'POST /paymentlinks': LINK_CRIADO });
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    expect(r.status).toBe(200);
    expect(r.corpo.reaproveitado).toBe(false);
    const enviado = p.pedidos[0];
    expect(enviado.auth).toBe(`Basic ${Buffer.from(`${ENV.PAGARME_SECRET_KEY}:`).toString('base64')}`);
    expect(enviado.url).toBe('https://sdx-api.pagar.me/core/v5/paymentlinks');
    // 6 dias de atraso: multa de 2% (548) e juros de 1% ao mês pelos dias (55).
    expect(enviado.corpo.cart_settings.items[0]).toMatchObject({ amount: 27993, name: 'Parcela 3 de 10 · Clube+ Flow' });
    expect(enviado.corpo.expires_at).toBe('2026-12-19T23:59:59-03:00');
    expect(enviado.corpo.customer_settings.customer).toMatchObject({ code: 'l1', document: '52998224725', name: 'Carla Menezes' });
    const link = ctx.banco.ler(A(COLECOES.titulos, 't1')).pagamentoLink;
    expect(link).toMatchObject({
      id: 'pl_AbCdEf123456', url: 'https://payment-link.pagar.me/pl_AbCdEf123456', expiraEm: '2026-12-19T23:59:59-03:00',
      valorCentavos: 27993, principalCentavos: 27390, multaCentavos: 548, jurosCentavos: 55, formas: ['pix', 'cartao'],
      status: 'ativo', porId: 'g1', porNome: 'Ana Gestora', ambiente: 'teste',
    });
  });

  it('pedir de novo no mesmo dia devolve o mesmo link, sem chamar o Pagar.me', async () => {
    semear();
    const p = pagarmeFalso({ 'POST /paymentlinks': LINK_CRIADO });
    await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    expect(r.corpo.reaproveitado).toBe(true);
    expect(p.pedidos).toHaveLength(1);
  });

  it('outras formas cancelam o link de antes antes de criar o novo', async () => {
    semear({ titulo: { pagamentoLink: { id: 'pl_Velho1234567', status: 'ativo', expiraEm: '2026-12-19T23:59:59-03:00', valorCentavos: 27993, formas: ['pix'] } } });
    const p = pagarmeFalso({ 'PATCH /paymentlinks/pl_Velho1234567/cancel': [200, {}], 'POST /paymentlinks': LINK_CRIADO });
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix', 'cartao'] }, p.opts);
    expect(r.status).toBe(200);
    expect(p.pedidos.map((x) => `${x.metodo} ${x.caminho}`)).toEqual(['PATCH /paymentlinks/pl_Velho1234567/cancel', 'POST /paymentlinks']);
  });

  it('recusa: academia fora, Pay desligado, sem chave, parcela paga e "Só os dele"', async () => {
    semear({ ligado: false });
    const p = pagarmeFalso({ 'POST /paymentlinks': LINK_CRIADO });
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

  it('a parcela recebida enquanto o Pagar.me criava: o link novo é cancelado', async () => {
    semear();
    const p = pagarmeFalso({
      'POST /paymentlinks': () => { ctx.banco.semear(A(COLECOES.titulos, 't1'), { ...TITULO, status: 'pago' }); return LINK_CRIADO; },
      'PATCH /paymentlinks/pl_AbCdEf123456/cancel': [200, {}],
    });
    const r = await chamar('pay-link-criar', { tituloId: 't1', formas: ['pix'] }, p.opts);
    expect(r.corpo.error).toBe('mudou');
    expect(p.pedidos.at(-1).caminho).toBe('/paymentlinks/pl_AbCdEf123456/cancel');
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).pagamentoLink).toBeUndefined();
  });
});

describe('pay-link-cancelar', () => {
  const ATIVO = { id: 'pl_Ativo1234567', status: 'ativo', expiraEm: '2026-12-19T23:59:59-03:00', valorCentavos: 27993, formas: ['pix'] };

  it('o Receber à mão cancela o link da parcela que já não está em aberto, e só dela', async () => {
    semear({ titulo: { status: 'pago', pagamentoLink: ATIVO } });
    ctx.banco.semear(A(COLECOES.titulos, 't2'), { ...TITULO, pagamentoLink: { ...ATIVO, id: 'pl_Outro1234567' } });
    const p = pagarmeFalso({ 'PATCH /paymentlinks/pl_Ativo1234567/cancel': [200, {}] });
    const r = await chamar('pay-link-cancelar', { tituloIds: ['t1', 't2'], motivo: 'parcela-mudou' }, p.opts);
    expect(r.corpo.cancelados).toEqual(['t1']);
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).pagamentoLink).toMatchObject({ status: 'cancelado', canceladoPor: 'Ana Gestora' });
    expect(ctx.banco.ler(A(COLECOES.titulos, 't2')).pagamentoLink.status).toBe('ativo');
  });

  it('o "Cancelar link" da equipe cancela o ativo da parcela em aberto', async () => {
    semear({ titulo: { pagamentoLink: ATIVO } });
    const p = pagarmeFalso({ 'PATCH /paymentlinks/pl_Ativo1234567/cancel': [200, {}] });
    const r = await chamar('pay-link-cancelar', { tituloIds: ['t1'], motivo: 'equipe' }, p.opts);
    expect(r.corpo.cancelados).toEqual(['t1']);
  });
});

describe('o aviso de pedido pago', () => {
  const LINK = {
    id: 'pl_AbCdEf123456', url: 'https://payment-link.pagar.me/pl_AbCdEf123456', expiraEm: '2026-12-19T23:59:59-03:00',
    valorCentavos: 27993, principalCentavos: 27390, multaCentavos: 548, jurosCentavos: 55, formas: ['pix', 'cartao'], status: 'ativo',
  };
  const PEDIDO = (extra = {}) => ({
    id: 'or_Pedido123456', status: 'paid', customer: { code: 'l1' },
    charges: [{
      id: 'ch_1', status: 'paid', payment_method: 'credit_card', amount: 27993, paid_at: '2026-12-16T14:30:00Z',
      last_transaction: { transaction_type: 'credit_card', installments: 1, acquirer_auth_code: '123456', acquirer_nsu: '999', card: { brand: 'visa' }, metadata: { origem: 'pl_AbCdEf123456' } },
    }],
    ...extra,
  });
  const EVENTO = { type: 'order.paid', data: { id: 'or_Pedido123456', status: 'paid' } };

  it('dá baixa no nome "Pagar.me": recebimento, linha do tempo, comprovante e Registro geral', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const p = pagarmeFalso({ 'GET /orders/or_Pedido123456': [200, PEDIDO()] });
    const r = await aviso(EVENTO, p.opts);
    expect(r).toMatchObject({ status: 200, corpo: { resultado: 'pago' } });
    const t = ctx.banco.ler(A(COLECOES.titulos, 't1'));
    expect(t.status).toBe('pago');
    expect(t.recebimento).toMatchObject({
      forma: 'Cartão de crédito', vezesCartao: 1, bandeira: 'Visa', autorizacao: '123456', nsu: '999', data: '2026-12-16',
      porId: 'pagarme', porNome: 'Pagar.me', valorCentavos: 27390, multaCentavos: 548, jurosCentavos: 55, restanteId: null,
    });
    expect(t.pagamentoLink).toMatchObject({ status: 'pago', pedido: { id: 'or_Pedido123456', data: '2026-12-16', forma: 'Cartão de crédito' } });
    const [inter] = lista(COLECOES.interacoes);
    expect(inter).toMatchObject({ leadId: 'l1', type: 'financeiro', tituloId: 't1', consultantName: 'Pagar.me', via: 'pagarme' });
    expect(inter.text).toContain('Pago pelo link de pagamento.');
    const [comp] = lista(COLECOES.comprovantes);
    expect(comp).toMatchObject({ leadId: 'l1', recebidoPorNome: 'Pagar.me', totalCentavos: 27993, plano: 'Clube+ Flow', status: 'valido' });
    const [reg] = lista(COLECOES.registro);
    expect(reg).toMatchObject({ tipo: 'parcela_recebida', porNome: 'Pagar.me', porAuthUid: null, origem: 'sistema', leadId: 'l1' });
    // O mesmo aviso de novo não grava nada.
    const n = ctx.banco.gravacoes.length;
    expect((await aviso(EVENTO, p.opts)).corpo.resultado).toBe('ja');
    expect(ctx.banco.gravacoes.length).toBe(n);
  });

  it('acha a parcela pelo cliente (customer.code) quando o pedido não cita o link', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const pedido = PEDIDO();
    delete pedido.charges[0].last_transaction.metadata;
    const p = pagarmeFalso({ 'GET /orders/or_Pedido123456': [200, pedido] });
    expect((await aviso(EVENTO, p.opts)).corpo.resultado).toBe('pago');
  });

  it('parcela já paga à mão: o link vai para "A conferir", sem segundo recebimento', async () => {
    semear({ titulo: { status: 'pago', recebimento: { porNome: 'Bruno' }, pagamentoLink: { ...LINK, status: 'cancelado' } } });
    const p = pagarmeFalso({ 'GET /orders/or_Pedido123456': [200, PEDIDO()] });
    expect((await aviso(EVENTO, p.opts)).corpo.resultado).toBe('conferir');
    const t = ctx.banco.ler(A(COLECOES.titulos, 't1'));
    expect(t.recebimento).toEqual({ porNome: 'Bruno' });
    expect(t.pagamentoLink).toMatchObject({ status: 'conferir', conferir: 'A parcela já estava paga quando o aluno pagou o link.', pedido: { id: 'or_Pedido123456' } });
    expect(lista(COLECOES.comprovantes)).toHaveLength(0);
  });

  it('valor que não bate vai para "A conferir"', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const pedido = PEDIDO();
    pedido.charges[0].amount = 100;
    const p = pagarmeFalso({ 'GET /orders/or_Pedido123456': [200, pedido] });
    expect((await aviso(EVENTO, p.opts)).corpo.resultado).toBe('conferir');
  });

  it('o corpo do aviso não vale nada sozinho: o pedido não pago no Pagar.me não dá baixa', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    const p = pagarmeFalso({ 'GET /orders/or_Pedido123456': [200, PEDIDO({ status: 'pending' })] });
    expect((await aviso(EVENTO, p.opts)).corpo.ignorado).toBe('nao_pago');
    expect(ctx.banco.ler(A(COLECOES.titulos, 't1')).status).toBe('aberto');
  });

  it('Pagar.me fora devolve 502 para ele repetir; academia fora da lista é 404; Pay desligado ignora', async () => {
    semear({ titulo: { pagamentoLink: LINK } });
    expect((await aviso(EVENTO, pagarmeFalso({ 'GET /orders/or_Pedido123456': [500, {}] }).opts)).status).toBe(502);
    expect((await aviso(EVENTO, pagarmeFalso({}).opts, 'outra')).status).toBe(404);
    semear({ ligado: false, titulo: { pagamentoLink: LINK } });
    expect((await aviso(EVENTO, pagarmeFalso({}).opts)).corpo.ignorado).toBe('desligado');
  });

  it('pedido pago sem parcela achada vai ao Sentry só com o id do pedido', async () => {
    semear();
    const p = pagarmeFalso({ 'GET /orders/or_Pedido123456': [200, PEDIDO()] });
    expect((await aviso(EVENTO, p.opts)).corpo.achado).toBe(false);
    expect(ctx.erros).toEqual(['pay-aviso: pedido pago sem parcela (or_Pedido123456)']);
  });
});

describe('Conexões', () => {
  it('ligar confere a chave no Pagar.me e grava ligado com o ambiente', async () => {
    semear({ ligado: false });
    const p = pagarmeFalso({ 'GET /orders': [200, { data: [] }] });
    const r = await chamar('pay-ligar', {}, p.opts);
    expect(r.corpo).toEqual({ ligado: true, ambiente: 'teste' });
    expect(ctx.banco.ler(`tenants/${ACAD}`).integrations.pay).toMatchObject({ ligado: true, ambiente: 'teste', ligadoPorNome: 'Ana Gestora' });
    const s = await chamar('pay-situacao', {}, p.opts);
    expect(s.corpo).toMatchObject({ chave: true, ambiente: 'teste', ligado: true, avisoUrl: `https://gestao.exemplo.com.br/api/zap?acao=pay-aviso&academia=${ACAD}` });
    expect(JSON.stringify(s.corpo)).not.toContain('sk_');
  });

  it('chave recusada pelo Pagar.me não liga', async () => {
    semear({ ligado: false });
    const r = await chamar('pay-ligar', {}, pagarmeFalso({ 'GET /orders': [401, {}] }).opts);
    expect(r.corpo.error).toBe('chave_recusada');
    expect(ctx.banco.ler(`tenants/${ACAD}`).integrations.pay.ligado).toBe(false);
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

describe('motivoDoPagarme', () => {
  it('guarda a frase da recusa sem nada com cara de chave', () => {
    expect(pay.motivoDoPagarme({ message: 'Authorization has been denied for this request.' }))
      .toBe('Authorization has been denied for this request.');
    expect(pay.motivoDoPagarme({ message: 'chave sk_abc123XYZ inválida' })).toBe('chave [chave] inválida');
    expect(pay.motivoDoPagarme(null)).toBeNull();
    expect(pay.motivoDoPagarme({ message: 42 })).toBeNull();
  });
});
