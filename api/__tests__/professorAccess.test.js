import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import inviteCreate from '../invite-create.js';
import inviteAccept from '../invite-accept.js';
import adminUsers from '../admin-users.js';
import { PROFESSOR_LINK_MESSAGES } from '../../src/lib/teamRoles.js';
import { diaDeBrasilia, isoDoDia } from '../_horarioDeBrasilia.js';

// O acesso de professor pelos caminhos que criam gente na academia (convite,
// aceite e cadastro pelo gestor), pela troca de papel (set-role) e pela
// exclusão. O Firebase Admin é falso, mas a conta das vagas é a de verdade
// (api/_plans.js): é ela que prova que o professor não ocupa vaga de
// consultor nem de gestor. Sem a coleção plans/, o starter é o da semente:
// 1 gestor e 2 consultores, sem extra pago.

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
      // Sem id, o doc() inventa um, como o SDK de servidor.
      doc: (id) => ref([...caminho, id ?? `auto-${++banco.ultimoId}`]),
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
const CARTEIRA = `artifacts/${T}/public/data/stronix_leads`;
const SENHA = 'Academia@2026';
const PLANO_COM_EXTRA = { slug: 'starter', name: 'Starter', maxManagers: 1, maxConsultants: 2, extraUserPrice: 30, maxExtraUsers: 5 };

const cadastro = (id) => banco.docs.get(`${EQUIPE}/${id}`);
const convites = () => [...banco.docs.entries()]
  .filter(([k]) => k.startsWith(`tenants/${T}/invites/`))
  .map(([, d]) => d);
const consultorDe = (id) => ({ name: id, email: `${id}@academia.com`, authUid: id, role: 'consultant' });
const professorDe = (id, professorId) => ({ name: id, email: `${id}@academia.com`, authUid: id, role: 'professor', professorId });

// Academia STRONIX de teste: módulo ligado, um gestor, as duas vagas de
// consultor ocupadas (Ana e Bia) e três professores no cadastro.
function semear({ modules = ['faltosos'], plano = null, equipe = {} } = {}) {
  banco.consultas = [];
  banco.lotes = [];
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
const criar = (extra) => chamar(adminUsers, { action: 'create', name: 'Luana', email: 'lu@academia.com', password: SENHA, ...extra });
const trocarPapel = (extra) => chamar(adminUsers, { action: 'set-role', ...extra });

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

describe('cadastro pelo gestor (create)', () => {
  it('professor entra ligado ao professor do cadastro, mesmo com as vagas de consultor cheias', async () => {
    const res = await criar({ role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, authUid: 'uid-lu', role: 'professor', isExtra: false });
    expect(cadastro('uid-lu')).toMatchObject({ role: 'professor', professorId: 'prof-lu', authUid: 'uid-lu', tenantId: T });
    expect(contas.setCustomUserClaims).toHaveBeenCalledWith('uid-lu', { tenantId: T, role: 'authenticated' }); // Gestão: com a marca do Supabase
  });

  it('consultor continua barrado com as duas vagas ocupadas', async () => {
    const res = await criar({});
    expect(res.statusCode).toBe(403);
    expect(res.body.error).toContain('Limite de consultores do plano starter');
    expect(contas.createUser).not.toHaveBeenCalled();
  });

  it('professor não ocupa vaga: com um professor e um consultor, ainda cabe o segundo consultor', async () => {
    semear({ equipe: { 'uid-bia': null, 'uid-rafa': professorDe('uid-rafa', 'prof-rafa') } });
    const res = await criar({});
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-lu')).toMatchObject({ role: 'consultant' });
    expect(cadastro('uid-lu')).not.toHaveProperty('professorId');
  });

  it('sem o módulo, o papel Professor é recusado e nenhuma conta é criada', async () => {
    semear({ modules: [] });
    const res = await criar({ role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(403);
    expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.moduleOff);
    expect(contas.createUser).not.toHaveBeenCalled();
  });

  it('sem professor escolhido, recusa e não cria a conta', async () => {
    const res = await criar({ role: 'professor' });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.missing);
    expect(contas.createUser).not.toHaveBeenCalled();
  });

  it.each([
    ['professor inativo', 'prof-velho', 422, PROFESSOR_LINK_MESSAGES.inactive],
    ['professor fora do cadastro', 'prof-sumido', 422, PROFESSOR_LINK_MESSAGES.notFound],
    ['professor que já tem login', 'prof-rafa', 409, PROFESSOR_LINK_MESSAGES.taken],
  ])('%s é recusado', async (_caso, professorId, status, erro) => {
    semear({ equipe: { 'uid-rafa': professorDe('uid-rafa', 'prof-rafa') } });
    const res = await criar({ role: 'professor', professorId });
    expect(res.statusCode).toBe(status);
    expect(res.body.error).toBe(erro);
    expect(contas.createUser).not.toHaveBeenCalled();
  });

  // O cadastro serve a consultor e a professor, então os textos não dizem o papel.
  it('só o gestor cadastra, e o texto vale para qualquer papel', async () => {
    banco.sessao = { uid: 'uid-ana', tenantId: T, superAdmin: false };
    const res = await criar({ role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(403);
    expect(res.body.error).toBe('Apenas o gestor pode cadastrar pessoas na equipe.');
    expect(contas.createUser).not.toHaveBeenCalled();
  });

  it('erro inesperado responde com o texto do acesso, sem dizer o papel', async () => {
    contas.createUser.mockRejectedValue(new Error('falha do Auth'));
    const res = await criar({ role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(500);
    expect(res.body.error).toBe('Erro interno ao cadastrar o acesso.');
  });
});

describe('convite de professor', () => {
  const convidar = (extra) => chamar(inviteCreate, { email: 'lu@academia.com', role: 'professor', professorId: 'prof-lu', ...extra });
  const aceitar = (token) => chamar(inviteAccept, { tenantId: T, token, password: SENHA, name: 'Luana' });

  it('o convite guarda o professor, e o aceite cria o cadastro ligado a ele', async () => {
    const convite = await convidar();
    expect(convite.statusCode).toBe(200);
    expect(convite.body).toMatchObject({ role: 'professor', professorId: 'prof-lu' });
    expect(convites()).toEqual([
      expect.objectContaining({ email: 'lu@academia.com', role: 'professor', professorId: 'prof-lu', status: 'pending' }),
    ]);

    const aceite = await aceitar(convite.body.token);
    expect(aceite.statusCode).toBe(200);
    expect(aceite.body.role).toBe('professor');
    expect(cadastro('uid-lu')).toMatchObject({ name: 'Luana', role: 'professor', professorId: 'prof-lu', tenantId: T });
  });

  it('com a vaga de gestor e as de consultor cheias, o convite de professor passa e o de gestor não', async () => {
    expect((await convidar()).statusCode).toBe(200);
    const gestor = await chamar(inviteCreate, { email: 'outro@academia.com', role: 'admin' });
    expect(gestor.statusCode).toBe(403);
  });

  it('sem o módulo, o convite de professor é recusado', async () => {
    semear({ modules: [] });
    const res = await convidar();
    expect(res.statusCode).toBe(403);
    expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.moduleOff);
    expect(convites()).toEqual([]);
  });

  it('convite de professor sem professor é recusado', async () => {
    const res = await convidar({ professorId: undefined });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.missing);
    expect(convites()).toEqual([]);
  });

  it('o aceite recusa se o professor ganhou outro login depois do convite', async () => {
    const convite = await convidar();
    banco.docs.set(`${EQUIPE}/uid-outra`, professorDe('uid-outra', 'prof-lu'));
    const aceite = await aceitar(convite.body.token);
    expect(aceite.statusCode).toBe(409);
    expect(aceite.body.error).toBe(PROFESSOR_LINK_MESSAGES.inviteStale);
    expect(contas.createUser).not.toHaveBeenCalled();
  });

  it('o aceite recusa se o módulo foi desligado depois do convite', async () => {
    const convite = await convidar();
    banco.docs.set(`tenants/${T}`, { ...banco.docs.get(`tenants/${T}`), modules: [] });
    const aceite = await aceitar(convite.body.token);
    expect(aceite.statusCode).toBe(409);
    expect(aceite.body.error).toBe(PROFESSOR_LINK_MESSAGES.inviteStale);
    expect(contas.createUser).not.toHaveBeenCalled();
  });
});

describe('troca de papel (set-role)', () => {
  it('consultor vira professor: grava o papel e o professor, tira a meta de prospecção e derruba as sessões da pessoa', async () => {
    banco.docs.set(`${EQUIPE}/uid-ana`, { ...cadastro('uid-ana'), dailyVolumeTarget: 20 });
    const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, changed: true, role: 'professor' });
    expect(cadastro('uid-ana')).toMatchObject({ name: 'Ana', role: 'professor', professorId: 'prof-lu' });
    expect(cadastro('uid-ana')).not.toHaveProperty('dailyVolumeTarget');
    expect(contas.revokeRefreshTokens).toHaveBeenCalledWith('uid-ana');
    expect(cobranca.sincronizar).not.toHaveBeenCalled();
  });

  it('consultor com leads não vira professor antes de migrar a carteira', async () => {
    banco.docs.set(`artifacts/${T}/public/data/stronix_leads/L1`, { name: 'Mariana', consultantId: 'uid-ana' });
    const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.ownsLeads('Ana'));
    expect(res.body.error).toContain('Configurações → Transferir carteira');
    expect(cadastro('uid-ana').role).toBe('consultant');
    expect(contas.revokeRefreshTokens).not.toHaveBeenCalled();
  });

  // A carteira conta tudo o que tem o consultantId da pessoa, não só o lead
  // em aberto: o cliente que ficasse com ela passaria o consultantId para cada
  // indicação nova pelo link público.
  it.each([
    ['cliente', { name: 'Mariana', consultantId: 'uid-ana', lifecycleStage: 'cliente' }],
    ['perda', { name: 'Mariana', consultantId: 'uid-ana', status: 'Perda' }],
  ])('%s na carteira também barra', async (_caso, lead) => {
    banco.docs.set(`artifacts/${T}/public/data/stronix_leads/L1`, lead);
    const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.ownsLeads('Ana'));
    expect(cadastro('uid-ana').role).toBe('consultant');
  });

  it('lead de outra pessoa não barra', async () => {
    banco.docs.set(`artifacts/${T}/public/data/stronix_leads/L1`, { name: 'Mariana', consultantId: 'uid-bia' });
    const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').role).toBe('professor');
  });

  it('cadastro antigo, de id diferente do uid da conta, não vira professor', async () => {
    semear({ equipe: { 'doc-antigo': { name: 'Beto', email: 'beto@academia.com', authUid: 'uid-beto', role: 'consultant' } } });
    const res = await trocarPapel({ userDocId: 'doc-antigo', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(422);
    expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.legacyRecord('Beto'));
    expect(cadastro('doc-antigo').role).toBe('consultant');
  });

  // A carteira é a última conferência de quem vira professor. A recusa dela
  // manda passar os leads em Migrar leads, e essa migração não tem volta:
  // qualquer outra recusa precisa aparecer antes, sem nem ler a carteira.
  describe('a carteira fica por último', () => {
    const leuCarteira = () => banco.consultas.some((c) => c.colecao === 'stronix_leads');

    it('com o resto certo, a carteira é lida e barra', async () => {
      banco.docs.set(`${CARTEIRA}/L1`, { name: 'Mariana', consultantId: 'uid-ana' });
      const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
      expect(res.statusCode).toBe(409);
      expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.ownsLeads('Ana'));
      expect(leuCarteira()).toBe(true);
    });

    it('cadastro antigo com leads recebe a recusa do cadastro antigo', async () => {
      semear({ equipe: { 'doc-antigo': { name: 'Beto', email: 'beto@academia.com', authUid: 'uid-beto', role: 'consultant' } } });
      banco.docs.set(`${CARTEIRA}/L1`, { name: 'Mariana', consultantId: 'doc-antigo' });
      const res = await trocarPapel({ userDocId: 'doc-antigo', role: 'professor', professorId: 'prof-lu' });
      expect(res.statusCode).toBe(422);
      expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.legacyRecord('Beto'));
      expect(leuCarteira()).toBe(false);
      expect(cadastro('doc-antigo').role).toBe('consultant');
    });

    it.each([
      ['sem o módulo', { modules: [] }, 'prof-lu', 403, PROFESSOR_LINK_MESSAGES.moduleOff],
      ['professor que já tem login', { equipe: { 'uid-rafa': professorDe('uid-rafa', 'prof-rafa') } }, 'prof-rafa', 409, PROFESSOR_LINK_MESSAGES.taken],
      ['professor inativo', {}, 'prof-velho', 422, PROFESSOR_LINK_MESSAGES.inactive],
      ['professor fora do cadastro', {}, 'prof-sumido', 422, PROFESSOR_LINK_MESSAGES.notFound],
    ])('%s, com leads na carteira, recebe a própria recusa', async (_caso, semente, professorId, status, erro) => {
      semear(semente);
      banco.docs.set(`${CARTEIRA}/L1`, { name: 'Mariana', consultantId: 'uid-ana' });
      const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId });
      expect(res.statusCode).toBe(status);
      expect(res.body.error).toBe(erro);
      expect(leuCarteira()).toBe(false);
      expect(cadastro('uid-ana').role).toBe('consultant');
      expect(contas.revokeRefreshTokens).not.toHaveBeenCalled();
    });
  });

  // A tarefa de contato que um consultor passou para outro (o "Para quem é a
  // tarefa" do Agendar, nextFollowUpOwnerId) e a visita ou a aula que um
  // consultor agendou no lead de outro (appointmentOwnerId) só aparecem na Meta
  // de quem as tem. O professor não tem essa Meta, então a troca para Professor
  // devolve cada tarefa ao dono do lead, com o mesmo null que o Agendar grava
  // quando a tarefa é do dono (src/lib/schedulePatch.js).
  describe('tarefas que a pessoa tem em lead de outros consultores', () => {
    const lead = (id) => banco.docs.get(`${CARTEIRA}/${id}`);
    const tarefaDe = (dono, delegado, nome) => ({
      name: `Lead de ${dono}`, consultantId: dono, nextFollowUp: '2026-10-08T12:00:00.000Z', nextFollowUpType: 'Mensagem',
      nextFollowUpOwnerId: delegado, nextFollowUpOwnerName: nome,
    });
    const leuTarefas = () => banco.consultas.some((c) => c.filtros.some((f) => ['nextFollowUpOwnerId', 'appointmentOwnerId'].includes(f.campo)));
    // A visita que a pessoa agendou no lead de outro consultor e que ficou com
    // ela (appointmentOwnerId, regra de 05/10/2026). Também só aparece na Meta
    // dela, então volta para o dono do lead do mesmo jeito.
    const agendamentoDe = (dono, delegado, nome) => ({
      name: `Lead de ${dono}`, consultantId: dono, appointmentType: 'visita', appointmentScheduledFor: '2026-10-08T21:00:00.000Z',
      appointmentOwnerId: delegado, appointmentOwnerName: nome,
    });

    it('consultor que vira professor devolve as tarefas ao dono de cada lead, e só as dele', async () => {
      banco.docs.set(`${CARTEIRA}/L1`, tarefaDe('uid-bia', 'uid-ana', 'Ana'));
      banco.docs.set(`${CARTEIRA}/L2`, tarefaDe('gestor-1', 'uid-ana', 'Ana'));
      banco.docs.set(`${CARTEIRA}/L3`, tarefaDe('gestor-1', 'uid-bia', 'Bia'));
      const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
      expect(res.statusCode).toBe(200);
      expect(cadastro('uid-ana').role).toBe('professor');
      for (const id of ['L1', 'L2']) {
        expect(lead(id), id).toMatchObject({ nextFollowUpOwnerId: null, nextFollowUpOwnerName: null });
        expect(lead(id).nextFollowUp, id).toBe('2026-10-08T12:00:00.000Z');
        expect(lead(id).nextFollowUpType, id).toBe('Mensagem');
      }
      expect(lead('L1').consultantId).toBe('uid-bia');
      expect(lead('L2').consultantId).toBe('gestor-1');
      expect(lead('L3')).toEqual(tarefaDe('gestor-1', 'uid-bia', 'Bia'));
      expect(banco.lotes).toEqual([2]);
    });

    it('devolve também a visita e a aula que a pessoa agendou no lead de outros, e só as dela', async () => {
      banco.docs.set(`${CARTEIRA}/A1`, agendamentoDe('uid-bia', 'uid-ana', 'Ana'));
      banco.docs.set(`${CARTEIRA}/A2`, agendamentoDe('gestor-1', 'uid-bia', 'Bia'));
      const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
      expect(res.statusCode).toBe(200);
      expect(lead('A1')).toEqual({ ...agendamentoDe('uid-bia', 'uid-ana', 'Ana'), appointmentOwnerId: null, appointmentOwnerName: null });
      expect(lead('A2')).toEqual(agendamentoDe('gestor-1', 'uid-bia', 'Bia'));
      expect(banco.lotes).toEqual([1]);
    });

    it('lead com o contato e o agendamento da pessoa: as duas tarefas voltam numa gravação só', async () => {
      const ambos = { ...tarefaDe('uid-bia', 'uid-ana', 'Ana'), ...agendamentoDe('uid-bia', 'uid-ana', 'Ana') };
      banco.docs.set(`${CARTEIRA}/L1`, ambos);
      const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
      expect(res.statusCode).toBe(200);
      expect(lead('L1')).toEqual({
        ...ambos, nextFollowUpOwnerId: null, nextFollowUpOwnerName: null, appointmentOwnerId: null, appointmentOwnerName: null,
      });
      expect(banco.lotes).toEqual([1]);
    });

    it('a tarefa de contato que volta não mexe no agendamento de outra pessoa', async () => {
      banco.docs.set(`${CARTEIRA}/L1`, { ...tarefaDe('uid-bia', 'uid-ana', 'Ana'), appointmentOwnerId: 'uid-bia', appointmentOwnerName: 'Bia' });
      const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
      expect(res.statusCode).toBe(200);
      expect(lead('L1')).toMatchObject({ nextFollowUpOwnerId: null, appointmentOwnerId: 'uid-bia', appointmentOwnerName: 'Bia' });
    });

    it('mais de 500 tarefas vão em lotes de no máximo 500', async () => {
      for (let i = 0; i < 501; i += 1) banco.docs.set(`${CARTEIRA}/T${i}`, tarefaDe('uid-bia', 'uid-ana', 'Ana'));
      const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
      expect(res.statusCode).toBe(200);
      expect(banco.lotes).toEqual([500, 1]);
      expect(lead('T0').nextFollowUpOwnerId).toBeNull();
      expect(lead('T500').nextFollowUpOwnerId).toBeNull();
    });

    it.each([
      ['sem o módulo', { modules: [] }, 'uid-ana', 'prof-lu', 403],
      ['professor que já tem login', { equipe: { 'uid-rafa': professorDe('uid-rafa', 'prof-rafa') } }, 'uid-ana', 'prof-rafa', 409],
      ['professor inativo', {}, 'uid-ana', 'prof-velho', 422],
      ['cadastro antigo', { equipe: { 'doc-antigo': { name: 'Beto', email: 'beto@academia.com', authUid: 'uid-beto', role: 'consultant' } } }, 'doc-antigo', 'prof-lu', 422],
    ])('%s: a troca é recusada e as tarefas ficam com a pessoa', async (_caso, semente, userDocId, professorId, status) => {
      semear(semente);
      banco.docs.set(`${CARTEIRA}/L1`, tarefaDe('uid-bia', userDocId, 'Ana'));
      const res = await trocarPapel({ userDocId, role: 'professor', professorId });
      expect(res.statusCode).toBe(status);
      expect(lead('L1')).toEqual(tarefaDe('uid-bia', userDocId, 'Ana'));
      expect(leuTarefas()).toBe(false);
      expect(banco.lotes).toEqual([]);
    });

    it('com leads na carteira, a troca é recusada e as tarefas ficam com a pessoa', async () => {
      banco.docs.set(`${CARTEIRA}/L0`, { name: 'Mariana', consultantId: 'uid-ana' });
      banco.docs.set(`${CARTEIRA}/L1`, tarefaDe('uid-bia', 'uid-ana', 'Ana'));
      const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
      expect(res.statusCode).toBe(409);
      expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.ownsLeads('Ana'));
      expect(lead('L1')).toEqual(tarefaDe('uid-bia', 'uid-ana', 'Ana'));
      expect(leuTarefas()).toBe(false);
      expect(banco.lotes).toEqual([]);
    });

    it.each([
      ['professor que volta a consultor', { role: 'consultant' }],
      ['professor que troca o professor ligado', { role: 'professor', professorId: 'prof-lu' }],
    ])('%s não mexe em tarefa nenhuma', async (_caso, pedido) => {
      semear({ equipe: { 'uid-bia': null, 'uid-rafa': professorDe('uid-rafa', 'prof-rafa') } });
      banco.docs.set(`${CARTEIRA}/L1`, tarefaDe('uid-ana', 'uid-rafa', 'Rafa'));
      const res = await trocarPapel({ userDocId: 'uid-rafa', ...pedido });
      expect(res.statusCode).toBe(200);
      expect(res.body.changed).toBe(true);
      expect(lead('L1')).toEqual(tarefaDe('uid-ana', 'uid-rafa', 'Rafa'));
      expect(leuTarefas()).toBe(false);
      expect(banco.lotes).toEqual([]);
    });
  });

  it('consultor extra que vira professor libera a vaga paga, e a assinatura é ajustada', async () => {
    semear({ plano: PLANO_COM_EXTRA, equipe: { 'uid-cris': consultorDe('uid-cris') } });
    const res = await trocarPapel({ userDocId: 'uid-cris', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(cobranca.sincronizar).toHaveBeenCalledWith(T, { actorUid: 'gestor-1' });
  });

  it('professor só volta a consultor com vaga: com as vagas cheias, recusa e não mexe no cadastro', async () => {
    semear({ equipe: { 'uid-rafa': professorDe('uid-rafa', 'prof-rafa') } });
    const antes = { ...cadastro('uid-rafa') };
    const res = await trocarPapel({ userDocId: 'uid-rafa', role: 'consultant' });
    expect(res.statusCode).toBe(403);
    expect(res.body.error).toContain('Limite de consultores');
    expect(cadastro('uid-rafa')).toEqual(antes);
    expect(contas.revokeRefreshTokens).not.toHaveBeenCalled();
  });

  it('professor vira consultor extra só com a confirmação do gestor, e a assinatura é ajustada', async () => {
    semear({ plano: PLANO_COM_EXTRA, equipe: { 'uid-rafa': professorDe('uid-rafa', 'prof-rafa') } });
    const semConfirmar = await trocarPapel({ userDocId: 'uid-rafa', role: 'consultant' });
    expect(semConfirmar.statusCode).toBe(409);
    expect(semConfirmar.body).toMatchObject({ requiresExtraConfirmation: true, extraUserPrice: 30 });
    expect(cadastro('uid-rafa').role).toBe('professor');

    const confirmado = await trocarPapel({ userDocId: 'uid-rafa', role: 'consultant', allowExtra: true });
    expect(confirmado.statusCode).toBe(200);
    expect(confirmado.body).toMatchObject({ changed: true, role: 'consultant', isExtra: true });
    expect(cadastro('uid-rafa').role).toBe('consultant');
    expect(cadastro('uid-rafa')).not.toHaveProperty('professorId');
    expect(cobranca.sincronizar).toHaveBeenCalledTimes(1);
    expect(contas.revokeRefreshTokens).toHaveBeenCalledWith('uid-rafa');
  });

  it('trocar o professor ligado não esbarra no próprio vínculo e não derruba a sessão', async () => {
    semear({ equipe: { 'uid-rafa': professorDe('uid-rafa', 'prof-rafa') } });
    const res = await trocarPapel({ userDocId: 'uid-rafa', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-rafa').professorId).toBe('prof-lu');
    expect(contas.revokeRefreshTokens).not.toHaveBeenCalled();
  });

  it('o mesmo papel com o mesmo professor não grava nada; o professor de outra pessoa é recusado', async () => {
    semear({ equipe: { 'uid-rafa': professorDe('uid-rafa', 'prof-rafa') } });
    const igual = await trocarPapel({ userDocId: 'uid-rafa', role: 'professor', professorId: 'prof-rafa' });
    expect(igual.statusCode).toBe(200);
    expect(igual.body).toEqual({ ok: true, changed: false });

    const ocupado = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-rafa' });
    expect(ocupado.statusCode).toBe(409);
    expect(ocupado.body.error).toBe(PROFESSOR_LINK_MESSAGES.taken);
    expect(cadastro('uid-ana').role).toBe('consultant');
  });

  it('sem o módulo, ninguém vira professor', async () => {
    semear({ modules: [] });
    const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(403);
    expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.moduleOff);
    expect(cadastro('uid-ana').role).toBe('consultant');
  });

  it('o papel do gestor não muda por aqui, nem o próprio', async () => {
    semear({ equipe: { 'gestor-2': { name: 'Gestora', email: 'g2@academia.com', authUid: 'gestor-2', role: 'admin' } } });
    const outroGestor = await trocarPapel({ userDocId: 'gestor-2', role: 'consultant' });
    expect(outroGestor.statusCode).toBe(400);
    expect(outroGestor.body.error).toBe('O papel do gestor não muda por aqui.');

    const proprio = await trocarPapel({ userDocId: 'gestor-1', role: 'consultant' });
    expect(proprio.statusCode).toBe(400);
    expect(proprio.body.error).toBe('Você não pode trocar o seu próprio papel.');
  });

  it('só o gestor troca papel', async () => {
    banco.sessao = { uid: 'uid-ana', tenantId: T, superAdmin: false };
    const res = await trocarPapel({ userDocId: 'uid-bia', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(403);
    expect(cadastro('uid-bia').role).toBe('consultant');
  });

  // O gestor escreve qualquer campo do stronix_users da própria academia, então
  // um cadastro dele pode apontar id e authUid para a conta de outra academia.
  // Quem prova de quem é a conta é o claim do Auth, e sem essa trava o set-role
  // derrubaria as sessões de uma pessoa de fora.
  describe('conta de fora da academia', () => {
    const claimsDe = (alvo, claims) => async (uid) => ({ uid, customClaims: uid === alvo ? claims : { tenantId: T } });

    it.each([
      ['consultor que viraria professor', consultorDe('uid-x'), { role: 'professor', professorId: 'prof-lu' }],
      ['professor que voltaria a consultor', professorDe('uid-x', 'prof-rafa'), { role: 'consultant' }],
    ])('%s com a conta de outra academia: recusa sem mexer no cadastro nem na sessão', async (_caso, dados, pedido) => {
      semear({ equipe: { 'uid-bia': null, 'uid-x': dados } });
      contas.getUser.mockImplementation(claimsDe('uid-x', { tenantId: 'outra-academia' }));
      const antes = { ...cadastro('uid-x') };
      const res = await trocarPapel({ userDocId: 'uid-x', ...pedido });
      expect(res.statusCode).toBe(404);
      expect(res.body.error).toBe('Usuário não encontrado neste tenant.');
      expect(contas.getUser).toHaveBeenCalledWith('uid-x');
      expect(cadastro('uid-x')).toEqual(antes);
      expect(contas.revokeRefreshTokens).not.toHaveBeenCalled();
      expect(cobranca.sincronizar).not.toHaveBeenCalled();
    });

    it('a conta do super-admin não muda de papel por aqui', async () => {
      semear({ equipe: { 'uid-x': consultorDe('uid-x') } });
      contas.getUser.mockImplementation(claimsDe('uid-x', { superAdmin: true, tenantId: T }));
      const res = await trocarPapel({ userDocId: 'uid-x', role: 'professor', professorId: 'prof-lu' });
      expect(res.statusCode).toBe(403);
      expect(res.body.error).toBe('Esta conta não pode ser alterada por aqui.');
      expect(cadastro('uid-x').role).toBe('consultant');
      expect(cadastro('uid-x')).not.toHaveProperty('professorId');
      expect(contas.revokeRefreshTokens).not.toHaveBeenCalled();
    });

    it('cadastro cuja conta não existe mais troca o papel, sem sessão para derrubar', async () => {
      semear({ equipe: { 'uid-bia': null, 'uid-x': professorDe('uid-x', 'prof-rafa') } });
      contas.getUser.mockImplementation(async (uid) => {
        if (uid === 'uid-x') throw Object.assign(new Error('conta não existe'), { code: 'auth/user-not-found' });
        return { uid, customClaims: { tenantId: T } };
      });
      const res = await trocarPapel({ userDocId: 'uid-x', role: 'consultant' });
      expect(res.statusCode).toBe(200);
      expect(res.body).toMatchObject({ ok: true, changed: true, role: 'consultant' });
      expect(cadastro('uid-x').role).toBe('consultant');
      expect(cadastro('uid-x')).not.toHaveProperty('professorId');
      expect(contas.revokeRefreshTokens).not.toHaveBeenCalled();
    });
  });

  it('por aqui o papel muda só entre Consultor e Professor', async () => {
    const res = await trocarPapel({ userDocId: 'uid-ana', role: 'admin' });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('Por aqui o papel muda só entre Consultor e Professor.');
  });
});

// O id do cadastro vai direto para o doc(). Com barra, o SDK de servidor lança
// erro e o gestor receberia 500: a recusa vem antes, com o texto de campo
// obrigatório, e nada é lido nem gravado.
describe('id do cadastro fora do formato', () => {
  const ids = ['', 'a/b', '.', '..', '__x__', 7, 'x'.repeat(129)];

  it.each([
    ['set-role', { action: 'set-role', role: 'consultant' }],
    ['delete', { action: 'delete' }],
  ])('%s responde 400 sem ler o cadastro', async (_acao, corpo) => {
    for (const userDocId of ids) {
      banco.consultas = [];
      const antes = new Map(banco.docs);
      const res = await chamar(adminUsers, { ...corpo, userDocId });
      expect([res.statusCode, res.body], String(userDocId)).toEqual([400, { error: 'Campo obrigatório: userDocId.' }]);
      expect(banco.docs).toEqual(antes);
    }
    expect(contas.getUser).not.toHaveBeenCalled();
    expect(contas.deleteUser).not.toHaveBeenCalled();
  });
});

describe('exclusão', () => {
  it('excluir professor não mexe na assinatura; excluir consultor extra mexe', async () => {
    semear({
      plano: PLANO_COM_EXTRA,
      equipe: { 'uid-cris': consultorDe('uid-cris'), 'uid-rafa': professorDe('uid-rafa', 'prof-rafa') },
    });
    const professor = await chamar(adminUsers, { action: 'delete', userDocId: 'uid-rafa' });
    expect(professor.statusCode).toBe(200);
    expect(cadastro('uid-rafa')).toBeUndefined();
    expect(cobranca.sincronizar).not.toHaveBeenCalled();

    const consultor = await chamar(adminUsers, { action: 'delete', userDocId: 'uid-cris' });
    expect(consultor.statusCode).toBe(200);
    expect(cobranca.sincronizar).toHaveBeenCalledTimes(1);
  });

  // O contato que a pessoa recebeu de outro consultor e a visita ou a aula que
  // ela agendou no lead de outro só aparecem na Meta dela. Excluída a pessoa,
  // cada tarefa volta para o dono do lead, como na troca para professor, senão
  // ela sumiria de todas as Metas no dia dela.
  describe('tarefas que a pessoa tem em lead de outros consultores', () => {
    const lead = (id) => banco.docs.get(`${CARTEIRA}/${id}`);
    const contatoDe = (dono, delegado, nome) => ({
      name: `Lead de ${dono}`, consultantId: dono, nextFollowUp: '2026-10-08T12:00:00.000Z', nextFollowUpType: 'Mensagem',
      nextFollowUpOwnerId: delegado, nextFollowUpOwnerName: nome,
    });
    const agendamentoDe = (dono, delegado, nome, appointmentType = 'visita') => ({
      name: `Lead de ${dono}`, consultantId: dono, appointmentType, appointmentScheduledFor: '2026-10-08T21:00:00.000Z',
      appointmentOwnerId: delegado, appointmentOwnerName: nome,
    });
    const leuTarefas = () => banco.consultas.some((c) => c.filtros.some((f) => ['nextFollowUpOwnerId', 'appointmentOwnerId'].includes(f.campo)));
    const excluir = (userDocId) => chamar(adminUsers, { action: 'delete', userDocId });

    it('excluir devolve ao dono de cada lead o contato, a visita e a aula da pessoa, e só os dela', async () => {
      banco.docs.set(`${CARTEIRA}/L1`, contatoDe('uid-bia', 'uid-ana', 'Ana'));
      banco.docs.set(`${CARTEIRA}/A1`, agendamentoDe('gestor-1', 'uid-ana', 'Ana'));
      banco.docs.set(`${CARTEIRA}/A2`, agendamentoDe('uid-bia', 'uid-ana', 'Ana', 'aula_experimental'));
      banco.docs.set(`${CARTEIRA}/L3`, contatoDe('gestor-1', 'uid-bia', 'Bia'));
      banco.docs.set(`${CARTEIRA}/A3`, agendamentoDe('gestor-1', 'uid-bia', 'Bia'));
      const res = await excluir('uid-ana');
      expect(res.statusCode).toBe(200);
      expect(cadastro('uid-ana')).toBeUndefined();
      expect(lead('L1')).toEqual({ ...contatoDe('uid-bia', 'uid-ana', 'Ana'), nextFollowUpOwnerId: null, nextFollowUpOwnerName: null });
      expect(lead('A1')).toEqual({ ...agendamentoDe('gestor-1', 'uid-ana', 'Ana'), appointmentOwnerId: null, appointmentOwnerName: null });
      expect(lead('A2')).toEqual({ ...agendamentoDe('uid-bia', 'uid-ana', 'Ana', 'aula_experimental'), appointmentOwnerId: null, appointmentOwnerName: null });
      expect(lead('L3')).toEqual(contatoDe('gestor-1', 'uid-bia', 'Bia'));
      expect(lead('A3')).toEqual(agendamentoDe('gestor-1', 'uid-bia', 'Bia'));
      expect(banco.lotes).toEqual([3]);
    });

    it('as tarefas voltam antes de o cadastro sair: com a exclusão falhando, o gestor tenta de novo e nada fica perdido', async () => {
      banco.docs.set(`${CARTEIRA}/A1`, agendamentoDe('uid-bia', 'uid-ana', 'Ana'));
      contas.deleteUser.mockRejectedValue(Object.assign(new Error('Auth fora do ar'), { code: 'auth/internal-error' }));
      const res = await excluir('uid-ana');
      expect(res.statusCode).toBe(500);
      expect(cadastro('uid-ana')).toBeDefined();
      expect(lead('A1')).toMatchObject({ appointmentOwnerId: null, appointmentOwnerName: null });
    });

    it('a exclusão recusada não lê nem mexe nas tarefas', async () => {
      contas.getUser.mockImplementation(async (uid) => ({ uid, customClaims: { tenantId: uid === 'uid-ana' ? 'outra-academia' : T } }));
      banco.docs.set(`${CARTEIRA}/L1`, contatoDe('uid-bia', 'uid-ana', 'Ana'));
      const res = await excluir('uid-ana');
      expect(res.statusCode).toBe(404);
      expect(cadastro('uid-ana')).toBeDefined();
      expect(lead('L1')).toEqual(contatoDe('uid-bia', 'uid-ana', 'Ana'));
      expect(leuTarefas()).toBe(false);
      expect(banco.lotes).toEqual([]);
    });
  });
});

// Rotinas (spec 2026-10-06): quem vira professor ou é excluído sai do modelo
// que seguia, com a versão do dia gravada junto.
describe('modelo de rotina de quem sai da equipe de vendas', () => {
  const MODELOS = `artifacts/${T}/public/data/stronix_rotina_modelos`;
  const VERSOES = `artifacts/${T}/public/data/stronix_rotina_versoes`;
  const hoje = () => isoDoDia(diaDeBrasilia(new Date()));
  const modelos = () => {
    banco.docs.set(`${MODELOS}/M1`, { name: 'Consultor da manhã', tasks: [{ id: 't1', title: 'Abrir a recepção' }], followerIds: ['uid-ana', 'uid-bia'] });
    banco.docs.set(`${MODELOS}/M2`, { name: 'Consultor da tarde', tasks: [], followerIds: ['uid-bia'] });
  };

  it('consultor que vira professor sai do modelo, e só do dele', async () => {
    semear();
    modelos();
    const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(banco.docs.get(`${MODELOS}/M1`)).toMatchObject({
      name: 'Consultor da manhã', tasks: [{ id: 't1', title: 'Abrir a recepção' }], followerIds: ['uid-bia'], updatedBy: 'gestor-1',
    });
    expect(banco.docs.get(`${MODELOS}/M2`)).toEqual({ name: 'Consultor da tarde', tasks: [], followerIds: ['uid-bia'] });
    expect(banco.docs.get(`${VERSOES}/M1_${hoje()}`)).toMatchObject({
      modelId: 'M1', date: hoje(), name: 'Consultor da manhã', tasks: [{ id: 't1', title: 'Abrir a recepção' }],
      followerIds: ['uid-bia'], deleted: false, savedBy: 'gestor-1',
    });
    expect(banco.docs.has(`${VERSOES}/M2_${hoje()}`)).toBe(false);
  });

  // O dia da versão é o de Brasília: 22h30 de 06/10 lá já é 01h30 de 07/10 em
  // UTC, que é onde a Vercel roda. Só o Date é falso, para o resto andar normal.
  it('a versão leva o dia de Brasília, mesmo quando em UTC já é o dia seguinte', async () => {
    semear();
    modelos();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-10-07T01:30:00Z'));
      const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
      expect(res.statusCode).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    expect(banco.docs.get(`${VERSOES}/M1_2026-10-06`)).toMatchObject({ modelId: 'M1', date: '2026-10-06', followerIds: ['uid-bia'] });
    expect([...banco.docs.keys()].filter((k) => k.startsWith(`${VERSOES}/`))).toEqual([`${VERSOES}/M1_2026-10-06`]);
  });

  it('professor que só troca o professor ligado também sai do modelo que ficou para trás', async () => {
    semear({ equipe: { 'uid-ana': professorDe('uid-ana', 'prof-rafa') } });
    banco.docs.set(`${MODELOS}/M1`, { name: 'Consultor da manhã', tasks: [], followerIds: ['uid-ana', 'uid-bia'] });
    const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana')).toMatchObject({ role: 'professor', professorId: 'prof-lu' });
    expect(banco.docs.get(`${MODELOS}/M1`).followerIds).toEqual(['uid-bia']);
    expect(banco.docs.get(`${VERSOES}/M1_${hoje()}`)).toMatchObject({ followerIds: ['uid-bia'], savedBy: 'gestor-1' });
  });

  // A spec diz que quem vira consultor começa sem modelo. Um navegador antigo
  // pode ter deixado o id do professor num modelo; sem a saída na volta, a
  // pessoa passaria a seguir esse modelo sem ninguém ter escolhido.
  it('professor que volta a consultor sai do modelo que ficou para trás, e a versão do dia é gravada', async () => {
    semear({ equipe: { 'uid-bia': null, 'uid-rafa': professorDe('uid-rafa', 'prof-rafa') } });
    banco.docs.set(`${MODELOS}/M1`, { name: 'Consultor da manhã', tasks: [{ id: 't1', title: 'Abrir a recepção' }], followerIds: ['uid-rafa', 'uid-ana'] });
    banco.docs.set(`${MODELOS}/M2`, { name: 'Consultor da tarde', tasks: [], followerIds: ['uid-ana'] });
    const res = await trocarPapel({ userDocId: 'uid-rafa', role: 'consultant' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ changed: true, role: 'consultant' });
    expect(cadastro('uid-rafa').role).toBe('consultant');
    expect(banco.docs.get(`${MODELOS}/M1`)).toMatchObject({ followerIds: ['uid-ana'], updatedBy: 'gestor-1' });
    expect(banco.docs.get(`${MODELOS}/M2`)).toEqual({ name: 'Consultor da tarde', tasks: [], followerIds: ['uid-ana'] });
    expect(banco.docs.get(`${VERSOES}/M1_${hoje()}`)).toMatchObject({
      modelId: 'M1', date: hoje(), name: 'Consultor da manhã', tasks: [{ id: 't1', title: 'Abrir a recepção' }],
      followerIds: ['uid-ana'], deleted: false, savedBy: 'gestor-1',
    });
    expect(banco.docs.has(`${VERSOES}/M2_${hoje()}`)).toBe(false);
  });

  it('o mesmo papel com o mesmo professor ligado responde antes e não mexe no modelo', async () => {
    semear({ equipe: { 'uid-ana': professorDe('uid-ana', 'prof-rafa') } });
    banco.docs.set(`${MODELOS}/M1`, { name: 'Consultor da manhã', tasks: [], followerIds: ['uid-ana', 'uid-bia'] });
    const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-rafa' });
    expect(res.body).toEqual({ ok: true, changed: false });
    expect(banco.docs.get(`${MODELOS}/M1`).followerIds).toEqual(['uid-ana', 'uid-bia']);
    expect([...banco.docs.keys()].some((k) => k.startsWith(`${VERSOES}/`))).toBe(false);
  });

  it('troca recusada não mexe no modelo nem grava versão', async () => {
    semear();
    modelos();
    banco.docs.set(`${CARTEIRA}/L0`, { name: 'Mariana', consultantId: 'uid-ana' });
    const res = await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe(PROFESSOR_LINK_MESSAGES.ownsLeads('Ana'));
    expect(banco.docs.get(`${MODELOS}/M1`).followerIds).toEqual(['uid-ana', 'uid-bia']);
    expect(banco.docs.get(`${MODELOS}/M1`)).not.toHaveProperty('updatedBy');
    expect([...banco.docs.keys()].some((k) => k.startsWith(`${VERSOES}/`))).toBe(false);
    expect(banco.consultas.some((c) => c.colecao === 'stronix_rotina_modelos')).toBe(false);
  });

  it('quem não segue modelo não gera gravação de rotina', async () => {
    semear();
    banco.docs.set(`${MODELOS}/M2`, { name: 'Consultor da tarde', tasks: [], followerIds: ['uid-bia'] });
    await trocarPapel({ userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect([...banco.docs.keys()].some((k) => k.startsWith(`${VERSOES}/`))).toBe(false);
  });

  it('quem é excluído sai do modelo', async () => {
    semear();
    modelos();
    const res = await chamar(adminUsers, { action: 'delete', userDocId: 'uid-ana' });
    expect(res.statusCode).toBe(200);
    expect(banco.docs.get(`${MODELOS}/M1`).followerIds).toEqual(['uid-bia']);
    expect(banco.docs.get(`${VERSOES}/M1_${hoje()}`)).toMatchObject({ followerIds: ['uid-bia'] });
  });
});
