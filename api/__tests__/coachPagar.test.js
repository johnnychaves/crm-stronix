import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// O aluno paga a parcela pelo app do Coach (coach-financeiro-pagar): o link nasce
// na hora, só para a parcela dele, em aberto e que não vai no cartão cadastrado.
// Firestore em memória e Stripe trocada por um fetch falso.
const ctx = vi.hoisted(() => ({ banco: null, limite: { ok: true, chamadas: [] } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => null };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => false }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ pode: false, gestor: false, membro: null }) }));
vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (chave) => { ctx.limite.chamadas.push(chave); return { ok: ctx.limite.ok }; },
}));

const { handleCoach } = await import('../_coach.js');
const { handlePagarPeloApp, PAGAR_MENSAGENS } = await import('../_coachPagar.js');
const { generateCoachKey } = await import('../_coachKey.js');
const { PAY_ACADEMIAS } = await import('../_pay.js');

const ACAD = PAY_ACADEMIAS[0];
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
const AGORA = new Date('2026-12-25T21:00:00Z'); // 18h em Brasília
const ENV = { PAY_STRIPE_SECRET_KEY: `sk_test_51${'Ab3dEf7h'.repeat(6)}` };

function stripeFalsa() {
  const pedidos = [];
  const fetchImpl = async (url, o) => {
    pedidos.push({ caminho: url.replace('https://api.stripe.com/v1', ''), corpo: Object.fromEntries(new URLSearchParams(o.body || '')) });
    return { ok: true, status: 200, json: async () => ({ id: 'plink_DoApp123456', url: 'https://buy.stripe.com/DoApp123456', active: true }) };
  };
  return { pedidos, opts: { env: ENV, fetchImpl } };
}
const acesso = async () => ({ tenantId: ACAD, tenant: ctx.banco.ler(`tenants/${ACAD}`) });
const resposta = () => {
  const saida = { status: null, corpo: null };
  return [saida, { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } }];
};
async function pagar(corpo = {}, { opts, agora = AGORA } = {}) {
  const [saida, res] = resposta();
  await handlePagarPeloApp({ body: { leadId: 'ana', tituloId: 't1', ...corpo } }, res, acesso, { agora, opts });
  return saida;
}
const titulo = (extra) => ({ tenantId: ACAD, leadId: 'ana', contratoId: 'c1', rotulo: 'Parcela 1 de 12', ordem: 1, status: 'aberto', valorCentavos: 27390, vencimento: '2027-01-08', ...extra });
const semearPay = (ligado) => ctx.banco.semear(`tenants/${ACAD}`, {
  status: 'active', modules: ['faltosos'], integrations: { pay: { ligado }, coach: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } },
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
  ctx.banco.limpar();
  ctx.limite = { ok: true, chamadas: [] };
  semearPay(true);
  ctx.banco.semear(A('stronix_leads', 'ana'), { name: 'Ana Souza', whatsapp: '51999990000' });
  ctx.banco.semear(A('stronix_contratos', 'c1'), { leadId: 'ana', planName: 'Anual Musculação', status: 'ativo' });
  ctx.banco.semear(A('stronix_titulos', 't1'), titulo());
});
afterEach(() => vi.useRealTimers());

describe('coach-financeiro-pagar', () => {
  it('cria o link da parcela em aberto e grava no nome do app', async () => {
    const p = stripeFalsa();
    const r = await pagar({}, p);
    expect(r).toEqual({ status: 200, corpo: { url: 'https://buy.stripe.com/DoApp123456', valorCentavos: 27390 } });
    expect(p.pedidos.map((x) => x.caminho)).toEqual(['/payment_links']);
    expect(JSON.stringify(p.pedidos)).not.toMatch(/Ana Souza|51999990000/);
    expect(ctx.banco.ler(A('stronix_titulos', 't1')).pagamentoLink).toMatchObject({ id: 'plink_DoApp123456', status: 'ativo', porId: null, porNome: 'App do aluno' });
  });

  it('a vencida vai com a multa e os juros do dia, e a avulsa também paga', async () => {
    ctx.banco.semear(A('stronix_config', 'financeiro'), { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 });
    ctx.banco.semear(A('stronix_titulos', 't1'), titulo({ vencimento: '2026-12-15' }));
    expect((await pagar({}, stripeFalsa())).corpo.valorCentavos).toBe(27390 + 548 + 91);
    ctx.banco.semear(A('stronix_titulos', 'av'), titulo({ contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta', valorCentavos: 5000 }));
    expect((await pagar({ tituloId: 'av' }, stripeFalsa())).corpo.valorCentavos).toBe(5000);
  });

  it('o link que a equipe mandou só com Pix continua valendo', async () => {
    const link = { id: 'plink_DaEquipe1234', url: 'https://buy.stripe.com/DaEquipe1234', status: 'ativo', expiraEm: '2027-01-08T23:59:59-03:00', valorCentavos: 27390, principalCentavos: 27390, formas: ['pix'], ambiente: 'teste' };
    ctx.banco.semear(A('stronix_titulos', 't1'), titulo({ pagamentoLink: link }));
    const p = stripeFalsa();
    expect((await pagar({}, p)).corpo.url).toBe(link.url);
    expect(p.pedidos).toEqual([]);
  });

  it('o link do modo de teste não serve com a chave de verdade', async () => {
    ctx.banco.semear(A('stronix_titulos', 't1'), titulo({ pagamentoLink: {
      id: 'plink_DeTeste12345', url: 'https://buy.stripe.com/test_x', status: 'ativo', expiraEm: '2027-01-08T23:59:59-03:00', valorCentavos: 27390, principalCentavos: 27390, formas: ['pix', 'cartao'], ambiente: 'teste',
    } }));
    const p = stripeFalsa();
    p.opts.env = { PAY_STRIPE_SECRET_KEY: `sk_live_51${'Ab3dEf7h'.repeat(6)}` };
    expect((await pagar({}, p)).corpo.url).toBe('https://buy.stripe.com/DoApp123456');
  });

  // Regressão: a Stripe devolve o mesmo link aos dois pedidos, e o segundo
  // desligava na Stripe o link que o primeiro tinha acabado de entregar.
  it('dois toques juntos entregam o mesmo link, sem desligar nenhum', async () => {
    const p = stripeFalsa();
    const criar = p.opts.fetchImpl;
    // O segundo toque grava enquanto a Stripe ainda responde ao primeiro.
    let b = null;
    p.opts.fetchImpl = async (...args) => {
      if (!b) { b = {}; b = await pagar({}, p); }
      return criar(...args);
    };
    const a = await pagar({}, p);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.corpo.url).toBe(b.corpo.url);
    expect(p.pedidos.filter((x) => x.corpo.active === 'false')).toEqual([]);
  });

  it('a parcela de outro aluno responde igual à que não existe', async () => {
    ctx.banco.semear(A('stronix_titulos', 't9'), titulo({ leadId: 'bia' }));
    const p = stripeFalsa();
    const deOutro = await pagar({ tituloId: 't9' }, p);
    expect(deOutro).toEqual(await pagar({ tituloId: 'nada' }, p));
    expect(deOutro).toMatchObject({ status: 404, corpo: { error: 'sem_parcela' } });
    expect(p.pedidos).toEqual([]);
  });

  it('a parcela do cartão cadastrado não vira link; sem cartão, vira', async () => {
    const contrato = (recorrencia) => ctx.banco.semear(A('stronix_contratos', 'c1'), { leadId: 'ana', planName: 'Recorrente', status: 'ativo', recorrenciaRegra: { renova: true }, recorrencia });
    contrato({ status: 'ativa', cartaoId: 'x' });
    const p = stripeFalsa();
    expect(await pagar({}, p)).toMatchObject({ status: 409, corpo: { error: 'no_cartao', message: PAGAR_MENSAGENS.cartao } });
    expect(p.pedidos).toEqual([]);
    contrato({ status: 'aguardando' });
    expect((await pagar({}, p)).status).toBe(200);
  });

  it('parcela paga, Pay desligado, pedido torto e limite', async () => {
    const p = stripeFalsa();
    ctx.banco.semear(A('stronix_titulos', 't2'), titulo({ status: 'pago' }));
    expect(await pagar({ tituloId: 't2' }, p)).toMatchObject({ status: 409, corpo: { error: 'nao_aberto', message: PAGAR_MENSAGENS.aberta } });
    expect((await pagar({ leadId: '../x' }, p)).status).toBe(400);
    expect((await pagar({ tituloId: null }, p)).status).toBe(400);
    semearPay(false);
    expect(await pagar({}, p)).toMatchObject({ status: 409, corpo: { error: 'desligado' } });
    ctx.limite.ok = false;
    expect((await pagar({}, p)).status).toBe(429);
    expect(p.pedidos).toEqual([]);
  });

  it('a Stripe fora: a frase é a do aluno, não a da equipe', async () => {
    const p = stripeFalsa();
    p.opts.fetchImpl = async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'Invalid API Key' } }) });
    expect(await pagar({}, p)).toEqual({ status: 409, corpo: { error: 'pagamento_fora', message: PAGAR_MENSAGENS.fora } });
  });

  it('chega pela chave do Coach, e sem ela é 401', async () => {
    const pedir = async (chave) => {
      const [saida, res] = resposta();
      await handleCoach({ method: 'POST', headers: { 'x-coach-key': chave }, body: { action: 'coach-financeiro-pagar', tenant: ACAD, leadId: 'ana', tituloId: 'nada' } }, res);
      return saida.status;
    };
    expect(await pedir('errada')).toBe(401);
    expect(await pedir(CHAVE)).toBe(404);
  });
});
