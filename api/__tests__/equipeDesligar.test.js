import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import adminUsers from '../admin-users.js';
import { PROFESSOR_LINK_MESSAGES } from '../../src/lib/teamRoles.js';
import { diaDeBrasilia, isoDoDia } from '../_horarioDeBrasilia.js';
import { professorAt } from '../../src/lib/professorHistory.js';

// A ação desligar do admin-users (spec 2026-11-26-cadastro-da-equipe,
// "Desligar"): recusas, carteira do consultor, alunos do professor para o
// substituto, professor inativo, conta pelo caminho do delete e a ficha por
// último. O banco falso é o do professorAccess.test.js.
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
    };
    const resultado = await fn(tx);
    for (const [alvo, dados, tipo] of gravacoes) await (tipo === 'set' ? alvo.set(dados) : alvo.update(dados));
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

const FICHAS = `artifacts/${T}/public/data/stronix_equipe`;
const LEADS = `artifacts/${T}/public/data/stronix_leads`;
const CONTRATOS = `artifacts/${T}/public/data/stronix_contratos`;
const PLANOS = `artifacts/${T}/public/data/stronix_planos`;
const MODALIDADES = `artifacts/${T}/public/data/stronix_modalities`;
const CONVITES = `tenants/${T}/invites`;
const ficha = (id) => banco.docs.get(`${FICHAS}/${id}`);
const hoje = () => isoDoDia(diaDeBrasilia(new Date()));
const desligar = (extra) => chamar(adminUsers, { action: 'desligar', data: '2026-11-20', tipoDesligamento: 'pedido_demissao', motivo: 'Mudou de cidade', ...extra });

function semearDesligamento() {
  semear({ equipe: { 'uid-rafa': professorDe('uid-rafa', 'prof-rafa') } });
  banco.docs.set(`${CATALOGO}/prof-rafa`, { nome: 'Rafael Menezes', ativo: true, modalidadeIds: ['m-func'] });
  banco.docs.set(`${CATALOGO}/prof-lu`, { nome: 'Luana Prado', ativo: true, modalidadeIds: ['m-func'] });
  banco.docs.set(`${FICHAS}/f-ana`, { nome: 'Ana', userId: 'uid-ana', funcao: 'consultor', status: 'ativo', movimentacoes: [{ tipo: 'admissao', data: '2025-01-02' }] });
  banco.docs.set(`${FICHAS}/f-rafa`, { nome: 'Rafael', userId: 'uid-rafa', professorId: 'prof-rafa', funcao: 'professor', status: 'ativo', movimentacoes: [] });
  banco.docs.set(`${LEADS}/aluno-1`, { name: 'Aluno 1', professorId: 'prof-rafa', professorName: 'Rafael Menezes' });
  banco.docs.set(`${LEADS}/aluno-2`, { name: 'Aluno 2', professorId: 'prof-rafa', professorName: 'Rafael Menezes' });
}

// Nada mudou nos alunos, no professor, na conta nem na ficha.
function nadaMudou(fichaId = 'f-rafa') {
  expect(banco.docs.get(`${LEADS}/aluno-1`).professorId).toBe('prof-rafa');
  expect(banco.docs.get(`${CATALOGO}/prof-rafa`).ativo).toBe(true);
  expect(contas.deleteUser).not.toHaveBeenCalled();
  expect(ficha(fichaId).status).toBe('ativo');
}

describe('desligar', () => {
  beforeEach(() => {
    semearDesligamento();
  });

  it('consultor sem carteira: a conta sai, a ficha guarda o desligamento, e o motivo não vai ao log', async () => {
    const res = await desligar({ fichaId: 'f-ana' });
    expect(res.statusCode).toBe(200);
    expect(contas.deleteUser).toHaveBeenCalledWith('uid-ana');
    expect(cadastro('uid-ana')).toBeUndefined();
    expect(ficha('f-ana')).toMatchObject({ status: 'desligado', userId: null });
    expect(ficha('f-ana').movimentacoes).toHaveLength(2);
    expect(ficha('f-ana').movimentacoes.at(-1)).toMatchObject({
      tipo: 'desligamento', data: '2026-11-20', tipoDesligamento: 'pedido_demissao', motivo: 'Mudou de cidade',
      registradoPor: { id: 'gestor-1', nome: 'Gestor' },
    });
    const logs = JSON.stringify([...logInfo.mock.calls, ...logErro.mock.calls]);
    expect(logs).toContain('equipe-desligar');
    expect(logs).not.toContain('Mudou de cidade');
    expect(logs).not.toContain('pedido_demissao');
  });

  it('consultor com lead: 409, com o texto do Transferir carteira, e nada muda', async () => {
    banco.docs.set(`${LEADS}/lead-x`, { consultantId: 'uid-ana' });
    const res = await desligar({ fichaId: 'f-ana' });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.ownsLeadsAoDesligar('Ana'));
    expect(res.body.error).toContain('Transferir carteira');
    expect(contas.deleteUser).not.toHaveBeenCalled();
    expect(ficha('f-ana').status).toBe('ativo');
  });

  it('professor: os alunos vão ao substituto com o histórico, e o professor fica inativo', async () => {
    const res = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } });
    expect(res.statusCode).toBe(200);
    expect(res.body.alunosPassados).toBe(2);
    const aluno = banco.docs.get(`${LEADS}/aluno-1`);
    expect(aluno).toMatchObject({ professorId: 'prof-lu', professorName: 'Luana Prado' });
    expect(aluno.professorHistory.map((h) => h.professorId)).toEqual(['prof-rafa', 'prof-lu']);
    // A troca vale desde o começo do dia do desligamento, em Brasília.
    expect(aluno.professorHistory[1].since.toISOString()).toBe('2026-11-20T03:00:00.000Z');
    expect(banco.docs.get(`${CATALOGO}/prof-rafa`).ativo).toBe(false);
    expect(contas.deleteUser).toHaveBeenCalledWith('uid-rafa');
    expect(cadastro('uid-rafa')).toBeUndefined();
    expect(ficha('f-rafa').status).toBe('desligado');
  });

  it('professor de duas modalidades: cada aluno vai ao substituto da modalidade do plano', async () => {
    banco.docs.set(`${CATALOGO}/prof-rafa`, { nome: 'Rafael Menezes', ativo: true, modalidadeIds: ['m-musc', 'm-func'] });
    banco.docs.set(`${CATALOGO}/prof-di`, { nome: 'Diego', ativo: true, modalidadeIds: ['m-musc'] });
    banco.docs.set(`${MODALIDADES}/m-musc`, { name: 'Musculação' });
    banco.docs.set(`${MODALIDADES}/m-func`, { name: 'Funcional' });
    banco.docs.set(`${PLANOS}/start`, { modalityIds: ['m-musc'] });
    banco.docs.set(`${PLANOS}/move`, { modalityIds: ['m-musc', 'm-func'] });
    banco.docs.set(`${CONTRATOS}/c-1`, { planId: 'move' });
    banco.docs.set(`${CONTRATOS}/c-2`, { planId: 'start' });
    banco.docs.set(`${LEADS}/aluno-1`, { name: 'Aluno 1', professorId: 'prof-rafa', currentContractId: 'c-1' });
    banco.docs.set(`${LEADS}/aluno-2`, { name: 'Aluno 2', professorId: 'prof-rafa', currentContractId: 'c-2' });
    banco.docs.set(`${LEADS}/aluno-3`, { name: 'Aluno 3', professorId: 'prof-rafa' });
    const res = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-musc': 'prof-di', 'm-func': 'prof-lu' } });
    expect(res.statusCode).toBe(200);
    expect(banco.docs.get(`${LEADS}/aluno-1`).professorId).toBe('prof-lu');
    expect(banco.docs.get(`${LEADS}/aluno-2`).professorId).toBe('prof-di');
    expect(banco.docs.get(`${LEADS}/aluno-3`).professorId).toBe('prof-di');
  });

  it('professor com alunos e sem substituto: 422, e ninguém muda', async () => {
    const res = await desligar({ fichaId: 'f-rafa', substitutos: {} });
    expect(res.statusCode).toBe(422);
    nadaMudou();
  });

  it('substituto inativo: 422, e ninguém muda', async () => {
    banco.docs.set(`${CATALOGO}/prof-lu`, { nome: 'Luana Prado', ativo: false, modalidadeIds: ['m-func'] });
    const res = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } });
    expect(res.statusCode).toBe(422);
    nadaMudou();
  });

  it('professor sem login nem alunos: só o professor fica inativo e a ficha desliga', async () => {
    banco.docs.delete(`${EQUIPE}/uid-rafa`);
    banco.docs.delete(`${LEADS}/aluno-1`);
    banco.docs.delete(`${LEADS}/aluno-2`);
    banco.docs.set(`${FICHAS}/f-rafa`, { ...ficha('f-rafa'), userId: null });
    const res = await desligar({ fichaId: 'f-rafa' });
    expect(res.statusCode).toBe(200);
    expect(res.body.alunosPassados).toBe(0);
    expect(contas.deleteUser).not.toHaveBeenCalled();
    expect(banco.docs.get(`${CATALOGO}/prof-rafa`).ativo).toBe(false);
    expect(ficha('f-rafa').status).toBe('desligado');
  });

  it('repetir depois de uma queda no meio não estraga', async () => {
    banco.docs.delete(`${EQUIPE}/uid-rafa`); // a conta já tinha saído
    banco.docs.set(`${LEADS}/aluno-1`, { name: 'Aluno 1', professorId: 'prof-lu' }); // e um aluno já tinha passado
    const res = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } });
    expect(res.statusCode).toBe(200);
    expect(res.body.alunosPassados).toBe(1);
    expect(ficha('f-rafa').status).toBe('desligado');
  });

  it('o convite pendente da ficha é cancelado, para o link deixar de valer', async () => {
    banco.docs.set(`${CONVITES}/conv-1`, { status: 'pending', email: 'rafa@academia.com' });
    banco.docs.set(`${FICHAS}/f-rafa`, { ...ficha('f-rafa'), convite: { email: 'rafa@academia.com', papel: 'professor', inviteId: 'conv-1' } });
    const res = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } });
    expect(res.statusCode).toBe(200);
    expect(banco.docs.get(`${CONVITES}/conv-1`).status).toBe('cancelled');
    expect(ficha('f-rafa').convite).toBeUndefined();
  });

  it('convite que já foi usado não é reescrito, e convite que sumiu não é recriado', async () => {
    banco.docs.set(`${CONVITES}/conv-1`, { status: 'accepted' });
    banco.docs.set(`${FICHAS}/f-ana`, { ...ficha('f-ana'), convite: { inviteId: 'conv-1' } });
    banco.docs.set(`${FICHAS}/f-rafa`, { ...ficha('f-rafa'), convite: { inviteId: 'conv-sumiu' } });
    expect((await desligar({ fichaId: 'f-ana' })).statusCode).toBe(200);
    expect(banco.docs.get(`${CONVITES}/conv-1`).status).toBe('accepted');
    expect((await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } })).statusCode).toBe(200);
    expect(banco.docs.has(`${CONVITES}/conv-sumiu`)).toBe(false);
  });

  it('login de outra academia: recusa antes de mexer em qualquer coisa, como o delete (404)', async () => {
    contas.getUser.mockImplementation(async (uid) => ({ uid, customClaims: { tenantId: uid === 'uid-rafa' ? 'outra' : T } }));
    const res = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } });
    expect(res.statusCode).toBe(404);
    nadaMudou();
  });

  it('recusas: gestor, já desligada, data no futuro, tipo desconhecido, ficha que não existe, quem não é gestor', async () => {
    banco.docs.set(`${FICHAS}/f-gestor`, { nome: 'Gestor', userId: 'gestor-1', funcao: 'gestor', status: 'ativo' });
    expect((await desligar({ fichaId: 'f-gestor' })).statusCode).toBe(403);
    banco.docs.set(`${FICHAS}/f-ana`, { ...ficha('f-ana'), status: 'desligado' });
    expect((await desligar({ fichaId: 'f-ana' })).statusCode).toBe(409);
    expect((await desligar({ fichaId: 'f-rafa', data: '2999-01-01' })).statusCode).toBe(400);
    expect((await desligar({ fichaId: 'f-rafa', data: '2026-02-30' })).statusCode).toBe(400);
    expect((await desligar({ fichaId: 'f-rafa', tipoDesligamento: 'xyz' })).statusCode).toBe(400);
    expect((await desligar({ fichaId: 'f-nao-existe' })).statusCode).toBe(404);
    expect((await desligar({ fichaId: '../x' })).statusCode).toBe(400);
    banco.sessao = { uid: 'uid-bia', tenantId: T, superAdmin: false };
    expect((await desligar({ fichaId: 'f-ana' })).statusCode).toBe(403);
    nadaMudou();
  });

  it('a data de hoje vale', async () => {
    expect((await desligar({ fichaId: 'f-ana', data: hoje() })).statusCode).toBe(200);
  });

  it('a si mesmo: 400, também pelo cadastro antigo (id diferente do uid)', async () => {
    banco.docs.set(`${FICHAS}/f-eu`, { nome: 'Eu', userId: 'outro-id', funcao: 'consultor', status: 'ativo' });
    banco.docs.set(`${EQUIPE}/outro-id`, { name: 'Eu', authUid: 'gestor-1', role: 'consultant' });
    const res = await desligar({ fichaId: 'f-eu' });
    expect(res.statusCode).toBe(400);
    expect(contas.deleteUser).not.toHaveBeenCalled();
  });

  it('data antes da última admissão ou readmissão: 400 e nada gravado', async () => {
    banco.docs.set(`${FICHAS}/f-ana`, { ...ficha('f-ana'), movimentacoes: [
      { tipo: 'admissao', data: '2024-01-02' }, { tipo: 'desligamento', data: '2024-06-01' }, { tipo: 'readmissao', data: '2026-11-21' },
    ] });
    const res = await desligar({ fichaId: 'f-ana' });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('A data do desligamento precisa ser depois da admissão, em 21/11/2026.');
    expect(contas.deleteUser).not.toHaveBeenCalled();
    expect(ficha('f-ana').status).toBe('ativo');
    // No próprio dia da readmissão, passa.
    expect((await desligar({ fichaId: 'f-ana', data: '2026-11-21' })).statusCode).toBe(200);
  });

  it('erro no meio: 500 diz até onde foi', async () => {
    contas.deleteUser.mockRejectedValue(Object.assign(new Error('falhou'), { code: 'auth/internal-error' }));
    const res = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } });
    expect(res.statusCode).toBe(500);
    expect(res.body.feito).toMatchObject({ alunosPassados: 2, professorInativo: true, acessoExcluido: false });
    expect(ficha('f-rafa').status).toBe('ativo');
  });

  it('convite aceito no meio do desligamento: 409 com o feito, e desligar de novo apaga o login novo', async () => {
    // O aceite liga um login novo à ficha enquanto o desligamento apaga o antigo.
    contas.deleteUser.mockImplementationOnce(async () => {
      banco.docs.set(`${EQUIPE}/uid-novo`, professorDe('uid-novo', 'prof-rafa'));
      banco.docs.set(`${FICHAS}/f-rafa`, { ...ficha('f-rafa'), userId: 'uid-novo' });
      banco.versoes.set(`${FICHAS}/f-rafa`, (banco.versoes.get(`${FICHAS}/f-rafa`) ?? 0) + 1);
    });
    const res = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('A ficha mudou durante o desligamento, e o acesso ainda não saiu.');
    // O login novo está vivo: o feito não diz que o acesso saiu.
    expect(res.body.feito).toMatchObject({ alunosPassados: 2, professorInativo: true, acessoExcluido: false });
    expect(ficha('f-rafa')).toMatchObject({ status: 'ativo', userId: 'uid-novo' });
    const denovo = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } });
    expect(denovo.statusCode).toBe(200);
    expect(contas.deleteUser).toHaveBeenLastCalledWith('uid-novo');
    expect(cadastro('uid-novo')).toBeUndefined();
    expect(ficha('f-rafa')).toMatchObject({ status: 'desligado', userId: null });
  });

  it('o convite é cancelado antes de mexer nos alunos', async () => {
    banco.docs.set(`${CONVITES}/conv-1`, { status: 'pending' });
    banco.docs.set(`${FICHAS}/f-rafa`, { ...ficha('f-rafa'), convite: { inviteId: 'conv-1' } });
    contas.deleteUser.mockRejectedValue(Object.assign(new Error('falhou'), { code: 'auth/internal-error' }));
    const res = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } });
    expect(res.statusCode).toBe(500);
    expect(banco.docs.get(`${CONVITES}/conv-1`).status).toBe('cancelled');
  });

  it('a movimentação entra junto da que outra aba gravou no meio', async () => {
    contas.deleteUser.mockImplementationOnce(async () => {
      // Grava sem subir a versão: só o arrayUnion decide se a lista fica inteira.
      banco.docs.set(`${FICHAS}/f-rafa`, { ...ficha('f-rafa'), movimentacoes: [{ tipo: 'admissao', data: '2025-03-01' }] });
    });
    expect((await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } })).statusCode).toBe(200);
    expect(ficha('f-rafa').movimentacoes.map((m) => m.tipo)).toEqual(['admissao', 'desligamento']);
  });

  it('professor com login solto (ficha sem userId): o login é achado pelo professorId e sai', async () => {
    banco.docs.set(`${FICHAS}/f-rafa`, { ...ficha('f-rafa'), userId: null });
    const res = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } });
    expect(res.statusCode).toBe(200);
    expect(contas.deleteUser).toHaveBeenCalledWith('uid-rafa');
    expect(cadastro('uid-rafa')).toBeUndefined();
  });

  it('data retroativa: a troca não vem antes da última troca do histórico', async () => {
    const ultima = new Date('2026-11-22T15:00:00.000Z');
    banco.docs.set(`${LEADS}/aluno-1`, {
      name: 'Aluno 1', professorId: 'prof-rafa',
      professorHistory: [{ professorId: 'prof-velho', since: null }, { professorId: 'prof-rafa', since: ultima }],
    });
    expect((await desligar({ fichaId: 'f-rafa', substitutos: { 'm-func': 'prof-lu' } })).statusCode).toBe(200);
    const aluno = banco.docs.get(`${LEADS}/aluno-1`);
    expect(aluno.professorHistory.at(-1)).toMatchObject({ professorId: 'prof-lu', since: ultima });
    expect(professorAt(aluno, new Date('2026-11-23T12:00:00.000Z'))).toBe('prof-lu');
    // Sem histórico mais novo, vale a data do desligamento.
    expect(banco.docs.get(`${LEADS}/aluno-2`).professorHistory.at(-1).since.toISOString()).toBe('2026-11-20T03:00:00.000Z');
  });

  it('professor de duas modalidades com alunos só numa: o substituto só é pedido nela', async () => {
    banco.docs.set(`${CATALOGO}/prof-rafa`, { nome: 'Rafael Menezes', ativo: true, modalidadeIds: ['m-musc', 'm-pil'] });
    banco.docs.set(`${CATALOGO}/prof-di`, { nome: 'Diego', ativo: true, modalidadeIds: ['m-musc'] });
    banco.docs.set(`${MODALIDADES}/m-musc`, { name: 'Musculação' });
    banco.docs.set(`${MODALIDADES}/m-pil`, { name: 'Pilates' });
    banco.docs.set(`${PLANOS}/start`, { modalityIds: ['m-musc'] });
    banco.docs.set(`${CONTRATOS}/c-1`, { planId: 'start' });
    banco.docs.set(`${LEADS}/aluno-1`, { name: 'Aluno 1', professorId: 'prof-rafa', currentContractId: 'c-1' });
    banco.docs.set(`${LEADS}/aluno-2`, { name: 'Aluno 2', professorId: 'prof-rafa', currentContractId: 'c-1' });
    // Ninguém mais dá pilates na academia.
    const res = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-musc': 'prof-di' } });
    expect(res.statusCode).toBe(200);
    expect(banco.docs.get(`${LEADS}/aluno-1`).professorId).toBe('prof-di');
    // Os contratos vêm num getAll só, sem repetir.
    expect(banco.getAlls).toEqual([1]);
  });

  it('o Flow (musculação com pilates) vai para o substituto de pilates', async () => {
    banco.docs.set(`${CATALOGO}/prof-rafa`, { nome: 'Rafael Menezes', ativo: true, modalidadeIds: ['m-musc', 'm-pil'] });
    banco.docs.set(`${CATALOGO}/prof-di`, { nome: 'Diego', ativo: true, modalidadeIds: ['m-musc'] });
    banco.docs.set(`${CATALOGO}/prof-lu`, { nome: 'Luana Prado', ativo: true, modalidadeIds: ['m-pil'] });
    banco.docs.set(`${MODALIDADES}/m-musc`, { name: 'Musculação' });
    banco.docs.set(`${MODALIDADES}/m-pil`, { name: 'Pilates' });
    banco.docs.set(`${PLANOS}/flow`, { modalityIds: ['m-musc', 'm-pil'] });
    banco.docs.set(`${CONTRATOS}/c-1`, { planId: 'flow' });
    banco.docs.set(`${LEADS}/aluno-1`, { name: 'Aluno 1', professorId: 'prof-rafa', currentContractId: 'c-1' });
    banco.docs.delete(`${LEADS}/aluno-2`);
    // Só o pilates tem aluno, então só ele pede substituto.
    const res = await desligar({ fichaId: 'f-rafa', substitutos: { 'm-pil': 'prof-lu' } });
    expect(res.statusCode).toBe(200);
    expect(banco.docs.get(`${LEADS}/aluno-1`).professorId).toBe('prof-lu');
  });

  it('as tarefas delegadas voltam ao dono do lead e a pessoa sai da rotina', async () => {
    banco.docs.set(`${LEADS}/lead-bia`, { consultantId: 'uid-bia', nextFollowUpOwnerId: 'uid-ana', nextFollowUpOwnerName: 'Ana', appointmentOwnerId: 'uid-ana', appointmentOwnerName: 'Ana' });
    const MODELOS = `artifacts/${T}/public/data/stronix_rotina_modelos`;
    banco.docs.set(`${MODELOS}/mod-1`, { name: 'Manhã', tasks: [], followerIds: ['uid-ana', 'uid-bia'] });
    expect((await desligar({ fichaId: 'f-ana' })).statusCode).toBe(200);
    expect(banco.docs.get(`${LEADS}/lead-bia`)).toMatchObject({ nextFollowUpOwnerId: null, appointmentOwnerId: null });
    expect(banco.docs.get(`${MODELOS}/mod-1`).followerIds).toEqual(['uid-bia']);
  });
});
