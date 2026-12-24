import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A Meta diária do professor no STRONIX Coach (coach-meta, coach-meta-contato e
// coach-meta-voltou), com o Firestore trocado pelo banco em memória da catraca.
const ctx = vi.hoisted(() => ({ banco: null, limite: { ok: true } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => null };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => false }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ pode: false, gestor: false, membro: null }) }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => (ctx.limite.ok ? { ok: true } : { ok: false, retryAfterMs: 1000 }) }));

const { handleCoach } = await import('../_coach.js');
const { generateCoachKey } = await import('../_coachKey.js');

const DATA = 'artifacts/acad/public/data';
const LEAD = (id) => `${DATA}/stronix_leads/${id}`;
const ESTADO = (id) => `${DATA}/stronix_faltosos/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
const tenant = (extra = {}) => ({
  status: 'active', modules: ['faltosos'],
  integrations: { coach: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null }, zap: { keyHash: 'x', revokedAt: null } }, ...extra,
});
const tarefa = (extra = {}) => ({
  status: 'pendente', marco: 14, urgente: false, inicioFalta: '2026-12-07', criadaEm: '2026-12-21', importacaoId: 'catraca-2026-12-21',
  feitaEm: null, feitaPor: null, feitaPorNome: null, canal: null, resultado: null, ...extra,
});
const falta = (extra = {}) => ({
  leadId: 'l1', status: 'faltando', professorId: 'prof-a', ultimaPresenca: '2026-12-07', inicioFalta: '2026-12-07', urgente: false,
  contratoTerminaEm: '2027-05-01', tarefa: tarefa(), ...extra,
});

async function pedir(action, corpo = {}, chave = CHAVE) {
  const saida = {};
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCoach({ method: 'POST', headers: { 'x-coach-key': chave }, body: { action, tenant: 'acad', ...corpo } }, res);
  return saida;
}
const ANA = { pessoa: { uid: 'u-a' } };
const lista = async (professorId = 'prof-a') => (await pedir('coach-meta', { professorId })).corpo;
const contato = async (leadId, extra) => {
  const item = (await lista(null)).itens.find((i) => i.leadId === leadId);
  return pedir('coach-meta-contato', { ...ANA, leadId, chave: item.chave, canal: 'whatsapp', ...extra });
};
const interacoes = () => ctx.banco.listar(`${DATA}/stronix_interactions`).map((c) => ctx.banco.ler(c));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T10:00:00-03:00'), toFake: ['Date'] });
  ctx.limite.ok = true;
  ctx.banco.limpar();
  ctx.banco.semear('tenants/acad', tenant());
  ctx.banco.semear(`${DATA}/stronix_config/faltosos`, { ultimaContaCatraca: '2026-12-23' });
  ctx.banco.semear(`${DATA}/stronix_users/m-a`, { authUid: 'u-a', name: 'Ana Prof', role: 'professor', professorId: 'prof-a' });
  ctx.banco.semear(`${DATA}/stronix_users/m-b`, { authUid: 'u-b', name: 'Bruno Prof', role: 'professor', professorId: 'prof-b' });
  ctx.banco.semear(`${DATA}/stronix_users/m-c`, { authUid: 'u-c', name: 'Caio Consultor', role: 'consultant' });
  ctx.banco.semear(LEAD('l1'), {
    name: 'Rita Lima', lifecycleBucket: 'cliente', professorId: 'prof-a', whatsapp: '(11) 98888-7777', cpf: '12345678901', consultantId: 'c9',
    presenca: { ultimoDia: '2026-12-07', ultimaHora: '07:10', dias: ['2026-10-30', '2026-12-04', '2026-12-07'] },
  });
  ctx.banco.semear(ESTADO('l1'), falta());
  ctx.banco.semear(LEAD('l2'), {
    name: 'Davi Rocha', lifecycleBucket: 'cliente', professorId: 'prof-a', whatsapp: '11977776666',
    presenca: { ultimoDia: '2026-12-21', ultimaHora: '18:00', dias: ['2026-12-14', '2026-12-21'] },
    risco: { nivel: 'alto', tipo: 'queda', motivo: 'Vinha 3 vezes por semana, veio só 2 nas últimas 2 semanas.', antes: 6, agora: 2, queda: 66 },
  });
  ctx.banco.semear(ESTADO('l2'), { leadId: 'l2', status: 'risco', professorId: 'prof-a', tarefa: tarefa({ tipo: 'risco', marco: null, inicioFalta: '2026-12-22', criadaEm: '2026-12-22' }) });
  ctx.banco.semear(LEAD('l3'), { name: 'Outro', lifecycleBucket: 'cliente', professorId: 'prof-b' });
  ctx.banco.semear(ESTADO('l3'), falta({ leadId: 'l3', professorId: 'prof-b' }));
});
afterEach(() => { vi.useRealTimers(); });

describe('coach-meta', () => {
  it('a lista do professor: faltosos, em risco, contato, presença e frequência, sem CPF', async () => {
    const r = await lista();
    expect(r).toMatchObject({ hoje: '2026-12-23', catraca: true, stronizap: true, frequencia: { l1: 2, l2: 2 } });
    expect(r.itens.map((i) => [i.leadId, i.grupo])).toEqual([['l1', 'falta'], ['l2', 'risco']]);
    expect(r.itens[0]).toMatchObject({
      nome: 'Rita Lima', marco: 14, urgente: false, diasSemVir: 16, contato: { telefone: '11988887777', responsavel: null },
      presenca: { texto: 'Há 16 dias, em 07/12 às 07:10', vezes30: 2 }, ultimoContato: null,
    });
    expect(r.itens[0].presenca.dias).toHaveLength(30);
    expect(r.itens[1].risco).toMatchObject({ tipo: 'queda', antes: 6, agora: 2 });
    expect(JSON.stringify(r)).not.toContain('12345678901');
  });

  it('sem professor, a academia inteira; quem saiu dos clientes e o cliente de teste somem', async () => {
    expect((await lista(null)).itens).toHaveLength(3);
    ctx.banco.semear(LEAD('l1'), { name: 'Rita Lima', lifecycleBucket: 'lead', professorId: 'prof-a' });
    ctx.banco.semear(LEAD('l3'), { name: 'Outro', lifecycleBucket: 'cliente', professorId: 'prof-b', teste: true });
    expect((await lista(null)).itens.map((i) => i.leadId)).toEqual(['l2']);
  });

  it('recusa chave errada, academia pausada, limite e professor inválido', async () => {
    expect((await pedir('coach-meta', {}, 'sck_errada')).status).toBe(401);
    expect((await pedir('coach-meta', { professorId: 'a/b' })).status).toBe(400);
    ctx.limite.ok = false;
    expect((await pedir('coach-meta')).status).toBe(429);
    ctx.limite.ok = true;
    ctx.banco.semear('tenants/acad', tenant({ status: 'suspended' }));
    expect((await pedir('coach-meta')).status).toBe(403);
  });
});

describe('coach-meta-contato', () => {
  it('grava a tarefa com o dia de volta e a interação na ficha, e sai da lista para os feitos', async () => {
    const r = await contato('l1', { resultado: 'nao_respondeu', observacao: 'Tentei de manhã' });
    expect(r).toEqual({ status: 200, corpo: { ok: true, voltaEm: '2026-12-26' } });
    expect(ctx.banco.ler(ESTADO('l1')).tarefa).toMatchObject({ status: 'feita', canal: 'whatsapp', resultado: 'nao_respondeu', voltaEm: '2026-12-26', feitaPor: 'm-a', feitaPorNome: 'Ana Prof' });
    const [i] = interacoes();
    expect(i).toMatchObject({
      type: 'absence_contact', leadId: 'l1', actorAuthUid: 'u-a', leadConsultantId: 'c9', via: 'coach', marco: 14,
      text: 'Contato de falta (14 dias), WhatsApp: não respondeu. Tentei de manhã',
    });
    const depois = await lista();
    expect(depois.itens.map((x) => x.leadId)).toEqual(['l2']);
    expect(depois.feitos[0]).toMatchObject({ leadId: 'l1', resultado: 'Não respondeu', por: 'Ana Prof', treino: false });
  });

  it('o dia combinado, a causa e o motivo são obrigatórios e vão no texto', async () => {
    expect((await contato('l1', { resultado: 'marcou_volta' })).corpo.field).toBe('dia');
    expect((await contato('l1', { resultado: 'marcou_volta', dia: '2026-12-20' })).corpo.field).toBe('dia');
    expect((await contato('l1', { resultado: 'ajustar_treino', causa: 'dor' })).corpo.field).toBe('resultado');
    expect((await contato('l1', { resultado: 'marcou_volta', dia: '2026-12-26' })).corpo.voltaEm).toBe('2026-12-27');
    expect((await contato('l2', { resultado: 'ajustar_treino' })).corpo.field).toBe('causa');
    expect((await contato('l2', { resultado: 'ajustar_treino', causa: 'treino_puxado' })).status).toBe(200);
    expect(interacoes().map((i) => i.text)).toEqual([
      'Contato de falta (14 dias), WhatsApp: marcou a volta (para 26/12).',
      'Contato de risco de abandono, WhatsApp: ajustar o treino (Treino longo ou puxado).',
    ]);
    expect((await lista()).feitos.find((f) => f.leadId === 'l2')).toMatchObject({ treino: true, grupo: 'risco' });
  });

  it('quer cancelar avisa o gestor pelo mesmo campo de sempre e não tem dia de volta', async () => {
    expect((await contato('l1', { resultado: 'quer_cancelar' })).corpo.field).toBe('motivo');
    expect((await contato('l1', { resultado: 'quer_cancelar', motivo: 'tempo' })).corpo.voltaEm).toBeNull();
    expect(ctx.banco.ler(ESTADO('l1'))).toMatchObject({ querCancelarPorNome: 'Ana Prof', querCancelarAluno: 'Rita Lima' });
  });

  it('o professor não mexe no aluno de outro, e quem não entra no Coach não registra', async () => {
    expect((await contato('l3', { resultado: 'respondeu' })).status).toBe(403);
    expect((await contato('l1', { pessoa: { uid: 'u-c' }, resultado: 'respondeu' })).status).toBe(403);
    expect((await contato('l1', { pessoa: { uid: 'ninguem' }, resultado: 'respondeu' })).status).toBe(403);
    expect((await contato('l1', { pessoa: { uid: null, nome: 'Zé', papel: 'professor' }, resultado: 'respondeu' })).status).toBe(400);
    expect(interacoes()).toEqual([]);
  });

  it('o dono com a conta só do Coach registra com o nome dele', async () => {
    expect((await contato('l3', { pessoa: { uid: null, nome: 'Johnny', papel: 'dono' }, resultado: 'respondeu' })).status).toBe(200);
    expect(interacoes()[0]).toMatchObject({ consultantName: 'Johnny', actorId: null, actorAuthUid: null });
  });

  it('a tarefa que mudou no meio é recusada, e nada é gravado', async () => {
    const { chave } = (await lista()).itens[0];
    ctx.banco.semear(ESTADO('l1'), falta({ tarefa: tarefa({ marco: 30 }) }));
    const r = await pedir('coach-meta-contato', { ...ANA, leadId: 'l1', chave, canal: 'whatsapp', resultado: 'respondeu' });
    expect(r).toMatchObject({ status: 409, corpo: { error: 'mudou' } });
    expect(interacoes()).toEqual([]);
  });
});

describe('coach-meta-voltou', () => {
  it('fecha a falta sem interação e recusa a tarefa de risco', async () => {
    const [f, x] = (await lista()).itens;
    expect((await pedir('coach-meta-voltou', { ...ANA, leadId: 'l1', chave: f.chave })).status).toBe(200);
    expect(ctx.banco.ler(ESTADO('l1')).tarefa).toMatchObject({ status: 'voltou', feitaPorNome: 'Ana Prof' });
    expect((await pedir('coach-meta-voltou', { ...ANA, leadId: 'l2', chave: x.chave })).status).toBe(400);
    expect(interacoes()).toEqual([]);
  });
});
