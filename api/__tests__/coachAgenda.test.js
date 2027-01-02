import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A agenda do aluno pelo app do STRONIX Coach (coach-agenda*), com o Firestore
// trocado pelo banco em memória da catraca (ver _catracaBanco.js).
const ctx = vi.hoisted(() => ({ banco: null, limite: { ok: true, chamadas: [] } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return {
    adminDb: ctx.banco.adminDb,
    admin: ctx.banco.admin,
    adminAuth: { getUser: async () => ({ email: 'gestor@academia.com' }) },
    verifyRequest: async () => null,
  };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => false }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ pode: false, gestor: false, membro: null }) }));
vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (chave) => {
    ctx.limite.chamadas.push(chave);
    return ctx.limite.ok ? { ok: true } : { ok: false, retryAfterMs: 1000 };
  },
}));

const { handleCoach } = await import('../_coach.js');
const { generateCoachKey } = await import('../_coachKey.js');
const { PELO_APP } = await import('../_coachAgenda.js');
const { nomeCurto } = await import('../_coachAgendaRegras.js');
const { CHAVES_AULA } = await import('../../src/lib/agenda/chavesDaAgenda.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const AULA = (chave) => A('stronix_agenda_aulas', chave);
const { key: CHAVE, keyHash } = generateCoachKey();

// Segunda, 07/12/2026, 09:00 em Brasília. A aula de quinta (10/12, 18:00) já
// abriu o check-in (3 dias antes); a da segunda seguinte ainda não.
const SEG = '2026-12-07';
const QUI = '2026-12-10';
const K_QUI = `g1_${QUI}_1800`;
const K_PROX = 'g1_2026-12-14_0700';
const br = (dia, hora = '00:00') => new Date(`${dia}T${hora}:00-03:00`);

async function chamar(action, corpo = {}, { chave = CHAVE, tenantId = ACAD } = {}) {
  const req = { method: 'POST', headers: chave ? { 'x-coach-key': chave } : {}, body: { action, tenant: tenantId, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCoach(req, res);
  return saida;
}
const ver = (leadId = 'ana', extra = {}) => chamar('coach-agenda', { leadId, ...extra });
const marcar = (leadId, chave = K_QUI) => chamar('coach-agenda-marcar', { leadId, chave });
const cancelar = (leadId, chave = K_QUI, extra = {}) => chamar('coach-agenda-cancelar', { leadId, chave, ...extra });
const fila = (leadId, entrar, chave = K_QUI) => chamar('coach-agenda-fila', { leadId, chave, entrar });

const contrato = (leadId, planId = 'move', extra = {}) => ({
  leadId, planId, status: 'ativo', startsAt: br('2026-11-01'), endsAt: br('2027-11-01'), ...extra,
});
const reserva = (leadId, nome, extra = {}) => ({ leadId, nome, contractId: `c-${leadId}`, origem: 'checkin', status: 'marcada', marcadaEm: 'x', porUid: 'u0', ...extra });
function semearAula(chave, dia, inicio, reservas, extra = {}) {
  ctx.banco.semear(AULA(chave), {
    tenantId: ACAD, gradeId: 'g1', horarioId: chave.endsWith('0700') ? 'h2' : 'h1', modalidadeId: 'func', unitId: null,
    professorId: 'p1', professorName: 'Heloísa', dia, inicio, duracaoMin: 60, vagas: 2, status: 'aberta',
    reservas, ocupadas: reservas.length, fila: [], alunoIds: reservas.map((r) => r.leadId), ...extra,
  });
}

function semearBase() {
  ctx.banco.semear('tenants/acad', {
    status: 'active', modules: ['faltosos'], integrations: { coach: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } },
  });
  for (const [id, name] of [['ana', 'ana souza'], ['bia', 'Beatriz Lima'], ['caio', 'Caio'], ['dani', 'Daniela Reis']]) {
    ctx.banco.semear(A('stronix_leads', id), { name, lifecycleBucket: 'cliente', whatsapp: '41999990000' });
  }
  ctx.banco.semear(A('stronix_planos', 'move'), {
    name: 'Move', modalityIds: ['func'], agenda: { func: { aulasSemana: 2, reposicoes: { quantidade: 1, periodo: 'mes' } } },
  });
  ctx.banco.semear(A('stronix_planos', 'flow'), { name: 'Flow', modalityIds: ['pil'], agenda: { pil: { aulasSemana: 2, noApp: false } } });
  ctx.banco.semear(A('stronix_modalities', 'func'), { name: 'Funcional' });
  ctx.banco.semear(A('stronix_modalities', 'pil'), { name: 'Pilates' });
  ctx.banco.semear(A('stronix_grades', 'g1'), {
    name: 'Funcional noite', modalidadeId: 'func', ativo: true, professorId: 'p1', professorName: 'Heloísa',
    horarios: [{ id: 'h1', diaSemana: 4, inicio: '18:00', duracaoMin: 60, vagas: 2 }, { id: 'h2', diaSemana: 1, inicio: '07:00', duracaoMin: 60, vagas: 2 }],
  });
  ctx.banco.semear(A('stronix_grades', 'g2'), {
    name: 'Pilates', modalidadeId: 'pil', ativo: true, horarios: [{ id: 'hp', diaSemana: 3, inicio: '08:00', duracaoMin: 50, vagas: 4 }],
  });
  ctx.banco.semear(A('stronix_contratos', 'c-ana'), contrato('ana'));
  ctx.banco.semear(A('stronix_contratos', 'c-bia'), contrato('bia'));
  ctx.banco.semear(A('stronix_contratos', 'c-caio'), contrato('caio'));
}

beforeEach(() => {
  ctx.banco.limpar();
  ctx.limite = { ok: true, chamadas: [] };
  semearBase();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(br(SEG, '09:00'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('autenticação e entrada', () => {
  it('chave errada responde igual à coach-alunos', async () => {
    const r = await chamar('coach-agenda', { leadId: 'ana' }, { chave: generateCoachKey().key });
    expect(r).toMatchObject({ status: 401, corpo: { error: 'credencial_invalida' } });
  });

  it('leadId fora do formato é 400; aluno que não existe é 404', async () => {
    expect((await ver('a/b')).corpo).toMatchObject({ error: 'dados_invalidos', field: 'leadId' });
    expect((await ver('ninguem')).status).toBe(404);
  });

  it('limite por hora responde 429, com chave da academia e do aluno', async () => {
    ctx.limite.ok = false;
    expect((await ver()).status).toBe(429);
    expect(ctx.limite.chamadas).toEqual(['coach-agenda:acad', 'coach-agenda:acad:ana']);
  });

  it('semana fora da agenda é 400', async () => {
    expect((await ver('ana', { semana: '2027-06-01' })).corpo).toMatchObject({ field: 'semana' });
    expect((await ver('ana', { semana: 'ontem' })).corpo).toMatchObject({ field: 'semana' });
  });
});

describe('coach-agenda: a semana do aluno', () => {
  it('mostra só a grade da modalidade do contrato, com o que dá para fazer', async () => {
    semearAula(K_QUI, QUI, '18:00', [reserva('bia', 'Beatriz Lima')]);
    const r = await ver();
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ hoje: SEG, semana: SEG });
    expect(r.corpo.aulas.map((a) => a.chave)).toEqual([`g1_${SEG}_0700`, K_QUI]);
    const qui = r.corpo.aulas[1];
    expect(qui).toMatchObject({
      modalidade: { id: 'func', nome: 'Funcional' }, professor: 'Heloísa', vagas: 2, ocupadas: 1, livres: 1,
      eu: null, colegas: ['Beatriz L.'], acao: { tipo: 'marcar', pode: true, origem: 'checkin', texto: '0 de 2 nesta semana' },
    });
    expect(qui.prazos.cancelaAte).toBe(br(QUI, '17:50').toISOString());
    // A aula de hoje às 7h já passou.
    expect(r.corpo.aulas[0].acao).toMatchObject({ tipo: null, motivo: 'comecou', texto: 'Esta aula já aconteceu.' });
    expect(r.corpo.modalidades).toEqual([{
      id: 'func', nome: 'Funcional', aulasPorSemana: 2, usadasNaSemana: 0, marcaPeloApp: true,
      reposicao: { creditos: 0, proximo: null, texto: expect.stringContaining('0 créditos') },
    }]);
  });

  it('nunca manda o id nem o telefone dos colegas', async () => {
    semearAula(K_QUI, QUI, '18:00', [reserva('bia', 'Beatriz Lima'), reserva('caio', 'Caio')]);
    const texto = JSON.stringify((await ver()).corpo);
    expect(texto).not.toContain('bia');
    expect(texto).not.toContain('caio');
    expect(texto).not.toContain('41999990000');
    expect(texto).toContain('Caio');
  });

  it('a grade "aparece para todos" mostra a aula a quem não tem a modalidade, sem deixar marcar', async () => {
    ctx.banco.semear(A('stronix_grades', 'g2'), { ...ctx.banco.ler(A('stronix_grades', 'g2')), apareceNoApp: 'todos' });
    const pil = (await ver()).corpo.aulas.find((a) => a.modalidade.id === 'pil');
    expect(pil.acao).toMatchObject({ tipo: null, pode: false, texto: 'O contrato não tem Pilates' });
  });

  it('o contrato que não deixa marcar pelo app manda à recepção', async () => {
    ctx.banco.semear(A('stronix_contratos', 'c-ana2'), contrato('ana', 'flow'));
    const pil = (await ver()).corpo.aulas.find((a) => a.modalidade.id === 'pil');
    expect(pil.acao).toMatchObject({ tipo: null, motivo: 'so-recepcao' });
    expect((await marcar('ana', 'g2_2026-12-09_0800')).corpo.error).toBe('so-recepcao');
  });

  it('o check-in que ainda não abriu barra o aluno', async () => {
    const r = await ver('ana', { semana: '2026-12-14' });
    expect(r.corpo.aulas[0].acao).toMatchObject({ motivo: 'ainda-nao-abriu', texto: 'As marcações desta aula abrem em 11/12.' });
    const m = await marcar('ana', K_PROX);
    expect(m).toMatchObject({ status: 409, corpo: { error: 'ainda-nao-abriu' } });
    expect(ctx.banco.ler(AULA(K_PROX))).toBeUndefined();
  });

  it('as próximas aulas do aluno vêm com o fixo e a marcada', async () => {
    ctx.banco.semear(A('stronix_agenda_fixos', 'g1_h2'), {
      gradeId: 'g1', horarioId: 'h2', modalidadeId: 'func', alunos: [{ leadId: 'ana', nome: 'Ana', desde: '2026-12-01' }], alunoIds: ['ana'],
    });
    semearAula(K_QUI, QUI, '18:00', [reserva('ana', 'Ana Souza')]);
    const r = await ver();
    expect(r.corpo.proximas.map((a) => [a.dia, a.inicio, a.origem])).toEqual([
      [QUI, '18:00', 'checkin'], ['2026-12-14', '07:00', 'fixo'],
    ]);
  });
});

describe('coach-agenda-marcar', () => {
  it('grava a reserva pelo app com a mesma conta da equipe', async () => {
    const r = await marcar('ana');
    expect(r).toMatchObject({ status: 200, corpo: { ok: true, origem: 'checkin', aula: { chave: K_QUI, dia: QUI, inicio: '18:00' } } });
    const d = ctx.banco.ler(AULA(K_QUI));
    expect(d.reservas).toEqual([expect.objectContaining({
      leadId: 'ana', nome: 'ana souza', contractId: 'c-ana', origem: 'checkin', status: 'marcada', porUid: PELO_APP, via: 'app',
    })]);
    expect(d).toMatchObject({ ocupadas: 1, alunoIds: ['ana'], atualizadoPorId: PELO_APP, tenantId: ACAD, vagas: 2, status: 'aberta' });
    for (const k of Object.keys(d)) expect(CHAVES_AULA).toContain(k);
    const visto = (await ver()).corpo.aulas.find((a) => a.chave === K_QUI);
    expect(visto).toMatchObject({ eu: { situacao: 'marcada', origem: 'checkin' }, acao: { tipo: 'cancelar', noPrazo: true } });
  });

  it('chave fora do formato é 400; aula que o aluno não vê é 404', async () => {
    expect((await marcar('ana', 'xx')).corpo).toMatchObject({ field: 'chave' });
    expect((await marcar('ana', 'g2_2026-12-09_0800')).status).toBe(404);
    expect((await marcar('ana', 'g9_2026-12-10_1800')).status).toBe(404);
  });

  it('lotada recusa e oferece a fila', async () => {
    semearAula(K_QUI, QUI, '18:00', [reserva('bia', 'Beatriz Lima'), reserva('caio', 'Caio')]);
    expect((await marcar('ana')).corpo).toMatchObject({ error: 'lotada', message: expect.stringContaining('Entre na fila') });
    const visto = (await ver()).corpo.aulas.find((a) => a.chave === K_QUI);
    expect(visto.acao).toMatchObject({ tipo: 'fila', pode: true });
  });

  it('a vaga de quem está trancado é liberada para o aluno', async () => {
    ctx.banco.semear(A('stronix_contratos', 'c-dani'), contrato('dani', 'move', { status: 'trancado', pausedAt: br('2026-12-01') }));
    semearAula(K_QUI, QUI, '18:00', [reserva('bia', 'Beatriz Lima'), reserva('dani', 'Daniela Reis')]);
    expect((await marcar('ana')).status).toBe(200);
    const d = ctx.banco.ler(AULA(K_QUI));
    expect(d.reservas.find((r) => r.leadId === 'dani')).toMatchObject({ status: 'cancelada', canceladaComo: 'trancado', canceladaNoPrazo: null });
    expect(d.ocupadas).toBe(2);
  });

  // Bug do review de 12/12/2026: a reserva de quem está trancado no dia não
  // ocupa vaga e pode ir para outro aluno, mas aparecia como "Sua aula".
  it('a reserva de quem está trancado não aparece como aula dele', async () => {
    ctx.banco.semear(A('stronix_contratos', 'c-dani'), contrato('dani', 'move', { status: 'trancado', pausedAt: br('2026-12-01') }));
    semearAula(K_QUI, QUI, '18:00', [reserva('dani', 'Daniela Reis')]);
    const visto = (await ver('dani')).corpo.aulas.find((a) => a.chave === K_QUI);
    expect(visto.eu).toBeNull();
    expect(visto.acao).toMatchObject({ tipo: null, motivo: 'trancado', texto: expect.stringContaining('trancado') });
    expect((await cancelar('dani')).corpo).toMatchObject({ error: 'trancado' });
  });

  it('no limite da semana e sem crédito, recusa: o aluno não tem exceção', async () => {
    semearAula(`g1_${QUI}_1800`, QUI, '18:00', []);
    ctx.banco.semear(A('stronix_grades', 'g1'), {
      ...ctx.banco.ler(A('stronix_grades', 'g1')),
      horarios: [
        { id: 'h1', diaSemana: 4, inicio: '18:00', duracaoMin: 60, vagas: 2 },
        { id: 'h3', diaSemana: 2, inicio: '18:00', duracaoMin: 60, vagas: 2 },
        { id: 'h4', diaSemana: 3, inicio: '18:00', duracaoMin: 60, vagas: 2 },
      ],
    });
    expect((await marcar('ana', 'g1_2026-12-08_1800')).status).toBe(200);
    expect((await marcar('ana', 'g1_2026-12-09_1800')).status).toBe(200);
    const r = await marcar('ana');
    expect(r).toMatchObject({ status: 409, corpo: { error: 'sem-credito' } });
    expect(r.corpo.message).toContain('Já fez 2 de 2 nesta semana');
  });

  // Regra do Johnny de 12/12/2026 ("não tem como ele estar em dois horários"),
  // depois da caça de cenários: o aluno marcava duas aulas que se cruzam.
  it('marcado às 18:00, não marca outra aula que cruza o horário, nem entra na fila dela', async () => {
    ctx.banco.semear(A('stronix_grades', 'g3'), {
      name: 'Funcional 2', modalidadeId: 'func', ativo: true, professorId: 'p1', professorName: 'Heloísa',
      horarios: [{ id: 'hx', diaSemana: 4, inicio: '18:30', duracaoMin: 60, vagas: 1 }],
    });
    const K_X = `g3_${QUI}_1830`;
    expect((await marcar('ana')).status).toBe(200);
    const visto = (await ver()).corpo.aulas.find((a) => a.chave === K_X);
    expect(visto.acao).toMatchObject({ pode: false, motivo: 'mesmo-horario', texto: expect.stringContaining('das 18:00, no mesmo horário') });
    expect((await marcar('ana', K_X))).toMatchObject({ status: 409, corpo: { error: 'mesmo-horario' } });
    // Lotada, a fila também não é oferecida.
    expect((await marcar('bia', K_X)).status).toBe(200);
    expect((await ver()).corpo.aulas.find((a) => a.chave === K_X).acao).toMatchObject({ pode: false, motivo: 'mesmo-horario' });
    expect((await fila('ana', true, K_X)).status).toBe(409);
    // Cancelou a das 18:00: a das 18:30 volta a valer (aqui, a fila).
    expect((await cancelar('ana')).status).toBe(200);
    expect((await ver()).corpo.aulas.find((a) => a.chave === K_X).acao).toMatchObject({ tipo: 'fila', pode: true });
  });

  it('com o crédito do cancelamento no prazo, entra como reposição', async () => {
    // Cancelou no prazo a aula da semana passada: nasce 1 crédito (1 por mês no plano).
    ctx.banco.semear(AULA('g1_2026-12-03_1800'), {
      gradeId: 'g1', horarioId: 'h1', modalidadeId: 'func', dia: '2026-12-03', inicio: '18:00', vagas: 2, status: 'aberta',
      reservas: [reserva('ana', 'Ana', { status: 'cancelada', canceladaNoPrazo: true })], fila: [], alunoIds: ['ana'],
    });
    ctx.banco.semear(A('stronix_grades', 'g1'), {
      ...ctx.banco.ler(A('stronix_grades', 'g1')),
      horarios: [
        { id: 'h1', diaSemana: 4, inicio: '18:00', duracaoMin: 60, vagas: 2 },
        { id: 'h3', diaSemana: 2, inicio: '18:00', duracaoMin: 60, vagas: 2 },
        { id: 'h4', diaSemana: 3, inicio: '18:00', duracaoMin: 60, vagas: 2 },
      ],
    });
    await marcar('ana', 'g1_2026-12-08_1800');
    await marcar('ana', 'g1_2026-12-09_1800');
    const r = await marcar('ana');
    expect(r.corpo).toMatchObject({ ok: true, origem: 'reposicao' });
    expect(ctx.banco.ler(AULA(K_QUI)).reservas[0]).toMatchObject({ origem: 'reposicao', creditoUsado: 'aluno' });
  });

  it('as marcações fecham 5 minutos antes', async () => {
    vi.setSystemTime(br(QUI, '17:56'));
    expect((await marcar('ana')).corpo.error).toBe('fechou');
  });

  it('aula cancelada pela academia não aceita nada', async () => {
    semearAula(K_QUI, QUI, '18:00', [], { status: 'cancelada', canceladaMotivo: 'Feriado' });
    ctx.banco.semear(AULA(K_QUI), { ...ctx.banco.ler(AULA(K_QUI)), reservas: [reserva('ana', 'Ana', { status: 'cancelada', creditoDaAcademia: true })], alunoIds: ['ana'] });
    const visto = (await ver()).corpo.aulas.find((a) => a.chave === K_QUI);
    expect(visto).toMatchObject({ status: 'cancelada', motivoDoCancelamento: 'Feriado', eu: { situacao: 'cancelada-pela-academia' } });
    expect((await marcar('ana')).corpo.error).toBe('cancelada');
  });
});

describe('coach-agenda-cancelar', () => {
  it('no prazo cancela e devolve a vaga, contando como no prazo', async () => {
    await marcar('ana');
    const r = await cancelar('ana');
    expect(r.corpo).toMatchObject({ ok: true, noPrazo: true, subiu: null });
    expect(ctx.banco.ler(AULA(K_QUI)).reservas[0]).toMatchObject({ status: 'cancelada', canceladaNoPrazo: true, canceladaVia: 'app', canceladaPorUid: PELO_APP });
  });

  it('fora do prazo pede a confirmação e então conta como feita', async () => {
    await marcar('ana');
    vi.setSystemTime(br(QUI, '17:55'));
    const sem = await cancelar('ana');
    expect(sem).toMatchObject({ status: 409, corpo: { error: 'fora_do_prazo' } });
    expect(sem.corpo.message).toContain('a aula conta como feita e não gera reposição');
    expect(ctx.banco.ler(AULA(K_QUI)).reservas[0].status).toBe('marcada');
    const com = await cancelar('ana', K_QUI, { foraDoPrazo: true });
    expect(com.corpo).toMatchObject({ ok: true, noPrazo: false });
    expect(ctx.banco.ler(AULA(K_QUI)).reservas[0]).toMatchObject({ status: 'cancelada', canceladaNoPrazo: false });
  });

  it('a aula que começou não cancela pelo app', async () => {
    await marcar('ana');
    vi.setSystemTime(br(QUI, '18:01'));
    expect((await cancelar('ana', K_QUI, { foraDoPrazo: true })).corpo).toMatchObject({ error: 'comecou', message: 'Esta aula já começou.' });
  });

  it('quem não está na aula recebe a recusa', async () => {
    expect((await cancelar('ana')).corpo).toMatchObject({ error: 'nao_marcado', message: 'Você já não estava nesta aula.' });
  });

  it('o fixo cancela só o dia', async () => {
    ctx.banco.semear(A('stronix_agenda_fixos', 'g1_h1'), {
      gradeId: 'g1', horarioId: 'h1', modalidadeId: 'func', alunos: [{ leadId: 'ana', nome: 'Ana', desde: '2026-12-01' }], alunoIds: ['ana'],
    });
    expect((await cancelar('ana')).corpo.ok).toBe(true);
    expect(ctx.banco.ler(AULA(K_QUI)).reservas[0]).toMatchObject({ leadId: 'ana', origem: 'fixo', status: 'cancelada' });
    expect(ctx.banco.ler(A('stronix_agenda_fixos', 'g1_h1')).alunos).toHaveLength(1);
    const outra = (await ver()).corpo.proximas.find((a) => a.dia === '2026-12-17');
    expect(outra).toMatchObject({ origem: 'fixo' });
  });
});

describe('fila', () => {
  it('entra na fila da lotada, sobe sozinho quando alguém cancela e o Coach sabe quem subiu', async () => {
    semearAula(K_QUI, QUI, '18:00', [reserva('bia', 'Beatriz Lima'), reserva('caio', 'Caio')]);
    const entrou = await fila('ana', true);
    expect(entrou.corpo).toMatchObject({ ok: true, naFila: true });
    expect(ctx.banco.ler(AULA(K_QUI)).fila).toEqual([expect.objectContaining({ leadId: 'ana', nome: 'ana souza', via: 'app', porUid: PELO_APP })]);
    expect((await ver()).corpo.aulas.find((a) => a.chave === K_QUI)).toMatchObject({ eu: { situacao: 'fila', posicao: 1 }, acao: { tipo: 'sair-da-fila' } });

    const r = await cancelar('bia');
    expect(r.corpo).toMatchObject({ ok: true, subiu: { leadId: 'ana' } });
    const d = ctx.banco.ler(AULA(K_QUI));
    expect(d.fila).toEqual([]);
    expect(d.reservas.find((x) => x.leadId === 'ana')).toMatchObject({ status: 'marcada', daFila: true, contractId: 'c-ana' });
  });

  it('com vaga, a fila recusa e manda marcar', async () => {
    expect((await fila('ana', true)).corpo).toMatchObject({ error: 'tem_vaga', message: 'Abriu uma vaga. Marque a aula direto.' });
  });

  it('sai da fila; sem estar nela, recusa', async () => {
    semearAula(K_QUI, QUI, '18:00', [reserva('bia', 'Beatriz Lima'), reserva('caio', 'Caio')]);
    await fila('ana', true);
    expect((await fila('ana', false)).corpo).toMatchObject({ ok: true, naFila: false });
    expect(ctx.banco.ler(AULA(K_QUI)).fila).toEqual([]);
    expect((await fila('ana', false)).corpo).toMatchObject({ error: 'nao_na_fila' });
  });

  // Bug do review de 12/12/2026: com vaga aberta sem ninguém subir (vagas
  // aumentadas na grade), quem estava na fila só via "Sair da fila" e quem
  // nem estava nela marcava na frente.
  it('na fila e com vaga aberta sem promoção, o aluno marca direto', async () => {
    const fila0 = [{ leadId: 'ana', nome: 'ana souza', entrouEm: 'x', porUid: PELO_APP }];
    semearAula(K_QUI, QUI, '18:00', [reserva('bia', 'Beatriz Lima'), reserva('caio', 'Caio')], { fila: fila0 });
    const g = ctx.banco.ler(A('stronix_grades', 'g1'));
    ctx.banco.semear(A('stronix_grades', 'g1'), { ...g, horarios: g.horarios.map((h) => (h.id === 'h1' ? { ...h, vagas: 3 } : h)) });
    const visto = (await ver()).corpo.aulas.find((a) => a.chave === K_QUI);
    expect(visto).toMatchObject({ livres: 1, eu: { situacao: 'fila', posicao: 1 }, acao: { tipo: 'marcar', pode: true } });
    expect((await marcar('ana')).status).toBe(200);
    const d = ctx.banco.ler(AULA(K_QUI));
    expect(d.fila).toEqual([]);
    expect(d.reservas.find((r) => r.leadId === 'ana')).toMatchObject({ status: 'marcada' });
  });

  // Bug do review de 12/12/2026: a fila da aula que fechou sem vaga (ou que
  // começou) continuava "Na fila" com o botão Sair, em Minhas aulas e no Hoje.
  it('a fila que fechou sem vaga some da tela do aluno', async () => {
    const fila0 = [{ leadId: 'ana', nome: 'ana souza', entrouEm: 'x', porUid: PELO_APP }];
    semearAula(K_QUI, QUI, '18:00', [reserva('bia', 'Beatriz Lima'), reserva('caio', 'Caio')], { fila: fila0 });
    vi.setSystemTime(br(QUI, '17:40'));
    const visto = (await ver()).corpo.aulas.find((a) => a.chave === K_QUI);
    expect(visto.eu).toBeNull();
    expect(visto.acao).toMatchObject({ tipo: null, motivo: 'fila-fechada' });
    expect((await fila('ana', false)).corpo).toMatchObject({ error: 'fila-fechada' });
    vi.setSystemTime(br(QUI, '18:10'));
    const depois = (await ver()).corpo.aulas.find((a) => a.chave === K_QUI);
    expect(depois.eu).toBeNull();
    expect(depois.acao).toMatchObject({ motivo: 'comecou' });
  });

  // Bug da caça de 12/12/2026: quem entrou na fila e depois chegou ao limite
  // da semana (subiu em outra fila ou marcou outra aula) continuava vendo
  // "Você é o 1º da fila, entra sozinho", e a vaga que abria ia para outro.
  it('na fila e já no limite da semana sem crédito, o aluno é avisado que não sobe', async () => {
    const g = ctx.banco.ler(A('stronix_grades', 'g1'));
    ctx.banco.semear(A('stronix_grades', 'g1'), { ...g, horarios: [...g.horarios, { id: 'h3', diaSemana: 2, inicio: '18:00', duracaoMin: 60, vagas: 2 }] });
    semearAula('g1_2026-12-07_0700', SEG, '07:00', [reserva('ana', 'Ana Souza')]);
    semearAula('g1_2026-12-08_1800', '2026-12-08', '18:00', [reserva('ana', 'Ana Souza')], { horarioId: 'h3' });
    const fila0 = [{ leadId: 'ana', nome: 'ana souza', entrouEm: 'x', porUid: PELO_APP }];
    semearAula(K_QUI, QUI, '18:00', [reserva('bia', 'Beatriz Lima'), reserva('caio', 'Caio')], { fila: fila0 });
    const visto = (await ver()).corpo.aulas.find((a) => a.chave === K_QUI);
    expect(visto.eu).toMatchObject({ situacao: 'fila', posicao: 1 });
    expect(visto.acao).toMatchObject({ tipo: 'sair-da-fila', pode: true, naoSobe: true, motivo: 'sem-credito' });
    expect(visto.acao.texto).toMatch(/não sobe/);
    // e quem cabe continua com a fila de sempre
    const r = await cancelar('bia');
    expect(r.corpo.subiu).toBeNull();
  });

  it('entrar sem dizer se entra ou sai é 400', async () => {
    expect((await chamar('coach-agenda-fila', { leadId: 'ana', chave: K_QUI })).corpo).toMatchObject({ field: 'entrar' });
  });
});

describe('nomeCurto', () => {
  it('primeiro nome e a inicial do último', () => {
    expect(nomeCurto(' ana  maria souza ')).toBe('Ana S.');
    expect(nomeCurto('Caio')).toBe('Caio');
    expect(nomeCurto('')).toBeNull();
  });
});

describe('o bloqueio por inadimplência (Johnny, 24/12/2026)', () => {
  const devendo = (over = {}) => {
    ctx.banco.semear(A('stronix_titulos', 't1'), { leadId: 'ana', status: 'aberto', vencimento: '2026-11-25', valorCentavos: 100 });
    ctx.banco.semear(A('stronix_config', 'financeiro'), { bloqueio: { ligado: true, dias: 5, ...over } });
  };
  const daQuinta = (r) => r.corpo.aulas.find((a) => a.chave === K_QUI);

  it('quem deve além da folga não marca nem entra na fila, e a tela diz por quê', async () => {
    devendo();
    expect(JSON.stringify(daQuinta(await ver()))).toContain('bloqueado');
    const r = await marcar('ana');
    expect(r.status).toBe(409);
    expect(r.corpo.message).toMatch(/parcela/i);
    semearAula(K_QUI, QUI, '18:00', [reserva('bia', 'Beatriz'), reserva('caio', 'Caio')]);
    expect((await fila('ana', true)).status).toBe(409);
    expect((await marcar('dani')).corpo.message).not.toMatch(/parcela/i);
  });

  it('quem já estava marcado continua podendo cancelar', async () => {
    devendo();
    semearAula(K_QUI, QUI, '18:00', [reserva('ana', 'Ana')]);
    expect((await cancelar('ana')).status).toBe(200);
  });

  it('pago, liberado ou com o bloqueio fora do app, marca normal', async () => {
    devendo({ app: false });
    expect((await marcar('ana')).status).toBe(200);
    ctx.banco.semear(A('stronix_config', 'financeiro'), { bloqueio: { ligado: true, dias: 5 } });
    ctx.banco.semear(A('stronix_titulos', 't1'), { leadId: 'ana', status: 'pago', vencimento: '2026-11-25' });
    expect((await marcar('ana', K_QUI)).corpo.message ?? '').not.toMatch(/parcela/i);
  });
});
