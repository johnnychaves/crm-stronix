import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A Loja do Stronilead inteira, com o Firestore trocado pelo banco em memória
// da catraca (ver _catracaBanco.js) e o Stronizap trocado por um fetch falso.
const ctx = vi.hoisted(() => ({
  banco: null, auth: null, quem: null, email: 'Gestor@Academia.com', limite: { ok: true }, preenchidos: 0, sincronizadas: [],
}));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return {
    adminDb: ctx.banco.adminDb,
    admin: ctx.banco.admin,
    adminAuth: { getUser: async () => ({ email: ctx.email }) },
    verifyRequest: async () => ctx.auth,
  };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ctx.quem }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => (ctx.limite.ok ? { ok: true } : { ok: false }) }));
vi.mock('../_asaas.js', () => ({
  syncSubscriptionValue: async (tenantId) => { ctx.sincronizadas.push(tenantId); return { value: 1 }; },
}));
vi.mock('../_zapMatchKeyFill.js', () => ({
  fillZapMatchKeys: async () => { ctx.preenchidos += 1; return { read: 0, updated: 0 }; },
}));

const {
  handleLoja, LOJA_MENSAGENS, contaParaATela, cobrancaParaAPonte, stronizapDoDia, avisarCobrancaAoStronizap,
} = await import('../_loja.js');
const { verifyZapKey } = await import('../_zapAuth.js');

const ACAD = 'academia-teste';
const GESTOR = { pode: true, gestor: true, membro: { id: 'g1', role: 'admin', name: 'Ana Gestora' } };
const CONSULTOR = { pode: false, gestor: false, membro: { id: 'c1', role: 'consultor', name: 'Bruno' } };
const FORA = { pode: false, gestor: false, membro: null };

const PONTE = 'https://zap.exemplo/api/stronilead-loja';
const OFERTA = { plano: { nome: 'Essencial', precoMensalCentavos: 19700, precoAnualCentavos: null, usuarios: 3 }, diasDeTeste: 7 };
const NENHUMA = { situacao: 'nenhuma', testeAte: null, bloqueio: null, nomeDaConta: null, ponteLigada: false };
const TESTE = { situacao: 'teste', testeAte: '2026-12-18T16:00:00.000Z', bloqueio: null, nomeDaConta: 'Academia Teste', ponteLigada: true };

async function chamar(action, corpo = {}) {
  const req = { method: 'POST', headers: { authorization: 'Bearer x' }, body: { action, ...corpo } };
  const saida = { status: null, corpo: null, cabecalhos: {} };
  const res = {
    status(c) { saida.status = c; return this; },
    json(b) { saida.corpo = b; return this; },
    setHeader(k, v) { saida.cabecalhos[k] = v; },
  };
  await handleLoja(req, res);
  return saida;
}

// O Stronizap falso: responde por ação e guarda o que recebeu.
function stronizap(respostas) {
  const pedidos = [];
  vi.stubGlobal('fetch', async (url, opcoes) => {
    const acao = url.slice(PONTE.length + 1);
    pedidos.push({ acao, headers: opcoes.headers, corpo: JSON.parse(opcoes.body) });
    const r = respostas[acao];
    if (r instanceof Error) throw r;
    if (!r) return { ok: false, status: 404, json: async () => ({ error: 'Não encontrado.' }) };
    const [status, dados] = r;
    return { ok: status < 300, status, json: async () => dados };
  });
  return pedidos;
}

const ligarPonte = () => {
  vi.stubEnv('STRONIZAP_PONTE_URL', `${PONTE}/`);
  vi.stubEnv('STRONIZAP_PONTE_SEGREDO', 'segredo-de-teste-com-mais-de-32-caracteres');
};

const zapGravado = () => ctx.banco.ler(`tenants/${ACAD}`)?.integrations?.zap ?? null;

beforeEach(() => {
  ctx.banco.limpar();
  ctx.auth = { uid: 'uid-g1', tenantId: ACAD };
  ctx.quem = GESTOR;
  ctx.email = 'Gestor@Academia.com';
  ctx.limite = { ok: true };
  ctx.preenchidos = 0;
  ctx.sincronizadas = [];
  ctx.banco.semear(`tenants/${ACAD}`, { status: 'active', modules: [], displayName: 'Academia Teste' });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('quem entra na Loja', () => {
  it('sem login: 401; fora da equipe: 403', async () => {
    ligarPonte();
    ctx.auth = null;
    expect((await chamar('loja-situacao')).status).toBe(401);
    ctx.auth = { uid: 'x', tenantId: ACAD };
    ctx.quem = FORA;
    const r = await chamar('loja-situacao');
    expect(r.status).toBe(403);
    expect(r.corpo.message).toBe(LOJA_MENSAGENS.foraDaEquipe);
  });

  it('academia da STRONIX Gestão: recusada em todas as ações', async () => {
    ligarPonte();
    ctx.banco.semear(`tenants/${ACAD}`, { status: 'active', modules: ['faltosos'] });
    const pedidos = stronizap({});
    for (const acao of ['loja-situacao', 'loja-testar', 'loja-abrir', 'loja-ligar', 'loja-desligar', 'loja-cancelamento', 'loja-cancelar', 'loja-desfazer-cancelamento']) {
      const r = await chamar(acao);
      expect(r.status, acao).toBe(403);
      expect(r.corpo.error, acao).toBe('so_stronilead');
    }
    expect(pedidos).toHaveLength(0);
    expect(zapGravado()).toBeNull();
  });

  it('passou do limite: 429', async () => {
    ctx.limite.ok = false;
    expect((await chamar('loja-situacao')).status).toBe(429);
  });

  it('ação desconhecida: 400', async () => {
    expect((await chamar('loja-qualquer')).status).toBe(400);
  });
});

describe('loja-situacao', () => {
  it('sem a ponte configurada: a Loja aparece fechada, sem chamar o Stronizap', async () => {
    const pedidos = stronizap({});
    const r = await chamar('loja-situacao');
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ podeAtivar: true, podeCancelar: true, conectado: false, aberta: false });
    expect(pedidos).toHaveLength(0);
  });

  it('com a ponte: o plano, o preço e a conta, só com os campos da tela', async () => {
    ligarPonte();
    const pedidos = stronizap({ oferta: [200, OFERTA], situacao: [200, { ...TESTE, extra: 'x' }] });
    ctx.quem = CONSULTOR;
    const r = await chamar('loja-situacao');
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({
      podeAtivar: false,
      podeCancelar: false,
      conectado: false,
      aberta: true,
      oferta: { plano: { nome: 'Essencial', precoMensalCentavos: 19700, usuarios: 3 }, diasDeTeste: 7 },
      conta: { situacao: 'teste', testeAte: TESTE.testeAte, bloqueio: null, acessoAte: null, nomeDaConta: 'Academia Teste', ponteLigada: true, assinante: false, cobranca: null },
    });
    expect(pedidos.map((p) => p.acao).sort()).toEqual(['oferta', 'situacao']);
    expect(pedidos.every((p) => p.headers['x-ponte-segredo'] === 'segredo-de-teste-com-mais-de-32-caracteres')).toBe(true);
    expect(pedidos.find((p) => p.acao === 'situacao').corpo).toEqual({ tenantId: ACAD });
  });

  it('o Stronizap fora do ar: 502', async () => {
    ligarPonte();
    stronizap({ oferta: new Error('rede'), situacao: new Error('rede') });
    const r = await chamar('loja-situacao');
    expect(r.status).toBe(502);
    expect(r.corpo.message).toBe(LOJA_MENSAGENS.fora);
  });

  it('endereço da ponte sem https vale como não configurado', async () => {
    vi.stubEnv('STRONIZAP_PONTE_URL', 'http://zap.exemplo/api/stronilead-loja');
    vi.stubEnv('STRONIZAP_PONTE_SEGREDO', 'segredo');
    expect((await chamar('loja-situacao')).corpo.aberta).toBe(false);
  });
});

describe('loja-testar', () => {
  it('só o gestor: o consultor recebe 403 e nada é gravado', async () => {
    ligarPonte();
    ctx.quem = CONSULTOR;
    const pedidos = stronizap({ situacao: [200, NENHUMA] });
    const r = await chamar('loja-testar');
    expect(r.status).toBe(403);
    expect(r.corpo.message).toBe(LOJA_MENSAGENS.soGestor);
    expect(pedidos).toHaveLength(0);
  });

  it('cria a conta: entrega a chave ao Stronizap, guarda só o resumo e nunca a devolve', async () => {
    ligarPonte();
    const pedidos = stronizap({ situacao: [200, NENHUMA], oferta: [200, OFERTA], criar: [201, { ...TESTE, cobranca: 'stronilead' }] });
    const r = await chamar('loja-testar');
    expect(r.status).toBe(201);
    expect(r.corpo).toEqual({ conta: contaParaATela({ ...TESTE, cobranca: 'stronilead' }) });
    const criar = pedidos.find((p) => p.acao === 'criar').corpo;
    expect(criar).toMatchObject({
      tenantId: ACAD,
      academia: { nome: 'Academia Teste' },
      gestor: { nome: 'Ana Gestora', email: 'gestor@academia.com' },
      crm: { baseUrl: 'https://stronilead.com.br' },
    });
    expect(criar.crm.apiKey).toMatch(/^szk_/);
    expect(JSON.stringify(r.corpo)).not.toContain(criar.crm.apiKey);
    const zap = zapGravado();
    expect(verifyZapKey(criar.crm.apiKey, zap.keyHash)).toBe(true);
    expect(zap.revokedAt).toBeNull();
    expect(zap.origem).toBe('loja');
    expect(JSON.stringify(zap)).not.toContain(criar.crm.apiKey);
    expect(ctx.preenchidos).toBe(1);
    // Vai no boleto do Stronilead a partir do dia seguinte ao fim do teste.
    const bloco = ctx.banco.ler(`tenants/${ACAD}`).stronizap;
    expect(bloco).toMatchObject({ cobranca: 'boleto', valorCentavos: 19700, testeAte: '2026-12-18', canceladoAte: null, linhaCobrada: 0 });
  });

  it('a academia que já tem conta não ganha chave nova (a de antes continua valendo)', async () => {
    ligarPonte();
    ctx.banco.semear(`tenants/${ACAD}`, { status: 'active', modules: [], integrations: { zap: { keyHash: 'antigo', revokedAt: null } } });
    const pedidos = stronizap({ situacao: [200, TESTE] });
    const r = await chamar('loja-testar');
    expect(r.status).toBe(409);
    expect(r.corpo.error).toBe('ja_existe');
    expect(r.corpo.conta.situacao).toBe('teste');
    expect(pedidos.map((p) => p.acao)).toEqual(['situacao']);
    expect(zapGravado().keyHash).toBe('antigo');
  });

  it('o Stronizap recusa (e-mail em uso): a frase de lá vai à tela e nada é gravado aqui', async () => {
    ligarPonte();
    stronizap({
      situacao: [200, NENHUMA],
      oferta: [200, OFERTA],
      criar: [409, { error: 'Este e-mail já é usado por outra conta do Stronizap.', code: 'email_em_uso' }],
    });
    const r = await chamar('loja-testar');
    expect(r.status).toBe(409);
    expect(r.corpo).toEqual({ error: 'email_em_uso', message: 'Este e-mail já é usado por outra conta do Stronizap.' });
    expect(zapGravado()).toBeNull();
  });

  it('sem resposta do Stronizap na criação: guarda a chave (ele pode ter gravado) e responde 502', async () => {
    ligarPonte();
    stronizap({ situacao: [200, NENHUMA], oferta: [200, OFERTA], criar: new Error('tempo esgotado') });
    const r = await chamar('loja-testar');
    expect(r.status).toBe(502);
    expect(zapGravado().keyHash).toBeTruthy();
    // Sem saber se a conta nasceu, o boleto não ganha nada.
    expect(ctx.banco.ler(`tenants/${ACAD}`).stronizap).toBeUndefined();
  });

  it('sem o plano do Stronizap não cria (o preço do boleto vem dele)', async () => {
    ligarPonte();
    const pedidos = stronizap({ situacao: [200, NENHUMA], oferta: [503, {}] });
    const r = await chamar('loja-testar');
    expect(r.status).toBe(502);
    expect(pedidos.map((p) => p.acao)).not.toContain('criar');
    expect(zapGravado()).toBeNull();
  });

  it('academia do Stronilead pausada não ativa o teste', async () => {
    ligarPonte();
    ctx.banco.semear(`tenants/${ACAD}`, { status: 'suspended', modules: [] });
    stronizap({ situacao: [200, NENHUMA] });
    expect((await chamar('loja-testar')).corpo.error).toBe('academia_bloqueada');
  });

  it('sem a ponte configurada: 503 loja_fechada', async () => {
    expect((await chamar('loja-testar')).corpo.error).toBe('loja_fechada');
  });
});

describe('loja-abrir', () => {
  it('o gestor entra como gestor; o consultor, como consultor; o link vem sem cache', async () => {
    ligarPonte();
    const pedidos = stronizap({ entrar: [200, { url: 'https://app.stronizap.com.br/entrar#t=abc' }] });
    const r = await chamar('loja-abrir');
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ url: 'https://app.stronizap.com.br/entrar#t=abc' });
    expect(r.cabecalhos['Cache-Control']).toBe('no-store');
    expect(pedidos[0].corpo).toEqual({ tenantId: ACAD, pessoa: { nome: 'Ana Gestora', email: 'gestor@academia.com', papel: 'gestor' } });

    ctx.quem = CONSULTOR;
    ctx.email = 'bruno@academia.com';
    await chamar('loja-abrir');
    expect(pedidos[1].corpo.pessoa).toEqual({ nome: 'Bruno', email: 'bruno@academia.com', papel: 'consultor' });
  });

  it('o professor não abre', async () => {
    ligarPonte();
    ctx.quem = { pode: false, gestor: false, membro: { id: 'p', role: 'professor', professorId: 'p1' } };
    expect((await chamar('loja-abrir')).corpo.error).toBe('professor');
  });

  it('sem conta no Stronizap: 404 com a frase para pedir ao gestor', async () => {
    ligarPonte();
    stronizap({ entrar: [404, { error: 'Esta academia ainda não tem conta no Stronizap.', code: 'sem_conta' }] });
    const r = await chamar('loja-abrir');
    expect(r.status).toBe(404);
    expect(r.corpo.message).toBe(LOJA_MENSAGENS.semConta);
  });

  it('sem vaga no plano: 403 com a frase para pedir ao gestor', async () => {
    ligarPonte();
    stronizap({ entrar: [403, { error: 'Todos os acessos do plano do Stronizap já estão em uso.', code: 'sem_vaga' }] });
    const r = await chamar('loja-abrir');
    expect(r.status).toBe(403);
    expect(r.corpo.message).toBe(LOJA_MENSAGENS.semVaga);
  });

  it('link que não é https não sai daqui', async () => {
    ligarPonte();
    stronizap({ entrar: [200, { url: 'javascript:alert(1)' }] });
    expect((await chamar('loja-abrir')).status).toBe(502);
  });

  it('o limite de atendentes do plano: a frase do Stronizap vai à tela', async () => {
    ligarPonte();
    ctx.quem = CONSULTOR;
    stronizap({ entrar: [403, { error: 'Seu plano permite até 3 atendentes.' }] });
    const r = await chamar('loja-abrir');
    expect(r.status).toBe(403);
    expect(r.corpo.message).toBe('Seu plano permite até 3 atendentes.');
  });
});

describe('loja-ligar e loja-desligar', () => {
  it('desliga: revoga a chave mesmo com o Stronizap fora do ar', async () => {
    ligarPonte();
    ctx.banco.semear(`tenants/${ACAD}`, { status: 'active', modules: [], integrations: { zap: { keyHash: 'h', revokedAt: null } } });
    const pedidos = stronizap({ desligar: new Error('rede') });
    const r = await chamar('loja-desligar');
    expect(r.status).toBe(200);
    expect(zapGravado().revokedAt).not.toBeNull();
    expect(pedidos.map((p) => p.acao)).toEqual(['desligar']);
  });

  it('liga de novo: chave nova entregue e guardada', async () => {
    ligarPonte();
    ctx.banco.semear(`tenants/${ACAD}`, { status: 'active', modules: [], integrations: { zap: { keyHash: 'h', revokedAt: new Date() } } });
    const pedidos = stronizap({ religar: [200, { ...TESTE, situacao: 'ativa', testeAte: null }] });
    const r = await chamar('loja-ligar');
    expect(r.status).toBe(200);
    expect(r.corpo.conta.situacao).toBe('ativa');
    const enviado = pedidos[0].corpo;
    expect(verifyZapKey(enviado.crm.apiKey, zapGravado().keyHash)).toBe(true);
    expect(zapGravado().revokedAt).toBeNull();
  });

  it('o consultor não liga nem desliga', async () => {
    ligarPonte();
    ctx.quem = CONSULTOR;
    expect((await chamar('loja-ligar')).status).toBe(403);
    expect((await chamar('loja-desligar')).status).toBe(403);
  });
});

describe('cancelar pela Loja', () => {
  const ATIVA = { situacao: 'ativa', testeAte: null, bloqueio: null, acessoAte: null, nomeDaConta: 'Academia Teste', ponteLigada: true, assinante: true };
  const PREVIA = { assinante: true, previa: { tipo: 'fim_do_periodo', ultimoDia: '2027-01-15' } };

  it('só o gestor: o consultor e o perfil com conexões são recusados sem chamar o Stronizap', async () => {
    ligarPonte();
    const pedidos = stronizap({ cancelamento: [200, PREVIA] });
    for (const quem of [CONSULTOR, { pode: true, gestor: false, membro: { id: 'c2', role: 'consultor', name: 'Caio' } }]) {
      ctx.quem = quem;
      for (const acao of ['loja-cancelamento', 'loja-cancelar', 'loja-desfazer-cancelamento']) {
        const r = await chamar(acao, { motivo: 'preco' });
        expect(r.status, acao).toBe(403);
        expect(r.corpo.message, acao).toBe(LOJA_MENSAGENS.soGestorCancela);
      }
    }
    expect(pedidos).toHaveLength(0);
  });

  it('prévia: o que o cancelamento faz, só com os campos da tela', async () => {
    ligarPonte();
    stronizap({ cancelamento: [200, { ...PREVIA, extra: 'x' }] });
    const r = await chamar('loja-cancelamento');
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual(PREVIA);
  });

  it('cancelar: exige um motivo da lista e manda o e-mail de quem pediu', async () => {
    ligarPonte();
    const pedidos = stronizap({
      cancelar: [200, { resultado: { tipo: 'fim_do_periodo', ultimoDia: '2027-01-15' }, ...ATIVA, acessoAte: '2027-01-15' }],
    });
    expect((await chamar('loja-cancelar', { motivo: 'qualquer' })).corpo.error).toBe('sem_motivo');
    expect(pedidos).toHaveLength(0);

    const r = await chamar('loja-cancelar', { motivo: 'preco', detalhes: '  caro  ' });
    expect(r.status).toBe(200);
    expect(r.corpo.conta.acessoAte).toBe('2027-01-15');
    expect(r.corpo.resultado).toEqual({ tipo: 'fim_do_periodo', ultimoDia: '2027-01-15' });
    expect(pedidos[0].corpo).toEqual({ tenantId: ACAD, motivo: 'preco', detalhes: 'caro', pessoa: { email: 'gestor@academia.com' } });
  });

  it('a recusa do Stronizap chega à tela, e desfazer devolve a conta nova', async () => {
    ligarPonte();
    stronizap({
      cancelar: [409, { error: 'No teste não há assinatura para cancelar.', code: 'sem_assinatura' }],
      'desfazer-cancelamento': [200, { proximaFatura: '2027-01-16', ...ATIVA }],
    });
    const recusa = await chamar('loja-cancelar', { motivo: 'outro' });
    expect(recusa.status).toBe(409);
    expect(recusa.corpo.error).toBe('sem_assinatura');
    const r = await chamar('loja-desfazer-cancelamento');
    expect(r.status).toBe(200);
    expect(r.corpo.conta).toEqual(contaParaATela(ATIVA));
  });
});

describe('Stronizap no boleto do Stronilead', () => {
  const NO_BOLETO = { cobranca: 'boleto', valorCentavos: 19700, testeAte: '2026-12-18', canceladoAte: null, linhaCobrada: 0 };
  const ATIVA = { situacao: 'ativa', testeAte: null, bloqueio: null, acessoAte: null, nomeDaConta: 'Academia Teste', ponteLigada: true, assinante: false, cobranca: 'stronilead' };
  const semear = (extra = {}) => ctx.banco.semear(`tenants/${ACAD}`, {
    status: 'active', modules: [], displayName: 'Academia Teste', asaasSubscriptionId: 'sub_1',
    nextBillingAt: new Date('2027-01-10T15:00:00Z'), stronizap: NO_BOLETO, ...extra,
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-28T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('prévia: depois do teste, o último dia é a véspera da próxima mensalidade, sem chamar o Stronizap', async () => {
    ligarPonte();
    semear();
    const pedidos = stronizap({});
    const r = await chamar('loja-cancelamento');
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({
      assinante: false, cobranca: 'stronilead',
      previa: { tipo: 'boleto', ultimoDia: '2027-01-09', noTeste: false, saiDe: '2027-01-10' },
    });
    expect(pedidos).toHaveLength(0);
  });

  it('prévia no teste: termina no último dia do teste e nada é cobrado', async () => {
    ligarPonte();
    vi.setSystemTime(new Date('2026-12-15T15:00:00Z'));
    semear();
    const r = await chamar('loja-cancelamento');
    expect(r.corpo.previa).toEqual({ tipo: 'boleto', ultimoDia: '2026-12-18', noTeste: true, saiDe: null });
  });

  it('cancelar: manda o último dia, grava o cancelamento e tira a linha da mensalidade', async () => {
    ligarPonte();
    semear({ stronizap: { ...NO_BOLETO, linhaCobrada: 19700 } });
    const pedidos = stronizap({
      cancelar: [200, { resultado: { tipo: 'boleto_stronilead', ultimoDia: '2027-01-09' }, ...ATIVA, acessoAte: '2027-01-09' }],
    });
    const r = await chamar('loja-cancelar', { motivo: 'preco' });
    expect(r.status).toBe(200);
    expect(pedidos[0].corpo).toEqual({ tenantId: ACAD, motivo: 'preco', ate: '2027-01-09', pessoa: { email: 'gestor@academia.com' } });
    expect(r.corpo.resultado).toEqual({ tipo: 'boleto', ultimoDia: '2027-01-09', noTeste: false, saiDe: '2027-01-10' });
    expect(r.corpo.conta.acessoAte).toBe('2027-01-09');
    const bloco = ctx.banco.ler(`tenants/${ACAD}`).stronizap;
    expect(bloco.canceladoAte).toBe('2027-01-09');
    expect(bloco.motivo).toBe('preco');
    expect(ctx.sincronizadas).toEqual([ACAD]);
  });

  it('cancelar de novo: recusado sem chamar o Stronizap', async () => {
    ligarPonte();
    semear({ stronizap: { ...NO_BOLETO, canceladoAte: '2027-01-09' } });
    const pedidos = stronizap({});
    expect((await chamar('loja-cancelar', { motivo: 'preco' })).corpo.error).toBe('ja_cancelada');
    expect((await chamar('loja-cancelamento')).corpo.error).toBe('ja_cancelada');
    expect(pedidos).toHaveLength(0);
  });

  it('a recusa do Stronizap não cancela nada aqui', async () => {
    ligarPonte();
    semear();
    stronizap({ cancelar: [409, { error: 'O cancelamento já está agendado.', code: 'ja_cancelada' }] });
    expect((await chamar('loja-cancelar', { motivo: 'preco' })).status).toBe(409);
    expect(ctx.banco.ler(`tenants/${ACAD}`).stronizap.canceladoAte).toBeNull();
    expect(ctx.sincronizadas).toEqual([]);
  });

  it('desfazer: a linha volta para a mensalidade', async () => {
    ligarPonte();
    semear({ stronizap: { ...NO_BOLETO, canceladoAte: '2027-01-09', motivo: 'preco' } });
    stronizap({ 'desfazer-cancelamento': [200, { proximaFatura: null, ...ATIVA }] });
    const r = await chamar('loja-desfazer-cancelamento');
    expect(r.status).toBe(200);
    const bloco = ctx.banco.ler(`tenants/${ACAD}`).stronizap;
    expect(bloco.canceladoAte).toBeNull();
    expect(bloco.motivo).toBeUndefined();
    expect(ctx.sincronizadas).toEqual([ACAD]);
  });

  it('a situação refaz o bloco do boleto que ficou faltando (criação sem resposta)', async () => {
    ligarPonte();
    stronizap({ oferta: [200, OFERTA], situacao: [200, { ...TESTE, cobranca: 'stronilead' }] });
    const r = await chamar('loja-situacao');
    expect(r.corpo.conta.cobranca).toBe('stronilead');
    expect(ctx.banco.ler(`tenants/${ACAD}`).stronizap).toMatchObject({ cobranca: 'boleto', valorCentavos: 19700, testeAte: '2026-12-18' });
  });

  it('a mensalidade atrasada vai ao Stronizap com o dia do atraso', () => {
    expect(cobrancaParaAPonte({ paymentStatus: 'paid' })).toEqual({ situacao: 'em_dia' });
    expect(cobrancaParaAPonte({ paymentStatus: 'pending' })).toEqual({ situacao: 'em_dia' });
    expect(cobrancaParaAPonte({ paymentStatus: 'overdue', paymentOverdueSince: new Date('2027-01-11T02:00:00Z') }))
      .toEqual({ situacao: 'atrasada', atrasadaDesde: '2027-01-10' });
  });

  it('aviso só para a conta no boleto e com a ponte', async () => {
    const pedidos = stronizap({ cobranca: [200, ATIVA] });
    expect(await avisarCobrancaAoStronizap(ACAD, { stronizap: NO_BOLETO, paymentStatus: 'overdue' })).toBeNull();
    ligarPonte();
    expect(await avisarCobrancaAoStronizap(ACAD, { paymentStatus: 'overdue' })).toBeNull();
    await avisarCobrancaAoStronizap(ACAD, { stronizap: NO_BOLETO, paymentStatus: 'paid' });
    expect(pedidos).toEqual([expect.objectContaining({ acao: 'cobranca', corpo: { tenantId: ACAD, situacao: 'em_dia' } })]);
  });

  it('a tarefa da manhã põe a linha quando o teste acaba, e só uma vez', async () => {
    ligarPonte();
    const pedidos = stronizap({ cobranca: [200, ATIVA] });
    const tenant = { asaasSubscriptionId: 'sub_1', paymentStatus: 'paid', stronizap: NO_BOLETO };
    // No último dia do teste, nada muda no boleto.
    expect(await stronizapDoDia(ACAD, tenant, new Date('2026-12-18T20:00:00Z'))).toEqual({ sincronizou: false, avisou: true });
    expect(ctx.sincronizadas).toEqual([]);
    // No dia seguinte, a linha entra.
    expect((await stronizapDoDia(ACAD, tenant, new Date('2026-12-19T12:00:00Z'))).sincronizou).toBe(true);
    // Já cobrada, não mexe de novo.
    await stronizapDoDia(ACAD, { ...tenant, stronizap: { ...NO_BOLETO, linhaCobrada: 19700 } }, new Date('2026-12-20T12:00:00Z'));
    expect(ctx.sincronizadas).toEqual([ACAD]);
    expect(pedidos).toHaveLength(3);
  });

  it('a tarefa da manhã tira a linha com o cancelamento e reclama quando o Stronizap recusa', async () => {
    ligarPonte();
    stronizap({ cobranca: [500, { error: 'x' }] });
    const tenant = { asaasSubscriptionId: 'sub_1', stronizap: { ...NO_BOLETO, linhaCobrada: 19700, canceladoAte: '2027-01-09' } };
    await expect(stronizapDoDia(ACAD, tenant, new Date('2026-12-28T12:00:00Z'))).rejects.toThrow('cobranca 500');
    expect(ctx.sincronizadas).toEqual([ACAD]);
  });
});
