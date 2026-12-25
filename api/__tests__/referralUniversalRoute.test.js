import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import handler from '../tenant-resolve.js';
import { signReferralPass, verifyReferralPass } from '../_referralPass.js';

// As ações públicas do link universal (referral-identify, referral-info e o
// referral-signup com passe), com um banco em memória e o limitador falso.

const ACADEMIA = 'academia-teste';
const BASE = `artifacts/${ACADEMIA}/public/data`;
const LEADS = `${BASE}/stronix_leads`;
const SEGREDO = 'segredo-de-teste-da-rota';
const DIA = 86400000;

const banco = vi.hoisted(() => ({
  docs: new Map(), gravacoes: [], proximoId: 0,
  leituras: [], falhaConsulta: null, falhaLeitura: null,
}));
// `chaves` e `bloquear` seguem como eram; `chamadas` guarda também as opções
// (limit, windowMs, failClosed) com que a rota pediu cada limite, e `erro` faz o
// limitador barrar por falha dele, como o failClosed faz.
const limites = vi.hoisted(() => ({ chaves: [], chamadas: [], bloquear: null, erro: false }));

vi.mock('../_firebaseAdmin.js', () => {
  const ehDocumento = (caminho) => caminho.length % 2 === 0;
  const filhos = (caminho) => {
    const prefixo = `${caminho.join('/')}/`;
    return [...banco.docs.entries()]
      .filter(([k]) => k.startsWith(prefixo) && !k.slice(prefixo.length).includes('/'))
      .map(([k, v]) => ({ id: k.slice(prefixo.length), data: () => ({ ...v }) }));
  };
  const consulta = (caminho, filtros = [], limite = null) => {
    const q = {
      where: (campo, _op, valor) => consulta(caminho, [...filtros, [campo, valor]], limite),
      limit: (n) => consulta(caminho, filtros, n),
      get: async () => {
        banco.leituras.push({ caminho: caminho.join('/'), limite });
        if (banco.falhaConsulta && filtros.some(([c]) => c === 'cpfDigits')) throw banco.falhaConsulta;
        const docs = filhos(caminho).filter((d) => filtros.every(([c, v]) => d.data()[c] === v));
        return { empty: docs.length === 0, docs };
      },
    };
    return q;
  };
  const registrar = (caminho, id, dados) => {
    banco.docs.set(`${caminho}/${id}`, dados);
    banco.gravacoes.push({ caminho, id, dados });
  };
  const ref = (caminho) => ({
    path: caminho.join('/'),
    collection: (nome) => ref([...caminho, nome]),
    doc: (id) => ref([...caminho, id ?? `auto${(banco.proximoId += 1)}`]),
    where: (...args) => consulta(caminho).where(...args),
    get: async () => {
      banco.leituras.push({ caminho: caminho.join('/'), limite: null });
      if (ehDocumento(caminho)) {
        if (banco.falhaLeitura === caminho.join('/')) throw new Error('firestore indisponível');
        const dados = banco.docs.get(caminho.join('/'));
        return { id: caminho.at(-1), exists: dados !== undefined, data: () => (dados ? { ...dados } : undefined) };
      }
      const docs = filhos(caminho);
      return { empty: docs.length === 0, docs };
    },
    add: async (dados) => {
      const id = `auto${(banco.proximoId += 1)}`;
      registrar(caminho.join('/'), id, dados);
      return { id };
    },
  });
  const batch = () => {
    const pendentes = [];
    return {
      set: (r, dados) => { pendentes.push([r.path, dados]); },
      commit: async () => {
        for (const [caminho, dados] of pendentes) {
          const partes = caminho.split('/');
          registrar(partes.slice(0, -1).join('/'), partes.at(-1), dados);
        }
      },
    };
  };
  return {
    adminDb: { ...ref([]), batch },
    adminAuth: {},
    admin: { firestore: { FieldValue: { serverTimestamp: () => 'TS' } } },
  };
});

vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (chave, opcoes = {}) => {
    limites.chaves.push(chave);
    limites.chamadas.push({ chave, ...opcoes });
    const barrado = Boolean(limites.bloquear && chave.includes(limites.bloquear));
    return barrado ? { ok: false, retryAfterMs: opcoes.windowMs, error: limites.erro || undefined } : { ok: true };
  },
  clientIp: () => '203.0.113.7',
}));

const semear = (caminho, dados) => banco.docs.set(caminho, dados);
const ALUNA = () => ({
  name: 'Maria Souza',
  lifecycleBucket: 'cliente',
  cpfDigits: '52998224725',
  birthDate: new Date('1990-04-23T03:00:00Z'),
  currentContractStatus: 'ativo',
  currentContractStartsAt: new Date(Date.now() - 60 * DIA),
  currentContractEndsAt: new Date(Date.now() + 120 * DIA),
  consultantId: 'u1',
  consultantName: 'Ana',
  consultantAuthUid: 'auth-u1',
});

const resposta = () => ({
  statusCode: 0,
  body: undefined,
  status(c) { this.statusCode = c; return this; },
  json(b) { this.body = b; return this; },
});
const post = (corpo) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: corpo });

// O piso de 1200 ms usa setTimeout: com o relógio falso, o teste o faz andar.
async function chamar(corpo) {
  const res = resposta();
  const andamento = handler(post(corpo), res);
  await vi.advanceTimersByTimeAsync(2000);
  await andamento;
  return res;
}

beforeEach(() => {
  banco.docs.clear();
  banco.gravacoes.length = 0;
  banco.proximoId = 0;
  banco.leituras.length = 0;
  banco.falhaConsulta = null;
  banco.falhaLeitura = null;
  limites.chaves.length = 0;
  limites.chamadas.length = 0;
  limites.bloquear = null;
  limites.erro = false;
  vi.stubEnv('FIREBASE_ADMIN_PRIVATE_KEY', SEGREDO);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  semear(`tenants/${ACADEMIA}`, { displayName: 'Academia Teste', modules: ['indicacao_universal'] });
  semear(`${LEADS}/aluna-1`, ALUNA());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const NAO_ENCONTRADO = {
  status: 404,
  body: {
    error: 'nao_encontrado',
    message: 'Não encontramos um cadastro de aluno ativo com esses dados. Confira o CPF e a data de nascimento ou fale com a recepção.',
  },
};
const MUITAS_TENTATIVAS = {
  status: 429,
  body: { error: 'limite', message: 'Muitas tentativas. Espere alguns minutos e tente de novo.' },
};
const identificar = (extra = {}) => ({
  action: 'referral-identify', slug: ACADEMIA, cpf: '529.982.247-25', birthDate: '1990-04-23', website: '', ...extra,
});
const saida = (res) => ({ status: res.statusCode, body: res.body });

describe('referral-identify', () => {
  it('reconhece a aluna e devolve o primeiro nome e o passe', async () => {
    const res = await chamar(identificar());
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, firstName: 'Maria', expiresInSec: 1800 });
    expect(Object.keys(res.body).sort()).toEqual(['expiresInSec', 'firstName', 'ok', 'token']);
    expect(verifyReferralPass(SEGREDO, res.body.token, ACADEMIA)?.leadId).toBe('aluna-1');
  });

  it('CPF repetido com um cadastro que não é aluno ativo reconhece o ativo', async () => {
    semear(`${LEADS}/lead-antigo`, { ...ALUNA(), lifecycleBucket: 'ativo', currentContractStatus: undefined });
    const res = await chamar(identificar());
    expect(res.statusCode).toBe(200);
    expect(verifyReferralPass(SEGREDO, res.body.token, ACADEMIA)?.leadId).toBe('aluna-1');
  });

  it.each([
    ['CPF que não existe', () => {}, { cpf: '11144477735' }],
    ['nascimento diferente', () => {}, { birthDate: '1990-04-24' }],
    ['contrato trancado', () => semear(`${LEADS}/aluna-1`, { ...ALUNA(), currentContractStatus: 'trancado' }), {}],
    ['contrato vencido', () => semear(`${LEADS}/aluna-1`, { ...ALUNA(), currentContractEndsAt: new Date(Date.now() - DIA) }), {}],
    ['lead que não virou cliente', () => semear(`${LEADS}/aluna-1`, { ...ALUNA(), lifecycleBucket: 'ativo' }), {}],
    ['dois cadastros elegíveis com o mesmo CPF', () => semear(`${LEADS}/aluna-2`, ALUNA()), {}],
    ['campo escondido preenchido', () => {}, { website: 'http://spam' }],
  ])('%s: a mesma resposta, em corpo e em status', async (_, preparar, extra) => {
    preparar();
    expect(saida(await chamar(identificar(extra)))).toEqual(NAO_ENCONTRADO);
  });

  it('nenhuma resposta sai antes do piso de 1200 ms', async () => {
    const res = resposta();
    const andamento = handler(post(identificar({ birthDate: '1990-04-24' })), res);
    await vi.advanceTimersByTimeAsync(1100);
    expect(res.statusCode).toBe(0);
    await vi.advanceTimersByTimeAsync(200);
    await andamento;
    expect(res.statusCode).toBe(404);
  });

  it('CPF ou data impossíveis dão 400 do campo, sem gastar a cota do CPF', async () => {
    const cpf = await chamar(identificar({ cpf: '529.982.247-26' }));
    expect(cpf.statusCode).toBe(400);
    expect(cpf.body).toMatchObject({ error: 'dados_invalidos', field: 'cpf' });
    const data = await chamar(identificar({ birthDate: '1990-02-31' }));
    expect(data.body).toMatchObject({ error: 'dados_invalidos', field: 'birthDate' });
    expect(limites.chaves.some((c) => c.startsWith('referral-identify:cpf:'))).toBe(false);
  });

  it('a chave do limite por CPF não carrega o CPF', async () => {
    await chamar(identificar());
    const chaves = limites.chaves.filter((c) => c.startsWith('referral-identify:cpf:'));
    expect(chaves).toHaveLength(1);
    expect(chaves[0]).not.toContain('52998224725');
  });

  it.each([
    ['IP em 15 minutos', 'referral-identify:203.0.113.7'],
    ['IP no dia', 'referral-identify-day:'],
    ['academia na hora', 'referral-identify:slug:'],
    ['CPF no dia', 'referral-identify:cpf:'],
  ])('limite de %s devolve 429', async (_, chave) => {
    limites.bloquear = chave;
    expect(saida(await chamar(identificar()))).toEqual(MUITAS_TENTATIVAS);
  });

  it('módulo desligado: link indisponível, sem tocar nos leads', async () => {
    semear(`tenants/${ACADEMIA}`, { displayName: 'Academia Teste', modules: [] });
    const res = await chamar(identificar());
    expect(res.statusCode).toBe(404);
    expect(res.body.error).toBe('indisponivel');
  });

  it('endereço de academia com formato inválido dá 400', async () => {
    const res = await chamar(identificar({ slug: 'Academia_Legada!' }));
    expect(res.statusCode).toBe(400);
  });
});

const FUNIL = `${BASE}/stronix_funnels`;
const ETAPAS = `${BASE}/stronix_statuses`;
const INTERACOES = `${BASE}/stronix_interactions`;
const MODALIDADES = `${BASE}/stronix_modalities`;

function semearFunil() {
  semear(`${FUNIL}/f-ind`, { name: 'Indicações', systemKind: 'referral', isDefault: false, order: 4 });
  semear(`${ETAPAS}/s-entrada`, { funnelId: 'f-ind', name: 'Aguardando ação', isEntry: true, order: 0 });
}
const passeEm = (nowMs) => signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, nowMs);
const indicar = (extra = {}) => ({
  action: 'referral-signup',
  slug: ACADEMIA,
  token: passeEm(Date.now()),
  name: 'Pedro Lima',
  whatsapp: '(51) 9 8765-4321',
  modalidade: 'Musculação',
  website: '',
  ...extra,
});
const leadGravado = () => banco.gravacoes.find((g) => g.caminho === LEADS && g.dados.name === 'Pedro Lima')?.dados;

describe('referral-info', () => {
  it('diz se o link universal está ligado e traz as modalidades', async () => {
    semear(`${MODALIDADES}/m1`, { name: 'Musculação', order: 1 });
    semear(`${MODALIDADES}/m2`, { name: 'Funcional', order: 2 });
    const res = await chamar({ action: 'referral-info', slug: ACADEMIA });
    expect(res.body).toMatchObject({
      found: true, displayName: 'Academia Teste', referrerFirstName: null, universal: true,
      modalities: ['Musculação', 'Funcional'],
    });
  });

  it('com o módulo desligado, universal é false', async () => {
    semear(`tenants/${ACADEMIA}`, { displayName: 'Academia Teste', modules: [] });
    const res = await chamar({ action: 'referral-info', slug: ACADEMIA });
    expect(res.body.universal).toBe(false);
  });

  it('traz o logo de fundo escuro, com o logo geral de reserva, e a cor de destaque da academia', async () => {
    semear(`tenants/${ACADEMIA}`, {
      displayName: 'Academia Teste', modules: ['indicacao_universal'],
      settings: { logoUrl: 'https://x/geral.png', logoFundoEscuroUrl: 'https://x/escuro.png', accentColor: '#ea5636' },
    });
    const res = await chamar({ action: 'referral-info', slug: ACADEMIA });
    expect(res.body).toMatchObject({ logoUrl: 'https://x/geral.png', logoDarkUrl: 'https://x/escuro.png', accentColor: '#EA5636' });
    semear(`tenants/${ACADEMIA}`, { displayName: 'Academia Teste', modules: ['indicacao_universal'], settings: { logoUrl: 'https://x/geral.png' } });
    const sem = await chamar({ action: 'referral-info', slug: ACADEMIA });
    expect(sem.body).toMatchObject({ logoDarkUrl: 'https://x/geral.png', accentColor: null });
  });

  it('com o ref de um cliente, traz só o primeiro nome dele', async () => {
    const res = await chamar({ action: 'referral-info', slug: ACADEMIA, ref: 'aluna-1' });
    expect(res.body).toMatchObject({ referrerFirstName: 'Maria', refInvalido: false });
  });

  it('o ref que não existe, ou de quem não é cliente, vai marcado como inválido', async () => {
    semear(`${LEADS}/lead-solto`, { name: 'Ana Souza', lifecycleBucket: 'lead' });
    for (const ref of ['nao-existe', 'lead-solto', 'x'.repeat(65)]) {
      const res = await chamar({ action: 'referral-info', slug: ACADEMIA, ref });
      expect(res.body, ref).toMatchObject({ referrerFirstName: null, refInvalido: true });
    }
  });

  it('a falha na leitura do indicador não acusa o convite, e a página abre', async () => {
    banco.falhaLeitura = `${LEADS}/aluna-1`;
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await chamar({ action: 'referral-info', slug: ACADEMIA, ref: 'aluna-1' });
    erro.mockRestore();
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ referrerFirstName: null, refInvalido: false });
  });

  it('sem ref não há convite inválido', async () => {
    const res = await chamar({ action: 'referral-info', slug: ACADEMIA });
    expect(res.body.refInvalido).toBe(false);
  });

  it('uma cor inválida gravada não chega à página', async () => {
    semear(`tenants/${ACADEMIA}`, { displayName: 'Academia Teste', modules: ['indicacao_universal'], settings: { accentColor: 'vermelho' } });
    const res = await chamar({ action: 'referral-info', slug: ACADEMIA });
    expect(res.body.accentColor).toBeNull();
  });
});

describe('referral-signup com o passe', () => {
  beforeEach(semearFunil);

  it('grava o amigo no funil Indicações, no nome da aluna e com o consultor dela', async () => {
    const res = await chamar(indicar());
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, firstName: 'Pedro' });
    expect(leadGravado()).toMatchObject({
      name: 'Pedro Lima',
      source: 'Indicação',
      funnelId: 'f-ind',
      status: 'Aguardando ação',
      referredById: 'aluna-1',
      referredByName: 'Maria Souza',
      referralVia: 'link',
      consultantId: 'u1',
      modalidade: 'Musculação',
    });
    const textos = banco.gravacoes.filter((g) => g.caminho === INTERACOES).map((g) => g.dados.text);
    expect(textos).toEqual(expect.arrayContaining(['🤝 Indicado por Maria Souza', '🤝 Indicou Pedro Lima']));
  });

  it('conta a indicação na cota diária da aluna', async () => {
    await chamar(indicar());
    expect(limites.chaves).toContain('referral-signup:ref:aluna-1');
  });

  it('o passe vale no lugar do ref, mesmo com um ref de outra pessoa', async () => {
    await chamar(indicar({ ref: 'outra-pessoa' }));
    expect(leadGravado().referredById).toBe('aluna-1');
  });

  it('o caminho antigo, só com ref, segue igual', async () => {
    const res = await chamar(indicar({ token: undefined, ref: 'aluna-1' }));
    expect(res.statusCode).toBe(200);
    expect(leadGravado()).toMatchObject({ referredById: 'aluna-1', referralVia: 'link' });
  });

  it.each([
    ['passe vencido', () => ({ token: passeEm(Date.now() - 3600 * 1000) })],
    ['passe de outra academia', () => ({ token: signReferralPass(SEGREDO, { tenant: 'outra', leadId: 'aluna-1' }) })],
    ['passe adulterado', () => ({ token: `${passeEm(Date.now()).slice(0, -3)}AAA` })],
    ['passe que não é texto', () => ({ token: 12345 })],
  ])('%s: 401 e nada é gravado', async (_, extra) => {
    const res = await chamar(indicar(extra()));
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: 'passe_expirado', message: 'Sua sessão acabou. Confirme seus dados de novo.' });
    expect(leadGravado()).toBeUndefined();
  });

  it('contrato cancelado depois da identificação: 401', async () => {
    semear(`${LEADS}/aluna-1`, { ...ALUNA(), currentContractStatus: 'cancelado' });
    const res = await chamar(indicar());
    expect(res.statusCode).toBe(401);
    expect(leadGravado()).toBeUndefined();
  });

  it('módulo desligado depois da identificação: 401', async () => {
    semear(`tenants/${ACADEMIA}`, { displayName: 'Academia Teste', modules: [] });
    const res = await chamar(indicar());
    expect(res.statusCode).toBe(401);
    expect(leadGravado()).toBeUndefined();
  });

  it('passou da cota de 10 por dia: 429 e nada é gravado', async () => {
    limites.bloquear = 'referral-signup:ref:aluna-1';
    const res = await chamar(indicar());
    expect(res.statusCode).toBe(429);
    expect(res.body).toEqual({
      error: 'limite_aluno',
      message: 'Você já indicou muitos amigos hoje. Fale com a recepção.',
    });
    expect(leadGravado()).toBeUndefined();
  });

  it('amigo que já está no CRM: mesma resposta de sucesso e nenhum lead novo', async () => {
    semear(`${LEADS}/pedro-antigo`, {
      name: 'Pedro', whatsapp: '(51) 9 8765-4321', whatsappDigits: '51987654321', zapMatchKey: '5187654321', consultantId: 'u2',
    });
    const res = await chamar(indicar());
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, firstName: 'Pedro' });
    expect(leadGravado()).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Achados da revisão: ordem e valores dos limites, piso de tempo, log e falhas.
// ---------------------------------------------------------------------------

const MIN = 60 * 1000;
const IP = '203.0.113.7';
const CPF_PURO = '52998224725';
const CPF_MASCARADO = '529.982.247-25';
const ehChaveDeCpf = (c) => c.startsWith('referral-identify:cpf:');
const ehChaveDeAcademia = (c) => c.startsWith('referral-identify:slug:');

// Resolve sem o relógio andar? O setImmediate só roda depois de todo o trabalho
// feito em promessas, então com o piso ligado a resposta ainda não saiu.
async function chamarSemAvancar(req) {
  const res = resposta();
  const andamento = handler(req, res);
  const terminou = await Promise.race([
    andamento.then(() => true),
    new Promise((resolve) => { setImmediate(() => resolve(false)); }),
  ]);
  await vi.advanceTimersByTimeAsync(2000); // solta o piso, se ele estiver ligado
  await andamento;
  return { res, terminou };
}

describe('referral-identify: valores e ordem dos limites', () => {
  it('pede cada limite com o valor da spec, nesta ordem', async () => {
    await chamar(identificar());
    const [janela, dia, cpf, academia, ...resto] = limites.chamadas;
    expect(resto).toEqual([]);
    expect(janela).toEqual({ chave: `referral-identify:${IP}`, limit: 30, windowMs: 15 * MIN });
    expect(dia).toEqual({ chave: `referral-identify-day:${IP}`, limit: 200, windowMs: DIA });
    expect(ehChaveDeCpf(cpf.chave)).toBe(true);
    expect(cpf).toMatchObject({ limit: 8, windowMs: DIA, failClosed: true });
    expect(academia).toEqual({ chave: `referral-identify:slug:${ACADEMIA}`, limit: 400, windowMs: 60 * MIN });
  });

  it('o limite do IP no dia só é consultado se o da janela passou', async () => {
    limites.bloquear = `referral-identify:${IP}`;
    await chamar(identificar());
    expect(limites.chaves).toEqual([`referral-identify:${IP}`]);
  });

  it.each([
    ['IP em 15 minutos', `referral-identify:${IP}`],
    ['IP no dia', 'referral-identify-day:'],
  ])('pedido barrado pelo limite de %s não gasta a cota da academia nem a do CPF', async (_, chave) => {
    limites.bloquear = chave;
    expect(saida(await chamar(identificar()))).toEqual(MUITAS_TENTATIVAS);
    expect(limites.chaves.some(ehChaveDeAcademia)).toBe(false);
    expect(limites.chaves.some(ehChaveDeCpf)).toBe(false);
  });

  it('pedido de formato inválido não gasta a cota da academia', async () => {
    await chamar(identificar({ cpf: '529.982.247-26' }));
    await chamar(identificar({ birthDate: '1990-02-31' }));
    expect(limites.chaves.some(ehChaveDeAcademia)).toBe(false);
  });

  it('o limite da academia barrado também dá 429, depois do CPF', async () => {
    limites.bloquear = 'referral-identify:slug:';
    expect(saida(await chamar(identificar()))).toEqual(MUITAS_TENTATIVAS);
    expect(limites.chaves.findIndex(ehChaveDeCpf)).toBeLessThan(limites.chaves.findIndex(ehChaveDeAcademia));
  });

  it.each(['ACADEMIA-TESTE', ' academia-teste ', ACADEMIA])('o endereço %j usa a chave de academia normalizada', async (slug) => {
    await chamar(identificar({ slug }));
    expect(limites.chaves.filter(ehChaveDeAcademia)).toEqual([`referral-identify:slug:${ACADEMIA}`]);
  });

  it('o limitador do CPF que falha (failClosed) dá o mesmo 429 do limite', async () => {
    limites.bloquear = 'referral-identify:cpf:';
    limites.erro = true;
    expect(saida(await chamar(identificar()))).toEqual(MUITAS_TENTATIVAS);
  });

  it('a consulta por CPF olha até 25 cadastros', async () => {
    await chamar(identificar());
    const consulta = banco.leituras.find((l) => l.caminho === LEADS);
    expect(consulta.limite).toBe(25);
  });
});

describe('referral-identify: corpo e piso de tempo', () => {
  it('corpo que não é JSON dá 415 antes de qualquer limite', async () => {
    const formulario = { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: identificar() };
    const { res, terminou } = await chamarSemAvancar(formulario);
    expect(terminou).toBe(true);
    expect(saida(res)).toEqual({ status: 415, body: { error: 'formato', message: 'Pedido inválido.' } });
    expect(limites.chamadas).toEqual([]);
    expect(banco.leituras).toEqual([]);
  });

  it('pedido sem content-type também dá 415', async () => {
    const { res } = await chamarSemAvancar({ method: 'POST', headers: {}, body: identificar() });
    expect(res.statusCode).toBe(415);
    expect(limites.chamadas).toEqual([]);
  });

  it('JSON com charset e em maiúsculas passa', async () => {
    const res = resposta();
    const andamento = handler({ method: 'POST', headers: { 'content-type': 'Application/JSON; charset=utf-8' }, body: identificar() }, res);
    await vi.advanceTimersByTimeAsync(2000);
    await andamento;
    expect(res.statusCode).toBe(200);
  });

  it('o piso vale também na resposta 200', async () => {
    const res = resposta();
    const andamento = handler(post(identificar()), res);
    await vi.advanceTimersByTimeAsync(1100);
    expect(res.statusCode).toBe(0);
    await vi.advanceTimersByTimeAsync(200);
    await andamento;
    expect(res.statusCode).toBe(200);
  });

  it.each([
    ['formato inválido (400)', () => ({ corpo: identificar({ cpf: '529.982.247-26' }), status: 400 })],
    ['limite do IP (429)', () => { limites.bloquear = `referral-identify:${IP}`; return { corpo: identificar(), status: 429 }; }],
    ['módulo desligado (404)', () => {
      semear(`tenants/${ACADEMIA}`, { displayName: 'Academia Teste', modules: [] });
      return { corpo: identificar(), status: 404 };
    }],
    ['academia que não existe (404)', () => ({ corpo: identificar({ slug: 'academia-fantasma' }), status: 404 })],
    ['endereço inválido (400)', () => ({ corpo: identificar({ slug: 'Academia_Legada!' }), status: 400 })],
  ])('%s responde sem esperar o piso', async (_, preparar) => {
    const { corpo, status } = preparar();
    const { res, terminou } = await chamarSemAvancar(post(corpo));
    expect(terminou).toBe(true);
    expect(res.statusCode).toBe(status);
  });

  it('módulo desligado não lê os leads nem gasta a cota do CPF ou da academia', async () => {
    semear(`tenants/${ACADEMIA}`, { displayName: 'Academia Teste', modules: [] });
    await chamar(identificar());
    expect(banco.leituras.filter((l) => l.caminho === LEADS)).toEqual([]);
    expect(limites.chaves.some(ehChaveDeCpf)).toBe(false);
    expect(limites.chaves.some(ehChaveDeAcademia)).toBe(false);
  });
});

describe('referral-identify: falha do banco', () => {
  const FALHA = () => Object.assign(new Error(`consulta cpfDigits == ${CPF_PURO} falhou`), { code: 'unavailable' });

  it('devolve 500 com mensagem fixa, só depois do piso, e loga só o código', async () => {
    banco.falhaConsulta = FALHA();
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const res = resposta();
    const andamento = handler(post(identificar()), res);
    await vi.advanceTimersByTimeAsync(1100);
    expect(res.statusCode).toBe(0);
    await vi.advanceTimersByTimeAsync(200);
    await andamento;
    expect(saida(res)).toEqual({
      status: 500,
      body: { error: 'erro', message: 'Não foi possível confirmar agora. Tente de novo.' },
    });
    expect(erro.mock.calls).toEqual([['referral-identify:', 'unavailable']]);
  });
});

describe('referral-identify: o log não leva dado pessoal', () => {
  const espiar = () => ['log', 'info', 'warn', 'error'].map((nome) => vi.spyOn(console, nome).mockImplementation(() => {}));
  const tudoQueFoiLogado = (espioes) =>
    JSON.stringify(espioes.flatMap((e) => e.mock.calls), (_k, v) => (v instanceof Error ? v.message : v));
  const PROIBIDOS = [CPF_PURO, CPF_MASCARADO, '1990-04-23', '23/04/1990', '1990'];

  it.each([
    ['sucesso', () => {}, identificar()],
    ['recusa', () => {}, identificar({ birthDate: '1990-04-24' })],
    ['recusa de contrato', () => semear(`${LEADS}/aluna-1`, { ...ALUNA(), currentContractStatus: 'trancado' }), identificar()],
    ['erro do banco', () => { banco.falhaConsulta = Object.assign(new Error(`cpf ${CPF_MASCARADO} 1990-04-23`), { code: 'unavailable' }); }, identificar()],
  ])('%s: nada do CPF, do nascimento nem do passe vai para o console', async (_, preparar, corpo) => {
    preparar();
    const espioes = espiar();
    const res = await chamar(corpo);
    const texto = tudoQueFoiLogado(espioes);
    expect(texto.length).toBeGreaterThan(2); // a rota loga, e o teste enxerga o log
    for (const proibido of PROIBIDOS) expect(texto).not.toContain(proibido);
    if (res.body?.token) expect(texto).not.toContain(res.body.token);
  });
});

describe('referral-signup: limites e falhas', () => {
  beforeEach(semearFunil);

  it('com o passe, a cota diária da aluna é de 10 por dia', async () => {
    await chamar(indicar());
    const cota = limites.chamadas.find((c) => c.chave === 'referral-signup:ref:aluna-1');
    expect(cota).toEqual({ chave: 'referral-signup:ref:aluna-1', limit: 10, windowMs: DIA });
  });

  it('o caminho antigo, só com ref, não conta na cota da aluna', async () => {
    await chamar(indicar({ token: undefined, ref: 'aluna-1' }));
    expect(limites.chaves.some((c) => c.startsWith('referral-signup:ref:'))).toBe(false);
  });

  it.each(['ACADEMIA-TESTE', ' academia-teste '])('o endereço %j usa a chave de academia normalizada', async (slug) => {
    await chamar(indicar({ slug }));
    expect(limites.chaves.filter((c) => c.startsWith('referral-signup:slug:'))).toEqual([`referral-signup:slug:${ACADEMIA}`]);
  });

  it('passe válido e o Firestore falha ao rereler a aluna: 500, e não "sessão acabou"', async () => {
    banco.falhaLeitura = `${LEADS}/aluna-1`;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await chamar(indicar());
    expect(res.statusCode).toBe(500);
    expect(res.body.error).not.toBe('passe_expirado');
    expect(leadGravado()).toBeUndefined();
  });

  it('o caminho antigo com ref e a mesma falha segue respondendo o link inválido (403)', async () => {
    banco.falhaLeitura = `${LEADS}/aluna-1`;
    const res = await chamar(indicar({ token: undefined, ref: 'aluna-1' }));
    expect(res.statusCode).toBe(403);
    expect(res.body.error).toMatch(/não é mais válido/);
  });
});
