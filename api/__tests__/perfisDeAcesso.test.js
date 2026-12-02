import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import adminUsers from '../admin-users.js';

// Os perfis de acesso no servidor (spec 2026-12-01, PR 2): perfil-salvar,
// perfil-apagar, perfil-atribuir e o set-role com a cópia do perfil padrão. O
// banco falso é o do equipeDesligar.test.js, com o delete na transação.
const T = 'academia-teste';
// versoes é o updateTime de cada documento, para a precondição do update.
const banco = vi.hoisted(() => ({ docs: new Map(), versoes: new Map(), consultas: [], lotes: [], getAlls: [], sessao: null, ultimoId: 0 }));
const contas = vi.hoisted(() => ({
  createUser: vi.fn(), setCustomUserClaims: vi.fn(), getUser: vi.fn(), getUserByEmail: vi.fn(),
  updateUser: vi.fn(), deleteUser: vi.fn(), revokeRefreshTokens: vi.fn(),
}));
const cobranca = vi.hoisted(() => ({ sincronizar: vi.fn() }));

vi.mock('../_firebaseAdmin.js', () => {
  const APAGAR = Symbol('apagar');
  const UNIAO = Symbol('uniao');
  const aplicar = (antes, mudanca) => {
    const depois = { ...(antes || {}) };
    for (const [campo, valor] of Object.entries(mudanca)) {
      if (valor === APAGAR) delete depois[campo];
      else if (valor?.[UNIAO]) depois[campo] = [...(Array.isArray(depois[campo]) ? depois[campo] : []), ...valor[UNIAO]];
      else depois[campo] = valor;
    }
    return depois;
  };
  // Toda gravação sobe a versão do documento.
  const gravar = (chave, dados) => {
    banco.docs.set(chave, dados);
    banco.versoes.set(chave, (banco.versoes.get(chave) ?? 0) + 1);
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
      // Sem id, o doc() inventa um, como o SDK de servidor.
      doc: (id) => ref([...caminho, id ?? `auto-${++banco.ultimoId}`]),
      where: (campo, op, valor) => ref(caminho, [...filtros, { campo, op, valor }]),
      limit: () => ref(caminho, filtros),
      count: () => ({ get: async () => ({ data: () => ({ count: filhos().length }) }) }),
      get: async () => {
        if (caminho.length % 2 === 0) {
          const d = banco.docs.get(chave);
          return { id: caminho.at(-1), exists: d != null, data: () => (d ? { ...d } : undefined), ref: ref(caminho), updateTime: banco.versoes.get(chave) ?? 0 };
        }
        // Cada consulta de coleção fica anotada, para o teste saber se a
        // carteira (stronix_leads) chegou a ser lida.
        banco.consultas.push({ colecao: caminho.at(-1), filtros });
        const docs = filhos();
        return { empty: docs.length === 0, size: docs.length, docs, forEach: (fn) => docs.forEach(fn) };
      },
      set: async (dados, opcoes) => {
        gravar(chave, aplicar(opcoes?.merge ? banco.docs.get(chave) : {}, dados));
      },
      update: async (dados, pre) => {
        if (!banco.docs.has(chave)) throw Object.assign(new Error('documento não existe'), { code: 5 });
        if (pre && pre.lastUpdateTime !== (banco.versoes.get(chave) ?? 0)) throw Object.assign(new Error('precondição'), { code: 9 });
        gravar(chave, aplicar(banco.docs.get(chave), dados));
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
      set: (alvo, dados, opcoes) => { gravacoes.push([alvo, dados, opcoes, 'set']); },
      update: (alvo, dados) => { gravacoes.push([alvo, dados]); },
      commit: async () => {
        banco.lotes.push(gravacoes.length);
        for (const [alvo, dados, opcoes, tipo] of gravacoes) await (tipo === 'set' ? alvo.set(dados, opcoes) : alvo.update(dados));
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
      delete: (alvo) => { gravacoes.push([alvo, null, 'delete']); return tx; },
    };
    const resultado = await fn(tx);
    for (const [alvo, dados, tipo] of gravacoes) await (tipo === 'set' ? alvo.set(dados) : tipo === 'delete' ? alvo.delete() : alvo.update(dados));
    return resultado;
  };
  return {
    adminDb: { ...ref([]), batch, runTransaction, getAll: async (...alvos) => { banco.getAlls.push(alvos.length); return Promise.all(alvos.map((a) => a.get())); } },
    adminAuth: contas,
    admin: {
      firestore: {
        FieldValue: { serverTimestamp: () => 'agora', delete: () => APAGAR, arrayUnion: (...v) => ({ [UNIAO]: v }) },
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

const EQUIPE = `artifacts/${T}/public/data/stronix_users`;
const CATALOGO = `artifacts/${T}/public/data/stronix_professores`;
const cadastro = (id) => banco.docs.get(`${EQUIPE}/${id}`);
const professorDe = (id, professorId) => ({ name: id, email: `${id}@academia.com`, authUid: id, role: 'professor', professorId });

// Academia STRONIX de teste: módulo ligado, um gestor, as duas vagas de
// consultor ocupadas (Ana e Bia) e três professores no cadastro.
function semear({ modules = ['faltosos'], plano = null, equipe = {} } = {}) {
  banco.consultas = [];
  banco.lotes = [];
  banco.getAlls = [];
  banco.versoes = new Map();
  banco.docs = new Map([
    [`tenants/${T}`, { plan: 'starter', status: 'active', modules, primaryAdminUid: 'gestor-1' }],
    [`${EQUIPE}/gestor-1`, { name: 'Gestor', email: 'gestor@academia.com', authUid: 'gestor-1', role: 'admin' }],
    [`${EQUIPE}/uid-ana`, { name: 'Ana', email: 'ana@academia.com', authUid: 'uid-ana', role: 'consultant' }],
    [`${EQUIPE}/uid-bia`, { name: 'Bia', email: 'bia@academia.com', authUid: 'uid-bia', role: 'consultant' }],
    [`${CATALOGO}/prof-rafa`, { nome: 'Rafael Menezes', ativo: true }],
    [`${CATALOGO}/prof-lu`, { nome: 'Luana Prado' }],
    [`${CATALOGO}/prof-velho`, { nome: 'Carlos Antigo', ativo: false }],
  ]);
  if (plano) banco.docs.set(`plans/${plano.slug}`, plano);
  for (const [id, dados] of Object.entries(equipe)) {
    if (dados === null) banco.docs.delete(`${EQUIPE}/${id}`);
    else banco.docs.set(`${EQUIPE}/${id}`, dados);
  }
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

const PERFIS = `artifacts/${T}/public/data/stronix_perfis`;
const LEADS = `artifacts/${T}/public/data/stronix_leads`;
const perfil = (id) => banco.docs.get(`${PERFIS}/${id}`);
const salvar = (p) => chamar(adminUsers, { action: 'perfil-salvar', perfil: p });
const apagar = (perfilId) => chamar(adminUsers, { action: 'perfil-apagar', perfilId });
const atribuir = (extra) => chamar(adminUsers, { action: 'perfil-atribuir', ...extra });
const estagiario = { nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads', 'lead.criar'], alcance: { leads: 'meu' } };

describe('set-role com perfis', () => {
  it('quem vira professor recebe a cópia do perfil Professor salvo', async () => {
    banco.docs.set(`${PERFIS}/professor`, { nome: 'Professor', tipo: 'aula', permissoes: ['tela.clientes', 'cadastro.editar'], alcance: {}, fabrica: true, versao: 2 });
    banco.docs.set(`${EQUIPE}/uid-ana`, { ...cadastro('uid-ana'), acesso: { perfilId: 'consultor', permissoes: ['tela.leads'], alcance: {}, versao: 1 } });
    const res = await chamar(adminUsers, { action: 'set-role', userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').acesso).toEqual({ perfilId: 'professor', permissoes: ['tela.clientes', 'cadastro.editar'], alcance: {}, versao: 2 });
  });

  it('sem perfil salvo, recebe a cópia do Professor de fábrica', async () => {
    banco.docs.set(`${EQUIPE}/uid-ana`, { ...cadastro('uid-ana'), acesso: { perfilId: 'consultor', permissoes: ['tela.leads'], alcance: {}, versao: 1 } });
    const res = await chamar(adminUsers, { action: 'set-role', userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').acesso).toEqual({ perfilId: 'professor', permissoes: ['tela.clientes'], alcance: {}, versao: 0 });
    expect(cadastro('uid-ana').role).toBe('professor');
  });
});
