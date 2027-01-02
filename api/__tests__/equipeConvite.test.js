import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import inviteCreate from '../invite-create.js';
import inviteAccept from '../invite-accept.js';
import adminUsers from '../admin-users.js';

// O convite do "Cadastrar pessoa" e do "Dar acesso" leva o fichaId: o
// invite-create guarda o convite pendente na ficha da equipe (stronix_equipe)
// e o invite-accept liga o login recém-criado a ela. O Firebase Admin é falso,
// no mesmo molde do professorAccess.test.js.


const T = 'academia-teste';
// aoLer e falharUpdate são ganchos de cada teste: apagar um documento logo
// depois de lido e fazer a gravação de um documento lançar erro.
const banco = vi.hoisted(() => ({ docs: new Map(), consultas: [], lotes: [], sessao: null, ultimoId: 0, aoLer: null, falharUpdate: null }));
const contas = vi.hoisted(() => ({
  createUser: vi.fn(), setCustomUserClaims: vi.fn(), getUser: vi.fn(), getUserByEmail: vi.fn(),
  updateUser: vi.fn(), deleteUser: vi.fn(), revokeRefreshTokens: vi.fn(),
}));
const cobranca = vi.hoisted(() => ({ sincronizar: vi.fn() }));
const sentry = vi.hoisted(() => ({ erros: [] }));
// O captureError real, com o envio anotado para o teste ler o que sairia.
vi.mock('../_sentry.js', async (importOriginal) => ({
  ...(await importOriginal()),
  captureError: async (err) => { sentry.erros.push(err); },
}));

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
      // Sem id, o doc() inventa um, como o SDK de servidor.
      doc: (id) => ref([...caminho, id ?? `auto-${++banco.ultimoId}`]),
      where: (campo, op, valor) => ref(caminho, [...filtros, { campo, op, valor }]),
      limit: () => ref(caminho, filtros),
      count: () => ({ get: async () => ({ data: () => ({ count: filhos().length }) }) }),
      get: async () => {
        if (caminho.length % 2 === 0) {
          const d = banco.docs.get(chave);
          banco.aoLer?.(chave);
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
        if (banco.falharUpdate?.(chave)) throw Object.assign(new Error('indisponível'), { code: 14 });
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
  // O lote grava tudo no commit, ou nada: se uma gravação falha, o banco volta
  // ao que era antes, como no Firestore.
  const batch = () => {
    const gravacoes = [];
    return {
      set: (alvo, dados, opcoes) => { gravacoes.push([alvo, dados, 'set', opcoes]); },
      update: (alvo, dados) => { gravacoes.push([alvo, dados, 'update']); },
      commit: async () => {
        banco.lotes.push(gravacoes.length);
        const antes = new Map(banco.docs);
        try {
          for (const [alvo, dados, tipo, opcoes] of gravacoes) await (tipo === 'set' ? alvo.set(dados, opcoes) : alvo.update(dados));
        } catch (e) {
          banco.docs = antes;
          throw e;
        }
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
  banco.aoLer = null;
  banco.falharUpdate = null;
  for (const fn of Object.values(contas)) fn.mockReset();
  contas.createUser.mockImplementation(async ({ email }) => ({ uid: `uid-${email.split('@')[0]}` }));
  contas.getUser.mockImplementation(async (uid) => ({ uid, customClaims: { tenantId: T } }));
  cobranca.sincronizar.mockReset();
  logErro = vi.spyOn(console, 'error').mockImplementation(() => {});
  sentry.erros = [];
  logInfo = vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  logErro.mockRestore();
  logInfo.mockRestore();
});

const FICHAS = `artifacts/${T}/public/data/stronix_equipe`;
const JA_TEM_ACESSO = 'Essa pessoa já tem acesso. Para uma senha nova, use Trocar senha na ficha.';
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
    expect(ficha('f-lu').convite.inviteId).toBe(res.body.inviteId);
  });

  it('ficha que só existe em outra academia: 422 e nenhum convite', async () => {
    banco.docs.set('artifacts/outra-academia/public/data/stronix_equipe/f-lu', { nome: 'Luana', status: 'ativo' });
    const res = await convidar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(422);
    expect(convites()).toHaveLength(0);
  });

  it('ficha apagada entre a leitura e a gravação: 422 e nenhum convite gravado', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    banco.aoLer = (chave) => { if (chave === `${FICHAS}/f-lu`) banco.docs.delete(chave); };
    const res = await convidar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(422);
    expect(convites()).toHaveLength(0);
    expect(ficha('f-lu')).toBeUndefined();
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

  it('ficha apagada antes do aceite: 409, convite cancelado, nenhuma conta e nenhuma ficha', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    const { body } = await convidar({ fichaId: 'f-lu' });
    banco.docs.delete(`${FICHAS}/f-lu`);
    const res = await aceitar(body.token);
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('Este convite já foi utilizado ou cancelado.');
    expect(contas.createUser).not.toHaveBeenCalled();
    expect(convites().at(-1).status).toBe('cancelled');
    expect(cadastro('uid-lu')).toBeFalsy();
    expect(ficha('f-lu')).toBeUndefined();
  });

  it('ficha desligada no aceite: 409, convite cancelado e nenhuma conta', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    const { body } = await convidar({ fichaId: 'f-lu' });
    banco.docs.set(`${FICHAS}/f-lu`, { ...ficha('f-lu'), status: 'desligado' });
    const res = await aceitar(body.token);
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('Este convite já foi utilizado ou cancelado.');
    expect(contas.createUser).not.toHaveBeenCalled();
    expect(convites().at(-1).status).toBe('cancelled');
    expect(ficha('f-lu').userId).toBeUndefined();
  });

  it('ficha desligada enquanto a conta nascia: 409, a conta e o cadastro de login saem e o convite é cancelado', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    const { body } = await convidar({ fichaId: 'f-lu' });
    contas.createUser.mockImplementationOnce(async () => {
      banco.docs.set(`${FICHAS}/f-lu`, { ...ficha('f-lu'), status: 'desligado' });
      return { uid: 'uid-lu' };
    });
    const res = await aceitar(body.token);
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('Esta pessoa foi desligada da equipe.');
    expect(contas.deleteUser).toHaveBeenCalledWith('uid-lu');
    expect(cadastro('uid-lu')).toBeUndefined();
    expect(ficha('f-lu').userId).toBeUndefined();
    expect(convites().at(-1).status).toBe('cancelled');
  });

  it('ficha desligada no aceite e a conta não sai: 409 igual, e o Sentry recebe só o código', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    const { body } = await convidar({ fichaId: 'f-lu' });
    contas.createUser.mockImplementationOnce(async () => {
      banco.docs.set(`${FICHAS}/f-lu`, { ...ficha('f-lu'), status: 'desligado' });
      return { uid: 'uid-lu' };
    });
    contas.deleteUser.mockRejectedValueOnce(Object.assign(new Error('lu@academia.com falhou'), { code: 'auth/internal-error' }));
    const res = await aceitar(body.token);
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('Esta pessoa foi desligada da equipe.');
    expect(convites().at(-1).status).toBe('cancelled');
    expect(sentry.erros.map((e) => e.message)).toEqual(['equipe: desfazer o login falhou (auth/internal-error)']);
  });

  it('"Gerar outro convite": o link antigo dá 409 e o novo funciona', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    const antigo = await convidar({ fichaId: 'f-lu' });
    const novo = await convidar({ fichaId: 'f-lu' });
    const resAntigo = await aceitar(antigo.body.token);
    expect(resAntigo.statusCode).toBe(409);
    expect(contas.createUser).not.toHaveBeenCalled();
    expect(banco.docs.get(`tenants/${T}/invites/${antigo.body.inviteId}`).status).toBe('cancelled');
    const resNovo = await aceitar(novo.body.token);
    expect(resNovo.statusCode).toBe(200);
    expect(ficha('f-lu')).toMatchObject({ userId: 'uid-lu' });
  });

  it('a gravação da ficha falha no aceite: 200 e a conta é criada', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    const { body } = await convidar({ fichaId: 'f-lu' });
    banco.falharUpdate = (chave) => chave === `${FICHAS}/f-lu`;
    const res = await aceitar(body.token);
    expect(res.statusCode).toBe(200);
    expect(contas.createUser).toHaveBeenCalledTimes(1);
    expect(cadastro('uid-lu')).toBeTruthy();
    expect(ficha('f-lu').userId).toBeUndefined();
    expect(logErro).toHaveBeenCalledWith('equipe: ligar a ficha ao login', 14);
  });

  it('ficha com login vivo: 409 e nenhum convite', async () => {
    banco.docs.set(`${LOGINS}/uid-lu-velho`, { name: 'Luana', email: 'lu@academia.com', authUid: 'uid-lu-velho', role: 'consultant' });
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo', userId: 'uid-lu-velho' });
    const res = await convidar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe(JA_TEM_ACESSO);
    expect(convites()).toHaveLength(0);
    expect(ficha('f-lu').convite).toBeUndefined();
  });

  it.each([['uid-apagado'], ['a/b']])('ficha com userId sem cadastro vivo (%j): o convite sai', async (userId) => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo', funcao: 'professor', professorId: 'prof-lu', userId });
    const res = await convidar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(200);
    expect(ficha('f-lu').convite.inviteId).toBe(res.body.inviteId);
  });

  it('ficha de outra função: 422 e nenhum convite', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo', funcao: 'consultor' });
    const res = await convidar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(422);
    expect(res.body.error).toBe('Essa ficha é de outra função.');
    expect(convites()).toHaveLength(0);
  });

  it('ficha de outro professor: 422 e nenhum convite', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo', funcao: 'professor', professorId: 'prof-rafa' });
    const res = await convidar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(422);
    expect(res.body.error).toBe('Essa ficha é de outro professor.');
    expect(convites()).toHaveLength(0);
  });

  it('convite sem ficha continua como antes', async () => {
    const { body } = await convidar({});
    expect(convites().at(-1)).not.toHaveProperty('fichaId');
    expect((await aceitar(body.token)).statusCode).toBe(200);
    expect([...banco.docs.keys()].some((k) => k.startsWith(`${FICHAS}/`))).toBe(false);
  });
});

// O "Dar acesso" com senha temporária: o create do admin-users recebe o fichaId
// e liga o login à ficha no servidor, como o aceite do convite.
const criar = (extra) => chamar(adminUsers, { action: 'create', name: 'Luana', email: 'lu@academia.com', password: SENHA, role: 'professor', professorId: 'prof-lu', ...extra });

describe('create do admin-users com a ficha da equipe', () => {
  it('liga o login à ficha e tira o convite pendente', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo', convite: { inviteId: 'velho' } });
    const res = await criar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, authUid: 'uid-lu', fichaLigada: true });
    expect(ficha('f-lu')).toMatchObject({ nome: 'Luana', status: 'ativo', userId: 'uid-lu' });
    expect(ficha('f-lu').convite).toBeUndefined();
  });

  it('ficha desligada: 422 e nenhuma conta', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'desligado' });
    const res = await criar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(422);
    expect(res.body.error).toBe('Essa pessoa não está mais na equipe. Atualize a tela.');
    expect(contas.createUser).not.toHaveBeenCalled();
    expect(cadastro('uid-lu')).toBeUndefined();
  });

  it('ficha desligada no create e a conta não sai: 409 igual, e o Sentry recebe só o código', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    contas.createUser.mockImplementationOnce(async () => {
      banco.docs.set(`${FICHAS}/f-lu`, { ...ficha('f-lu'), status: 'desligado' });
      return { uid: 'uid-lu' };
    });
    contas.deleteUser.mockRejectedValueOnce(Object.assign(new Error('lu@academia.com falhou'), { code: 'auth/internal-error' }));
    const res = await criar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(409);
    expect(sentry.erros.map((e) => e.message)).toEqual(['equipe: desfazer o login falhou (auth/internal-error)']);
  });

  it('ficha desligada enquanto a conta nascia: 409, e a conta e o cadastro de login saem', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    contas.createUser.mockImplementationOnce(async () => {
      banco.docs.set(`${FICHAS}/f-lu`, { ...ficha('f-lu'), status: 'desligado' });
      return { uid: 'uid-lu' };
    });
    const res = await criar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('Esta pessoa foi desligada da equipe.');
    expect(contas.deleteUser).toHaveBeenCalledWith('uid-lu');
    expect(cadastro('uid-lu')).toBeUndefined();
    expect(ficha('f-lu').userId).toBeUndefined();
  });

  it('ficha que só existe em outra academia: 422 e nenhuma conta', async () => {
    banco.docs.set('artifacts/outra-academia/public/data/stronix_equipe/f-lu', { nome: 'Luana', status: 'ativo' });
    const res = await criar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(422);
    expect(contas.createUser).not.toHaveBeenCalled();
    expect(banco.docs.get('artifacts/outra-academia/public/data/stronix_equipe/f-lu').userId).toBeUndefined();
  });

  it.each([['a/b'], [42], [{}]])('fichaId fora do formato (%j): 400 e nenhuma conta', async (fichaId) => {
    const res = await criar({ fichaId });
    expect(res.statusCode).toBe(400);
    expect(contas.createUser).not.toHaveBeenCalled();
  });

  it('a gravação da ficha falha: 200, a conta nasce e fichaLigada é false', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo' });
    banco.falharUpdate = (chave) => chave === `${FICHAS}/f-lu`;
    const res = await criar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(200);
    expect(res.body.fichaLigada).toBe(false);
    expect(cadastro('uid-lu')).toBeTruthy();
    expect(ficha('f-lu').userId).toBeUndefined();
  });

  it('ficha com login vivo: 409 e nenhuma conta', async () => {
    banco.docs.set(`${LOGINS}/uid-lu-velho`, { name: 'Luana', email: 'lu@academia.com', authUid: 'uid-lu-velho', role: 'professor', professorId: 'prof-lu' });
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo', funcao: 'professor', professorId: 'prof-lu', userId: 'uid-lu-velho' });
    const res = await criar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe(JA_TEM_ACESSO);
    expect(contas.createUser).not.toHaveBeenCalled();
    expect(ficha('f-lu').userId).toBe('uid-lu-velho');
  });

  it.each([['uid-apagado'], ['a/b']])('ficha com userId sem cadastro vivo (%j): a conta nasce e a ficha é ligada', async (userId) => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo', funcao: 'professor', professorId: 'prof-lu', userId });
    const res = await criar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(200);
    expect(res.body.fichaLigada).toBe(true);
    expect(ficha('f-lu').userId).toBe('uid-lu');
  });

  it('ficha de outra função: 422 e nenhuma conta', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo', funcao: 'gestor' });
    const res = await criar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(422);
    expect(res.body.error).toBe('Essa ficha é de outra função.');
    expect(contas.createUser).not.toHaveBeenCalled();
  });

  it('ficha de outro professor: 422 e nenhuma conta', async () => {
    banco.docs.set(`${FICHAS}/f-lu`, { nome: 'Luana', status: 'ativo', funcao: 'professor', professorId: 'prof-rafa' });
    const res = await criar({ fichaId: 'f-lu' });
    expect(res.statusCode).toBe(422);
    expect(res.body.error).toBe('Essa ficha é de outro professor.');
    expect(contas.createUser).not.toHaveBeenCalled();
  });

  it('sem fichaId continua como antes', async () => {
    const res = await criar({});
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toHaveProperty('fichaLigada');
    expect(cadastro('uid-lu')).toMatchObject({ role: 'professor', professorId: 'prof-lu' });
    expect([...banco.docs.keys()].some((k) => k.startsWith(`${FICHAS}/`))).toBe(false);
  });
});

describe('perfil de acesso no cadastro e no convite', () => {
  const PERFIS = `artifacts/${T}/public/data/stronix_perfis`;
  beforeEach(() => {
    banco.docs.set(`tenants/${T}`, { ...banco.docs.get(`tenants/${T}`), modules: ['faltosos'] });
    // Uma vaga de consultor livre, para o cadastro não esbarrar no plano.
    banco.docs.delete(`${LOGINS}/uid-bia`);
    banco.docs.set(`${PERFIS}/estag`, { nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads'], alcance: { leads: 'meu' }, fabrica: false, versao: 2 });
  });

  it('create com perfil grava a cópia', async () => {
    const res = await chamar(adminUsers, { action: 'create', name: 'Lia', email: 'lia@academia.com', password: SENHA, role: 'consultant', perfilId: 'estag' });
    expect(res.statusCode).toBe(200);
    expect(cadastro(res.body.authUid).acesso).toEqual({ perfilId: 'estag', permissoes: ['tela.leads'], alcance: { leads: 'meu' }, atende: true, coach: 'off', meta: 'consultor', versao: 2 });
  });

  it('consultor num perfil que não atende leads entra sem atender', async () => {
    banco.docs.set(`${PERFIS}/recep`, { nome: 'Recepção', atende: false, coach: 'off', tipo: 'aula', permissoes: ['tela.clientes'], alcance: {}, fabrica: false, versao: 1 });
    const res = await chamar(adminUsers, { action: 'create', name: 'Lia', email: 'lia@academia.com', password: SENHA, perfilId: 'recep' });
    expect(res.statusCode).toBe(200);
    expect(cadastro(res.body.authUid)).toMatchObject({ role: 'consultant', acesso: { perfilId: 'recep', atende: false, coach: 'off' } });
  });

  it('professor num perfil que atende leads é recusado', async () => {
    const res = await chamar(adminUsers, { action: 'create', name: 'Lia', email: 'lia@academia.com', password: SENHA, role: 'professor', professorId: 'prof-lu', perfilId: 'estag' });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('O perfil escolhido não combina com o papel.');
  });

  it('create sem perfil, com o Consultor salvo, grava a cópia dele', async () => {
    banco.docs.set(`${PERFIS}/consultor`, { nome: 'Consultor', tipo: 'vende', permissoes: ['tela.leads', 'tela.clientes'], alcance: {}, fabrica: true, versao: 4 });
    const res = await chamar(adminUsers, { action: 'create', name: 'Lia', email: 'lia@academia.com', password: SENHA });
    expect(cadastro(res.body.authUid).acesso).toMatchObject({ perfilId: 'consultor', versao: 4 });
  });

  it('ninguém entra sem perfil: create sem perfil e sem o Consultor salvo grava o de fábrica', async () => {
    const { PERFIS_FABRICA } = await import('../../src/lib/acesso.js');
    const res = await chamar(adminUsers, { action: 'create', name: 'Lia', email: 'lia@academia.com', password: SENHA });
    expect(cadastro(res.body.authUid).acesso).toEqual({ perfilId: 'consultor', permissoes: [...PERFIS_FABRICA.consultor.permissoes], alcance: {}, atende: true, coach: 'off', meta: 'consultor', versao: 0 });
  });

  it('ninguém entra sem perfil: convite sem perfil grava o padrão do papel no aceite', async () => {
    const convite = await chamar(inviteCreate, { email: 'lia@academia.com', role: 'consultant' });
    await aceitar(convite.body.token);
    const novo = [...banco.docs.entries()].find(([k, d]) => k.startsWith(`${LOGINS}/`) && d.email === 'lia@academia.com')[1];
    expect(novo.acesso.perfilId).toBe('consultor');
  });

  it('o gestor que entra por convite fica no perfil Gestor, sem cópia', async () => {
    banco.docs.set(`tenants/${T}`, { ...banco.docs.get(`tenants/${T}`), plan: 'enterprise' });
    const convite = await chamar(inviteCreate, { email: 'g@academia.com', role: 'admin' });
    await aceitar(convite.body.token);
    const novo = [...banco.docs.entries()].find(([k, d]) => k.startsWith(`${LOGINS}/`) && d.email === 'g@academia.com')[1];
    expect(novo.role).toBe('admin');
    expect(novo.acesso).toBeUndefined();
  });

  it('convite com perfil: o aceite grava a cópia do perfil daquele momento', async () => {
    const convite = await chamar(inviteCreate, { email: 'lia@academia.com', role: 'consultant', perfilId: 'estag' });
    expect(convite.statusCode).toBe(200);
    banco.docs.set(`${PERFIS}/estag`, { ...banco.docs.get(`${PERFIS}/estag`), versao: 3 });
    const res = await aceitar(convite.body.token);
    expect(res.statusCode).toBe(200);
    const novo = [...banco.docs.entries()].find(([k, d]) => k.startsWith(`${LOGINS}/`) && d.email === 'lia@academia.com')[1];
    expect(novo.acesso).toMatchObject({ perfilId: 'estag', versao: 3 });
  });

  it('convite com perfil apagado depois: o aceite recusa sem criar conta', async () => {
    const convite = await chamar(inviteCreate, { email: 'lia@academia.com', role: 'consultant', perfilId: 'estag' });
    banco.docs.delete(`${PERFIS}/estag`);
    const res = await aceitar(convite.body.token);
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('Este convite não vale mais. Peça um convite novo ao gestor.');
    expect(contas.createUser).not.toHaveBeenCalled();
  });

  it('convite de gestor não aceita perfil', async () => {
    const res = await chamar(inviteCreate, { email: 'g@academia.com', role: 'admin', perfilId: 'estag' });
    expect(res.statusCode).toBe(400);
  });
});
