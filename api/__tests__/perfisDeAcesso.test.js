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
      // O campo aceita caminho com ponto (acesso.atende), como no Firestore.
      .filter(([, d]) => filtros.every(({ campo, op, valor }) => {
        const v = campo.split('.').reduce((o, k) => o?.[k], d);
        return op === 'array-contains' ? Array.isArray(v) && v.includes(valor) : v === valor;
      }))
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

// A Gestão não tem cobrança por enquanto (semCobranca, src/lib/produto.js) e,
// por isso, não tem limite de vagas (plansSeats.test.js cobre isso). Estes
// testes seguem cobrando as vagas e o extra pago com o módulo ligado, para o
// dia em que a Gestão voltar a cobrar.
vi.mock('../../src/lib/produto.js', async (original) => ({ ...(await original()), semCobranca: () => false }));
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
const estagiario = { nome: 'Estagiário', atende: true, coach: 'off', permissoes: ['tela.leads', 'lead.criar'], alcance: { leads: 'meu' } };

describe('set-role com perfis', () => {
  it('quem vira professor recebe a cópia do perfil Professor salvo', async () => {
    banco.docs.set(`${PERFIS}/professor`, { nome: 'Professor', tipo: 'aula', permissoes: ['tela.clientes', 'cadastro.editar'], alcance: {}, fabrica: true, versao: 2 });
    banco.docs.set(`${EQUIPE}/uid-ana`, { ...cadastro('uid-ana'), acesso: { perfilId: 'consultor', permissoes: ['tela.leads'], alcance: {}, versao: 1 } });
    const res = await chamar(adminUsers, { action: 'set-role', userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').acesso).toEqual({ perfilId: 'professor', permissoes: ['tela.clientes', 'cadastro.editar'], alcance: {}, atende: false, coach: 'professor', meta: 'professor', versao: 2 });
  });

  it('sem perfil salvo, recebe a cópia do Professor de fábrica', async () => {
    banco.docs.set(`${EQUIPE}/uid-ana`, { ...cadastro('uid-ana'), acesso: { perfilId: 'consultor', permissoes: ['tela.leads'], alcance: {}, versao: 1 } });
    const res = await chamar(adminUsers, { action: 'set-role', userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').acesso).toEqual({ perfilId: 'professor', permissoes: ['tela.clientes', 'tela.agenda'], alcance: {}, atende: false, coach: 'professor', meta: 'professor', versao: 0 });
    expect(cadastro('uid-ana').role).toBe('professor');
  });
});

describe('perfil-salvar', () => {
  it('só o gestor salva', async () => {
    banco.sessao = { uid: 'uid-ana', tenantId: T, superAdmin: false };
    const res = await salvar(estagiario);
    expect(res.statusCode).toBe(403);
    expect(res.body.error).toBe('Só o gestor mexe nos perfis de acesso.');
  });

  it('sem o Stronix 2.0, recusa', async () => {
    semear({ modules: [] });
    const res = await salvar(estagiario);
    expect(res.statusCode).toBe(403);
    expect(res.body.error).toBe('Os perfis de acesso só existem com o Stronix 2.0.');
  });

  it('perfil novo nasce com a versão 1 e ninguém dentro', async () => {
    const res = await salvar(estagiario);
    expect(res.statusCode).toBe(200);
    expect(perfil(res.body.perfilId)).toMatchObject({ nome: 'Estagiário', atende: true, coach: 'off', tipo: 'vende', permissoes: ['tela.leads', 'lead.criar'], alcance: { leads: 'meu' }, fabrica: false, versao: 1, atualizadoPorId: 'gestor-1' });
    expect(res.body.pessoas).toBe(0);
  });

  it('a aba aberta antes da tela nova manda o tipo: vale o tipo, e o papel no Coach fica o de antes', async () => {
    banco.docs.set(`${PERFIS}/coord`, { nome: 'Coordenação', atende: false, coach: 'coordenacao', tipo: 'aula', permissoes: [], alcance: {}, fabrica: false, versao: 1 });
    const res = await salvar({ id: 'coord', nome: 'Coordenação', tipo: 'aula', permissoes: ['tela.clientes'], alcance: {} });
    expect(res.statusCode).toBe(200);
    expect(perfil('coord')).toMatchObject({ atende: false, coach: 'coordenacao', tipo: 'aula', versao: 2 });
    const novo = await salvar({ nome: 'Antigo', tipo: 'vende', permissoes: [], alcance: {} });
    expect(perfil(novo.body.perfilId)).toMatchObject({ atende: true, coach: 'off', tipo: 'vende' });
  });

  it('sem dizer se atende leads, ou com um papel no Coach que não existe, recusa', async () => {
    expect((await salvar({ ...estagiario, atende: undefined })).statusCode).toBe(400);
    expect((await salvar({ ...estagiario, coach: 'chefe' })).body.error).toBe('Escolha o papel no STRONIX Coach.');
  });

  it('nome repetido, sem contar acento e caixa, e o nome Gestor são recusados', async () => {
    expect((await salvar({ ...estagiario, nome: 'consultor' })).statusCode).toBe(400);
    const r = await salvar({ ...estagiario, nome: 'GESTOR' });
    expect(r.statusCode).toBe(400);
    expect(r.body.error).toBe('Já existe um perfil com esse nome.');
  });

  it('permissão fora do catálogo é recusada', async () => {
    expect((await salvar({ ...estagiario, permissoes: ['tela.leads', 'apagar.tudo'] })).statusCode).toBe(400);
  });

  it('salvar o Consultor copia para quem está nele e encerra só a sessão de quem mudou', async () => {
    const res = await salvar({ id: 'consultor', nome: 'Consultor', atende: true, coach: 'off', permissoes: ['tela.leads'], alcance: {} });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').acesso).toEqual({ perfilId: 'consultor', permissoes: ['tela.leads'], alcance: {}, atende: true, coach: 'off', meta: 'consultor', versao: 1 });
    expect(cadastro('uid-bia').acesso.perfilId).toBe('consultor');
    expect(cadastro('gestor-1').acesso).toBeUndefined();
    expect(contas.revokeRefreshTokens.mock.calls.map((c) => c[0]).sort()).toEqual(['uid-ana', 'uid-bia']);
  });

  it('salvar o Consultor igual ao de fábrica não encerra sessão', async () => {
    const { PERFIS_FABRICA } = await import('../../src/lib/acesso.js');
    const res = await salvar({ id: 'consultor', nome: 'Consultor', atende: true, coach: 'off', permissoes: [...PERFIS_FABRICA.consultor.permissoes], alcance: {} });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').acesso.versao).toBe(1);
    expect(contas.revokeRefreshTokens).not.toHaveBeenCalled();
  });

  it('o Atende leads dos perfis de fábrica não muda', async () => {
    const res = await salvar({ id: 'consultor', nome: 'Consultor', atende: false, coach: 'off', permissoes: [] });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('O Atende leads não muda nos perfis fixos.');
  });

  it('mudar o Atende leads de um perfil com gente dentro é recusado', async () => {
    banco.docs.set(`${PERFIS}/estag`, { nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads'], alcance: {}, fabrica: false, versao: 1 });
    banco.docs.set(`${EQUIPE}/uid-ana`, { ...cadastro('uid-ana'), acesso: { perfilId: 'estag', permissoes: ['tela.leads'], alcance: {}, versao: 1 } });
    const res = await salvar({ id: 'estag', ...estagiario, atende: false });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('Esse perfil tem 1 pessoa. Passe todas para outro perfil antes de mudar o Atende leads.');
  });

  it('id que não existe dá 404, e o id gestor é inválido', async () => {
    expect((await salvar({ id: 'sumiu', ...estagiario })).statusCode).toBe(404);
    expect((await salvar({ id: 'gestor', ...estagiario })).statusCode).toBe(400);
  });

  it('copia em grupos de até 400 pessoas', async () => {
    for (let i = 0; i < 401; i += 1) banco.docs.set(`${EQUIPE}/c-${i}`, { name: `C${i}`, role: 'consultant' });
    const res = await salvar({ id: 'consultor', nome: 'Consultor', atende: true, coach: 'off', permissoes: ['tela.leads'], alcance: {} });
    expect(res.statusCode).toBe(200);
    expect(res.body.pessoas).toBe(403);
    expect(cadastro('c-400').acesso.perfilId).toBe('consultor');
  });
});

describe('perfil-apagar', () => {
  beforeEach(() => {
    banco.docs.set(`${PERFIS}/estag`, { nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads'], alcance: {}, fabrica: false, versao: 1 });
  });

  it('apaga o perfil sem ninguém dentro', async () => {
    const res = await apagar('estag');
    expect(res.statusCode).toBe(200);
    expect(perfil('estag')).toBeUndefined();
  });

  it('perfil com gente dentro não se apaga', async () => {
    banco.docs.set(`${EQUIPE}/uid-ana`, { ...cadastro('uid-ana'), acesso: { perfilId: 'estag', permissoes: ['tela.leads'], alcance: {}, versao: 1 } });
    const res = await apagar('estag');
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('Esse perfil tem 1 pessoa. Passe todas para outro perfil antes de apagar.');
    expect(perfil('estag')).toBeDefined();
  });

  it('perfis de fábrica e o Gestor não se apagam', async () => {
    for (const id of ['consultor', 'coordenador', 'professor']) expect((await apagar(id)).body.error).toBe('Os perfis fixos não podem ser excluídos. Dá para voltar ao padrão.');
    expect((await apagar('gestor')).statusCode).toBe(400);
  });

  it('perfil que não existe dá 404', async () => {
    expect((await apagar('sumiu')).statusCode).toBe(404);
  });
});

describe('perfil-atribuir', () => {
  beforeEach(() => {
    banco.docs.set(`${PERFIS}/estag`, { nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads'], alcance: { leads: 'meu' }, fabrica: false, versao: 3 });
    banco.docs.set(`${PERFIS}/monitor`, { nome: 'Monitor', tipo: 'aula', permissoes: ['tela.clientes'], alcance: {}, fabrica: false, versao: 1 });
  });

  it('mesmo Atende leads: grava a cópia e encerra a sessão', async () => {
    const res = await atribuir({ userDocId: 'uid-ana', perfilId: 'estag' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').acesso).toEqual({ perfilId: 'estag', permissoes: ['tela.leads'], alcance: { leads: 'meu' }, atende: true, coach: 'off', meta: 'consultor', versao: 3 });
    expect(cadastro('uid-ana').role).toBe('consultant');
    expect(contas.revokeRefreshTokens).toHaveBeenCalledWith('uid-ana');
  });

  it('o mesmo perfil de novo não grava nada', async () => {
    await atribuir({ userDocId: 'uid-ana', perfilId: 'estag' });
    contas.revokeRefreshTokens.mockClear();
    const res = await atribuir({ userDocId: 'uid-ana', perfilId: 'estag' });
    expect(res.body.changed).toBe(false);
    expect(contas.revokeRefreshTokens).not.toHaveBeenCalled();
  });

  it('de vende para aula passa pela troca de papel e grava papel, professor e cópia juntos', async () => {
    const res = await atribuir({ userDocId: 'uid-ana', perfilId: 'monitor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana')).toMatchObject({ role: 'professor', professorId: 'prof-lu', acesso: { perfilId: 'monitor', versao: 1 } });
  });

  it('para um perfil que não atende, dando aula sem professor do cadastro é recusado', async () => {
    const res = await atribuir({ userDocId: 'uid-ana', perfilId: 'monitor', daAula: true });
    expect(res.statusCode).toBe(400);
    expect(cadastro('uid-ana').role).toBe('consultant');
  });

  it('para um perfil que não atende, sem dar aula, continua consultor com a cópia que não atende', async () => {
    const res = await atribuir({ userDocId: 'uid-ana', perfilId: 'monitor', daAula: false });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana')).toMatchObject({ role: 'consultant', acesso: { perfilId: 'monitor', atende: false, coach: 'professor', versao: 1 } });
  });

  it('para um perfil que não atende, sem dar aula e com carteira, é recusado', async () => {
    banco.docs.set(`${LEADS}/l1`, { name: 'Lead', consultantId: 'uid-ana' });
    const res = await atribuir({ userDocId: 'uid-ana', perfilId: 'monitor', daAula: false });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toMatch(/antes de pôr a pessoa num perfil que não atende leads/);
    expect(cadastro('uid-ana').acesso).toBeUndefined();
  });

  describe('vagas pelo Atende leads (perfis livres, PR 3)', () => {
    const PLANO_COM_EXTRA = { slug: 'starter', name: 'Starter', maxManagers: 1, maxConsultants: 2, extraUserPrice: 30, maxExtraUsers: 5 };
    const RECEPCAO = { name: 'Rita', email: 'rita@academia.com', authUid: 'uid-rita', role: 'consultant', acesso: { perfilId: 'monitor', permissoes: [], alcance: {}, atende: false, coach: 'off', versao: 1 } };
    beforeEach(() => {
      semear({ plano: PLANO_COM_EXTRA, equipe: { 'uid-rita': RECEPCAO } });
      banco.docs.set(`${PERFIS}/estag`, { nome: 'Estagiário', atende: true, coach: 'off', permissoes: ['tela.leads'], alcance: { leads: 'meu' }, fabrica: false, versao: 3 });
      banco.docs.set(`${PERFIS}/monitor`, { nome: 'Monitor', atende: false, coach: 'off', permissoes: ['tela.clientes'], alcance: {}, fabrica: false, versao: 1 });
    });

    it('passar a atender leads com as vagas cheias pede a confirmação do extra', async () => {
      const res = await atribuir({ userDocId: 'uid-rita', perfilId: 'estag' });
      expect(res.statusCode).toBe(409);
      expect(res.body).toMatchObject({ requiresExtraConfirmation: true, extraUserPrice: 30 });
      expect(cadastro('uid-rita').acesso.perfilId).toBe('monitor');
      expect(cobranca.sincronizar).not.toHaveBeenCalled();
    });

    it('confirmado o extra, grava a cópia e sincroniza a assinatura', async () => {
      const res = await atribuir({ userDocId: 'uid-rita', perfilId: 'estag', allowExtra: true });
      expect(res.statusCode).toBe(200);
      expect(res.body.isExtra).toBe(true);
      expect(cadastro('uid-rita').acesso).toMatchObject({ perfilId: 'estag', atende: true });
      expect(cobranca.sincronizar).toHaveBeenCalledTimes(1);
    });

    it('deixar de atender com extras em uso libera a vaga paga e sincroniza', async () => {
      semear({ plano: PLANO_COM_EXTRA, equipe: { 'uid-rita': RECEPCAO, 'uid-caio': { name: 'Caio', authUid: 'uid-caio', role: 'consultant' } } });
      banco.docs.set(`${PERFIS}/monitor`, { nome: 'Monitor', atende: false, coach: 'off', permissoes: [], alcance: {}, fabrica: false, versao: 1 });
      const res = await atribuir({ userDocId: 'uid-caio', perfilId: 'monitor', daAula: false });
      expect(res.statusCode).toBe(200);
      expect(cadastro('uid-caio').acesso.atende).toBe(false);
      expect(cobranca.sincronizar).toHaveBeenCalledTimes(1);
    });

    it('trocar entre perfis que não atendem não mexe na vaga', async () => {
      banco.docs.set(`${PERFIS}/recep2`, { nome: 'Recepção 2', atende: false, coach: 'off', permissoes: [], alcance: {}, fabrica: false, versao: 1 });
      const res = await atribuir({ userDocId: 'uid-rita', perfilId: 'recep2', daAula: false });
      expect(res.statusCode).toBe(200);
      expect(cobranca.sincronizar).not.toHaveBeenCalled();
    });

    it('cadastrar com senha num perfil que não atende não ocupa vaga, mesmo com as vagas cheias', async () => {
      const res = await chamar(adminUsers, { action: 'create', name: 'Nova', email: 'nova@academia.com', password: 'Senha#Forte1', perfilId: 'monitor' });
      expect(res.statusCode).toBe(200);
      expect(cadastro('uid-nova')).toMatchObject({ role: 'consultant', acesso: { perfilId: 'monitor', atende: false } });
      expect(cobranca.sincronizar).not.toHaveBeenCalled();
    });

    it('cadastrar num perfil que atende, com as vagas cheias, pede a confirmação do extra', async () => {
      const res = await chamar(adminUsers, { action: 'create', name: 'Nova', email: 'nova@academia.com', password: 'Senha#Forte1', perfilId: 'estag' });
      expect(res.statusCode).toBe(409);
      expect(res.body.requiresExtraConfirmation).toBe(true);
    });
  });

  it('daAula que não é sim ou não é inválido', async () => {
    expect((await atribuir({ userDocId: 'uid-ana', perfilId: 'monitor', daAula: 'sim' })).statusCode).toBe(400);
  });

  it('de vende para aula com carteira é recusado, como no set-role', async () => {
    banco.docs.set(`${LEADS}/l1`, { name: 'Lead', consultantId: 'uid-ana' });
    const res = await atribuir({ userDocId: 'uid-ana', perfilId: 'monitor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(409);
    expect(cadastro('uid-ana').acesso).toBeUndefined();
  });

  it('o perfil Gestor, o próprio gestor e a si mesmo são recusados', async () => {
    expect((await atribuir({ userDocId: 'uid-ana', perfilId: 'gestor' })).body.error).toBe('O perfil Gestor não se dá por aqui. O gestor entra por convite.');
    banco.docs.set(`${EQUIPE}/gestor-2`, { name: 'G2', authUid: 'gestor-2', role: 'admin' });
    expect((await atribuir({ userDocId: 'gestor-2', perfilId: 'estag' })).body.error).toBe('O perfil do gestor não muda por aqui.');
    expect((await atribuir({ userDocId: 'gestor-1', perfilId: 'estag' })).statusCode).toBe(400);
  });

  it('perfil que não existe dá 404', async () => {
    expect((await atribuir({ userDocId: 'uid-ana', perfilId: 'sumiu' })).statusCode).toBe(404);
  });

  it('sem o Stronix 2.0, recusa', async () => {
    semear({ modules: [] });
    expect((await atribuir({ userDocId: 'uid-ana', perfilId: 'consultor' })).statusCode).toBe(403);
  });
});

describe('cfg.equipe sem ser gestor (PR 4c)', () => {
  const PLANO_COM_EXTRA = { slug: 'starter', name: 'Starter', maxManagers: 1, maxConsultants: 2, extraUserPrice: 30, maxExtraUsers: 5 };
  const COORD = { name: 'Carla', email: 'carla@academia.com', authUid: 'uid-coord', role: 'consultant', acesso: { perfilId: 'coord', permissoes: ['cfg.equipe'], alcance: {}, versao: 1 } };
  const SENHA = 'Senha#Forte1';
  const novo = (extra = {}) => chamar(adminUsers, { action: 'create', name: 'Nova', email: 'nova@academia.com', password: SENHA, ...extra });
  beforeEach(() => {
    // Só a Carla ocupa vaga de consultor: sobra uma.
    semear({ plano: PLANO_COM_EXTRA, equipe: { 'uid-coord': COORD, 'uid-ana': null, 'uid-bia': null } });
    banco.sessao = { uid: 'uid-coord', tenantId: T, superAdmin: false };
  });

  it('podeNoServidor: gestor sempre; os outros pela cópia do perfil', async () => {
    const { podeNoServidor } = await import('../_perfis.js');
    expect(await podeNoServidor(T, 'gestor-1', 'cfg.equipe')).toMatchObject({ pode: true, gestor: true });
    expect(await podeNoServidor(T, 'uid-coord', 'cfg.equipe')).toMatchObject({ pode: true, gestor: false });
    expect((await podeNoServidor(T, 'uid-coord', 'cfg.conexoes')).pode).toBe(false);
    expect((await podeNoServidor(T, 'uid-ana', 'cfg.equipe')).pode).toBe(false);
    expect((await podeNoServidor(T, 'uid-x', 'cfg.equipe')).pode).toBe(false);
  });

  it('cadastra no perfil Consultor', async () => {
    const res = await novo();
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-nova').acesso.perfilId).toBe('consultor');
  });

  it('não cadastra em outro perfil, nem professor com acesso, nem vaga extra', async () => {
    expect((await novo({ perfilId: 'estag' })).body.error).toBe('Com a permissão da equipe, o acesso novo entra no perfil Consultor.');
    expect((await novo({ role: 'professor', professorId: 'prof-lu' })).statusCode).toBe(403);
    expect((await novo({ allowExtra: true })).body.error).toBe('Fale com o gestor: o plano não tem vaga livre.');
    // Carla e Bia ocupam as duas vagas: o próximo seria extra pago.
    semear({ plano: PLANO_COM_EXTRA, equipe: { 'uid-coord': COORD, 'uid-ana': null } });
    const cheio = await novo();
    expect(cheio.statusCode).toBe(403);
    expect(cheio.body.error).toBe('Fale com o gestor: o plano não tem vaga livre.');
  });

  it('troca a senha de um consultor, nunca a do gestor nem a própria', async () => {
    semear({ equipe: { 'uid-coord': COORD } });
    const senha = (targetAuthUid) => chamar(adminUsers, { action: 'set-password', targetAuthUid, password: SENHA });
    expect((await senha('uid-ana')).statusCode).toBe(200);
    for (const alvo of ['gestor-1', 'uid-coord']) {
      const res = await senha(alvo);
      expect(res.statusCode, alvo).toBe(403);
      expect(res.body.error).toBe('Essa pessoa só o gestor muda.');
    }
  });

  it('não troca o e-mail nem exclui o gestor', async () => {
    expect((await chamar(adminUsers, { action: 'set-email', targetAuthUid: 'gestor-1', email: 'outro@academia.com' })).statusCode).toBe(403);
    expect((await chamar(adminUsers, { action: 'delete', userDocId: 'gestor-1' })).statusCode).toBe(403);
    expect(cadastro('gestor-1')).toBeTruthy();
  });

  it('não troca papel nem perfil', async () => {
    semear({ equipe: { 'uid-coord': COORD } });
    expect((await chamar(adminUsers, { action: 'set-role', userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' })).statusCode).toBe(403);
    expect((await atribuir({ userDocId: 'uid-ana', perfilId: 'consultor' })).statusCode).toBe(403);
  });

  it('sem a permissão, nada', async () => {
    semear({ equipe: { 'uid-coord': COORD } });
    banco.sessao = { uid: 'uid-ana', tenantId: T, superAdmin: false };
    expect((await novo()).statusCode).toBe(403);
    expect((await chamar(adminUsers, { action: 'set-password', targetAuthUid: 'uid-coord', password: SENHA })).statusCode).toBe(403);
  });
});
