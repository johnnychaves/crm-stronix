import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Os pagamentos do STRONIX Fit que o Coach manda (coach-fit-pagamentos) e quem
// assina (fit-situacao). Firestore em memória e o Coach trocado por um fetch falso.
const ctx = vi.hoisted(() => ({ banco: null, limite: { ok: true }, auth: null, membro: null }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => false }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ membro: ctx.membro }) }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: ctx.limite.ok }) }));

const { handleCoach } = await import('../_coach.js');
const { handleFit, FIT_MSG } = await import('../_coachFit.js');
const { generateCoachKey } = await import('../_coachKey.js');
const { FIT_MAX } = await import('../../src/lib/financeiro/fit.js');

const ACAD = 'academia';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
const titulo = (id) => ctx.banco.ler(A('stronix_titulos', `fit-${id}`));

const resposta = () => {
  const saida = { status: null, corpo: null };
  return [saida, { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; }, setHeader() {} }];
};
async function mandar(itens, { chave = CHAVE } = {}) {
  const [saida, res] = resposta();
  await handleCoach({ method: 'POST', headers: { 'x-coach-key': chave }, body: { action: 'coach-fit-pagamentos', tenant: ACAD, itens } }, res);
  return saida;
}
const pagamento = (extra = {}) => ({
  pagamento: 'ch_3Abc123456', leadId: 'ana', em: '2026-12-31T23:30:00-03:00',
  brutoCentavos: 3990, devolvidoCentavos: 0, taxaCentavos: 226, ...extra,
});

beforeEach(() => {
  ctx.banco.limpar();
  ctx.limite.ok = true;
  ctx.auth = { tenantId: ACAD, uid: 'u-gestor' };
  ctx.membro = { id: 'u-gestor', role: 'admin' };
  ctx.banco.semear(`tenants/${ACAD}`, {
    displayName: 'Academia', status: 'active', modules: ['faltosos'],
    integrations: { coach: { keyHash, estado: 'ligado', revokedAt: null } },
  });
  ctx.banco.semear(A('stronix_leads', 'ana'), { name: 'Ana Souza', consultantAuthUid: 'u-consultor' });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('coach-fit-pagamentos', () => {
  it('vira um título já pago, no dia de Brasília, com o cheio e a taxa à parte', async () => {
    const r = await mandar([pagamento()]);
    expect(r).toEqual({ status: 200, corpo: { recebidos: ['ch_3Abc123456'], ignorados: 0 } });
    const t = titulo('ch_3Abc123456');
    expect(t).toMatchObject({
      tenantId: ACAD, leadId: 'ana', contratoId: null, origem: 'fit', fitPagamento: 'ch_3Abc123456',
      status: 'pago', valorCentavos: 3990, vencimento: '2026-12-31', ordem: 202612, donoAuthUid: 'u-consultor',
    });
    expect(t.recebimento).toMatchObject({ valorCentavos: 3990, taxaCentavos: 226, data: '2026-12-31', forma: 'Cartão de crédito', porNome: 'STRONIX Fit' });
  });

  it('o mesmo pagamento de novo não duplica e guarda a data de criação', async () => {
    await mandar([pagamento({ taxaCentavos: null })]);
    const antes = titulo('ch_3Abc123456');
    expect('taxaCentavos' in antes.recebimento).toBe(false);
    await mandar([pagamento()]);
    expect(titulo('ch_3Abc123456').criadoEm).toEqual(antes.criadoEm);
    expect(titulo('ch_3Abc123456').recebimento.taxaCentavos).toBe(226);
  });

  it('a devolução de uma parte baixa o valor; a inteira tira das contas e nunca vira dívida', async () => {
    await mandar([pagamento()]);
    await mandar([pagamento({ devolvidoCentavos: 1000 })]);
    expect(titulo('ch_3Abc123456')).toMatchObject({ status: 'pago', valorCentavos: 2990, recebimento: { valorCentavos: 2990 } });
    // O Coach pode ter perdido o vínculo com o aluno: o título continua nele.
    await mandar([pagamento({ devolvidoCentavos: 3990, leadId: null })]);
    const t = titulo('ch_3Abc123456');
    expect(t).toMatchObject({ status: 'cancelado', leadId: 'ana', valorCentavos: 3990 });
    expect(t.recebimento).toBeUndefined();
    expect(t.estornos).toHaveLength(1);
    await mandar([pagamento({ devolvidoCentavos: 3990 })]);
    expect(titulo('ch_3Abc123456').estornos).toEqual(t.estornos);
  });

  it('guarda também sem o cadastro do aluno, para o dinheiro não sumir', async () => {
    const r = await mandar([pagamento({ leadId: null }), pagamento({ pagamento: 'ch_outro12', leadId: 'excluido' })]);
    expect(r.corpo.recebidos).toHaveLength(2);
    expect(titulo('ch_3Abc123456')).toMatchObject({ leadId: null, donoAuthUid: null, status: 'pago' });
    expect(titulo('ch_outro12')).toMatchObject({ leadId: 'excluido', donoAuthUid: null });
  });

  it('o item fora do formato não entra na lista de recebidos', async () => {
    const r = await mandar([pagamento(), pagamento({ pagamento: 'a/b' }), pagamento({ pagamento: 'ch_mais1234', devolvidoCentavos: 4000 }), null]);
    expect(r.corpo).toEqual({ recebidos: ['ch_3Abc123456'], ignorados: 3 });
  });

  it('recusa sem a chave, sem itens, acima do máximo e no limite', async () => {
    expect((await mandar([pagamento()], { chave: 'sck_errada' })).status).toBe(401);
    expect((await mandar([])).status).toBe(400);
    expect((await mandar(Array.from({ length: FIT_MAX + 1 }, () => pagamento()))).status).toBe(400);
    ctx.limite.ok = false;
    expect((await mandar([pagamento()])).status).toBe(429);
    expect(titulo('ch_3Abc123456')).toBeUndefined();
  });
});

describe('fit-situacao', () => {
  const pedir = async () => {
    const [saida, res] = resposta();
    await handleFit({ method: 'POST', headers: {}, body: { action: 'fit-situacao' } }, res);
    return saida;
  };
  const coachResponde = (corpo, ok = true) => {
    vi.stubEnv('COACH_PONTE_URL', 'https://coach.exemplo/ponte');
    vi.stubEnv('COACH_PONTE_SEGREDO', 'segredo');
    const fetchFalso = vi.fn(async () => ({ ok, json: async () => corpo }));
    vi.stubGlobal('fetch', fetchFalso);
    return fetchFalso;
  };
  const linha = (extra) => ({ leadId: 'ana', nome: 'Ana', situacao: 'pagando', desde: '2026-12-25T10:00:00Z', saiuEm: null, ate: null, email: 'x@y.z', ...extra });

  it('pergunta ao Coach e devolve só os campos conhecidos', async () => {
    const fetchFalso = coachResponde({ ok: true, ligada: true, casa: true, assinantes: [linha({ ate: '2027-01-25T10:00:00Z' }), linha({ situacao: 'outra' })] });
    const r = await pedir();
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ ligada: true, casa: true, assinantes: [{ leadId: 'ana', nome: 'Ana', situacao: 'pagando', desde: '2026-12-25', saiuEm: null, ate: '2027-01-25' }] });
    const [url, opcoes] = fetchFalso.mock.calls[0];
    expect(url).toBe('https://coach.exemplo/ponte');
    expect(JSON.parse(opcoes.body)).toEqual({ acao: 'fit-da-academia', tenant: ACAD });
  });

  it('fora da casa não diz que o cartão foi recusado nem a próxima cobrança', async () => {
    coachResponde({ ok: true, ligada: true, casa: false, assinantes: [linha({ situacao: 'recusado', ate: '2027-01-25T10:00:00Z' })] });
    expect((await pedir()).corpo.assinantes[0]).toMatchObject({ situacao: 'pagando', ate: null });
  });

  it('só o gestor, só na Gestão, com o Coach ligado e respondendo', async () => {
    coachResponde({ ok: false }, false);
    expect(await pedir()).toEqual({ status: 502, corpo: { error: 'coach_fora', message: FIT_MSG.coach_fora } });
    ctx.membro = { id: 'u', role: 'consultor', acesso: { permissoes: ['tela.financeiro'] } };
    expect((await pedir()).status).toBe(403);
    ctx.membro = { id: 'u-gestor', role: 'admin' };
    ctx.banco.semear(`tenants/${ACAD}`, { modules: ['faltosos'], integrations: {} });
    expect((await pedir()).status).toBe(409);
    ctx.banco.semear(`tenants/${ACAD}`, { modules: [], integrations: {} });
    expect((await pedir()).status).toBe(403);
    ctx.auth = null;
    expect((await pedir()).status).toBe(401);
  });
});
