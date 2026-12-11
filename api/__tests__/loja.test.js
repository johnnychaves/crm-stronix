import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A Loja do Stronilead inteira, com o Firestore trocado pelo banco em memória
// da catraca (ver _catracaBanco.js) e o Stronizap trocado por um fetch falso.
const ctx = vi.hoisted(() => ({
  banco: null, auth: null, quem: null, email: 'Gestor@Academia.com', limite: { ok: true }, preenchidos: 0,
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
vi.mock('../_zapMatchKeyFill.js', () => ({
  fillZapMatchKeys: async () => { ctx.preenchidos += 1; return { read: 0, updated: 0 }; },
}));

const { handleLoja, LOJA_MENSAGENS, contaParaATela } = await import('../_loja.js');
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
      conta: { situacao: 'teste', testeAte: TESTE.testeAte, bloqueio: null, acessoAte: null, nomeDaConta: 'Academia Teste', ponteLigada: true, assinante: false },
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
    const pedidos = stronizap({ situacao: [200, NENHUMA], criar: [201, TESTE] });
    const r = await chamar('loja-testar');
    expect(r.status).toBe(201);
    expect(r.corpo).toEqual({ conta: contaParaATela(TESTE) });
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
      criar: [409, { error: 'Este e-mail já é usado por outra conta do Stronizap.', code: 'email_em_uso' }],
    });
    const r = await chamar('loja-testar');
    expect(r.status).toBe(409);
    expect(r.corpo).toEqual({ error: 'email_em_uso', message: 'Este e-mail já é usado por outra conta do Stronizap.' });
    expect(zapGravado()).toBeNull();
  });

  it('sem resposta do Stronizap na criação: guarda a chave (ele pode ter gravado) e responde 502', async () => {
    ligarPonte();
    stronizap({ situacao: [200, NENHUMA], criar: new Error('tempo esgotado') });
    const r = await chamar('loja-testar');
    expect(r.status).toBe(502);
    expect(zapGravado().keyHash).toBeTruthy();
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
