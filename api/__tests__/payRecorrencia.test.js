import { describe, it, expect, vi, beforeEach } from 'vitest';

// O plano com recorrência no servidor (api/_payRecorrencia.js), com o Firestore
// em memória e a Stripe trocada por um fetch falso: o link do cartão, a página
// do aluno, a volta da Stripe, a cobrança do mês, as recusas e a tarefa.
const ctx = vi.hoisted(() => ({ banco: null, auth: null, quem: null, erros: [] }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async (e) => { ctx.erros.push(e.message); } }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ctx.quem }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: true }), clientIp: () => '1.2.3.4' }));

const { handlePay, PAY_ACADEMIAS, COLECOES } = await import('../_pay.js');
const rec = await import('../_payRecorrencia.js');
const { handleCartaoPublico, handlePayDiario, cobrarContrato, CARTOES } = rec;

const ACAD = PAY_ACADEMIAS[0];
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const ler = (nome, id) => ctx.banco.ler(A(nome, id));
const lista = (nome) => ctx.banco.listar(`artifacts/${ACAD}/public/data/${nome}`).map((c) => ctx.banco.ler(c));
const ENV = { PAY_STRIPE_SECRET_KEY: `sk_test_51${'Ab3dEf7h'.repeat(6)}` };
const AGORA = new Date('2026-12-24T15:00:00Z');
const dia = (iso) => new Date(`${iso}T15:00:00Z`);
const GESTOR = { pode: true, gestor: true, membro: { id: 'g1', role: 'admin', name: 'Ana Gestora' } };
const CARTAO = 'A'.repeat(24);
const LINK = 'B'.repeat(24);

const parcela = (n, extra = {}) => ({
  tenantId: ACAD, leadId: 'l1', contratoId: 'k1', rotulo: `${n} de 12`, ordem: n - 1, valorCentavos: 27390,
  vencimento: `${n === 1 ? 2026 : 2027}-${String(n === 1 ? 12 : n - 1).padStart(2, '0')}-24`, status: 'aberto', donoAuthUid: 'u-dono', ...extra,
});

function semear({ recorrencia, contrato = {}, t1 = {}, t2 = {} } = {}) {
  ctx.banco.semear(`tenants/${ACAD}`, { modules: ['faltosos'], displayName: 'STRONIX Academia', integrations: { pay: { ligado: true } } });
  ctx.banco.semear(A(COLECOES.leads, 'l1'), { name: 'Carla Menezes', consultantId: 'c1', consultantAuthUid: 'u-dono' });
  ctx.banco.semear(A(COLECOES.contratos, 'k1'), {
    leadId: 'l1', planName: 'Clube+ Flow', status: 'ativo', durationMonths: 12, startsAt: new Date('2026-12-24T15:00:00Z'),
    recorrenciaRegra: { renova: true, avisoDias: 30 }, ...(recorrencia ? { recorrencia } : {}), ...contrato,
  });
  ctx.banco.semear(A(COLECOES.titulos, 't1'), parcela(1, t1));
  ctx.banco.semear(A(COLECOES.titulos, 't2'), parcela(2, t2));
}
const ATIVA = { status: 'ativa', renova: true, avisoDias: 30, ambiente: 'teste', cartaoId: CARTAO, linkId: CARTAO, cartao: { bandeira: 'Visa', final: '4242', venceEm: '2030-12' } };
function comCartao(extra = {}, resto = {}) {
  semear({ recorrencia: { ...ATIVA, ...extra }, ...resto });
  ctx.banco.semear(A(CARTOES, CARTAO), { tenantId: ACAD, contratoId: 'k1', leadId: 'l1', ambiente: 'teste', status: 'cadastrado', clienteId: 'cus_Abc12345', metodoId: 'pm_Abc12345' });
}

function stripeFalsa(respostas = {}) {
  const pedidos = [];
  const fetchImpl = async (url, o) => {
    const caminho = url.replace(/^https:\/\/api\.stripe\.com\/v1/, '').split('?')[0];
    pedidos.push({ rota: `${o.method} ${caminho}`, corpo: o.body ? Object.fromEntries(new URLSearchParams(o.body)) : null, idem: o.headers['Idempotency-Key'] || null });
    const r = respostas[`${o.method} ${caminho}`];
    const [status, dados] = typeof r === 'function' ? r() : (r || [404, { error: { code: 'resource_missing' } }]);
    if (status === 0) throw new Error('sem rede');
    return { ok: status >= 200 && status < 300, status, json: async () => dados };
  };
  return { pedidos, opts: { env: ENV, fetchImpl }, feitos: (rota) => pedidos.filter((p) => p.rota === rota) };
}
const card = { brand: 'visa', last4: '4242', exp_month: 12, exp_year: 2030 };
const cobranca = (extra = {}) => ({
  id: 'pi_Cobrado12345', status: 'succeeded', amount: 27390, amount_received: 27390, currency: 'brl', created: 1798124400,
  metadata: { tituloId: 't1' }, payment_method: { id: 'pm_Abc12345', card },
  latest_charge: { id: 'ch_1', paid: true, amount: 27390, created: 1798124400, payment_method_details: { type: 'card', card }, balance_transaction: { fee: 1132 } }, ...extra,
});
const sessaoPaga = (extra = {}) => ({
  id: 'cs_test_Sessao123456', status: 'complete', mode: 'payment', payment_status: 'paid', amount_total: 27390, currency: 'brl', customer: 'cus_Novo1234',
  metadata: { cartaoId: LINK, tituloId: 't1' }, payment_intent: cobranca({ payment_method: { id: 'pm_Novo1234', card } }), ...extra,
});
const recusa = (code = 'insufficient_funds') => [402, { error: { code: 'card_declined', decline_code: code } }];

const resposta = () => {
  const saida = { status: null, corpo: null };
  return [saida, { setHeader() {}, status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } }];
};
async function equipe(action, corpo, opts, agora = AGORA) {
  const [saida, res] = resposta();
  await handlePay({ method: 'POST', headers: { authorization: 'Bearer x', host: 'x' }, body: { action, contratoId: 'k1', ...corpo } }, res, { opts, agora });
  return saida;
}
async function pagina(action, corpo, opts, id = LINK) {
  const [saida, res] = resposta();
  await handleCartaoPublico({ method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'iPhone' }, body: { action, slug: ACAD, id, ...corpo } }, res, { opts, agora: AGORA });
  return saida;
}
const abrirLink = (extra = {}) => ctx.banco.semear(A(CARTOES, LINK), { tenantId: ACAD, contratoId: 'k1', leadId: 'l1', ambiente: 'teste', status: 'aberto', expiraEm: '2026-12-31', ...extra });

beforeEach(() => {
  ctx.banco.limpar();
  ctx.erros = [];
  ctx.auth = { uid: 'u-gestor', tenantId: ACAD };
  ctx.quem = GESTOR;
});

describe('o link do cartão', () => {
  it('cria uma vez, devolve o mesmo e deixa o contrato aguardando', async () => {
    semear();
    const s = stripeFalsa();
    const a = await equipe('pay-cartao-link', {}, s.opts);
    expect(a.status).toBe(200);
    expect(a.corpo.link.url).toMatch(/\/cartao\/[a-z-]+\/[A-Za-z0-9]{24}$/);
    expect(a.corpo.link.mensagem).toContain('Olá, Carla!');
    const b = await equipe('pay-cartao-link', {}, s.opts);
    expect(b.corpo.link.id).toBe(a.corpo.link.id);
    expect(ler(COLECOES.contratos, 'k1').recorrencia).toMatchObject({ status: 'aguardando', renova: true, avisoDias: 30, linkId: a.corpo.link.id });
    expect(s.pedidos).toHaveLength(0);
  });
  it('recusa o contrato sem recorrência e o cancelado', async () => {
    semear({ contrato: { recorrenciaRegra: null } });
    expect((await equipe('pay-cartao-link', {}, stripeFalsa().opts)).status).toBe(409);
    semear({ contrato: { status: 'cancelado' } });
    expect((await equipe('pay-cartao-link', {}, stripeFalsa().opts)).status).toBe(409);
  });
});

describe('a página do aluno', () => {
  it('mostra o plano e o que ele autoriza, sem dado da ficha', async () => {
    semear({ recorrencia: { status: 'aguardando', linkId: LINK } });
    abrirLink();
    const r = await pagina('cartao-info', {}, stripeFalsa().opts);
    expect(r.corpo).toMatchObject({ found: true, situacao: 'cadastrar', primeiroNome: 'Carla', valorCentavos: 27390, agoraCentavos: 27390, dia: 24, renova: true, renovaEm: '2027-12-24' });
    expect(JSON.stringify(r.corpo)).not.toMatch(/Menezes|l1|k1/);
  });
  it('o link trocado e o id inventado respondem o mesmo', async () => {
    semear();
    abrirLink({ status: 'trocado' });
    expect((await pagina('cartao-info', {}, stripeFalsa().opts)).corpo).toEqual({ found: false });
    expect((await pagina('cartao-info', {}, stripeFalsa().opts, 'C'.repeat(24))).corpo).toEqual({ found: false });
  });
  it('só abre a Stripe com o aceite, e guarda a prova dele', async () => {
    semear({ recorrencia: { status: 'aguardando', linkId: LINK } });
    abrirLink();
    const s = stripeFalsa({ 'POST /checkout/sessions': [200, { id: 'cs_test_Sessao123456', url: 'https://checkout.stripe.com/c/x' }] });
    expect((await pagina('cartao-comecar', {}, s.opts)).status).toBe(400);
    expect((await pagina('cartao-comecar', { concordo: true, titular: { nome: 'Rui', cpf: '1' } }, s.opts)).status).toBe(400);
    const r = await pagina('cartao-comecar', { concordo: true, titular: { nome: 'Rui Menezes', cpf: '529.982.247-25' } }, s.opts);
    expect(r.corpo.ir).toBe('https://checkout.stripe.com/c/x');
    const corpo = s.feitos('POST /checkout/sessions')[0].corpo;
    expect(corpo).toMatchObject({ mode: 'payment', 'line_items[0][price_data][unit_amount]': '27390', 'payment_intent_data[setup_future_usage]': 'off_session', 'metadata[cartaoId]': LINK });
    expect(JSON.stringify(corpo)).not.toMatch(/Rui|529/);
    expect(ler(CARTOES, LINK).aceite).toMatchObject({ ip: '1.2.3.4', aparelho: 'iPhone', titular: { nome: 'Rui Menezes', cpf: '52998224725' } });
    expect(ler(CARTOES, LINK).aceite.texto).toContain('R$');
  });
  it('a volta paga guarda o cartão, dá baixa uma vez e não expõe os códigos', async () => {
    semear({ recorrencia: { status: 'aguardando', renova: true, avisoDias: 30, linkId: LINK } });
    abrirLink({ sessaoId: 'cs_test_Sessao123456' });
    const s = stripeFalsa({ 'GET /checkout/sessions/cs_test_Sessao123456': [200, sessaoPaga()] });
    const r = await pagina('cartao-info', {}, s.opts);
    expect(r.corpo).toMatchObject({ situacao: 'pronto', cobradoCentavos: 27390, proxima: '2027-01-24', cartao: { bandeira: 'Visa', final: '4242' } });
    await pagina('cartao-info', {}, s.opts);
    expect(ler(COLECOES.titulos, 't1')).toMatchObject({ status: 'pago', recebimento: { porId: 'stripe', forma: 'Cartão de crédito', valorCentavos: 27390 } });
    expect(ler(COLECOES.contratos, 'k1').recorrencia).toMatchObject({ status: 'ativa', cartaoId: LINK, ultimaEm: '2026-12-24' });
    expect(ler(CARTOES, LINK)).toMatchObject({ status: 'cadastrado', clienteId: 'cus_Novo1234', metodoId: 'pm_Novo1234' });
    expect(lista(COLECOES.comprovantes)).toHaveLength(1);
    expect(JSON.stringify(ler(COLECOES.contratos, 'k1'))).not.toMatch(/cus_|pm_/);
  });
  it('recusado paga só o mês por Pix, sem mexer no cartão', async () => {
    comCartao({ status: 'recusada', linkId: LINK, tentativa: { tituloId: 't1', n: 1, em: '2026-12-24', proximaEm: '2026-12-27', motivo: 'Sem limite no cartão' } });
    abrirLink();
    const s = stripeFalsa({ 'POST /payment_links': [200, { id: 'plink_AbCdEf123456', url: 'https://buy.stripe.com/test_1', active: true }] });
    expect((await pagina('cartao-info', {}, s.opts)).corpo).toMatchObject({ situacao: 'recusado', recusada: { dia: '2026-12-24', proximaEm: '2026-12-27' } });
    const r = await pagina('cartao-pix', {}, s.opts);
    expect(r.corpo).toEqual({ found: true, ir: 'https://buy.stripe.com/test_1' });
    expect(s.feitos('POST /payment_links')[0].corpo).toMatchObject({ 'payment_method_types[0]': 'pix' });
    expect(ler(COLECOES.contratos, 'k1').recorrencia.cartaoId).toBe(CARTAO);
  });
});

describe('a cobrança do mês', () => {
  const cobrar = (s, agora = AGORA, forcar = false) => cobrarContrato({ tenantId: ACAD, contratoId: 'k1', agora, forcar, opts: s.opts });

  it('cobra a vencida, dá baixa e não repete no mesmo dia', async () => {
    comCartao();
    const s = stripeFalsa({ 'POST /payment_intents': [200, cobranca()] });
    expect(await cobrar(s)).toBe('pago');
    expect(await cobrar(s)).toBe('sem_vencida');
    const [p] = s.feitos('POST /payment_intents');
    expect(p.idem).toBe(`rec-t1-${CARTAO}-1`);
    expect(p.corpo).toMatchObject({ amount: '27390', off_session: 'true', customer: 'cus_Abc12345', 'metadata[tituloId]': 't1' });
    expect(ler(COLECOES.titulos, 't1')).toMatchObject({ status: 'pago', recebimento: { valorCentavos: 27390, taxaCentavos: 1132 } });
    expect(ler(COLECOES.titulos, 't2').status).toBe('aberto');
    expect(ler(COLECOES.contratos, 'k1').recorrencia.tentativa).toBeNull();
  });
  it('três recusas, a cada 3 dias, e o contrato fica bloqueado', async () => {
    comCartao();
    const s = stripeFalsa({ 'POST /payment_intents': recusa() });
    expect(await cobrar(s)).toBe('recusado');
    expect(ler(COLECOES.contratos, 'k1').recorrencia).toMatchObject({ status: 'recusada', tentativa: { n: 1, proximaEm: '2026-12-27', motivo: 'Sem limite no cartão' } });
    expect(await cobrar(s, dia('2026-12-25'))).toBe('nada');
    expect(await cobrar(s, dia('2026-12-27'))).toBe('recusado');
    expect(await cobrar(s, dia('2026-12-30'))).toBe('recusado');
    expect(ler(COLECOES.contratos, 'k1').recorrencia).toMatchObject({ status: 'bloqueada', bloqueadaEm: '2026-12-30', tentativa: { n: 3, proximaEm: null } });
    expect(await cobrar(s, dia('2027-01-24'))).toBe('nada');
    expect(new Set(s.pedidos.map((p) => p.idem)).size).toBe(3);
    expect(lista(COLECOES.interacoes).map((i) => i.text).join(' ')).toContain('Clientes bloqueados');
  });
  it('sem resposta, procura na Stripe antes de cobrar de novo', async () => {
    comCartao();
    let fora = true;
    const s = stripeFalsa({
      'POST /payment_intents': () => (fora ? [0] : [200, cobranca()]),
      'GET /payment_intents': [200, { data: [cobranca({ metadata: { tituloId: 't1', cartaoId: CARTAO, tentativa: '1' } })] }],
    });
    expect(await cobrar(s)).toBe('esperando');
    expect(ler(COLECOES.titulos, 't1').status).toBe('aberto');
    fora = false;
    expect(await cobrar(s)).toBe('pago');
    expect(s.feitos('POST /payment_intents')).toHaveLength(1);
  });
  it.each([
    ['trancado', { contrato: { status: 'trancado' } }],
    ['cancelado', { contrato: { status: 'cancelado' } }],
    ['devolvida pela equipe', { t1: { pagamentoLink: { status: 'pago', pedido: { id: 'pi_1' } } } }],
    ['a vencer', { t1: { vencimento: '2026-12-25' } }],
  ])('não cobra: %s', async (_, resto) => {
    comCartao({}, resto);
    const s = stripeFalsa({ 'POST /payment_intents': [200, cobranca()] });
    expect(['nada', 'sem_vencida']).toContain(await cobrar(s));
    expect(s.pedidos).toHaveLength(0);
  });
  it('a equipe cobra o bloqueado com o Tentar agora', async () => {
    comCartao({ status: 'bloqueada', bloqueadaEm: '2026-12-20', tentativa: { tituloId: 't1', n: 3, em: '2026-12-20', proximaEm: null } }, { t1: { vencimento: '2026-12-14' } });
    const s = stripeFalsa({ 'POST /payment_intents': [200, cobranca()] });
    expect((await equipe('pay-rec-cobrar', {}, s.opts)).corpo).toEqual({ resultado: 'pago' });
    expect(ler(COLECOES.contratos, 'k1').recorrencia).toMatchObject({ status: 'ativa', bloqueadaEm: null, tentativa: null });
  });
  it('a recusa marca a parcela, e receber no balcão tira de Clientes bloqueados na hora', async () => {
    comCartao();
    const s = stripeFalsa({ 'POST /payment_intents': recusa() });
    for (const d of ['2026-12-24', '2026-12-27', '2026-12-30']) await cobrar(s, dia(d));
    expect(ler(COLECOES.titulos, 't1').cartaoRecusado).toMatchObject({ em: '2026-12-30', n: 3, motivo: 'Sem limite no cartão' });
    // Ainda em aberto, continua preso.
    await equipe('pay-link-cancelar', { tituloIds: ['t1'] }, s.opts);
    expect(ler(COLECOES.contratos, 'k1').recorrencia.status).toBe('bloqueada');
    ctx.banco.semear(A(COLECOES.titulos, 't1'), { ...ler(COLECOES.titulos, 't1'), status: 'pago' });
    await equipe('pay-link-cancelar', { tituloIds: ['t1'] }, s.opts);
    expect(ler(COLECOES.contratos, 'k1').recorrencia).toMatchObject({ status: 'ativa', bloqueadaEm: null, tentativa: null });
  });
  it('sem cartão, a equipe recebe o motivo', async () => {
    semear({ recorrencia: { status: 'aguardando', cartaoId: null } });
    expect((await equipe('pay-rec-cobrar', {}, stripeFalsa().opts)).status).toBe(409);
  });
});

describe('a tarefa da manhã', () => {
  const rodar = async (s, agora = AGORA, segredo = 'x') => {
    const [saida, res] = resposta();
    await handlePayDiario({ method: 'GET', headers: { authorization: `Bearer ${segredo}` } }, res, { agora, opts: s.opts, env: { CRON_SECRET: 'x' } });
    return saida;
  };
  it('sem o segredo não roda', async () => {
    expect((await rodar(stripeFalsa(), AGORA, 'y')).status).toBe(401);
  });
  it('cobra e, rodando de novo, não repete', async () => {
    comCartao();
    const s = stripeFalsa({ 'POST /payment_intents': [200, cobranca()] });
    expect((await rodar(s)).corpo.academias[0]).toMatchObject({ cobrados: 1 });
    expect((await rodar(s)).corpo.academias[0]).toMatchObject({ cobrados: 0 });
    expect(s.feitos('POST /payment_intents')).toHaveLength(1);
  });
  it('solta o bloqueado que pagou no balcão', async () => {
    comCartao({ status: 'bloqueada', tentativa: { tituloId: 't1', n: 3 } }, { t1: { status: 'pago' } });
    await rodar(stripeFalsa());
    expect(ler(COLECOES.contratos, 'k1').recorrencia).toMatchObject({ status: 'ativa', tentativa: null });
  });
});
