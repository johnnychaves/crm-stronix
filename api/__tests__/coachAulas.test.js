import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// O que a equipe faz na agenda pelo STRONIX Coach (coach-semana-*), com o
// Firestore trocado pelo banco em memória da catraca (ver _catracaBanco.js).
const ctx = vi.hoisted(() => ({ banco: null, limite: { ok: true } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return {
    adminDb: ctx.banco.adminDb, admin: ctx.banco.admin,
    adminAuth: { getUser: async () => ({ email: 'gestor@academia.com' }) }, verifyRequest: async () => null,
  };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => false }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ pode: false, gestor: false, membro: null }) }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => (ctx.limite.ok ? { ok: true } : { ok: false, retryAfterMs: 1000 }) }));

const { handleCoach } = await import('../_coach.js');
const { generateCoachKey } = await import('../_coachKey.js');
const { esquecerContratos } = await import('../_coachAgendaDados.js');

const { creditoNascido } = await import('../../src/lib/agenda/reposicao.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
// Segunda, 28/12/2026, 9:00 em Brasília.
const SEG = '2026-12-28';
const br = (dia, hora = '00:00') => new Date(`${dia}T${hora}:00-03:00`);
const HOJE17 = `g1_${SEG}_1700`;
const QUA8 = 'g1_2026-12-30_0800';
const SEX9 = 'g2_2027-01-01_0900';
const SEG2 = 'g1_2027-01-04_1700';

const RAFAEL = { uid: 'u-rafael' };
const DONO = { nome: 'Johnny', papel: 'dono' };

async function chamar(acao, corpo = {}, pessoa = RAFAEL) {
  const req = { method: 'POST', headers: { 'x-coach-key': CHAVE }, body: { action: `coach-semana-${acao}`, tenant: ACAD, pessoa, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  esquecerContratos();
  await handleCoach(req, res);
  return saida;
}

const ler = (nome, id) => ctx.banco.ler(A(nome, id));
const reservaDe = (chave, leadId) => ler('stronix_agenda_aulas', chave)?.reservas.filter((r) => r.leadId === leadId).at(-1);
const linhas = () => ctx.banco.listar(A('stronix_interactions', '').slice(0, -1)).map((c) => ctx.banco.ler(c).text);

const contrato = (leadId, extra = {}) => ctx.banco.semear(A('stronix_contratos', `c-${leadId}`), {
  leadId, planId: 'pl', status: 'ativo', startsAt: br('2026-01-05'), endsAt: br('2027-06-01'), ...extra,
});
const reserva = (leadId, extra = {}) => ({ leadId, nome: leadId, contractId: null, origem: 'checkin', status: 'marcada', marcadaEm: '2026-12-20T12:00:00.000Z', porUid: 'u0', ...extra });
const aulaGravada = (chave, reservas, extra = {}) => {
  const [gradeId, dia, hhmm] = chave.split('_');
  ctx.banco.semear(A('stronix_agenda_aulas', chave), {
    gradeId, horarioId: { [HOJE17]: 'h1', [SEG2]: 'h1', [QUA8]: 'h2', [SEX9]: 'k1' }[chave], modalidadeId: 'pil', professorId: gradeId === 'g1' ? 'p1' : 'p2',
    dia, inicio: `${hhmm.slice(0, 2)}:${hhmm.slice(2)}`, duracaoMin: 60, vagas: 2, status: 'aberta', fila: [],
    reservas, ocupadas: reservas.length, alunoIds: reservas.map((r) => r.leadId), ...extra,
  });
};

beforeEach(() => {
  ctx.banco.limpar();
  ctx.limite.ok = true;
  ctx.banco.semear('tenants/acad', {
    status: 'active', modules: ['faltosos'], integrations: { coach: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } },
  });
  ctx.banco.semear(A('stronix_users', 'u-rafael'), { name: 'Rafael', authUid: 'u-rafael', role: 'professor', professorId: 'p1', ativo: true });
  ctx.banco.semear(A('stronix_modalities', 'pil'), { name: 'Pilates' });
  ctx.banco.semear(A('stronix_modalities', 'fun'), { name: 'Funcional' });
  ctx.banco.semear(A('stronix_planos', 'pl'), { name: 'Pilates 2x', modalityIds: ['pil'], agenda: { pil: { aulasSemana: 2 } } });
  const h = (id, diaSemana, inicio) => ({ id, diaSemana, inicio, duracaoMin: 60, vagas: 2 });
  const prazos = { checkinAbreMin: 10080, checkinFechaMin: 0, cancelaAteMin: 120, filaFechaMin: 60 };
  ctx.banco.semear(A('stronix_grades', 'g1'), { name: 'Pilates', modalidadeId: 'pil', ativo: true, professorId: 'p1', professorName: 'Rafael', prazos, horarios: [h('h1', 1, '17:00'), h('h2', 3, '08:00')] });
  ctx.banco.semear(A('stronix_grades', 'g2'), { name: 'Pilates B', modalidadeId: 'pil', ativo: true, professorId: 'p2', professorName: 'Carla', prazos, horarios: [h('k1', 5, '09:00')] });
  ctx.banco.semear(A('stronix_grades', 'g3'), { name: 'Funcional', modalidadeId: 'fun', ativo: true, professorId: 'p1', professorName: 'Rafael', prazos, horarios: [h('f1', 4, '07:00')] });
  // A Ana é fixa de segunda e quarta.
  for (const id of ['h1', 'h2']) {
    ctx.banco.semear(A('stronix_agenda_fixos', `g1_${id}`), { gradeId: 'g1', horarioId: id, alunos: [{ leadId: 'ana', nome: 'Ana Souza', desde: '2026-11-01', porUid: 'u0' }], alunoIds: ['ana'] });
  }
  for (const [id, name] of [['ana', 'Ana Souza'], ['bia', 'Bia Lima'], ['caio', 'Caio Dias']]) {
    ctx.banco.semear(A('stronix_leads', id), { name, status: 'Venda', consultantId: 'm1', consultantAuthUid: 'um1' });
    contrato(id);
  }
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(br(SEG, '09:00'));
});
afterEach(() => vi.useRealTimers());

describe('quem pode mexer', () => {
  it('o professor só nas turmas dele, e a coordenação em qualquer uma', async () => {
    expect(await chamar('marcar', { chave: SEX9, leadId: 'bia' })).toMatchObject({ status: 403, corpo: { error: 'de_outro' } });
    expect(await chamar('cancelar', { chave: SEX9, leadId: 'bia' })).toMatchObject({ status: 403 });
    expect(await chamar('marcar', { chave: SEX9, leadId: 'bia' }, DONO)).toMatchObject({ status: 200 });
  });
  it('login que não está mais na equipe, professor sem ligação e papel inventado não mexem', async () => {
    expect((await chamar('marcar', { chave: QUA8, leadId: 'bia' }, { uid: 'sumiu' })).status).toBe(403);
    expect((await chamar('marcar', { chave: QUA8, leadId: 'bia' }, { nome: 'X', papel: 'professor' })).status).toBe(400);
    ctx.banco.semear(A('stronix_users', 'u-rafael'), { name: 'Rafael', authUid: 'u-rafael', role: 'professor', professorId: null });
    expect((await chamar('marcar', { chave: QUA8, leadId: 'bia' })).status).toBe(403);
  });
});

describe('coach-semana-marcar', () => {
  it('marca, registra quem marcou e escreve na ficha sem mexer no lead', async () => {
    const antes = ler('stronix_leads', 'bia');
    expect(await chamar('marcar', { chave: QUA8, leadId: 'bia' })).toMatchObject({ status: 200, corpo: { ok: true, origem: 'checkin', aula: { dia: '2026-12-30', inicio: '08:00' } } });
    expect(reservaDe(QUA8, 'bia')).toMatchObject({ status: 'marcada', via: 'coach', porUid: 'u-rafael', contractId: 'c-bia' });
    // A fixa da Ana entrou no documento junto.
    expect(reservaDe(QUA8, 'ana')).toMatchObject({ origem: 'fixo', status: 'marcada' });
    expect(linhas()).toEqual(['Aula marcada: quarta, 30/12 às 08:00, Pilates.']);
    expect(ler('stronix_leads', 'bia')).toEqual(antes);
  });
  it('aula lotada, contrato vencido e aula que começou dizem o motivo', async () => {
    await chamar('marcar', { chave: QUA8, leadId: 'bia' });
    expect(await chamar('marcar', { chave: QUA8, leadId: 'caio' })).toMatchObject({ status: 409, corpo: { error: 'lotada' } });
    contrato('caio', { endsAt: br('2026-12-20') });
    expect((await chamar('marcar', { chave: HOJE17, leadId: 'caio' })).status).toBe(409);
    vi.setSystemTime(br(SEG, '17:10'));
    expect(await chamar('marcar', { chave: HOJE17, leadId: 'bia' })).toMatchObject({ status: 409, corpo: { error: 'comecou' } });
  });
  it('acima do limite: o professor não passa, a coordenação passa com motivo', async () => {
    const pedido = { chave: SEX9, leadId: 'ana' };
    expect(await chamar('marcar', pedido, DONO)).toMatchObject({ status: 409, corpo: { podeExcecao: true } });
    expect(await chamar('marcar', { ...pedido, motivo: '  ' }, DONO)).toMatchObject({ status: 409, corpo: { error: 'motivo_vazio' } });
    ctx.banco.semear(A('stronix_users', 'u-rafael'), { name: 'Rafael', authUid: 'u-rafael', role: 'professor', professorId: 'p2' });
    expect(await chamar('marcar', { ...pedido, motivo: 'pediu' })).toMatchObject({ status: 403, corpo: { error: 'sem_excecao' } });
    expect(await chamar('marcar', { ...pedido, motivo: 'Viaja na outra semana.' }, DONO)).toMatchObject({ status: 200, corpo: { origem: 'excecao' } });
    expect(ler('stronix_agenda_aulas', SEX9)).toMatchObject({ excecoes: ['ana'] });
    expect(reservaDe(SEX9, 'ana').excecao).toMatchObject({ motivo: 'Viaja na outra semana' });
    expect(linhas()[0]).toBe('Aula com exceção: sexta, 01/01 às 09:00, Pilates. Motivo: Viaja na outra semana.');
  });
  it('quem está bloqueado por parcela não marca nem reagenda, sem dizer valor, e cancela', async () => {
    ctx.banco.semear(A('stronix_config', 'financeiro'), { bloqueio: { ligado: true, dias: 5, app: false, equipe: true, recepcao: false } });
    for (const leadId of ['bia', 'ana']) {
      ctx.banco.semear(A('stronix_titulos', `t-${leadId}`), { leadId, status: 'aberto', vencimento: '2026-11-10', valorCentavos: 19900 });
    }
    const r = await chamar('marcar', { chave: QUA8, leadId: 'bia' });
    expect(r).toMatchObject({ status: 409, corpo: { error: 'recepcao' } });
    expect(JSON.stringify(r.corpo)).not.toMatch(/199|parcela|venc/i);
    expect(await chamar('reagendar', { chave: QUA8, para: SEX9, leadId: 'ana' })).toMatchObject({ corpo: { error: 'recepcao' } });
    expect((await chamar('cancelar', { chave: QUA8, leadId: 'ana' })).status).toBe(200);
  });
});

describe('coach-semana-cancelar', () => {
  it('no prazo cancela só o dia da fixa e devolve quem subiu da fila', async () => {
    aulaGravada(QUA8, [reserva('ana', { origem: 'fixo' }), reserva('bia')], { fila: [{ leadId: 'caio', nome: 'Caio Dias', entrouEm: '2026-12-27T12:00:00.000Z' }] });
    expect(await chamar('cancelar', { chave: QUA8, leadId: 'ana' })).toMatchObject({ status: 200, corpo: { noPrazo: true, subiu: { leadId: 'caio' } } });
    expect(reservaDe(QUA8, 'ana')).toMatchObject({ status: 'cancelada', canceladaNoPrazo: true, canceladaVia: 'coach', canceladaPorNome: 'Rafael' });
    expect(reservaDe(QUA8, 'caio')).toMatchObject({ status: 'marcada' });
    expect(ler('stronix_agenda_fixos', 'g1_h2').alunoIds).toEqual(['ana']);
  });
  it('fora do prazo avisa antes, e só cancela com a confirmação', async () => {
    vi.setSystemTime(br(SEG, '16:00'));
    expect(await chamar('cancelar', { chave: HOJE17, leadId: 'ana' })).toMatchObject({ status: 409, corpo: { error: 'fora_do_prazo' } });
    expect(ler('stronix_agenda_aulas', HOJE17)).toBeUndefined();
    expect(await chamar('cancelar', { chave: HOJE17, leadId: 'ana', foraDoPrazo: true })).toMatchObject({ status: 200, corpo: { noPrazo: false } });
    expect(reservaDe(HOJE17, 'ana').canceladaNoPrazo).toBe(false);
  });
  it('quem não está na aula é recusado', async () => {
    expect(await chamar('cancelar', { chave: QUA8, leadId: 'bia' })).toMatchObject({ status: 409, corpo: { error: 'nao_marcado' } });
  });
});

describe('coach-semana-reagendar', () => {
  it('na mesma semana troca de lugar numa gravação só, sem contar duas vezes nem dar crédito', async () => {
    expect(await chamar('reagendar', { chave: QUA8, para: SEX9, leadId: 'ana' })).toMatchObject({
      status: 200, corpo: { noPrazo: true, origem: 'checkin', de: { chave: QUA8 }, aula: { chave: SEX9 } },
    });
    expect(reservaDe(QUA8, 'ana')).toMatchObject({ status: 'cancelada', canceladaNoPrazo: null, canceladaComo: 'reagendada' });
    expect(reservaDe(SEX9, 'ana')).toMatchObject({ status: 'marcada', via: 'coach', reagendadaDe: QUA8 });
    expect(linhas()).toEqual(['Aula reagendada: de quarta, 30/12 às 08:00 para sexta, 01/01 às 09:00, Pilates.']);
    // Continua com as duas da semana: a quarta não abre uma terceira.
    expect((await chamar('marcar', { chave: QUA8, leadId: 'ana' })).status).toBe(409);
  });
  // Regressão (code review de 27/12/2026): a aula do fixo reagendada virava avulsa, e
  // cancelar depois não dava o crédito do horário fixo.
  it('a aula do fixo reagendada na semana continua dando o crédito do fixo', async () => {
    await chamar('reagendar', { chave: QUA8, para: SEX9, leadId: 'ana' });
    expect(reservaDe(SEX9, 'ana').doFixo).toBe(true);
    expect((await chamar('cancelar', { chave: SEX9, leadId: 'ana' }, DONO)).status).toBe(200);
    expect(creditoNascido(reservaDe(SEX9, 'ana'))).toBe('fixo');
    expect(creditoNascido(reservaDe(QUA8, 'ana'))).toBeNull();
  });
  it('a aula avulsa reagendada não vira do fixo', async () => {
    aulaGravada(QUA8, [reserva('bia')]);
    expect((await chamar('reagendar', { chave: QUA8, para: SEX9, leadId: 'bia' })).status).toBe(200);
    expect(reservaDe(SEX9, 'bia').doFixo).toBeUndefined();
  });
  it('o destino lotado não tira o aluno da aula antiga', async () => {
    aulaGravada(SEX9, [reserva('bia'), reserva('caio')]);
    expect(await chamar('reagendar', { chave: QUA8, para: SEX9, leadId: 'ana' })).toMatchObject({ status: 409, corpo: { error: 'lotada' } });
    expect(ler('stronix_agenda_aulas', QUA8)).toBeUndefined();
  });
  it('a vaga que some entre a conta e a gravação não tira o aluno da antiga', async () => {
    aulaGravada(SEX9, [reserva('bia')]);
    const original = ctx.banco.adminDb.runTransaction;
    ctx.banco.adminDb.runTransaction = function (...args) {
      ctx.banco.adminDb.runTransaction = original;
      aulaGravada(SEX9, [reserva('bia'), reserva('caio')]);
      return original.apply(this, args);
    };
    expect((await chamar('reagendar', { chave: QUA8, para: SEX9, leadId: 'ana' })).status).toBe(409);
    expect(ler('stronix_agenda_aulas', QUA8)).toBeUndefined();
    expect(reservaDe(SEX9, 'ana')).toBeUndefined();
    expect(linhas()).toEqual([]);
  });
  it('fora do prazo a primeira conta, e a nova esbarra no limite da semana', async () => {
    vi.setSystemTime(br(SEG, '16:00'));
    expect(await chamar('reagendar', { chave: HOJE17, para: SEX9, leadId: 'ana' })).toMatchObject({ corpo: { error: 'fora_do_prazo' } });
    const r = await chamar('reagendar', { chave: HOJE17, para: SEX9, leadId: 'ana', foraDoPrazo: true });
    expect(r.status).toBe(409);
    expect(r.corpo.error).not.toBe('fora_do_prazo');
    expect(ler('stronix_agenda_aulas', HOJE17)).toBeUndefined();
  });
  it('outra modalidade e a mesma aula são recusadas', async () => {
    expect(await chamar('reagendar', { chave: QUA8, para: 'g3_2026-12-31_0700', leadId: 'ana' })).toMatchObject({ corpo: { error: 'modalidade' } });
    expect(await chamar('reagendar', { chave: QUA8, para: QUA8, leadId: 'ana' })).toMatchObject({ corpo: { error: 'mesma' } });
  });
  it('os destinos trazem só a mesma modalidade, com o motivo do que não dá', async () => {
    aulaGravada(SEX9, [reserva('bia'), reserva('caio')]);
    const { corpo } = await chamar('destinos', { chave: QUA8, leadId: 'ana' });
    expect(corpo.aulas.map((a) => [a.chave, a.pode])).toEqual([[HOJE17, false], [SEX9, false]]);
    expect(corpo.aulas[1]).toMatchObject({ ocupadas: 2, vagas: 2, professor: 'Carla' });
    expect(corpo.aulas[1].texto).toBeTruthy();
    const outra = await chamar('destinos', { chave: QUA8, leadId: 'bia' });
    expect(outra.corpo.error).toBe('nao_marcado');
  });
  it('para a outra semana, a antiga dá o crédito do fixo e a nova o usa', async () => {
    const sex2 = 'g2_2027-01-08_0900';
    const { corpo } = await chamar('destinos', { chave: QUA8, leadId: 'ana', segunda: '2027-01-04' });
    expect(corpo.aulas.find((a) => a.chave === sex2)).toMatchObject({ pode: true, origem: 'reposicao' });
    expect(await chamar('reagendar', { chave: QUA8, para: sex2, leadId: 'ana' })).toMatchObject({ status: 200, corpo: { origem: 'reposicao' } });
    expect(reservaDe(QUA8, 'ana').canceladaNoPrazo).toBe(true);
  });
});

describe('coach-semana-confirmar', () => {
  it('o professor confirma a turma dele no dia; no dia seguinte, só a coordenação', async () => {
    vi.setSystemTime(br(SEG, '18:05'));
    const pedido = { chave: HOJE17, presentes: ['ana'], faltas: [], extras: [] };
    expect((await chamar('confirmar', pedido)).status).toBe(200);
    expect(reservaDe(HOJE17, 'ana').status).toBe('presente');
    vi.setSystemTime(br('2026-12-29', '09:00'));
    const corrige = { ...pedido, presentes: [], faltas: ['ana'] };
    expect(await chamar('confirmar', corrige)).toMatchObject({ status: 409, corpo: { error: 'so_hoje' } });
    expect((await chamar('confirmar', corrige, DONO)).status).toBe(200);
    expect(reservaDe(HOJE17, 'ana').status).toBe('faltou');
  });
});

describe('coach-semana-experimental', () => {
  beforeEach(() => {
    ctx.banco.semear(A('stronix_aulas', 'r1'), { leadId: 'bia', scheduledFor: br(SEG, '08:00'), modality: 'Pilates', status: 'agendada', professorId: 'p2', professorIds: ['p2', 'p1'] });
  });
  it('guarda o recado, aparece na semana e não mexe no desfecho nem no lead', async () => {
    const antes = ler('stronix_leads', 'bia');
    expect((await chamar('experimental', { id: 'r1', veio: true, como: ' Gostou, quer de manhã. ' })).status).toBe(200);
    expect(ler('stronix_aulas', 'r1')).toMatchObject({ status: 'agendada', professorDiz: { veio: true, como: 'Gostou, quer de manhã.', porNome: 'Rafael' } });
    expect(ler('stronix_leads', 'bia')).toEqual(antes);
    expect(linhas()).toEqual(['Recado da aula experimental de 28/12 às 08:00: veio. Gostou, quer de manhã.']);
  });
  it('recusa a de outro professor, a que não começou e a de mais de 7 dias', async () => {
    ctx.banco.semear(A('stronix_aulas', 'r2'), { leadId: 'bia', scheduledFor: br(SEG, '08:00'), status: 'agendada', professorId: 'p2' });
    ctx.banco.semear(A('stronix_aulas', 'r3'), { leadId: 'bia', scheduledFor: br(SEG, '10:00'), status: 'agendada', professorId: 'p1' });
    ctx.banco.semear(A('stronix_aulas', 'r4'), { leadId: 'bia', scheduledFor: br('2026-12-10', '10:00'), status: 'agendada', professorId: 'p1' });
    expect((await chamar('experimental', { id: 'r2', veio: true })).corpo.error).toBe('de_outro');
    expect((await chamar('experimental', { id: 'r3', veio: true })).corpo.error).toBe('nao_comecou');
    expect((await chamar('experimental', { id: 'r4', veio: true })).corpo.error).toBe('antiga');
    expect((await chamar('experimental', { id: 'nada', veio: true })).status).toBe(404);
    expect((await chamar('experimental', { id: 'r1' })).status).toBe(400);
  });
});
