import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Devolver um pagamento ao aluno (api/_payDevolver.js), com o banco em memória
// e a Stripe trocada por um fetch falso: quem pode, o que recusa antes de o
// dinheiro sair, o que muda na parcela e o pedido repetido.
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
const { DEVOLVER_MSG } = await import('../_payDevolver.js');

const ACAD = PAY_ACADEMIAS[0];
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const ENV = { PAY_STRIPE_SECRET_KEY: `sk_test_51${'Ab3dEf7h'.repeat(6)}` };
const AGORA = new Date('2027-01-20T15:00:00Z');
const GESTOR = { pode: true, gestor: true, membro: { id: 'g1', role: 'admin', name: 'Ana Gestora' } };
const CH = 'ch_Pagamento1';
const cobranca = (extra = {}) => ({
  id: CH, amount: 10000, amount_captured: 10000, amount_refunded: 0, status: 'succeeded', disputed: false, payment_intent: 'pi_1',
  customer: { id: 'cus_1', metadata: {} }, metadata: { tituloId: 't1' }, payment_method_details: { type: 'pix' }, created: 1800000000, ...extra,
});
const RECEBIMENTO = { valorCentavos: 10000, forma: 'Pix', data: '2027-01-15', porId: 'stripe', porNome: 'Stripe', restanteId: null, multaCentavos: 0, jurosCentavos: 0 };
const LINK = { id: 'plink_1', url: 'https://buy.stripe.com/x', status: 'pago', valorCentavos: 10000, criadoEm: '2027-01-10T12:00:00Z', pedido: { id: 'cs_1', data: '2027-01-15', forma: 'Pix' }, conferir: null };
const parcela = (extra = {}) => ({ leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', valorCentavos: 10000, status: 'pago', recebimento: RECEBIMENTO, pagamentoLink: LINK, ...extra });

// A Stripe de mentira guarda a cobrança: devolver muda o amount_refunded dela.
function stripe(ch = cobranca(), { refund, sessoes = [{ id: 'cs_1' }] } = {}) {
  const pedidos = [];
  const fetchImpl = async (url, o) => {
    const caminho = new URL(url).pathname.replace('/v1', '');
    pedidos.push({ rota: `${o.method} ${caminho}`, corpo: o.body ? String(o.body) : '' });
    let r = [404, { error: { code: 'resource_missing' } }];
    if (caminho === `/charges/${CH}`) r = [200, { ...ch }];
    if (caminho === '/checkout/sessions') r = [200, { data: sessoes }];
    if (caminho === '/refunds') {
      r = refund ? refund(ch) : [200, { id: 're_1', status: 'succeeded' }];
      if (r[0] === 200 && r[1].status !== 'failed') ch.amount_refunded = ch.amount_captured;
    }
    if (r[0] === 0) throw new Error('rede');
    return { ok: r[0] < 300, status: r[0], json: async () => r[1] };
  };
  return { pedidos, devolucoes: () => pedidos.filter((p) => p.rota === 'POST /refunds'), opts: { env: ENV, fetchImpl } };
}
async function pedir(s, corpo = {}) {
  const saida = {};
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; }, setHeader() {} };
  await handlePay({ method: 'POST', headers: {}, body: { action: 'pay-devolver', cobrancaId: CH, motivo: 'Cobrança errada', ...corpo } }, res, { opts: s.opts, agora: AGORA });
  return saida;
}
const titulo = () => ctx.banco.ler(A(COLECOES.titulos, 't1'));
const docsDe = (nome) => ctx.banco.listar(A(nome, '').slice(0, -1)).map((k) => ctx.banco.ler(k));

beforeEach(() => {
  ctx.banco.limpar();
  ctx.erros = [];
  ctx.auth = { uid: 'u-gestor', tenantId: ACAD };
  ctx.quem = GESTOR;
  ctx.banco.semear(`tenants/${ACAD}`, { modules: ['faltosos'], integrations: { pay: { ligado: true } } });
  ctx.banco.semear(A(COLECOES.leads, 'l1'), { name: 'Carla Menezes', consultantId: 'c1', consultantAuthUid: 'u-c1' });
  ctx.banco.semear(A(COLECOES.titulos, 't1'), parcela());
  ctx.banco.semear(A(COLECOES.comprovantes, 'cp1'), { tituloIds: ['t1'], status: 'valido' });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('devolver', () => {
  it('devolve na Stripe e a parcela volta para em aberto, como no Desfazer recebimento', async () => {
    const s = stripe();
    const r = await pedir(s);
    expect(r).toEqual({ status: 200, corpo: { devolvido: true, reabriu: true, tituloId: 't1', leadId: 'l1', valorCentavos: 10000 } });
    expect(s.devolucoes()).toHaveLength(1);
    // Só a cobrança inteira: nenhum valor vai no pedido.
    expect(s.devolucoes()[0].corpo).toContain(`charge=${CH}`);
    expect(s.devolucoes()[0].corpo).not.toContain('amount');
    const t = titulo();
    expect(t.status).toBe('aberto');
    expect(t).not.toHaveProperty('recebimento');
    expect(t.estornadoMeses).toEqual(['2027-01']);
    // As mesmas chaves do estorno que o desfazerRecebimento grava (titulosWrites.js).
    expect(t.estornos).toEqual([{ motivo: 'Cobrança errada', porId: 'g1', porNome: 'Ana Gestora', em: AGORA.toISOString(), recebimento: RECEBIMENTO }]);
    expect(t.pagamentoLink).toMatchObject({ id: 'plink_1', status: 'devolvido', conferir: null, devolvido: { cobrancaId: CH, valorCentavos: 10000, dia: '2027-01-20' } });
    expect(ctx.banco.ler(A(COLECOES.comprovantes, 'cp1'))).toMatchObject({ status: 'cancelado', cancelamento: { motivo: 'Cobrança errada' } });
    const [i] = docsDe(COLECOES.interacoes);
    expect(i).toMatchObject({ leadId: 'l1', type: 'financeiro', actorAuthUid: 'u-gestor', leadConsultantId: 'c1' });
    expect(i.text).toContain('O valor foi devolvido ao aluno pela Stripe.');
    expect(docsDe(COLECOES.registro)).toMatchObject([{ tipo: 'recebimento_desfeito', porAuthUid: 'u-gestor' }]);
  });

  it('o cartão guardado confere pelo pagamento, sem perguntar pela sessão', async () => {
    ctx.banco.semear(A(COLECOES.titulos, 't1'), parcela({ pagamentoLink: { ...LINK, id: 'pi_1', via: 'cartao', pedido: { id: 'pi_1' } } }));
    const s = stripe();
    expect((await pedir(s)).corpo.reabriu).toBe(true);
    expect(s.pedidos.map((p) => p.rota)).toEqual([`GET /charges/${CH}`, 'POST /refunds']);
  });

  it('pago duas vezes: o que não deixou a parcela paga é devolvido, e a parcela continua paga', async () => {
    const s = stripe(undefined, { sessoes: [{ id: 'cs_outra' }] });
    expect((await pedir(s)).corpo).toMatchObject({ devolvido: true, reabriu: false });
    expect(titulo()).toEqual(parcela());
    expect(docsDe(COLECOES.registro)).toMatchObject([{ tipo: 'pagamento_devolvido' }]);
  });

  it('o pagamento em "A conferir" sai de lá sem mexer no recebimento feito à mão', async () => {
    ctx.banco.semear(A(COLECOES.titulos, 't1'), parcela({ recebimento: { ...RECEBIMENTO, porId: 'c1' }, pagamentoLink: { ...LINK, status: 'conferir', conferir: 'x' } }));
    expect((await pedir(stripe())).corpo.reabriu).toBe(false);
    expect(titulo()).toMatchObject({ status: 'pago', recebimento: { porId: 'c1' }, pagamentoLink: { status: 'devolvido', conferir: null } });
  });
});

describe('quem pode e o que recusa antes de o dinheiro sair', () => {
  const semDevolver = async (codigo, status, s, corpo) => {
    const r = await pedir(s, corpo);
    expect(r).toMatchObject({ status, corpo: { error: codigo } });
    expect(s.devolucoes()).toHaveLength(0);
    expect(titulo()?.estornos).toBeUndefined();
  };
  it('só o gestor, mesmo com a permissão de desfazer', async () => {
    ctx.quem = { pode: true, gestor: false, membro: { id: 'c1', role: 'consultor', name: 'Bruno', acesso: { permissoes: ['tela.financeiro', 'fin.receber', 'fin.desfazer'] } } };
    const s = stripe();
    await semDevolver('so_gestor', 403, s);
    expect(s.pedidos).toHaveLength(0);
  });
  it('sem motivo ou com id torto, nem pergunta à Stripe', async () => {
    const s = stripe();
    await semDevolver('sem_motivo', 400, s, { motivo: '  ' });
    await semDevolver('dados_invalidos', 400, s, { cobrancaId: 'ch_1/refund' });
    expect(s.pedidos).toHaveLength(0);
  });
  it.each([
    ['nao_achada', 404, null],
    ['nao_pago', 409, { status: 'failed', amount_captured: 0 }],
    ['contestado', 409, { disputed: true }],
    ['parcial', 409, { amount_refunded: 3000 }],
    ['outro_produto', 409, { customer: { id: 'cus_1', metadata: { produto: 'fit' } }, metadata: {} }],
    ['outro_produto', 409, { metadata: { tituloId: 'de-outra-academia' } }],
    ['outro_produto', 409, { metadata: {} }],
  ])('%s', async (codigo, status, extra) => {
    const s = stripe(cobranca(extra || {}));
    await semDevolver(codigo, status, s, extra ? {} : { cobrancaId: 'ch_NaoExiste' });
  });
  it('com o restante gerado pelo recebimento, manda desfazer o restante antes', async () => {
    ctx.banco.semear(A(COLECOES.titulos, 't1'), parcela({ recebimento: { ...RECEBIMENTO, restanteId: 't1r' } }));
    await semDevolver('restante', 409, stripe());
  });
});

describe('a Stripe recusa ou não responde', () => {
  it.each([
    ['sem_saldo', 409, () => [400, { error: { code: 'insufficient_funds' } }]],
    ['contestado', 409, () => [400, { error: { code: 'charge_disputed' } }]],
    ['sem_acesso', 502, () => [403, { error: {} }]],
    ['recusou', 409, () => [400, { error: { code: 'outra' } }]],
    ['recusou', 409, () => [200, { id: 're_1', status: 'failed' }]],
    ['sem_resposta', 502, () => [0]],
  ])('%s: a parcela fica como estava', async (codigo, status, refund) => {
    expect(await pedir(stripe(undefined, { refund }))).toMatchObject({ status, corpo: { error: codigo } });
    expect(titulo()).toEqual(parcela());
  });

  it('sem resposta, mas a devolução saiu: a cobrança diz, e a parcela reabre', async () => {
    const s = stripe(undefined, { refund: (ch) => { ch.amount_refunded = ch.amount_captured; return [0]; } });
    expect((await pedir(s)).corpo.reabriu).toBe(true);
  });

  it('o banco caiu depois de o dinheiro sair: pedir de novo termina, sem devolver outra vez', async () => {
    const s = stripe();
    const certo = ctx.banco.adminDb.runTransaction;
    ctx.banco.adminDb.runTransaction = async () => { throw new Error('banco fora'); };
    expect(await pedir(s)).toMatchObject({ status: 500, corpo: { error: 'faltou_gravar', message: DEVOLVER_MSG.faltouGravar } });
    ctx.banco.adminDb.runTransaction = certo;
    expect(ctx.erros).toEqual(['banco fora']);
    expect(titulo().status).toBe('pago');
    expect((await pedir(s)).corpo.reabriu).toBe(true);
    expect(s.devolucoes()).toHaveLength(1);
    expect(titulo().status).toBe('aberto');
    // Terminada, a terceira vez diz que já foi.
    expect(await pedir(s)).toMatchObject({ status: 409, corpo: { error: 'ja_devolvido' } });
    expect(titulo().estornos).toHaveLength(1);
  });
});
