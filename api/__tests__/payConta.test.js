import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A conta da Stripe na tela do STRONIX Pay (api/_payConta.js), com o banco em
// memória e a Stripe trocada por um fetch falso: quem pode ler, o que sai na
// resposta, as páginas, a devolução ligada à parcela e as recusas.
const ctx = vi.hoisted(() => ({ banco: null, auth: null, quem: null, erros: [] }));
vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async (e) => { ctx.erros.push(e.message); } }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ctx.quem }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: true }) }));

const { handlePay, PAY_ACADEMIAS, COLECOES } = await import('../_pay.js');
const { CONTA_MSG } = await import('../_payConta.js');

const ACAD = PAY_ACADEMIAS[0];
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const ENV = { PAY_STRIPE_SECRET_KEY: `sk_test_51${'Ab3dEf7h'.repeat(6)}` };
const AGORA = new Date('2027-01-20T15:00:00Z');
const GESTOR = { pode: true, gestor: true, membro: { id: 'g1', role: 'admin', name: 'Ana Gestora' } };
const CONSULTOR = { pode: true, gestor: false, membro: { id: 'c1', role: 'consultor', name: 'Bruno', acesso: { permissoes: ['tela.financeiro', 'fin.receber'] } } };
const seg = (iso) => Date.parse(iso) / 1000;

const cobranca = (id, dia, extra = {}) => ({
  id, amount: 10000, amount_captured: 10000, amount_refunded: 0, status: 'succeeded', disputed: false, dispute: null, created: seg(`${dia}T15:00:00Z`), description: 'Parcela 3 de 10',
  customer: { id: 'cus_1', metadata: {}, email: 'alguem@exemplo.com', name: 'NOME NO CARTAO' }, metadata: { tituloId: 't1' }, payment_method_details: { type: 'card' },
  billing_details: { name: 'NOME NO CARTAO', email: 'alguem@exemplo.com', tax_id: '52998224725' },
  balance_transaction: { fee: 438, net: 9562, status: 'pending', available_on: seg('2027-02-10T00:00:00Z') }, ...extra,
});
const lista = (data, has_more = false) => [200, { object: 'list', data, has_more }];
const VAZIO = {
  'GET /charges': lista([]), 'GET /balance_transactions': lista([]), 'GET /refunds': lista([]), 'GET /payouts': lista([]),
  'GET /balance': [200, { available: [{ amount: 0, currency: 'brl' }], pending: [{ amount: 9562, currency: 'brl' }] }],
};
function stripeFalsa(respostas) {
  const pedidos = [];
  const fetchImpl = async (url, o) => {
    const u = new URL(url);
    const caminho = u.pathname.replace('/v1', '');
    pedidos.push({ metodo: o.method, caminho, q: u.searchParams });
    const r = { ...VAZIO, ...respostas }[`${o.method} ${caminho}`];
    const [status, dados] = typeof r === 'function' ? r(u.searchParams) : r || [404, { error: { code: 'resource_missing' } }];
    return { ok: status < 300, status, json: async () => dados };
  };
  return { pedidos, opts: { env: ENV, fetchImpl } };
}
async function chamar(action, corpo, opts) {
  const saida = { status: null, corpo: null, cabecalhos: {} };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; }, setHeader(k, v) { saida.cabecalhos[k] = v; } };
  await handlePay({ method: 'POST', headers: {}, body: { action, ...corpo } }, res, { opts, agora: AGORA });
  return saida;
}

beforeEach(() => {
  ctx.banco.limpar();
  ctx.erros = [];
  ctx.auth = { uid: 'u-gestor', tenantId: ACAD };
  ctx.quem = GESTOR;
  ctx.banco.semear(`tenants/${ACAD}`, { modules: ['faltosos'], integrations: { pay: { ligado: true } } });
  ctx.banco.semear(A(COLECOES.titulos, 't1'), { leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', valorCentavos: 10000, status: 'pago' });
  ctx.banco.semear(A(COLECOES.titulos, 't2'), { leadId: 'l2', contratoId: null, rotulo: 'Avulsa', descricao: 'Avaliação física', valorCentavos: 9000, status: 'pago' });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('pay-conta', () => {
  it('só o gestor lê, e quem não é nem chega à Stripe', async () => {
    const s = stripeFalsa({});
    ctx.quem = CONSULTOR;
    for (const [acao, corpo] of [['pay-conta', {}], ['pay-conta-repasse', { repasseId: 'po_Abc12345' }]]) {
      const r = await chamar(acao, corpo, s.opts);
      expect([r.status, r.corpo.error, r.corpo.message], acao).toEqual([403, 'so_gestor', CONTA_MSG.soGestor]);
    }
    ctx.auth = null;
    expect((await chamar('pay-conta', {}, s.opts)).status).toBe(401);
    expect(s.pedidos).toEqual([]);
  });

  it('lê o mês com as linhas da parcela, sem dado do cartão nem da pessoa', async () => {
    const s = stripeFalsa({
      'GET /charges': lista([cobranca('ch_Um123456', '2027-01-18'), cobranca('py_Dois2222', '2027-01-10', { metadata: { tituloId: 't2' }, payment_method_details: { type: 'pix' } }), cobranca('ch_Fit33333', '2027-01-08', { metadata: {}, customer: { id: 'cus_9', metadata: { produto: 'fit', user_id: 'u9' } } }), cobranca('ch_Dez44444', '2026-12-30')]),
      'GET /payouts': lista([{ id: 'po_Abc12345', amount: 9562, arrival_date: seg('2027-01-15T00:00:00Z'), status: 'paid', destination: { bank_name: 'Banco X', last4: '4821' } }]),
    });
    const r = await chamar('pay-conta', { mes: '2027-01' }, s.opts);
    expect(r.status).toBe(200);
    expect(r.cabecalhos['Cache-Control']).toBe('no-store');
    expect(r.corpo).toMatchObject({ mes: '2027-01', atual: true, ambiente: 'teste', cortado: false, saldo: { livreCentavos: 0, aCaminhoCentavos: 9562 }, repasses: [{ id: 'po_Abc12345', dia: '2027-01-15', final: '4821' }] });
    expect(r.corpo.pagamentos.map((p) => [p.id, p.via, p.leadId, p.contratoId, p.rotulo])).toEqual([
      ['ch_Um123456', 'link', 'l1', 'k1', '3 de 10'], ['py_Dois2222', 'link', 'l2', null, 'Avaliação física'], ['ch_Fit33333', 'fit', null, null, null],
    ]);
    // O de dezembro não é de janeiro, mas ainda está a caminho do banco.
    expect(r.corpo.aCaminho.map((p) => p.id)).toContain('ch_Dez44444');
    expect(JSON.stringify(r.corpo)).not.toMatch(/NOME NO CARTAO|exemplo\.com|52998224725|cus_|user_id/);
    expect(s.pedidos.every((p) => p.metodo === 'GET')).toBe(true);
    expect(s.pedidos.find((p) => p.caminho === '/charges').q.getAll('expand[]')).toEqual(['data.balance_transaction', 'data.customer']);
  });

  it('diz qual pagamento deixou a parcela paga, que é o que o Devolver reabre', async () => {
    const pago = { leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', status: 'pago', recebimento: { porId: 'stripe' }, pagamentoLink: { status: 'pago' } };
    const ler = async (titulo, extra) => {
      ctx.banco.semear(A(COLECOES.titulos, 't1'), titulo);
      const r = await chamar('pay-conta', { mes: '2027-01' }, stripeFalsa({ 'GET /charges': lista([cobranca('ch_Um123456', '2027-01-18', extra)]) }).opts);
      return r.corpo.pagamentos[0].deixouPaga;
    };
    const devolvida = { amount_refunded: 10000 };
    expect(await ler(pago)).toBe(true);
    // Devolvida pelo painel da Stripe: falta acertar a parcela.
    expect(await ler(pago, devolvida)).toBe(true);
    // Já devolvida e paga de novo por outro link.
    expect(await ler({ ...pago, estornos: [{ recebimento: { porId: 'stripe' } }] }, devolvida)).toBe(false);
    expect(await ler({ ...pago, recebimento: { porId: 'c1' } })).toBe(false);
    expect(await ler({ ...pago, pagamentoLink: { status: 'conferir' } })).toBe(false);
    expect(await ler({ ...pago, status: 'aberto' })).toBe(false);
  });

  it('a mensalidade do Fit acha o aluno da casa pela parcela fit-<cobrança>', async () => {
    ctx.banco.semear(A(COLECOES.titulos, 'fit-ch_Fit33333'), { leadId: 'l7', contratoId: null, rotulo: 'STRONIX Fit', origem: 'fit', fitPagamento: 'ch_Fit33333', valorCentavos: 3990, status: 'pago' });
    const s = stripeFalsa({ 'GET /charges': lista([cobranca('ch_Fit33333', '2027-01-08', { metadata: {}, customer: { id: 'cus_9', metadata: { produto: 'fit' } } })]) });
    expect((await chamar('pay-conta', {}, s.opts)).corpo.pagamentos.map((p) => [p.via, p.leadId, p.rotulo])).toEqual([['fit', 'l7', 'STRONIX Fit']]);
  });

  it('o mês passado não pede o saldo de agora, e o mês sem sentido vira o corrente', async () => {
    const s = stripeFalsa({});
    const r = await chamar('pay-conta', { mes: '2026-12' }, s.opts);
    expect(r.corpo).toMatchObject({ mes: '2026-12', atual: false, saldo: null, aCaminho: [] });
    expect(s.pedidos.some((p) => p.caminho === '/balance')).toBe(false);
    expect((await chamar('pay-conta', { mes: '../x' }, s.opts)).corpo.mes).toBe('2027-01');
  });

  it('anda pelas páginas e avisa quando corta', async () => {
    const s = stripeFalsa({ 'GET /charges': (q) => (q.get('starting_after') ? lista([cobranca('ch_Pag22222', '2027-01-02')]) : lista([cobranca('ch_Pag11111', '2027-01-03')], true)) });
    const r = await chamar('pay-conta', {}, s.opts);
    expect(r.corpo.pagamentos.map((p) => p.id)).toEqual(['ch_Pag11111', 'ch_Pag22222']);
    expect(s.pedidos.filter((p) => p.caminho === '/charges')[1].q.get('starting_after')).toBe('ch_Pag11111');
    const semFim = stripeFalsa({ 'GET /charges': lista([cobranca('ch_Pag11111', '2027-01-03')], true) });
    expect((await chamar('pay-conta', {}, semFim.opts)).corpo.cortado).toBe(true);
    expect(semFim.pedidos.filter((p) => p.caminho === '/charges')).toHaveLength(10);
  });

  it('a devolução acha o aluno pela cobrança, também quando ela é de outro mês', async () => {
    const mov = (id, fonte) => ({ id, type: 'refund', amount: -9000, net: -9000, fee: 0, status: 'available', created: seg('2027-01-19T15:00:00Z'), available_on: seg('2027-01-19T00:00:00Z'), source: fonte });
    const s = stripeFalsa({
      'GET /balance_transactions': lista([mov('txn_a', 're_a'), mov('txn_b', 're_b'), { ...mov('txn_c', 'po_x'), type: 'payout' }]),
      'GET /refunds': lista([{ id: 're_a', charge: 'ch_Um123456' }, { id: 're_b', charge: 'ch_Velha555' }]),
      'GET /charges': lista([cobranca('ch_Um123456', '2027-01-18')]),
      'GET /charges/ch_Velha555': [200, cobranca('ch_Velha555', '2026-10-01', { metadata: { tituloId: 't2' } })],
    });
    const r = await chamar('pay-conta', {}, s.opts);
    expect(r.corpo.movimentos.map((m) => [m.id, m.tipo, m.leadId, m.liquidoCentavos])).toEqual([['txn_a', 'devolucao', 'l1', -9000], ['txn_b', 'devolucao', 'l2', -9000]]);
  });

  it('a chave sem permissão, a Stripe fora e a falta de chave dizem o que fazer, sem vazar nada', async () => {
    const com = (r) => stripeFalsa({ 'GET /payouts': r }).opts;
    expect((await chamar('pay-conta', {}, com([403, { error: { message: 'rk sem permissão' } }]))).corpo).toMatchObject({ error: 'sem_acesso', message: CONTA_MSG.semAcesso });
    expect((await chamar('pay-conta', {}, com([401, {}]))).corpo.error).toBe('chave_recusada');
    expect((await chamar('pay-conta', {}, com([500, {}]))).status).toBe(502);
    expect((await chamar('pay-conta', {}, { env: {}, fetchImpl: () => { throw new Error('não devia chamar'); } })).corpo.error).toBe('sem_chave');
    expect(ctx.erros).toEqual([]);
  });
});

describe('pay-conta-repasse', () => {
  it('abre o repasse com o que entrou e o que saiu, e sabe qual assinatura do app é', async () => {
    const solta = (id, extra) => ({ ...cobranca(id, '2027-01-02', extra), balance_transaction: 'txn_x' });
    const bt = (id, type, source, net) => ({ id, type, amount: net, net, fee: 0, status: 'available', created: seg('2027-01-02T15:00:00Z'), available_on: seg('2027-01-15T00:00:00Z'), source });
    const s = stripeFalsa({
      'GET /balance_transactions': lista([
        bt('txn_1', 'charge', solta('ch_Um123456', { customer: 'cus_1' }), 9562), bt('txn_2', 'charge', solta('ch_Fit33333', { metadata: {}, customer: 'cus_9' }), 3792),
        bt('txn_3', 'payment_refund', { id: 're_1', charge: 'ch_Um123456' }, -500), bt('txn_4', 'payout', { id: 'po_Abc12345' }, -12854),
      ]),
      'GET /customers/cus_9': [200, { id: 'cus_9', metadata: { produto: 'fit' } }],
    });
    const r = await chamar('pay-conta-repasse', { repasseId: 'po_Abc12345' }, s.opts);
    expect(r.corpo.itens.map((i) => [i.id, i.via, i.leadId, i.liquidoCentavos])).toEqual([['ch_Um123456', 'link', 'l1', 9562], ['ch_Fit33333', 'fit', null, 3792], ['txn_3', 'link', 'l1', -500]]);
    // O de dentro soma o valor do repasse.
    expect(r.corpo.itens.reduce((n, i) => n + i.liquidoCentavos, 0)).toBe(12854);
    expect(s.pedidos[0].q.get('payout')).toBe('po_Abc12345');
    expect(s.pedidos.some((p) => p.caminho === '/customers/cus_1')).toBe(false);
  });
  it('id fora do formato nem chega à Stripe', async () => {
    const s = stripeFalsa({});
    for (const repasseId of ['', 'ch_Um123456', 'po_../x', null]) expect((await chamar('pay-conta-repasse', { repasseId }, s.opts)).status, String(repasseId)).toBe(400);
    expect(s.pedidos).toEqual([]);
  });
});
