import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// O Clube de recompensas no servidor: o app do aluno (coach-clube*), a recepção
// (clube-*) e a tarefa da manhã, com o Firestore trocado pelo banco em memória.
const ctx = vi.hoisted(() => ({ banco: null, limite: true, auth: null, membro: null }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => false }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ pode: true, gestor: false, membro: ctx.membro }) }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: ctx.limite }) }));

const { handleCoach } = await import('../_coach.js');
const { generateCoachKey } = await import('../_coachKey.js');
const { handleClube, handleClubeDiario, clubeDoDia } = await import('../_clube.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
const HOJE = '2027-02-10';
const instante = (dia) => new Date(`${dia}T12:00:00-03:00`);
const doc = (nome, id) => ctx.banco.ler(A(nome, id));
const por = (nome, id, d) => ctx.banco.semear(A(nome, id), d);
const PONTOS = 'stronix_clube_pontos';
const RESGATES = 'stronix_clube_resgates';
const PIX = 'stronix_clube_pix';

const resposta = () => {
  const s = { status: null, corpo: null };
  return { s, res: { setHeader() {}, status(c) { s.status = c; return this; }, json(b) { s.corpo = b; return this; } } };
};
async function app(action, corpo = {}) {
  const { s, res } = resposta();
  await handleCoach({ method: 'POST', headers: { 'x-coach-key': CHAVE }, body: { action, tenant: ACAD, leadId: 'ana', ...corpo } }, res);
  return s;
}
const PEDIDO = '11111111-1111-4111-8111-111111111111';
const trocar = (premioId = 'pronto-agua-sem-gas', pedido = PEDIDO, extra = {}) => app('coach-clube-trocar', { premioId, pedido, ...extra });
async function equipe(action, corpo = {}) {
  const { s, res } = resposta();
  await handleClube({ body: { action, ...corpo } }, res);
  return s;
}

const cliente = (nome, over = {}) => ({
  name: nome, lifecycleBucket: 'cliente', createdAt: instante('2025-01-10'), currentContractId: `c-${nome}`, currentContractStatus: 'ativo',
  currentContractStartsAt: instante('2026-06-01'), currentContractEndsAt: instante('2027-06-01'), ...over,
});
// O contrato de quem é cliente, valendo de junho de 2026 a junho de 2027.
const contratoDe = (leadId, over = {}) => por('stronix_contratos', `k-${leadId}`, {
  leadId, planId: 'func12', status: 'ativo', startsAt: instante('2026-06-01'), endsAt: instante('2027-06-01'), createdAt: instante('2026-06-01'), ...over,
});
const entrada = (over = {}) => ({ tipo: 'plano', leadId: 'ana', pontos: 200, restam: 200, dia: '2027-01-15', venceEm: '2028-01-15', ...over });
// O Beto, indicado pela Ana, que fez a aula, comprou 12 meses e pagou.
function betoFechou() {
  por('stronix_leads', 'beto', { name: 'Beto Souza', referredById: 'ana', createdAt: instante('2027-02-01') });
  por('stronix_aulas', 'a1', { leadId: 'beto', type: 'aula_experimental', status: 'attended', scheduledFor: instante('2027-02-02') });
  por('stronix_contratos', 'cb', { leadId: 'beto', planId: 'func12', durationMonths: 12, value: 2388, status: 'ativo', startsAt: instante('2027-02-03'), endsAt: instante('2028-02-03'), createdAt: instante('2027-02-03') });
  por('stronix_titulos', 't1', { leadId: 'beto', contratoId: 'cb', status: 'pago', valorCentavos: 19900, vencimento: '2027-02-03', recebimento: { data: '2027-02-03' } });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(instante(HOJE));
  ctx.banco.limpar();
  ctx.limite = true;
  ctx.auth = { tenantId: ACAD, uid: 'u1' };
  ctx.membro = { id: 'u1', name: 'Rita', role: 'admin' };
  process.env.CRON_SECRET = 'segredo';
  ctx.banco.semear(`tenants/${ACAD}`, { displayName: 'STRONIX Academia', modules: ['faltosos'], integrations: { coach: { keyHash, revokedAt: null } } });
  por('stronix_config', 'clube', { ligada: true, desde: '2027-01-05' });
  por('stronix_modalities', 'func', { name: 'Funcional' });
  por('stronix_planos', 'func12', { name: 'Move', modalityIds: ['func'], durationMonths: 12 });
  por('stronix_leads', 'ana', cliente('Ana Lima'));
  contratoDe('ana');
});
afterEach(() => vi.useRealTimers());

describe('o clube no app do aluno', () => {
  it('desligado na Loja, o app não recebe nada e não dá para trocar', async () => {
    por('stronix_config', 'clube', { ligada: false, desde: '2027-01-05' });
    expect(await app('coach-clube')).toEqual({ status: 200, corpo: { ligado: false } });
    expect(await trocar()).toMatchObject({ status: 409, corpo: { error: 'desligado' } });
  });

  it('abrir o app credita a aula e o plano do amigo uma vez só, e marca o Pix a pagar', async () => {
    betoFechou();
    const r = await app('coach-clube');
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ ligado: true, pontos: 250, bloqueio: null, amigos: [{ nome: 'Beto S.', passo: 2, pix: { centavos: 10000, status: 'a_pagar', liberaEm: '2027-02-10' } }] });
    expect(r.corpo.link).toMatch(/\/i\/acad\?ref=ana$/);
    expect(r.corpo.extrato.map((e) => e.pontos)).toEqual([200, 50]);
    expect((await app('coach-clube')).corpo.pontos).toBe(250);
    expect(doc(PIX, 'beto')).toMatchObject({ leadId: 'ana', leadNome: 'Ana Lima', valorCentavos: 10000, planoId: 'func12', planoNome: 'Move', status: 'a_pagar', teste: false });
    // O app diz o plano que paga, e não a modalidade.
    expect(r.corpo.pix).toEqual([{ nome: 'Move', centavos: 10000 }]);
    // Do amigo só sai o nome curto.
    expect(JSON.stringify(r.corpo)).not.toContain('Souza');
  });

  it('só mostra o que está ligado na Gestão', async () => {
    por('stronix_config', 'clube', {
      ligada: true, desde: '2027-01-05', ganhos: { primeiraAula: { ligada: false, pontos: 50 }, frequencia: { ligada: false, pontos: 20, minimo: 12 } },
      pixPlanos: { func12: { ligado: false, centavos: 10000 } },
    });
    por('stronix_clube_premios', 'pronto-camiseta', { ativo: false });
    por('stronix_clube_premios', 'pronto-garrafinha', { estoque: 0 });
    betoFechou();
    const { corpo } = await app('coach-clube');
    expect(corpo.ganhos).toEqual({ primeiraAula: null, fechouPlano: 200, frequencia: null, emDia: null });
    expect(corpo.pix).toEqual([]);
    expect(corpo.frequencia).toBeNull();
    expect(corpo.pontos).toBe(200);
    const nomes = corpo.premios.map((p) => p.id);
    expect(nomes).toContain('pronto-agua-sem-gas');
    expect(nomes).not.toContain('pronto-camiseta');
    expect(nomes).not.toContain('pronto-garrafinha');
  });

  it('o amigo de teste e o cadastrado antes de o clube ligar não contam', async () => {
    betoFechou();
    por('stronix_leads', 'beto', { ...doc('stronix_leads', 'beto'), teste: true });
    por('stronix_leads', 'velho', { name: 'Caio Dias', referredById: 'ana', createdAt: instante('2026-12-01') });
    expect((await app('coach-clube')).corpo).toMatchObject({ pontos: 0, amigos: [] });
  });

  it('pagamento desfeito tira os pontos que ninguém gastou e cancela o Pix', async () => {
    betoFechou();
    await app('coach-clube');
    por('stronix_titulos', 't1', { leadId: 'beto', contratoId: 'cb', status: 'aberto', valorCentavos: 19900, vencimento: '2027-02-03' });
    expect((await app('coach-clube')).corpo.pontos).toBe(50);
    expect(doc(PIX, 'beto').status).toBe('cancelado');
  });
});

describe('a troca', () => {
  beforeEach(() => {
    por(PONTOS, 'e1', entrada({ pontos: 30, restam: 30, venceEm: '2027-03-01' }));
    por(PONTOS, 'e2', entrada());
  });

  it('gasta o que vence antes, baixa o estoque e devolve o código', async () => {
    por('stronix_clube_premios', 'pronto-agua-sem-gas', { estoque: 3 });
    const r = await trocar();
    expect(r.status).toBe(201);
    expect(r.corpo.codigo).toMatchObject({ id: PEDIDO, pontos: 50, valeAte: '2027-03-12' });
    expect(r.corpo.codigo.codigo).toMatch(/^\d{4}$/);
    expect(doc(PONTOS, 'e1').restam).toBe(0);
    expect(doc(PONTOS, 'e2').restam).toBe(180);
    expect(doc('stronix_clube_premios', 'pronto-agua-sem-gas').estoque).toBe(2);
    expect((await app('coach-clube')).corpo).toMatchObject({ pontos: 180, codigos: [{ codigo: r.corpo.codigo.codigo }] });
  });

  it('o mesmo pedido de novo devolve o mesmo código, sem gastar outra vez', async () => {
    const a = await trocar();
    const b = await trocar();
    expect(b).toEqual({ status: 200, corpo: a.corpo });
    expect(doc(PONTOS, 'e2').restam).toBe(180);
    por('stronix_leads', 'bia', cliente('Bia Reis'));
    expect(await trocar('pronto-agua-sem-gas', PEDIDO, { leadId: 'bia' })).toMatchObject({ status: 409, corpo: { error: 'pedido' } });
  });

  it('recusa sem ponto, sem estoque, prêmio desligado e mais de 5 códigos abertos', async () => {
    expect((await trocar('pronto-camiseta')).corpo.error).toBe('pontos');
    por('stronix_clube_premios', 'pronto-agua-sem-gas', { estoque: 0 });
    expect((await trocar()).corpo.error).toBe('acabou');
    por('stronix_clube_premios', 'pronto-agua-sem-gas', { ativo: false });
    expect((await trocar()).corpo.error).toBe('premio');
    por('stronix_clube_premios', 'pronto-agua-sem-gas', {});
    for (let i = 0; i < 5; i += 1) por(RESGATES, `r${i}`, { leadId: 'ana', status: 'aberto', codigo: `100${i}`, valeAte: '2027-03-01', pontos: 1, dia: HOJE });
    expect((await trocar()).corpo.error).toBe('abertos');
    expect(doc(PONTOS, 'e1').restam).toBe(30);
  });

  it('com parcela vencida ou sem plano, os pontos ficam guardados', async () => {
    por('stronix_titulos', 'tv', { leadId: 'ana', status: 'aberto', vencimento: '2027-02-01', valorCentavos: 1000 });
    expect((await trocar()).corpo.error).toBe('parcela');
    expect((await app('coach-clube')).corpo).toMatchObject({ pontos: 230, bloqueio: 'parcela' });
    por('stronix_titulos', 'tv', { leadId: 'ana', status: 'pago', vencimento: '2027-02-01', valorCentavos: 1000 });
    por('stronix_leads', 'ana', cliente('Ana Lima', { currentContractStatus: 'cancelado' }));
    expect((await trocar()).corpo.error).toBe('sem_contrato');
  });

  it('código vencido devolve os pontos e o estoque', async () => {
    por('stronix_clube_premios', 'pronto-agua-sem-gas', { estoque: 3 });
    await trocar();
    vi.setSystemTime(instante('2027-03-13'));
    const { corpo } = await app('coach-clube');
    // Os 30 da primeira entrada venceram no caminho.
    expect(corpo.pontos).toBe(200);
    expect(corpo.codigos).toEqual([]);
    expect(doc('stronix_clube_premios', 'pronto-agua-sem-gas').estoque).toBe(3);
  });
});

describe('a recepção', () => {
  beforeEach(async () => {
    por(PONTOS, 'e2', entrada());
    await trocar();
  });

  it('entrega uma vez, desfaz no mesmo dia e cancela devolvendo os pontos', async () => {
    expect((await equipe('clube-entregar', { id: PEDIDO })).status).toBe(200);
    expect(doc(RESGATES, PEDIDO)).toMatchObject({ status: 'entregue', entregueDia: HOJE, entreguePorNome: 'Rita' });
    expect(await equipe('clube-entregar', { id: PEDIDO })).toMatchObject({ status: 409, corpo: { error: 'mudou' } });
    const resumo = (await equipe('clube-resumo')).corpo;
    expect(resumo.premios).toEqual({ entregues: 1, pontos: 50 });
    expect(Object.values(resumo.porPremio)).toEqual([1]);
    expect((await equipe('clube-desfazer', { id: PEDIDO })).status).toBe(200);
    expect((await equipe('clube-cancelar', { id: PEDIDO })).status).toBe(200);
    expect(doc(PONTOS, 'e2').restam).toBe(200);
  });

  it('a entrega de outro dia não se desfaz, e o código vencido não se entrega', async () => {
    vi.setSystemTime(instante('2027-03-13'));
    expect((await equipe('clube-entregar', { id: PEDIDO })).corpo.error).toBe('venceu');
    por(RESGATES, PEDIDO, { ...doc(RESGATES, PEDIDO), status: 'entregue', entregueDia: HOJE });
    expect((await equipe('clube-desfazer', { id: PEDIDO })).corpo.error).toBe('mudou');
  });

  it('o Pix só se marca pago depois de liberado, e só por quem monta o clube', async () => {
    vi.setSystemTime(instante('2027-02-09'));
    betoFechou();
    await app('coach-clube');
    expect((await equipe('clube-pix-pago', { id: 'beto' })).corpo.error).toBe('cedo');
    vi.setSystemTime(instante(HOJE));
    ctx.membro = { id: 'u1', name: 'Leo', role: 'consultor' };
    expect((await equipe('clube-pix-pago', { id: 'beto' })).status).toBe(403);
    ctx.membro = { id: 'u1', name: 'Rita', role: 'admin' };
    expect((await equipe('clube-pix-pago', { id: 'beto' })).status).toBe(200);
    expect((await equipe('clube-pix-pago', { id: 'beto' })).status).toBe(409);
    expect((await equipe('clube-resumo')).corpo.pix).toEqual({ pagos: 1, centavos: 10000 });
  });

  it('professor, academia do Stronilead e quem não entrou são recusados', async () => {
    ctx.membro = { id: 'p1', role: 'professor', professorId: 'p' };
    expect((await equipe('clube-entregar', { id: PEDIDO })).status).toBe(403);
    ctx.membro = { id: 'u1', role: 'admin' };
    ctx.banco.semear(`tenants/${ACAD}`, { modules: [] });
    expect((await equipe('clube-resumo')).corpo.error).toBe('soGestao');
    ctx.auth = null;
    expect((await equipe('clube-resumo')).status).toBe(401);
  });
});

describe('a tarefa da manhã', () => {
  const rodar = async (dia) => { vi.setSystemTime(instante(dia)); return clubeDoDia(ACAD, new Date()); };
  const dias = (mes, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${mes}-${String(i + 6).padStart(2, '0')}`, { hora: '07:00' }]));

  it('credita a frequência do mês que acabou, uma vez, e só com plano valendo', async () => {
    por('stronix_presencas', 'ana_2027-01', { leadId: 'ana', mes: '2027-01', dias: dias('2027-01', 12) });
    por('stronix_presencas', 'bia_2027-01', { leadId: 'bia', mes: '2027-01', dias: dias('2027-01', 11) });
    por('stronix_presencas', 'edu_2027-01', { leadId: 'edu', mes: '2027-01', dias: dias('2027-01', 20) });
    contratoDe('bia');
    contratoDe('edu', { status: 'cancelado', cancelledAt: instante('2026-12-20') });
    expect(await rodar('2027-02-01')).toMatchObject({ frequencia: 1, emDia: 0, pontos: 20 });
    expect(await rodar('2027-02-02')).toMatchObject({ frequencia: 0, pontos: 20 });
    expect(doc(PONTOS, 'freq_ana_2027-01')).toMatchObject({ pontos: 20, restam: 20, dia: '2027-02-01' });
    expect(doc('stronix_clube_estado', 'estado')).toMatchObject({ pontos: 20, alunos: 1 });
  });

  it('depois do dia 5 e no mês antes de o clube ligar, a frequência não entra', async () => {
    por('stronix_presencas', 'ana_2027-01', { leadId: 'ana', mes: '2027-01', dias: dias('2027-01', 12) });
    expect(await rodar('2027-02-06')).toMatchObject({ frequencia: 0 });
    por('stronix_presencas', 'ana_2026-12', { leadId: 'ana', mes: '2026-12', dias: dias('2026-12', 20) });
    expect(await rodar('2027-01-05')).toMatchObject({ frequencia: 0 });
  });

  it('mensalidade em dia só com a regra ligada e sem parcela vencida', async () => {
    por('stronix_config', 'clube', { ligada: true, desde: '2027-01-05', ganhos: { emDia: { ligada: true, pontos: 10 } } });
    por('stronix_leads', 'bia', cliente('Bia'));
    contratoDe('bia');
    por('stronix_titulos', 'tv', { leadId: 'bia', status: 'aberto', vencimento: '2027-01-20', valorCentavos: 1000 });
    expect(await rodar('2027-02-01')).toMatchObject({ emDia: 1, pontos: 10 });
  });

  it('acerta as indicações sem ninguém abrir o app e vence os códigos', async () => {
    betoFechou();
    por(RESGATES, 'velho', { leadId: 'ana', premioId: 'x', status: 'aberto', codigo: '1234', valeAte: '2027-02-09', pontos: 50, consumiu: [] });
    expect(await rodar(HOJE)).toMatchObject({ vencidos: 1, indicacoes: { alunos: 1, faltaram: 0 }, pontos: 250 });
    expect((await equipe('clube-resumo')).corpo).toMatchObject({ indicados: 1, fecharam: 1, comAlunos: { pontos: 250, alunos: 1 } });
  });

  it('o cliente de teste fica fora dos números', async () => {
    betoFechou();
    por('stronix_leads', 'ana', { ...doc('stronix_leads', 'ana'), teste: true });
    expect(await rodar(HOJE)).toMatchObject({ indicacoes: { alunos: 1 }, pontos: 0 });
    expect((await equipe('clube-resumo')).corpo).toMatchObject({ fecharam: 0, comAlunos: { pontos: 0, alunos: 0 } });
  });

  it('sem o segredo certo não roda, e o clube desligado não grava nada', async () => {
    const chamar = async (authorization) => { const { s, res } = resposta(); await handleClubeDiario({ headers: { authorization } }, res); return s; };
    expect((await chamar('Bearer outro')).status).toBe(401);
    por('stronix_config', 'clube', { ligada: false });
    expect(await chamar('Bearer segredo')).toEqual({ status: 200, corpo: { ok: true, ligadas: 0, falharam: 0 } });
    expect(doc('stronix_clube_estado', 'estado')).toBeUndefined();
  });
});

// O code review de 24/12/2026: cada teste segura um dos pontos achados.
describe('o que o code review achou', () => {
  const rodar = async (dia, sobra) => { vi.setSystemTime(instante(dia)); return clubeDoDia(ACAD, new Date(), sobra); };
  const ligado = (mais) => por('stronix_config', 'clube', { ligada: true, desde: '2027-01-05', ...mais });
  const treinou = (leadId, n = 15) => por('stronix_presencas', `${leadId}_2027-01`, {
    leadId, mes: '2027-01', dias: Object.fromEntries(Array.from({ length: n }, (_, i) => [`2027-01-${String(i + 6).padStart(2, '0')}`, {}])),
  });

  it('aumentar o prazo do Pix não desfaz a venda que já tinha passado do prazo', async () => {
    betoFechou();
    await app('coach-clube');
    por('stronix_contratos', 'cb', { ...doc('stronix_contratos', 'cb'), status: 'cancelado', cancelledAt: instante('2027-02-20') });
    ligado({ prazos: { diasPix: 30 } });
    vi.setSystemTime(instante('2027-02-21'));
    expect((await app('coach-clube')).corpo.pontos).toBe(250);
    expect(doc(PIX, 'beto')).toMatchObject({ status: 'a_pagar', liberaEm: '2027-02-10' });
  });

  it('sem tempo para todos, o dia seguinte continua de onde parou', async () => {
    for (const quem of ['ana', 'bia', 'caio']) {
      por('stronix_leads', quem, cliente(quem));
      por('stronix_leads', `amigo-${quem}`, { name: 'Amigo', referredById: quem, createdAt: instante('2027-02-01') });
      por('stronix_aulas', `aula-${quem}`, { leadId: `amigo-${quem}`, status: 'attended', scheduledFor: instante('2027-02-02') });
    }
    const umPorDia = () => { let n = 0; return () => { n += 1; return n === 1; }; };
    for (const dia of ['2027-02-10', '2027-02-11', '2027-02-12']) {
      expect((await rodar(dia, umPorDia())).indicacoes).toEqual({ alunos: 1, faltaram: 2 });
    }
    for (const quem of ['ana', 'bia', 'caio']) expect(doc(PONTOS, `aula_amigo-${quem}`)).toMatchObject({ leadId: quem });
  });

  it('o amigo que passa para outra pessoa leva os pontos e o Pix, e o que foi gasto fica', async () => {
    betoFechou();
    await app('coach-clube');
    por(PONTOS, 'aula_beto', { ...doc(PONTOS, 'aula_beto'), restam: 10 });
    por('stronix_leads', 'bia', cliente('Bia Melo'));
    por('stronix_leads', 'beto', { ...doc('stronix_leads', 'beto'), referredById: 'bia' });
    const { corpo } = await app('coach-clube', { leadId: 'bia' });
    expect(corpo).toMatchObject({ pontos: 200, amigos: [{ id: 'beto', pix: { status: 'a_pagar' } }] });
    expect(doc(PONTOS, 'plano_beto')).toMatchObject({ leadId: 'bia', restam: 200 });
    expect(doc(PONTOS, 'aula_beto')).toMatchObject({ leadId: 'ana', restam: 10 });
    expect(doc(PIX, 'beto')).toMatchObject({ leadId: 'bia', leadNome: 'Bia Melo' });
    expect((await app('coach-clube')).corpo).toMatchObject({ pontos: 10, amigos: [] });
  });

  it('quem recebe o amigo depois não vê o Pix que já foi pago para o outro', async () => {
    betoFechou();
    await app('coach-clube');
    por(PIX, 'beto', { ...doc(PIX, 'beto'), status: 'pago', pagoEm: HOJE });
    por('stronix_leads', 'bia', cliente('Bia Melo'));
    por('stronix_leads', 'beto', { ...doc('stronix_leads', 'beto'), referredById: 'bia' });
    expect((await app('coach-clube', { leadId: 'bia' })).corpo.amigos[0].pix).toBeNull();
    expect(doc(PIX, 'beto')).toMatchObject({ leadId: 'ana', status: 'pago' });
  });

  it('tirar o "Indicado por" tira os pontos que ninguém gastou', async () => {
    betoFechou();
    await app('coach-clube');
    por('stronix_leads', 'beto', { ...doc('stronix_leads', 'beto'), referredById: null });
    expect((await app('coach-clube')).corpo).toMatchObject({ pontos: 0, amigos: [] });
  });

  it('o amigo que já rendeu tudo não é lido de novo de manhã, mas o Pix no prazo é', async () => {
    betoFechou();
    await rodar('2027-02-04');
    por('stronix_titulos', 't1', { ...doc('stronix_titulos', 't1'), status: 'aberto', recebimento: null });
    await rodar('2027-02-05');
    expect(doc(PIX, 'beto').status).toBe('cancelado');
    expect(doc(PONTOS, 'plano_beto')).toBeUndefined();
  });

  it('mensalidade em dia olha a virada do mês, e só credita quem já era aluno', async () => {
    ligado({ ganhos: { emDia: { ligada: true, pontos: 10 } } });
    for (const quem of ['bia', 'caio', 'duda']) por('stronix_leads', quem, cliente(quem));
    // A Bia devia na virada e pagou no dia 1º, antes de a tarefa rodar.
    contratoDe('bia');
    por('stronix_titulos', 'tb', { leadId: 'bia', status: 'pago', vencimento: '2027-01-20', recebimento: { data: '2027-02-01' } });
    // O Caio matriculou depois da virada.
    contratoDe('caio', { startsAt: instante('2027-02-01'), endsAt: instante('2028-02-01') });
    // A parcela da Duda vence depois da virada: ela virou o mês em dia.
    contratoDe('duda');
    por('stronix_titulos', 'td', { leadId: 'duda', status: 'aberto', vencimento: '2027-02-01' });
    expect(await rodar('2027-02-02')).toMatchObject({ emDia: 2 });
    expect(doc(PONTOS, 'emdia_ana_2027-01')).toBeTruthy();
    expect(doc(PONTOS, 'emdia_duda_2027-01')).toBeTruthy();
  });

  it('quem trocou o vencimento depois da virada não entra na rodada do dia seguinte', async () => {
    ligado({ ganhos: { emDia: { ligada: true, pontos: 10 } } });
    por('stronix_titulos', 'ta', { leadId: 'ana', status: 'aberto', vencimento: '2027-01-20' });
    expect(await rodar('2027-02-01')).toMatchObject({ emDia: 0 });
    por('stronix_titulos', 'ta', { leadId: 'ana', status: 'aberto', vencimento: '2027-02-20' });
    expect(await rodar('2027-02-02')).toMatchObject({ emDia: 0 });
    expect(doc(PONTOS, 'emdia_ana_2027-01')).toBeUndefined();
  });

  it('a regra ligada nos primeiros dias do mês não paga o mês de antes', async () => {
    treinou('ana');
    ligado({ ganhos: { emDia: { ligada: true, pontos: 10, desde: '2027-02-02' }, frequencia: { ligada: true, pontos: 20, minimo: 12, desde: '2027-02-02' } } });
    expect(await rodar('2027-02-03')).toMatchObject({ emDia: 0, frequencia: 0 });
    // Ligada no meio do mês, só contam os treinos dali em diante.
    ligado({ ganhos: { frequencia: { ligada: true, pontos: 20, minimo: 12, desde: '2027-01-10' } } });
    expect(await rodar('2027-02-04')).toMatchObject({ frequencia: 0 });
    ligado({ ganhos: { frequencia: { ligada: true, pontos: 20, minimo: 11, desde: '2027-01-10' } } });
    expect(await rodar('2027-02-05')).toMatchObject({ frequencia: 1 });
  });

  it('a frequência olha o plano do mês treinado, e não o do dia da tarefa', async () => {
    for (const quem of ['bia', 'caio']) treinou(quem);
    // O plano da Bia acabou no fim de janeiro; o do Caio só começou em fevereiro.
    contratoDe('bia', { endsAt: instante('2027-01-31') });
    contratoDe('caio', { startsAt: instante('2027-02-01') });
    expect(await rodar('2027-02-02')).toMatchObject({ frequencia: 1 });
    expect(doc(PONTOS, 'freq_bia_2027-01')).toBeTruthy();
  });

  it('ligar um ganho ou um Pix depois não paga o que já tinha acontecido', async () => {
    betoFechou();
    ligado({ ganhos: { primeiraAula: { ligada: true, pontos: 50, desde: '2027-02-09' }, fechouPlano: { ligada: true, pontos: 200, desde: '2027-02-03' } }, pixPlanos: { func12: { ligado: true, centavos: 10000, desde: '2027-02-09' } } });
    expect((await app('coach-clube')).corpo.pontos).toBe(200);
    expect(doc(PONTOS, 'aula_beto')).toBeUndefined();
    expect(doc(PIX, 'beto')).toBeUndefined();
  });

  it('o código entregue não volta como novo quando o app repete o pedido', async () => {
    por(PONTOS, 'e2', entrada());
    await trocar();
    await equipe('clube-entregar', { id: PEDIDO });
    expect(await trocar()).toMatchObject({ status: 409, corpo: { error: 'pedido' } });
    expect(doc(PONTOS, 'e2').restam).toBe(150);
  });

  it('o Pix da venda desfeita, ou do amigo que saiu, não se paga', async () => {
    betoFechou();
    await app('coach-clube');
    por('stronix_titulos', 't1', { ...doc('stronix_titulos', 't1'), status: 'aberto', recebimento: null });
    expect((await equipe('clube-pix-pago', { id: 'beto' }))).toMatchObject({ status: 409, corpo: { error: 'desfeito' } });
    expect(doc(PIX, 'beto').status).toBe('cancelado');
    betoFechou();
    await app('coach-clube');
    expect(doc(PIX, 'beto').status).toBe('a_pagar');
    por('stronix_leads', 'beto', { ...doc('stronix_leads', 'beto'), referredById: null });
    expect((await equipe('clube-pix-pago', { id: 'beto' })).corpo.error).toBe('desfeito');
  });
});
