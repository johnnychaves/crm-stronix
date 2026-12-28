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
const { nomeNoAviso, vaiNoCartao } = await import('../../src/lib/pay/recorrencia.js');
const { handleCartaoPublico, handlePayDiario, cobrarContrato, corpoDaSessao, CARTOES } = rec;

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
    const corpo = o.body ? Object.fromEntries(new URLSearchParams(o.body)) : null;
    pedidos.push({ rota: `${o.method} ${caminho}`, corpo, idem: o.headers['Idempotency-Key'] || null });
    // A Stripe de verdade recusa isto desde a versão endive (24/12/2026: a
    // página do cartão não abria, e a cobrança do mês cairia igual).
    if (/^\/(checkout\/sessions|payment_intents)$/.test(caminho) && corpo && 'payment_method_types[0]' in corpo) {
      return { ok: false, status: 400, json: async () => ({ error: { type: 'invalid_request_error', code: 'payment_method_types_no_longer_supported' } }) };
    }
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
    expect(corpo).toMatchObject({ mode: 'payment', 'line_items[0][price_data][unit_amount]': '27390', 'payment_intent_data[setup_future_usage]': 'off_session', 'metadata[cartaoId]': LINK, 'allowed_payment_method_types[0]': 'card' });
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

describe('a página da Stripe', () => {
  it('só guardar o cartão leva a moeda, que a Stripe exige sem parcela para cobrar', () => {
    const corpo = corpoDaSessao({ parcela: null, plano: 'Flow', cartaoId: LINK, url: 'https://x.test' });
    expect(corpo).toMatchObject({ mode: 'setup', currency: 'brl', allowed_payment_method_types: ['card'] });
    expect(corpo).not.toHaveProperty('payment_method_types');
  });
});

describe('a cobrança do mês', () => {
  const cobrar = (s, agora = AGORA, forcar = false) => cobrarContrato({ tenantId: ACAD, contratoId: 'k1', agora, forcar, opts: s.opts });

  // Devolver ao aluno e cobrar de novo no dia seguinte seria pior que não devolver.
  it.each([
    ['com o pagamento devolvido no link', { pagamentoLink: { id: 'pi_1', status: 'devolvido', pedido: { id: 'pi_1' } } }],
    ['com um link novo por cima', { pagamentoLink: { id: 'plink_2', status: 'cancelado' }, estornos: [{ recebimento: { porId: 'stripe' } }] }],
  ])('a parcela devolvida não volta sozinha para o cartão, %s', async (_, extra) => {
    comCartao();
    ctx.banco.semear(A(COLECOES.titulos, 't1'), { ...ler(COLECOES.titulos, 't1'), ...extra });
    const s = stripeFalsa({ 'POST /payment_intents': [200, cobranca()] });
    expect(await cobrar(s)).toBe('sem_vencida');
    expect(s.feitos('POST /payment_intents')).toHaveLength(0);
    expect(vaiNoCartao({ status: 'aberto', ...extra }, { recorrenciaRegra: {}, recorrencia: { status: 'ativa' } })).toBe(false);
  });

  it('cobra a vencida, dá baixa e não repete no mesmo dia', async () => {
    comCartao();
    const s = stripeFalsa({ 'POST /payment_intents': [200, cobranca()] });
    expect(await cobrar(s)).toBe('pago');
    expect(await cobrar(s)).toBe('sem_vencida');
    const [p] = s.feitos('POST /payment_intents');
    expect(p.idem).toBe(`rec-t1-${CARTAO}-1`);
    expect(p.corpo).toMatchObject({ amount: '27390', 'allowed_payment_method_types[0]': 'card', off_session: 'true', customer: 'cus_Abc12345', 'metadata[tituloId]': 't1' });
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
  // Bug de 24/12/2026: o pedido que a Stripe não entende contava como cartão
  // recusado, com aviso ao aluno.
  it('o erro do nosso pedido não vira recusa do cartão', async () => {
    comCartao();
    const s = stripeFalsa({ 'POST /payment_intents': [400, { error: { type: 'invalid_request_error', code: 'parameter_unknown' } }] });
    expect(await cobrar(s)).toBe('esperando');
    expect(ler(COLECOES.contratos, 'k1').recorrencia.status).toBe('ativa');
    expect(ler(COLECOES.titulos, 't1').cartaoRecusado).toBeUndefined();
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

// Johnny, 24/12/2026: "eu de forma manual, forçar o processamento", com a
// parcela em aberto, pela janela Receber.
describe('a parcela cobrada na mão, pelo Receber', () => {
  const cobrar = (s, tituloId = 't2') => equipe('pay-rec-cobrar', { tituloId }, s.opts);
  const daT2 = (extra = {}) => cobranca({ metadata: { tituloId: 't2' }, ...extra });

  it('cobra a que ainda não venceu, dá baixa e devolve o comprovante', async () => {
    comCartao();
    const s = stripeFalsa({ 'POST /payment_intents': [200, daT2()] });
    const r = await cobrar(s);
    expect(r).toMatchObject({ status: 200, corpo: { resultado: 'pago', comprovante: { tituloIds: ['t2'], status: 'valido' } } });
    const [p] = s.feitos('POST /payment_intents');
    expect(p.corpo).toMatchObject({ amount: '27390', off_session: 'true', 'metadata[tituloId]': 't2', 'metadata[cartaoId]': CARTAO });
    expect(p.idem).toBe(`mao-t2-${p.corpo['metadata[manual]']}`);
    expect(ler(COLECOES.titulos, 't2')).toMatchObject({ status: 'pago', cartaoManual: { processando: false, porNome: 'Ana Gestora' } });
    expect(ler(COLECOES.titulos, 't1').status).toBe('aberto');
    expect((await cobrar(s)).status).toBe(409);
    expect(s.feitos('POST /payment_intents')).toHaveLength(1);
  });
  it('a recusa não conta nas tentativas, não bloqueia nem avisa o aluno, e dá para tentar de novo', async () => {
    comCartao();
    const antes = ler(COLECOES.contratos, 'k1').recorrencia;
    const s = stripeFalsa({ 'POST /payment_intents': recusa() });
    for (let i = 0; i < 4; i += 1) expect((await cobrar(s)).corpo).toEqual({ resultado: 'recusado', motivo: 'Sem limite no cartão' });
    expect(ler(COLECOES.contratos, 'k1').recorrencia).toEqual(antes);
    expect(ler(COLECOES.titulos, 't2')).toMatchObject({ status: 'aberto', cartaoManual: { processando: false } });
    expect(ler(COLECOES.titulos, 't2').cartaoRecusado).toBeUndefined();
    expect(new Set(s.pedidos.map((p) => p.idem)).size).toBe(4);
    expect(lista(CARTOES)).toHaveLength(1); // o aviso ao aluno criaria um link novo
    expect(lista(COLECOES.interacoes)[0].text).toBe('Cartão recusado na parcela 2 de 12, de R$ 273,90, cobrada por Ana Gestora. Sem limite no cartão. Nada foi cobrado.');
  });
  it('sem resposta, procura na Stripe antes de cobrar de novo', async () => {
    comCartao();
    let fora = true;
    const s = stripeFalsa({
      'POST /payment_intents': () => (fora ? [0] : [200, daT2()]),
      'GET /payment_intents': () => [200, { data: fora ? [] : [daT2({ metadata: { tituloId: 't2', cartaoId: CARTAO, manual: ler(COLECOES.titulos, 't2').cartaoManual.id } })] }],
    });
    expect((await cobrar(s)).corpo).toEqual({ resultado: 'esperando' });
    // A Stripe ainda não tem o pedido: repete com a mesma chave.
    await cobrar(s);
    const envios = s.feitos('POST /payment_intents');
    expect(envios).toHaveLength(2);
    expect(envios[1].idem).toBe(envios[0].idem);
    fora = false;
    expect((await cobrar(s)).corpo).toMatchObject({ resultado: 'pago' });
    expect(s.feitos('POST /payment_intents')).toHaveLength(2);
  });
  it('a cobrança do mês e a da mão não cobram a mesma parcela juntas', async () => {
    comCartao({ tentativa: { tituloId: 't1', n: 1, em: '2026-12-24', processando: true, proximaEm: null } });
    let s = stripeFalsa({ 'POST /payment_intents': [200, cobranca()] });
    expect((await cobrar(s, 't1')).corpo).toEqual({ resultado: 'esperando' });
    expect(s.pedidos).toHaveLength(0);
    // Ao contrário: a da mão ficou sem resposta, e a tarefa termina a mesma.
    comCartao({}, { t1: { cartaoManual: { id: 'abc', cartaoId: CARTAO, processando: true } } });
    s = stripeFalsa({ 'GET /payment_intents': [200, { data: [cobranca({ metadata: { tituloId: 't1', cartaoId: CARTAO, manual: 'abc' } })] }] });
    expect(await cobrarContrato({ tenantId: ACAD, contratoId: 'k1', agora: AGORA, opts: s.opts })).toBe('pago');
    expect(s.feitos('POST /payment_intents')).toHaveLength(0);
    expect(ler(COLECOES.titulos, 't1')).toMatchObject({ status: 'pago', cartaoManual: { processando: false } });
  });
  it('a devolvida pode ser cobrada de novo, e a bloqueada paga solta o contrato', async () => {
    comCartao({ status: 'bloqueada', bloqueadaEm: '2026-12-20', tentativa: { tituloId: 't1', n: 3, proximaEm: null } }, { t1: { pagamentoLink: { id: 'x', status: 'pago', pedido: { id: 'pi_Antigo123' } } } });
    const s = stripeFalsa({ 'POST /payment_intents': [200, cobranca()] });
    expect((await cobrar(s, 't1')).corpo.resultado).toBe('pago');
    expect(ler(COLECOES.contratos, 'k1').recorrencia).toMatchObject({ status: 'ativa', bloqueadaEm: null, tentativa: null });
  });
  it.each([
    ['de outro contrato', {}, { t2: { contratoId: 'k9' } }],
    ['já paga', {}, { t2: { status: 'pago' } }],
    ['do contrato trancado', {}, { contrato: { status: 'trancado' } }],
    ['depois do último dia do aviso prévio', { saida: { ate: '2027-01-23' } }, {}],
  ])('não cobra a parcela %s', async (_, extra, resto) => {
    comCartao(extra, resto);
    const s = stripeFalsa({ 'POST /payment_intents': [200, daT2()] });
    expect((await cobrar(s)).status).toBe(409);
    expect(s.pedidos).toHaveLength(0);
  });
  it('sem cartão ou com o id torto, recusa sem falar com a Stripe', async () => {
    semear({ recorrencia: { status: 'aguardando', cartaoId: null } });
    const s = stripeFalsa();
    expect((await cobrar(s)).corpo.error).toBe('sem_cartao');
    expect((await cobrar(s, '../x')).status).toBe(400);
    expect(s.pedidos).toHaveLength(0);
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

describe('o fim do plano', () => {
  const PLANO = { name: 'Clube+ Flow', value: 3600, durationMonths: 12, tipo: 'com_recorrencia', active: true, recorrencia: { renova: true, avisoDias: 30 } };
  // O contrato de 24/12/2026 a 23/12/2027, com tudo pago menos o que o teste mudar.
  const noFim = (extra = {}, resto = {}) => {
    comCartao(extra, { t1: { status: 'pago' }, t2: { status: 'pago' }, ...resto, contrato: { planId: 'p1', value: 3286.8, startsAt: new Date('2026-12-24T03:00:00Z'), endsAt: new Date('2027-12-23T03:00:00Z'), ...resto.contrato } });
    ctx.banco.semear(A('stronix_planos', 'p1'), { ...PLANO, ...resto.plano });
    ctx.banco.semear(A(COLECOES.leads, 'l1'), {
      name: 'Carla Menezes', email: 'carla@exemplo.com', consultantId: 'c1', consultantName: 'Bia', consultantAuthUid: 'u-dono', lifecycleStage: 'cliente', status: 'Venda',
      currentContractId: 'k1', currentContractStatus: 'ativo', currentContractEndsAt: new Date('2027-12-23T03:00:00Z'), ...resto.lead,
    });
  };
  const rodar = async (em, s = stripeFalsa({ 'POST /payment_methods/pm_Abc12345/detach': [200, {}] })) => {
    const emails = [];
    const [saida, res] = resposta();
    const opts = { ...s.opts, sendMail: async (m) => { emails.push(m); } };
    await handlePayDiario({ method: 'GET', headers: { authorization: 'Bearer x' } }, res, { agora: dia(em), opts, env: { CRON_SECRET: 'x' } });
    return { conta: saida.corpo.academias[0], emails, s };
  };
  const contrato = (id = 'k1') => ler(COLECOES.contratos, id);
  const lead = () => ler(COLECOES.leads, 'l1');

  it('avisa 30 dias antes, uma vez, com o preço do plano congelado', async () => {
    noFim();
    expect((await rodar('2027-11-22')).conta).toMatchObject({ avisados: 0 });
    expect(lead().renovacaoAutomatica).toBe('k1');
    const r = await rodar('2027-11-23');
    expect(r.conta).toMatchObject({ avisados: 1 });
    expect(r.emails).toHaveLength(1);
    expect(r.emails[0].subject).toBe('Seu plano Clube+ Flow renova em 23/12');
    expect(r.emails[0].text).toContain('R$ 300,00 por mês');
    expect(contrato().recorrencia.avisoRenovacao).toMatchObject({ em: '2027-11-23', fimDia: '2027-12-23', meses: 12, totalCentavos: 360000, valorCentavos: 30000 });
    expect((await rodar('2027-11-24')).emails).toHaveLength(0);
  });
  it('renova no último dia pelo preço avisado, com 12 parcelas, o mesmo cartão e sem comissão', async () => {
    noFim();
    await rodar('2027-11-23');
    ctx.banco.semear(A('stronix_planos', 'p1'), { ...PLANO, value: 4800, active: false });
    expect((await rodar('2027-12-22')).conta.renovados).toBe(0);
    expect((await rodar('2027-12-23')).conta.renovados).toBe(1);
    const novo = contrato('k1-r');
    expect(novo).toMatchObject({
      renewedFromId: 'k1', value: 3600, seamless: true, status: 'ativo', consultantId: 'c1', renovadoSozinho: true,
      comissaoRegra: { geraComissao: false }, recorrencia: { status: 'ativa', renova: true, cartaoId: CARTAO, cartao: { final: '4242' } },
    });
    expect(novo.startsAt).toEqual(new Date('2027-12-24T03:00:00Z'));
    const parcelas = lista(COLECOES.titulos).filter((t) => t.contratoId === 'k1-r');
    expect(parcelas).toHaveLength(12);
    expect(parcelas.map((t) => t.vencimento).sort()[0]).toBe('2027-12-24');
    expect(parcelas.every((t) => t.valorCentavos === 30000 && t.status === 'aberto' && t.donoAuthUid === 'u-dono')).toBe(true);
    expect(contrato().recorrencia.status).toBe('encerrada');
    expect(contrato().endsAt).toEqual(new Date('2027-12-23T03:00:00Z'));
    expect(lead()).toMatchObject({ currentContractId: 'k1-r', renovacaoAutomatica: null });
    expect(ler(CARTOES, CARTAO)).toMatchObject({ contratoId: 'k1-r', contratoInicialId: 'k1', status: 'cadastrado' });
    expect(lista(COLECOES.registro).some((l) => l.tipo === 'renovacao_lancada' && l.porNome === 'Sistema')).toBe(true);
    // De novo no mesmo dia: nada muda.
    expect((await rodar('2027-12-23')).conta.renovados).toBe(0);
    expect(lista(COLECOES.titulos).filter((t) => t.contratoId === 'k1-r')).toHaveLength(12);
  });
  it('a primeira parcela da renovação é cobrada no dia seguinte, no mesmo cartão', async () => {
    noFim({ avisoRenovacao: { em: '2027-11-23', fimDia: '2027-12-23', meses: 12, planoCentavos: 360000, totalCentavos: 360000, valorCentavos: 30000, adicionais: [] } });
    await rodar('2027-12-23');
    const s = stripeFalsa({ 'POST /payment_intents': [200, cobranca({ amount: 30000, amount_received: 30000 })] });
    expect((await rodar('2027-12-24', s)).conta.cobrados).toBe(1);
    expect(s.feitos('POST /payment_intents')[0].corpo).toMatchObject({ customer: 'cus_Abc12345', amount: '30000' });
  });
  it('com parcela vencida, espera; resolvida, renova; depois de 10 dias desiste', async () => {
    const avisoRenovacao = { em: '2027-11-23', fimDia: '2027-12-23', meses: 12, planoCentavos: 360000, totalCentavos: 360000, valorCentavos: 30000, adicionais: [] };
    noFim({ status: 'bloqueada', tentativa: { tituloId: 't2', n: 3 }, avisoRenovacao }, { t2: { status: 'aberto', vencimento: '2027-11-24' } });
    expect((await rodar('2027-12-23')).conta.renovados).toBe(0);
    ctx.banco.semear(A(COLECOES.titulos, 't2'), { ...ler(COLECOES.titulos, 't2'), status: 'pago' });
    expect((await rodar('2027-12-28')).conta.renovados).toBe(1);
    noFim({ avisoRenovacao });
    const tarde = await rodar('2028-01-05');
    expect(tarde.conta).toMatchObject({ renovados: 0, encerrados: 1 });
    expect(tarde.s.feitos('POST /payment_methods/pm_Abc12345/detach')).toHaveLength(1);
  });
  it('não renova: plano fora de venda, renovação desligada ou outro contrato já lançado', async () => {
    noFim({}, { plano: { active: false } });
    await rodar('2027-11-23');
    expect(contrato().recorrencia).toMatchObject({ semRenovacao: 'plano' });
    expect(lead().renovacaoAutomatica || null).toBeNull();
    noFim({ renova: false });
    expect((await rodar('2027-11-23')).emails).toHaveLength(0);
    expect(lead().renovacaoAutomatica || null).toBeNull();
    expect((await rodar('2027-12-24')).conta.encerrados).toBe(1);
    noFim({ avisoRenovacao: { em: '2027-11-23', fimDia: '2027-12-23' } }, { lead: { currentContractId: 'k9' } });
    expect((await rodar('2027-12-23')).conta.renovados).toBe(0);
  });
  it('avisa a cobrança 3 dias antes, só por e-mail e uma vez', async () => {
    noFim({}, { t2: { status: 'aberto' } });
    expect((await rodar('2027-01-20')).emails).toHaveLength(0);
    const r = await rodar('2027-01-21');
    expect(r.emails[0].text).toContain('Em 24/01 vamos cobrar R$ 273,90 do seu plano Clube+ Flow no Visa final 4242.');
    expect((await rodar('2027-01-22')).emails).toHaveLength(0);
  });
  it('desligar e ligar a renovação fica no Registro geral e esquece o preço avisado', async () => {
    noFim({ avisoRenovacao: { em: '2027-11-23', fimDia: '2027-12-23' } });
    const r = await equipe('pay-rec-renova', { renova: false }, stripeFalsa().opts, dia('2027-11-25'));
    expect(r.corpo.recorrencia).toMatchObject({ renova: false, avisoRenovacao: null, cartaoId: CARTAO });
    expect(lista(COLECOES.registro)[0]).toMatchObject({ tipo: 'renovacao_automatica', porNome: 'Ana Gestora' });
    await equipe('pay-rec-renova', { renova: true }, stripeFalsa().opts, dia('2027-11-26'));
    expect(lead().renovacaoAutomatica).toBe('k1');
    expect((await equipe('pay-rec-renova', {}, stripeFalsa().opts)).status).toBe(400);
  });
  it('aviso prévio: cobra até o último dia, cancela no seguinte e não cobra o resto', async () => {
    noFim({}, { t2: { status: 'aberto' } });
    ctx.banco.semear(A(COLECOES.titulos, 't3'), parcela(3));
    const r = await equipe('pay-rec-sair', { sair: true, motivo: 'Mudou de cidade' }, stripeFalsa().opts, dia('2027-01-05'));
    expect(r.corpo.recorrencia.saida).toEqual({ pedidaEm: '2027-01-05', ate: '2027-02-04', motivo: 'Ficou longe', porNome: 'Ana Gestora' });
    expect((await equipe('pay-rec-sair', { sair: true, motivo: 'longe' }, stripeFalsa().opts, dia('2027-01-06'))).status).toBe(409);
    const s = stripeFalsa({ 'POST /payment_intents': [200, cobranca({ metadata: { tituloId: 't2' } })], 'POST /payment_methods/pm_Abc12345/detach': [200, {}] });
    expect((await rodar('2027-01-24', s)).conta.cobrados).toBe(1);
    expect((await rodar('2027-02-04', s)).conta.cancelados).toBe(0);
    expect((await rodar('2027-02-05', s)).conta.cancelados).toBe(1);
    expect(contrato()).toMatchObject({ status: 'cancelado', cancelReason: 'Ficou longe', recorrencia: { status: 'encerrada' } });
    expect(contrato().cancelledAt).toEqual(new Date('2027-02-04T03:00:00Z'));
    expect(ler(COLECOES.titulos, 't3')).toMatchObject({ status: 'cancelado', cancelamento: { motivo: 'Contrato cancelado', porNome: 'Sistema' } });
    expect(ler(COLECOES.titulos, 't2').status).toBe('pago');
    expect(lead().currentContractStatus).toBe('cancelado');
    expect((await rodar('2027-02-24', s)).conta.cobrados).toBe(0);
    expect(s.feitos('POST /payment_intents')).toHaveLength(1);
  });
  it('o aviso prévio se desfaz, e não cabe perto do fim do contrato', async () => {
    noFim();
    await equipe('pay-rec-sair', { sair: true, motivo: 'longe' }, stripeFalsa().opts, dia('2027-01-05'));
    expect((await equipe('pay-rec-sair', { sair: false }, stripeFalsa().opts, dia('2027-01-10'))).corpo.recorrencia.saida).toBeNull();
    const r = await equipe('pay-rec-sair', { sair: true, motivo: 'longe' }, stripeFalsa().opts, dia('2027-12-01'));
    expect(r.status).toBe(409);
    expect(r.corpo.message).toContain('desligar a renovação');
  });
  it('o encerramento se programa para outro dia, sempre com 30 dias e antes do fim', async () => {
    noFim({}, { t2: { status: 'pago' } });
    const pedir = (ate) => equipe('pay-rec-sair', { sair: true, motivo: 'longe', ate }, stripeFalsa().opts, dia('2027-01-05'));
    for (const [ate, frase] of [['2027-02-03', 'a partir de 04/02/2027'], ['2027-12-23', 'já termina em 23/12/2027'], ['2027-02-31', 'Escolha o último dia'], ['amanhã', 'Escolha o último dia']]) {
      const r = await pedir(ate);
      expect(r.status).toBe(409);
      expect(r.corpo.message).toContain(frase);
    }
    expect((await pedir('2027-06-30')).corpo.recorrencia.saida.ate).toBe('2027-06-30');
    expect(lista(COLECOES.registro).at(-1)).toMatchObject({ tipo: 'aviso_previo', motivo: 'Ficou longe' });
    expect((await rodar('2027-06-30')).conta.cancelados).toBe(0);
    expect(contrato().status).toBe('ativo');
    expect((await rodar('2027-07-01', stripeFalsa({ 'POST /payment_methods/pm_Abc12345/detach': [200, {}] }))).conta.cancelados).toBe(1);
    expect(contrato()).toMatchObject({ status: 'cancelado', cancelReason: 'Ficou longe' });
  });
  // Achado em 24/12/2026: a rodada da manhã só lia o contrato com cartão, e o
  // encerramento de quem nunca cadastrou um ficava programado para sempre.
  it('o encerramento programado vale também para quem ainda não cadastrou o cartão', async () => {
    noFim({ status: 'aguardando', cartaoId: null, cartao: null });
    await equipe('pay-rec-sair', { sair: true, motivo: 'longe' }, stripeFalsa().opts, dia('2027-01-05'));
    expect((await rodar('2027-02-04')).conta.cancelados).toBe(0);
    expect((await rodar('2027-02-05')).conta.cancelados).toBe(1);
    expect(contrato()).toMatchObject({ status: 'cancelado', recorrencia: { status: 'encerrada' } });
  });
  it('sem cartão e sem encerramento, a rodada da manhã não mexe no contrato', async () => {
    noFim({ status: 'aguardando', cartaoId: null, cartao: null });
    await rodar('2028-03-01');
    expect(contrato()).toMatchObject({ status: 'ativo', recorrencia: { status: 'aguardando' } });
  });
  it('a recusa avisa o aluno com um link novo do cartão', async () => {
    noFim({}, { t1: { status: 'aberto' } });
    const r = await rodar('2026-12-24', stripeFalsa({ 'POST /payment_intents': recusa() }));
    const m = r.emails.find((e) => e.subject.startsWith('Não deu para cobrar'));
    expect(m.text).toMatch(/Vamos tentar de novo em 27\/12.*\nhttps:\/\/\S+\/cartao\/\S+\/[A-Za-z0-9]{24}$/s);
    expect(contrato().recorrencia.linkId).not.toBe(CARTAO);
    expect(contrato().recorrencia.cartaoId).toBe(CARTAO);
  });
  // Bug de 24/12/2026: o aviso dizia "do seu plano Plano No Limit".
  it('o nome do plano não repete a palavra plano no aviso', () => {
    expect(nomeNoAviso('Plano No Limit - Musculação')).toBe('plano No Limit - Musculação');
    expect(nomeNoAviso('No Limit')).toBe('plano No Limit');
    expect(nomeNoAviso('Planomax')).toBe('plano Planomax');
    expect(nomeNoAviso('Plano')).toBe('plano');
    expect(nomeNoAviso(null)).toBe('plano');
  });
});
