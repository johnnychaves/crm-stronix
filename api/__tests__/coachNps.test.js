import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A pesquisa de NPS no app do aluno (coach-nps*), com o Firestore trocado pelo
// banco em memória da catraca (ver _catracaBanco.js).
const ctx = vi.hoisted(() => ({ banco: null, limite: { ok: true, chamadas: [] } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => null };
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
const { avisoDevido, AVISO_PRAZO_MS } = await import('../_coachNps.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
const AGORA = new Date('2027-06-10T12:00:00-03:00');
const DIA = 864e5;
const doc = (nome, id) => ctx.banco.ler(A(nome, id));
const por = (nome, id, d) => ctx.banco.semear(A(nome, id), d);
const contrato = (leadId, over = {}) => ({
  leadId, planId: 'move', status: 'ativo', value: 2388,
  startsAt: new Date(AGORA - 30 * DIA), endsAt: new Date(AGORA.getTime() + 300 * DIA), createdAt: new Date(AGORA - 30 * DIA), ...over,
});

async function chamar(action, corpo = {}, chave = CHAVE) {
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCoach({ method: 'POST', headers: { 'x-coach-key': chave }, body: { action, tenant: ACAD, ...corpo } }, res);
  return saida;
}
const ver = (leadId = 'ana') => chamar('coach-nps', { leadId });
// Como o app: diz de quem é a nota (só a Bia não tem professor).
const responder = (leadId, notas, extra = {}) => chamar('coach-nps-responder', { leadId, pesquisaId: 'jun', professorId: leadId === 'bia' ? null : 'p1', notas, ...extra });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
  ctx.banco.limpar();
  ctx.limite = { ok: true, chamadas: [] };
  ctx.banco.semear(`tenants/${ACAD}`, {
    displayName: 'STRONIX Academia', modules: ['faltosos'], settings: { logoUrl: 'https://x/logo.png' },
    integrations: { coach: { keyHash, revokedAt: null } },
  });
  por('stronix_professores', 'p1', { nome: 'Camila Rocha', tratamento: 'professora', modalidadeIds: ['func'], photoUrl: 'https://x/c.jpg' });
  por('stronix_modalities', 'func', { name: 'Funcional' });
  por('stronix_planos', 'move', { name: 'Move', modalityIds: ['func'] });
  por('stronix_nps_pesquisas', 'jun', {
    nome: 'Junho', situacao: 'aberta', inicio: '2027-06-01', fim: '2027-06-20',
    perguntas: [{ id: 'p1', texto: 'De 0 a 10, como você avalia o atendimento de [professor]?', principal: true }],
    perguntaAcademia: 'E a academia?', turmas: { p1: 20 }, semProfessor: 3,
  });
  por('stronix_config', 'pesquisas', { ligada: true });
  por('stronix_leads', 'ana', { name: 'Ana Lima', professorId: 'p1', lifecycleBucket: 'cliente' });
  por('stronix_contratos', 'c-ana', contrato('ana'));
  por('stronix_leads', 'bia', { name: 'Bia Reis', lifecycleBucket: 'cliente' });
  por('stronix_contratos', 'c-bia', contrato('bia'));
});
afterEach(() => vi.useRealTimers());

describe('as Pesquisas desligadas na Loja', () => {
  it('a pesquisa sai do app, não recebe nota nem gasta o aviso, e volta quando religa', async () => {
    por('stronix_config', 'pesquisas', { ligada: false });
    expect((await ver()).corpo.pesquisa).toBe(null);
    expect((await responder('ana', { p1: 9, academia: 9 })).corpo.error).toBe('fechada');
    expect((await chamar('coach-nps-avisos')).corpo.avisos).toEqual([]);
    por('stronix_config', 'pesquisas', { ligada: true });
    expect((await ver()).corpo.pesquisa.id).toBe('jun');
    expect((await chamar('coach-nps-avisos')).corpo.avisos).toHaveLength(1);
  });
});

describe('coach-nps', () => {
  it('entrega a pesquisa com o nome da professora na pergunta e a da academia por último', async () => {
    expect(await ver()).toEqual({
      status: 200,
      corpo: {
        pesquisa: {
          id: 'jun',
          fim: '2027-06-20',
          perguntas: [
            { id: 'p1', texto: 'De 0 a 10, como você avalia o atendimento da professora Camila?', tipo: 'professor' },
            { id: 'academia', texto: 'E a academia?', tipo: 'academia' },
          ],
          professor: { id: 'p1', nome: 'Camila Rocha', photoUrl: 'https://x/c.jpg' },
          academia: { nome: 'STRONIX Academia', logoUrl: 'https://x/logo.png' },
        },
      },
    });
  });

  it('quem não tem professor recebe só a pergunta da academia', async () => {
    const { corpo } = await ver('bia');
    expect(corpo.pesquisa.professor).toBeNull();
    expect(corpo.pesquisa.perguntas.map((q) => q.id)).toEqual(['academia']);
  });

  it('sem pesquisa hoje, contrato vencido ou já respondida: nada a mostrar', async () => {
    por('stronix_contratos', 'c-bia', contrato('bia', { endsAt: new Date(AGORA - DIA) }));
    expect((await ver('bia')).corpo).toEqual({ pesquisa: null });
    await responder('ana', { p1: 9, academia: 9 });
    expect((await ver()).corpo).toEqual({ pesquisa: null, respondida: true });
    vi.setSystemTime(new Date('2027-06-21T10:00:00-03:00'));
    expect((await ver()).corpo).toEqual({ pesquisa: null });
  });

  it('chave errada, aluno que não existe e limite', async () => {
    expect((await chamar('coach-nps', { leadId: 'ana' }, 'sck_x')).status).toBe(401);
    expect((await ver('sumiu')).status).toBe(404);
    expect((await ver('a/b')).status).toBe(400);
    ctx.limite.ok = false;
    expect((await ver()).status).toBe(429);
  });
});

describe('coach-nps-responder', () => {
  it('grava uma resposta com o id do link, soma cada nota no total certo e recusa a segunda', async () => {
    expect((await responder('ana', { p1: 10, academia: 6 }, { comentario: ' Muito atenciosa. ' })).status).toBe(201);
    expect(doc('stronix_nps_respostas', 'jun_ana')).toMatchObject({
      professorId: 'p1', leadId: 'ana', nome: 'Ana Lima', notas: { p1: 10 }, notaAcademia: 6, comentario: 'Muito atenciosa.', via: 'app',
    });
    expect(doc('stronix_nps_totais', 'jun_p1')).toMatchObject({ professorId: 'p1', turma: 20, respostas: 1, porPergunta: { p1: { promotores: 1 } } });
    expect(doc('stronix_nps_totais', 'jun_academia')).toMatchObject({ academia: true, respostas: 1, porPergunta: { academia: { detratores: 1 } } });
    expect(await responder('ana', { p1: 0, academia: 0 })).toMatchObject({ status: 409, corpo: { error: 'ja_respondeu' } });
    expect(doc('stronix_nps_totais', 'jun_p1').respostas).toBe(1);
  });

  it('quem não tem professor não mexe em total de professor nenhum', async () => {
    expect((await responder('bia', { p1: 0, academia: 8 })).status).toBe(400);
    expect((await responder('bia', { academia: 8 })).status).toBe(201);
    expect(doc('stronix_nps_respostas', 'jun_bia')).toMatchObject({ professorId: null, notas: {}, notaAcademia: 8 });
    expect(doc('stronix_nps_totais', 'jun_p1')).toBeUndefined();
  });

  // Bug do review de 22/12/2026: as perguntas têm os mesmos ids para todos os
  // professores, e a nota da Camila entrava no total do Bruno.
  it('se o professor mudou com a tela aberta, a nota de um não vai para o outro', async () => {
    por('stronix_professores', 'p2', { nome: 'Bruno Lima', tratamento: 'professor', modalidadeIds: ['func'] });
    por('stronix_nps_pesquisas', 'jun', { ...doc('stronix_nps_pesquisas', 'jun'), turmas: { p1: 20, p2: 15 } });
    por('stronix_leads', 'ana', { name: 'Ana Lima', professorId: 'p2', lifecycleBucket: 'cliente' });
    expect(await responder('ana', { p1: 2, academia: 9 })).toMatchObject({ status: 409, corpo: { error: 'mudou' } });
    expect((await responder('ana', { p1: 2, academia: 9 }, { professorId: undefined })).corpo.error).toBe('mudou');
    expect(doc('stronix_nps_respostas', 'jun_ana')).toBeUndefined();
    expect(doc('stronix_nps_totais', 'jun_p2')).toBeUndefined();
    expect((await ver()).corpo.pesquisa.professor.id).toBe('p2');
    expect((await responder('ana', { p1: 9, academia: 9 }, { professorId: 'p2' })).status).toBe(201);
    expect(doc('stronix_nps_totais', 'jun_p2')).toMatchObject({ professorId: 'p2', respostas: 1 });
  });

  it('pesquisa que fechou, nota fora da régua e comentário longo não gravam', async () => {
    expect((await responder('ana', { p1: 11, academia: 5 })).status).toBe(400);
    expect((await responder('ana', { p1: 9, academia: 5 }, { comentario: 'a'.repeat(501) })).status).toBe(400);
    expect((await responder('ana', { p1: 9, academia: 5 }, { pesquisaId: 'maio' })).corpo.error).toBe('fechada');
    vi.setSystemTime(new Date('2027-06-21T10:00:00-03:00'));
    expect((await responder('ana', { p1: 9, academia: 5 })).corpo.error).toBe('fechada');
    expect(doc('stronix_nps_respostas', 'jun_ana')).toBeUndefined();
  });

  it('o cliente de teste vê a pesquisa, e a resposta dele não é gravada', async () => {
    por('stronix_leads', 'teste', { name: 'Teste', teste: true, professorId: 'p1', lifecycleBucket: 'cliente' });
    por('stronix_contratos', 'c-teste', contrato('teste', { teste: true }));
    expect((await ver('teste')).corpo.pesquisa.id).toBe('jun');
    expect((await responder('teste', { p1: 0, academia: 0 })).status).toBe(201);
    expect(doc('stronix_nps_respostas', 'jun_teste')).toBeUndefined();
    expect(doc('stronix_nps_totais', 'jun_academia')).toBeUndefined();
  });
});

describe('coach-nps-avisos', () => {
  it('avisa na abertura, uma vez só, quem ainda não respondeu', async () => {
    por('stronix_leads', 'ex', { name: 'Ex', lifecycleBucket: 'cliente' });
    await responder('ana', { p1: 9, academia: 9 });
    const { corpo } = await chamar('coach-nps-avisos');
    expect(corpo.academia).toBe('STRONIX Academia');
    expect(corpo.avisos).toHaveLength(1);
    expect(corpo.avisos[0]).toMatchObject({ pesquisaId: 'jun', tipo: 'abertura', leadIds: ['bia'] });
    expect((await chamar('coach-nps-avisos')).corpo.avisos).toEqual([]);
  });

  it('lembra nos 3 últimos dias, uma vez só, com o dia em que termina', async () => {
    await chamar('coach-nps-avisos');
    vi.setSystemTime(new Date('2027-06-17T09:05:00-03:00'));
    const { corpo } = await chamar('coach-nps-avisos');
    expect(corpo.avisos[0]).toMatchObject({ tipo: 'lembrete', leadIds: ['ana', 'bia'] });
    expect(corpo.avisos[0].texto).toContain('20/06');
    expect((await chamar('coach-nps-avisos')).corpo.avisos).toEqual([]);
  });

  // Bug do review de 22/12/2026: com a leitura lenta, o Coach desistia, o aviso
  // ficava marcado como enviado e ninguém recebia.
  it('leitura que passa do tempo do Coach não gasta o aviso', async () => {
    const real = Date.now;
    const lento = vi.spyOn(Date, 'now').mockImplementation(() => real.call(Date) + AVISO_PRAZO_MS + 1);
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await chamar('coach-nps-avisos')).corpo.avisos).toEqual([]);
    expect(doc('stronix_nps_pesquisas', 'jun').avisoAberturaEm).toBeUndefined();
    lento.mockRestore();
    aviso.mockRestore();
    expect((await chamar('coach-nps-avisos')).corpo.avisos).toHaveLength(1);
  });

  it('fora das 9h às 20h não sai, nem o lembrete colado na abertura', () => {
    const p = { fim: '2027-06-20' };
    expect(avisoDevido(p, new Date('2027-06-10T08:59:00-03:00'))).toBeNull();
    expect(avisoDevido(p, new Date('2027-06-10T20:00:00-03:00'))).toBeNull();
    expect(avisoDevido(p, new Date('2027-06-10T19:59:00-03:00'))).toBe('abertura');
    const avisada = (dia) => ({ ...p, avisoAberturaEm: new Date(`${dia}T09:00:00-03:00`) });
    expect(avisoDevido(avisada('2027-06-16'), new Date('2027-06-18T12:00:00-03:00'))).toBeNull();
    expect(avisoDevido(avisada('2027-06-16'), new Date('2027-06-19T12:00:00-03:00'))).toBe('lembrete');
    expect(avisoDevido(avisada('2027-06-01'), new Date('2027-06-16T12:00:00-03:00'))).toBeNull();
  });
});
