import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Os treinos, as mensagens e as avaliações do Coach na Meta diária da Gestão
// (meta-treinos*), com o Firestore em memória e o Coach falso.
const ctx = vi.hoisted(() => ({ banco: null, membro: null, auth: null, limite: true }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => false }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ pode: false, gestor: false, membro: ctx.membro }) }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: ctx.limite }) }));

const { handleMetaDosTreinos, combinadosDe } = await import('../_metaDosTreinos.js');

const DATA = 'artifacts/acad/public/data';
const dia = (d, h = '12:00') => new Date(`${d}T${h}:00-03:00`);
const cliente = (extra = {}) => ({
  name: 'Bia Lima', lifecycleBucket: 'cliente', lifecycleStage: 'cliente', professorId: 'prof-a',
  currentContractId: 'k1', currentContractStatus: 'ativo', currentContractStartsAt: dia('2026-01-10'), currentContractEndsAt: dia('2027-01-20'),
  presenca: { ultimoDia: '2026-12-22', dias: ['2026-12-15', '2026-12-22'] }, ...extra,
});
const ACADEMIA = { status: 'active', modules: ['faltosos'], integrations: { coach: { keyHash: 'x', revokedAt: null, estado: 'ligado' } } };
const ANA = { id: 'm-a', name: 'Ana', role: 'professor', professorId: 'prof-a' };
const RENATA = { id: 'm-r', name: 'Renata', role: 'consultant', acesso: { permissoes: [], atende: false, meta: 'coordenador' } };
const GESTOR = { id: 'm-g', name: 'Johnny', role: 'admin' };
const CONSULTOR = { id: 'm-c', name: 'Caio', role: 'consultant' };
const LISTA = { ok: true, geradoEm: '2026-12-23T13:00:00.000Z', tarefas: [{ id: 't1' }], feitos: [], roteiros: { roteiros: {} } };

let coach;
const responde = (status, corpo) => { coach.mockResolvedValue({ status, json: async () => corpo }); };
const mandado = () => JSON.parse(coach.mock.calls.at(-1)[1].body);
async function pedir(membro, action, corpo = {}) {
  ctx.membro = membro;
  const saida = {};
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleMetaDosTreinos({ method: 'POST', headers: {}, body: { action, ...corpo } }, res);
  return saida;
}

beforeEach(() => {
  vi.useFakeTimers({ now: dia('2026-12-23', '10:00'), toFake: ['Date'] });
  vi.stubEnv('COACH_PONTE_URL', 'https://coach.exemplo/ponte');
  vi.stubEnv('COACH_PONTE_SEGREDO', 'segredo');
  coach = vi.fn();
  vi.stubGlobal('fetch', coach);
  responde(200, LISTA);
  ctx.auth = { tenantId: 'acad', uid: 'u-a' };
  ctx.limite = true;
  ctx.banco.limpar();
  ctx.banco.semear('tenants/acad', ACADEMIA);
  ctx.banco.semear(`${DATA}/stronix_config/faltosos`, { ultimaContaCatraca: '2026-12-23' });
  ctx.banco.semear(`${DATA}/stronix_leads/l1`, cliente());
  ctx.banco.semear(`${DATA}/stronix_leads/l2`, cliente({ name: 'Leo', professorId: 'prof-b' }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('ler', () => {
  it('o professor lê só a turma dele, mesmo pedindo a de outro', async () => {
    const r = await pedir(ANA, 'meta-treinos', { professorId: 'prof-b' });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ ligado: true, tarefas: [{ id: 't1' }] });
    expect(mandado()).toMatchObject({ acao: 'meta-da-gestao', tenant: 'acad', pedido: { professorId: 'prof-a', avaliacoes: false } });
    expect(coach.mock.calls[0][1].headers['x-ponte-segredo']).toBe('segredo');
  });

  it('a coordenação e o gestor leem qualquer turma e a academia inteira, com as avaliações', async () => {
    await pedir(RENATA, 'meta-treinos', { professorId: 'prof-b' });
    expect(mandado().pedido.professorId).toBe('prof-b');
    for (const quem of [RENATA, GESTOR]) {
      await pedir(quem, 'meta-treinos', { professorId: null });
      expect(mandado().pedido).toMatchObject({ professorId: null, avaliacoes: true, combinados: [], emConversa: [] });
    }
  });

  it('manda quem está em conversa de cancelar, para não cobrar avaliação', async () => {
    ctx.banco.semear(`${DATA}/stronix_leads/l2`, cliente({ pedidoCancelar: { estado: 'aberto', abertoDia: '2026-12-22', motivo: 'financeiro', tentativas: 0 } }));
    await pedir(GESTOR, 'meta-treinos');
    expect(mandado().pedido.emConversa).toEqual(['l2']);
  });

  it('sem o Coach ligado, ou com ele desligado do outro lado, a tela segue só com o que é da Gestão', async () => {
    responde(404, { error: 'desligada' });
    expect((await pedir(ANA, 'meta-treinos')).corpo).toEqual({ ligado: false });
    ctx.banco.semear('tenants/acad', { ...ACADEMIA, integrations: {} });
    coach.mockClear();
    expect((await pedir(ANA, 'meta-treinos')).corpo).toEqual({ ligado: false });
    expect(coach).not.toHaveBeenCalled();
  });

  it('o Coach fora do ar vira aviso, nunca lista vazia', async () => {
    coach.mockRejectedValue(new Error('rede'));
    expect(await pedir(ANA, 'meta-treinos')).toMatchObject({ status: 502, corpo: { error: 'coach_fora' } });
  });

  it('recusa quem não tem Meta aqui', async () => {
    expect(await pedir(CONSULTOR, 'meta-treinos')).toMatchObject({ status: 403, corpo: { error: 'sem_acesso' } });
    expect(await pedir(null, 'meta-treinos')).toMatchObject({ status: 403 });
    expect(await pedir({ ...ANA, professorId: null }, 'meta-treinos')).toMatchObject({ status: 403, corpo: { error: 'sem_professor' } });
    ctx.banco.semear('tenants/acad', { ...ACADEMIA, modules: [] });
    expect(await pedir(GESTOR, 'meta-treinos')).toMatchObject({ status: 403, corpo: { error: 'so_gestao' } });
    ctx.auth = null;
    expect(await pedir(GESTOR, 'meta-treinos')).toMatchObject({ status: 401 });
    expect(coach).not.toHaveBeenCalled();
  });
});

describe('gravar', () => {
  const nota = { leadId: 'l1', tipo: 'nota', dados: { id: 'n1', visto: null, resposta: 'Valeu!' } };

  it('leva quem respondeu e a turma dele, e nunca a que veio no pedido', async () => {
    responde(200, { ok: true, avisado: true });
    const r = await pedir(ANA, 'meta-treinos-gravar', { ...nota, professorId: 'prof-b' });
    expect(r).toEqual({ status: 200, corpo: { ok: true, avisado: true } });
    expect(mandado()).toEqual({
      acao: 'meta-da-gestao-gravar', tenant: 'acad', uid: 'u-a', nome: 'Ana', leadId: 'l1', professorId: 'prof-a', tipo: 'nota', dados: nota.dados,
    });
  });

  it('a avaliação é só da coordenação', async () => {
    responde(200, { ok: true });
    const avaliacao = { leadId: 'l1', tipo: 'avaliacao', dados: { canal: 'whatsapp', resultado: 'nao_quer' } };
    expect((await pedir(ANA, 'meta-treinos-gravar', avaliacao)).status).toBe(400);
    expect(coach).not.toHaveBeenCalled();
    expect((await pedir(RENATA, 'meta-treinos-gravar', { ...avaliacao, professorId: 'prof-a' })).status).toBe(200);
    expect(mandado().professorId).toBeNull();
  });

  it('traduz cada recusa do Coach', async () => {
    const casos = [
      [409, { error: 'mudou' }, 409, 'mudou'], [404, { error: 'aluno_de_fora' }, 404, 'aluno_de_fora'],
      [422, { message: 'Escreva a resposta.' }, 422, 'recusado'], [401, {}, 502, 'coach_fora'], [200, { ok: false }, 502, 'coach_fora'],
    ];
    for (const [status, corpo, sai, error] of casos) {
      responde(status, corpo);
      expect(await pedir(ANA, 'meta-treinos-gravar', nota)).toMatchObject({ status: sai, corpo: { error } });
    }
  });

  it('pedido fora do formato e limite param antes do Coach', async () => {
    for (const ruim of [{ ...nota, tipo: 'apagar' }, { ...nota, dados: null }, { ...nota, leadId: '../x' }]) {
      expect((await pedir(ANA, 'meta-treinos-gravar', ruim)).status).toBe(400);
    }
    ctx.limite = false;
    expect((await pedir(ANA, 'meta-treinos-gravar', nota)).status).toBe(429);
    expect(coach).not.toHaveBeenCalled();
  });
});

it('o dia combinado pelo professor vale na tarefa de agora e na anterior', () => {
  const feita = { resultado: 'marcou_avaliacao', dia: '2026-12-28', feitaEm: dia('2026-12-22') };
  expect(combinadosDe([{ id: 'l1', tarefa: feita }, { id: 'l2', tarefa: { status: 'pendente' }, ultimaFeita: feita }, { id: 'l3', tarefa: { ...feita, dia: null } }]))
    .toEqual(['l1', 'l2'].map((leadId) => ({ leadId, em: '2026-12-22T15:00:00.000Z', dia: '2026-12-28' })));
});
