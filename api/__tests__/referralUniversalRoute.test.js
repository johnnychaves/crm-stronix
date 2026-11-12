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

const banco = vi.hoisted(() => ({ docs: new Map(), gravacoes: [], proximoId: 0 }));
const limites = vi.hoisted(() => ({ chaves: [], bloquear: null }));

vi.mock('../_firebaseAdmin.js', () => {
  const ehDocumento = (caminho) => caminho.length % 2 === 0;
  const filhos = (caminho) => {
    const prefixo = `${caminho.join('/')}/`;
    return [...banco.docs.entries()]
      .filter(([k]) => k.startsWith(prefixo) && !k.slice(prefixo.length).includes('/'))
      .map(([k, v]) => ({ id: k.slice(prefixo.length), data: () => ({ ...v }) }));
  };
  const consulta = (caminho, filtros = []) => {
    const q = {
      where: (campo, _op, valor) => consulta(caminho, [...filtros, [campo, valor]]),
      limit: () => q,
      get: async () => {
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
      if (ehDocumento(caminho)) {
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
  checkRateLimit: async (chave) => {
    limites.chaves.push(chave);
    return { ok: !(limites.bloquear && chave.includes(limites.bloquear)) };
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
  limites.chaves.length = 0;
  limites.bloquear = null;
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
