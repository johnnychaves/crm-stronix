import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import inviteCreate from '../invite-create.js';
import inviteAccept from '../invite-accept.js';

// O convite do "Cadastrar pessoa" e do "Dar acesso" leva o fichaId: o
// invite-create guarda o convite pendente na ficha da equipe (stronix_equipe)
// e o invite-accept liga o login recém-criado a ela. O Firebase Admin é falso,
// no mesmo molde do professorAccess.test.js.


const T = 'academia-teste';
const banco = vi.hoisted(() => ({ docs: new Map(), consultas: [], lotes: [], sessao: null, ultimoId: 0 }));
const contas = vi.hoisted(() => ({
  createUser: vi.fn(), setCustomUserClaims: vi.fn(), getUser: vi.fn(), getUserByEmail: vi.fn(),
  updateUser: vi.fn(), deleteUser: vi.fn(), revokeRefreshTokens: vi.fn(),
}));
const cobranca = vi.hoisted(() => ({ sincronizar: vi.fn() }));

vi.mock('../_firebaseAdmin.js', () => {
  const APAGAR = Symbol('apagar');
  const aplicar = (antes, mudanca) => {
    const depois = { ...(antes || {}) };
    for (const [campo, valor] of Object.entries(mudanca)) {
      if (valor === APAGAR) delete depois[campo];
      else depois[campo] = valor;
    }
    return depois;
  };
  // Documento quando o caminho tem número par de partes, coleção quando ímpar.
  const ref = (caminho, filtros = []) => {
    const chave = caminho.join('/');
    const filhos = () => [...banco.docs.entries()]
      .filter(([k]) => k.startsWith(`${chave}/`) && !k.slice(chave.length + 1).includes('/'))
      .filter(([, d]) => filtros.every(({ campo, op, valor }) => (op === 'array-contains' ? Array.isArray(d[campo]) && d[campo].includes(valor) : d[campo] === valor)))
      .map(([k, d]) => {
        const id = k.slice(chave.length + 1);
        return { id, exists: true, data: () => ({ ...d }), ref: ref([...caminho, id]) };
      });
    return {
      id: caminho.at(-1),
      collection: (nome) => ref([...caminho, nome]),
      doc: (id) => ref([...caminho, id]),
      where: (campo, op, valor) => ref(caminho, [...filtros, { campo, op, valor }]),
      limit: () => ref(caminho, filtros),
      count: () => ({ get: async () => ({ data: () => ({ count: filhos().length }) }) }),
      get: async () => {
        if (caminho.length % 2 === 0) {
          const d = banco.docs.get(chave);
          return { id: caminho.at(-1), exists: d != null, data: () => (d ? { ...d } : undefined), ref: ref(caminho) };
        }
        // Cada consulta de coleção fica anotada, para o teste saber se a
        // carteira (stronix_leads) chegou a ser lida.
        banco.consultas.push({ colecao: caminho.at(-1), filtros });
        const docs = filhos();
        return { empty: docs.length === 0, size: docs.length, docs, forEach: (fn) => docs.forEach(fn) };
      },
      set: async (dados, opcoes) => {
        banco.docs.set(chave, aplicar(opcoes?.merge ? banco.docs.get(chave) : {}, dados));
      },
      update: async (dados) => {
        if (!banco.docs.has(chave)) throw Object.assign(new Error('documento não existe'), { code: 5 });
        banco.docs.set(chave, aplicar(banco.docs.get(chave), dados));
      },
      add: async (dados) => {
        const id = `auto-${++banco.ultimoId}`;
        banco.docs.set(`${chave}/${id}`, aplicar({}, dados));
        return ref([...caminho, id]);
      },
      delete: async () => { banco.docs.delete(chave); },
    };
  };
  // O lote grava tudo no commit, e cada lote fica anotado com o tamanho, para
  // o teste conferir o teto de 500 gravações do Firestore.
  const batch = () => {
    const gravacoes = [];
    return {
      update: (alvo, dados) => { gravacoes.push([alvo, dados]); },
      commit: async () => {
        banco.lotes.push(gravacoes.length);
        for (const [alvo, dados] of gravacoes) await alvo.update(dados);
      },
    };
  };
  // A transação lê antes de gravar (o SDK recusa leitura depois de escrita) e
  // só aplica as gravações no fim, como o commit. Não entra em banco.lotes: o
  // lote é o teto de 500 gravações da carteira de leads, e a gravação da rotina
  // não passa por ele.
  const runTransaction = async (fn) => {
    const gravacoes = [];
    const tx = {
      get: async (alvo) => {
        if (gravacoes.length > 0) throw new Error('Firestore transactions require all reads to be executed before all writes.');
        return alvo.get();
      },
      update: (alvo, dados) => { gravacoes.push([alvo, dados, 'update']); return tx; },
      set: (alvo, dados) => { gravacoes.push([alvo, dados, 'set']); return tx; },
    };
    const resultado = await fn(tx);
    for (const [alvo, dados, tipo] of gravacoes) await (tipo === 'set' ? alvo.set(dados) : alvo.update(dados));
    return resultado;
  };
  return {
    adminDb: { ...ref([]), batch, runTransaction },
    adminAuth: contas,
    admin: {
      firestore: {
        FieldValue: { serverTimestamp: () => 'agora', delete: () => APAGAR },
        Timestamp: { fromMillis: (ms) => ({ toMillis: () => ms }) },
      },
    },
    verifyRequest: async () => banco.sessao,
  };
});

vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async () => ({ ok: true }),
  clientIp: () => '203.0.113.9',
}));
vi.mock('../_asaas.js', () => ({ syncSubscriptionValue: async (...args) => cobranca.sincronizar(...args) }));
// O SDK do Sentry fica sem rede, mesmo com um SENTRY_DSN no ambiente.
vi.mock('@sentry/node', () => ({
  init: () => {},
  captureException: () => {},
  flush: async () => true,
  httpIntegration: () => ({ name: 'Http' }),
}));

const LOGINS = `artifacts/${T}/public/data/stronix_users`;
const CATALOGO = `artifacts/${T}/public/data/stronix_professores`;
const SENHA = 'Academia@2026';

const cadastro = (id) => banco.docs.get(`${LOGINS}/${id}`);
const convites = () => [...banco.docs.entries()]
  .filter(([k]) => k.startsWith(`tenants/${T}/invites/`))
  .map(([, d]) => d);

// Academia STRONIX de teste: módulo ligado, um gestor, as duas vagas de
// consultor ocupadas (Ana e Bia) e três professores no cadastro.
function semear() {
  banco.docs = new Map([
    [`tenants/${T}`, { plan: 'starter', status: 'active', modules: ['faltosos'], primaryAdminUid: 'gestor-1' }],
    [`${LOGINS}/gestor-1`, { name: 'Gestor', email: 'gestor@academia.com', authUid: 'gestor-1', role: 'admin' }],
    [`${LOGINS}/uid-ana`, { name: 'Ana', email: 'ana@academia.com', authUid: 'uid-ana', role: 'consultant' }],
    [`${LOGINS}/uid-bia`, { name: 'Bia', email: 'bia@academia.com', authUid: 'uid-bia', role: 'consultant' }],
    [`${CATALOGO}/prof-rafa`, { nome: 'Rafael Menezes', ativo: true }],
    [`${CATALOGO}/prof-lu`, { nome: 'Luana Prado' }],
    [`${CATALOGO}/prof-velho`, { nome: 'Carlos Antigo', ativo: false }],
  ]);
}

const resposta = () => ({
  statusCode: 0,
  body: undefined,
  status(c) { this.statusCode = c; return this; },
  json(b) { this.body = b; return this; },
});
async function chamar(handler, body) {
  const res = resposta();
  await handler({ method: 'POST', headers: { authorization: 'Bearer x' }, body }, res);
  return res;
}

let logErro;
let logInfo;
beforeEach(() => {
  semear();
  banco.sessao = { uid: 'gestor-1', tenantId: T, superAdmin: false };
  banco.ultimoId = 0;
  for (const fn of Object.values(contas)) fn.mockReset();
  contas.createUser.mockImplementation(async ({ email }) => ({ uid: `uid-${email.split('@')[0]}` }));
  contas.getUser.mockImplementation(async (uid) => ({ uid, customClaims: { tenantId: T } }));
  cobranca.sincronizar.mockReset();
  logErro = vi.spyOn(console, 'error').mockImplementation(() => {});
  logInfo = vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  logErro.mockRestore();
  logInfo.mockRestore();
});

const FICHAS = `artifacts/${T}/public/data/stronix_equipe`;
const ficha = (id) => banco.docs.get(`${FICHAS}/${id}`);
const convidar = (extra) => chamar(inviteCreate, { email: 'lu@academia.com', role: 'professor', professorId: 'prof-lu', ...extra });
const aceitar = (token) => chamar(inviteAccept, { tenantId: T, token, password: SENHA, name: 'Luana' });

describe('convite com a ficha da equipe', () => {
  it('guarda o fichaId no convite e o convite na ficha', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    const res = await convidar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(200);
    expect(convites().at(-1)).toMatchObject({ fichaId: 'f-lu', email: 'lu@academia.com' });
    expect(ficha('f-lu').convite).toMatchObject({ email: 'lu@academia.com', papel: 'professor' });
    expect(Date.parse(ficha('f-lu').convite.expiraEm)).toBe(res.body.expiresAt);
  });

  it('ficha que não existe na academia: 422 e nenhum convite', async () => {
    const res = await convidar({ fichaId: 'f-sumiu' });
    expect(res.statusCode).toBe(422);
    expect(convites()).toHaveLength(0);
  });

  it('ficha desligada: 422 e nenhum convite', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'desligado' });
    const res = await convidar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(422);
    expect(convites()).toHaveLength(0);
    expect(ficha('f-lu').convite).toBeUndefined();
  });

  it.each([['a/b'], [42], [{}]])('fichaId fora do formato (%j): 400', async (fichaId) => {
    const res = await convidar({ fichaId });
    expect(res.statusCode).toBe(400);
    expect(convites()).toHaveLength(0);
  });

  it('o aceite liga o login à ficha e tira o convite', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    const { body } = await convidar({ fichaId: 'f-lu' });
    const res = await aceitar(body.token);
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-lu')).toMatchObject({ role: 'professor', professorId: 'prof-lu' });
    expect(ficha('f-lu')).toMatchObject({ nome: 'Luana', status: 'ativo', userId: 'uid-lu' });
    expect(ficha('f-lu').convite).toBeUndefined();
  });

  it('ficha apagada antes do aceite: a conta nasce e nenhuma ficha é criada', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    const { body } = await convidar({ fichaId: 'f-lu' });
    banco.docs.delete(`${FICHAS}/f-lu`);
    const res = await aceitar(body.token);
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-lu')).toBeTruthy();
    expect(ficha('f-lu')).toBeUndefined();
  });

  it('convite sem ficha continua como antes', async () => {
    const { body } = await convidar({});
    expect(convites().at(-1)).not.toHaveProperty('fichaId');
    expect((await aceitar(body.token)).statusCode).toBe(200);
    expect([...banco.docs.keys()].some((k) => k.startsWith(`${FICHAS}/`))).toBe(false);
  });
});
