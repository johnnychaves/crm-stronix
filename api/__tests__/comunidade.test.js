import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A Comunidade no servidor: o app do aluno (coach-comunidade*) e a equipe
// (comunidade-*), com o Firestore trocado pelo banco em memória.
const ctx = vi.hoisted(() => ({ banco: null, limite: true, auth: null, membro: null }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => false }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ pode: true, gestor: false, membro: ctx.membro }) }));
process.env.FIREBASE_ADMIN_PRIVATE_KEY = 'segredo-de-teste';
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: ctx.limite }) }));

const { handleCoach } = await import('../_coach.js');
const { generateCoachKey } = await import('../_coachKey.js');
const { handleComunidade } = await import('../_comunidade.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
const HOJE = '2027-01-14'; // quinta
const instante = (dia) => new Date(`${dia}T12:00:00-03:00`);
const doc = (nome, id) => ctx.banco.ler(A(nome, id));
const por = (nome, id, d) => ctx.banco.semear(A(nome, id), d);

const resposta = () => {
  const s = { status: null, corpo: null };
  return { s, res: { setHeader() {}, status(c) { s.status = c; return this; }, json(b) { s.corpo = b; return this; } } };
};
async function app(corpo = {}, action = 'coach-comunidade') {
  const { s, res } = resposta();
  await handleCoach({ method: 'POST', headers: { 'x-coach-key': CHAVE }, body: { action, tenant: ACAD, leadId: 'ana', ...corpo } }, res);
  return s;
}
async function equipe(action, corpo = {}) {
  const { s, res } = resposta();
  await handleComunidade({ body: { action, ...corpo } }, res);
  return s;
}
const cliente = (id, name, over = {}) => por('stronix_leads', id, {
  name, whatsapp: '11999990000', lifecycleBucket: 'cliente', currentContractId: `c-${id}`, currentContractStatus: 'ativo',
  currentContractStartsAt: instante('2026-06-01'), currentContractEndsAt: instante('2027-06-01'), ...over,
});
const treinou = (leadId, mes, ...dias) => por('stronix_presencas', `${leadId}_${mes}`, {
  leadId, mes, dias: Object.fromEntries(dias.map((n) => [`${mes}-${String(n).padStart(2, '0')}`, { hora: '07:00' }])),
});
const fotoNoStorage = (id) => `https://firebasestorage.googleapis.com/v0/b/x/o/leads%2F${id}%2Favatar.jpg?alt=media&token=t-${id}`;
const ligar = (extra = {}) => por('stronix_config', 'comunidade', { ligada: true, ...extra });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(instante(HOJE));
  ctx.banco.limpar();
  ctx.limite = true;
  ctx.auth = { uid: 'uid-1', tenantId: ACAD };
  ctx.membro = { id: 'uid-1', name: 'Bia Recepção', role: 'consultor' };
  ctx.banco.semear(`tenants/${ACAD}`, { status: 'active', modules: ['faltosos'], integrations: { coach: { keyHash, revokedAt: null } } });
  cliente('ana', 'Ana Souza');
  cliente('bruno', 'Bruno Teixeira');
  cliente('caio', 'Caio Lima', { isMinor: true });
  cliente('teste', 'Cliente Teste', { teste: true });
  treinou('ana', '2027-01', 4, 6, 8, 11, 13);
  treinou('bruno', '2027-01', 4, 5, 6, 7, 8, 9, 11, 12, 14);
  treinou('caio', '2027-01', 4, 5);
  treinou('teste', '2027-01', 4, 5, 6);
  treinou('ana', '2026-12', 1, 8, 15, 22, 29);
  treinou('bruno', '2026-12', 29);
});
afterEach(() => vi.useRealTimers());

describe('o app do aluno', () => {
  it('desligada, só diz que está desligada e não guarda nada', async () => {
    expect(await app()).toEqual({ status: 200, corpo: { ligada: false } });
    expect(doc('stronix_comunidade_estado', 'retrato-2027-01')).toBeFalsy();
  });

  it('mostra a meta, o ranking e o que é da pessoa, sem o cliente de teste', async () => {
    ligar({ metas: { '2027-01': { alvo: 15, premio: 'Café da manhã para todo mundo' } } });
    const { status, corpo } = await app({ colegas: ['bruno', 'caio', 'ninguem'] });
    expect(status).toBe(200);
    expect(corpo.mes).toEqual({ id: '2027-01', nome: 'janeiro', dias: 31 });
    expect(corpo.meta).toMatchObject({ alvo: 15, premio: 'Café da manhã para todo mundo', total: 16, bateuEm: '2027-01-13' });
    expect(corpo.meta.porDia).toHaveLength(14);
    expect(corpo.anterior).toEqual({ nome: 'dezembro', total: 6, bateu: false });
    // Bruno veio 9 dias: contam 5 da primeira semana e 3 desta.
    expect(corpo.ranking.lista).toEqual([
      { lugar: 1, nome: 'Bruno T.', dias: 8, semanas: 3, foto: null, eu: false },
      { lugar: 2, nome: 'Ana S.', dias: 5, semanas: 7, foto: null, eu: true },
    ]);
    expect(corpo.mural).toEqual({ total: 2, nomes: ['Bruno T.'], fotos: [null] });
    expect(corpo.eu).toMatchObject({ nome: 'Ana S.', alvo: 2, naMeta: true });
    expect(corpo.eu).toMatchObject({ dias: 5, treinos: 5, semanas: 7, treinouHoje: false, passa: 0, diasDoMes: [4, 6, 8, 11, 13], semNome: null });
    expect(corpo.nomes).toEqual({ bruno: 'Bruno T.' });
    expect(corpo.fotos).toEqual({});
    expect(corpo.pedirMetas).toBe(true);
  });

  it('leva a foto do cadastro só de quem aparece, por link cifrado', async () => {
    ligar();
    for (const [id, nome, extra] of [['bruno', 'Bruno Teixeira'], ['caio', 'Caio Lima', { isMinor: true }]]) cliente(id, nome, { photoUrl: fotoNoStorage(id), ...extra });
    cliente('dora', 'Dora Reis', { photoUrl: 'https://outro.site/dora.jpg' });
    const { corpo } = await app({ colegas: ['bruno', 'caio', 'dora'] });
    const link = corpo.ranking.lista[0].foto;
    expect(link).toMatch(/^https:\/\/gestaostronix\.com\.br\/api\/zap\?acao=comunidade-foto&f=[A-Za-z0-9_-]+$/);
    expect(corpo.mural.fotos).toEqual([link]);
    expect(corpo.fotos).toEqual({ bruno: link });
    const { fotos: _f, nomes: _n, ...doApp } = corpo; // os dois mapas ficam na função do Coach
    for (const fora of ['bruno', 'caio', 'firebasestorage', 'token=']) expect(JSON.stringify(doApp)).not.toContain(fora);
    // Nem o que fica guardado leva o endereço.
    expect(JSON.stringify(doc('stronix_comunidade_estado', 'clientes'))).not.toContain('firebasestorage');
  });

  it('dois alunos com o mesmo nome curto: cada um sai só do próprio mural', async () => {
    ligar();
    cliente('ana2', 'Ana Silva', { photoUrl: fotoNoStorage('ana2') });
    treinou('ana2', '2027-01', 4, 5, 6, 11, 12, 13);
    const { mural } = (await app({ leadId: 'ana' })).corpo;
    expect(mural.nomes).toEqual(['Ana S.', 'Bruno T.']);
    expect(mural.fotos[0]).toContain('comunidade-foto');
  });

  it('o que a versão anterior guardou, sem as fotos, não vale mais', async () => {
    ligar();
    await app();
    for (const id of ['clientes', 'retrato-2027-01']) {
      const { forma: _forma, ...antigo } = doc('stronix_comunidade_estado', id);
      por('stronix_comunidade_estado', id, { ...antigo, dados: '[]' });
    }
    expect((await app()).corpo.meta.total).toBe(16);
  });

  it('nunca leva telefone, id de colega nem o nome inteiro', async () => {
    ligar();
    const texto = JSON.stringify((await app()).corpo);
    for (const fora of ['11999990000', 'bruno', 'caio', 'Teixeira', 'Caio', 'Souza']) expect(texto).not.toContain(fora);
  });

  it('sem a meta escrita, vale a sugerida pelos meses anteriores', async () => {
    ligar();
    expect((await app()).corpo.meta).toMatchObject({ alvo: 10, premio: '' });
  });

  it('guarda a conta por 15 minutos, mas o que é da pessoa sai na hora', async () => {
    ligar();
    await app();
    treinou('ana', '2027-01', 4, 6, 8, 11, 13, 14);
    expect((await app()).corpo).toMatchObject({ meta: { total: 16 }, eu: { dias: 6, treinouHoje: true } });
    vi.setSystemTime(new Date(instante(HOJE).getTime() + 16 * 60_000));
    expect((await app()).corpo.meta.total).toBe(17);
  });

  it('usa a meta de cada aluno que o Coach mandou', async () => {
    ligar();
    expect((await app({ metas: { ana: 4, bruno: 5 } }, 'coach-comunidade-metas')).corpo).toEqual({ ok: true });
    const { corpo } = await app();
    expect(corpo.pedirMetas).toBe(false);
    expect(corpo.mural).toEqual({ total: 1, nomes: ['Bruno T.'], fotos: [null] });
    expect(corpo.eu).toMatchObject({ alvo: 4, naMeta: false });
    expect((await app({ metas: { ana: 9 } }, 'coach-comunidade-metas')).status).toBe(400);
    expect((await app({ metas: [] }, 'coach-comunidade-metas')).status).toBe(400);
  });

  it('a disputa dos times sai do turno de cada um, e o treino da pessoa entra na hora', async () => {
    ligar();
    // Duas turmas de 6, com 3 treinos por semana desde novembro.
    const semanas = [['2026-11', 23, 24, 25, 30], ['2026-12', 1, 2, 7, 8, 9, 14, 15, 16, 21, 22, 23, 28, 29, 30]];
    for (const [turno, hora] of [['m', '07:00'], ['n', '19:00']]) {
      for (let i = 0; i < 6; i += 1) {
        cliente(`${turno}${i}`, `Aluno ${turno}${i}`);
        for (const [mes, ...dias] of semanas) por('stronix_presencas', `${turno}${i}_${mes}`, { leadId: `${turno}${i}`, mes, dias: Object.fromEntries(dias.map((d) => [`${mes}-${String(d).padStart(2, '0')}`, { hora }])) });
      }
    }
    const { corpo } = await app({ leadId: 'n0' });
    expect(corpo.times).toMatchObject({ ate: '2027-01-17', meu: 'noite' });
    expect(corpo.times.placar.map((t) => t.id)).toEqual(['manha', 'noite']);
    const antes = corpo.times.placar[1].feitos;
    por('stronix_presencas', 'n0_2027-01', { leadId: 'n0', mes: '2027-01', dias: { '2027-01-14': { hora: '19:05' } } });
    expect((await app({ leadId: 'n0' })).corpo.times.placar[1].feitos).toBe(antes + 1);
    expect(JSON.stringify(corpo)).not.toContain('timeDe');
  });

  it('com a dupla, leva os treinos por semana dos dois e o nome do par', async () => {
    ligar();
    const { corpo } = await app({ dupla: 'bruno' });
    expect(corpo.dupla.eu).toMatchObject({ '2027-01-11': 2, '2027-01-04': 3, '2026-12-28': 1 });
    expect(corpo.dupla.par).toMatchObject({ '2027-01-11': 3, '2027-01-04': 6 });
    expect(corpo.nomes.bruno).toBe('Bruno T.');
    expect((await app()).corpo.dupla).toBeNull();
    expect((await app({ dupla: 'ana' })).status).toBe(400);
    expect((await app({ dupla: 'a/b' })).status).toBe(400);
  });

  // Bug de 24/12/2026: o cliente de teste vinha sem nome, e a dupla recusava a busca e o convite dele.
  it('o cliente de teste tem o próprio nome e só aparece na dupla e nos convites', async () => {
    ligar();
    const { corpo } = await app({ leadId: 'teste', colegas: ['bruno'] });
    expect(corpo.eu.nome).toBe('Cliente T.');
    expect(corpo.nomes).toEqual({ bruno: 'Bruno T.' });
    expect((await app({ colegas: ['teste'] })).corpo.nomes).toEqual({});
    expect((await app({ convites: ['teste', 'caio'] })).corpo.nomes).toEqual({ teste: 'Cliente T.' });
    expect((await app({ dupla: 'teste' })).corpo.nomes).toEqual({ teste: 'Cliente T.' });
    expect((await app({ convites: ['a/b'] })).status).toBe(400);
    cliente('teste', 'Cliente Teste', { teste: true, comunidadeSemNome: true });
    expect((await app({ leadId: 'teste' })).corpo.eu.nome).toBeNull();
  });

  it('recusa pedido torto, aluno que não existe e excesso de pedidos', async () => {
    ligar();
    expect((await app({ leadId: '../x' })).status).toBe(400);
    expect((await app({ colegas: Array(61).fill('a') })).status).toBe(400);
    expect((await app({ leadId: 'ninguem' })).status).toBe(404);
    expect((await app({}, 'coach-comunidade-outra')).status).toBe(400);
    ctx.limite = false;
    expect((await app()).status).toBe(429);
  });
});

describe('a equipe', () => {
  it('a recepção tira o nome, e vale na próxima abertura', async () => {
    ligar();
    await app();
    expect(await equipe('comunidade-nome', { leadId: 'bruno', fazer: 'tirar' })).toEqual({ status: 200, corpo: { ok: true, comunidadeSemNome: true } });
    const { corpo } = await app({ colegas: ['bruno'] });
    expect(corpo.ranking.lista.map((p) => p.nome)).toEqual(['Ana S.']);
    expect(corpo.nomes).toEqual({});
    expect(corpo.meta.total).toBe(16); // o treino continua somando
    expect((await app({ leadId: 'bruno' })).corpo.eu).toMatchObject({ semNome: 'pediu', dias: 8, lugar: 1 });
    await equipe('comunidade-nome', { leadId: 'bruno', fazer: 'tirar' });
    const linhas = ctx.banco.listar(A('stronix_registro', '').slice(0, -1)).map((c) => ctx.banco.ler(c));
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ tipo: 'comunidade_nome', leadId: 'bruno', porNome: 'Bia Recepção', tenantId: ACAD });
  });

  it('o menor só aparece com a autorização do responsável', async () => {
    ligar();
    expect((await app({ leadId: 'caio' })).corpo.eu.semNome).toBe('menor');
    await equipe('comunidade-nome', { leadId: 'caio', fazer: 'autorizar' });
    expect((await app({ colegas: ['caio'] })).corpo.nomes).toEqual({ caio: 'Caio L.' });
    await equipe('comunidade-nome', { leadId: 'caio', fazer: 'desautorizar' });
    expect((await app({ colegas: ['caio'] })).corpo.nomes).toEqual({});
    expect((await equipe('comunidade-nome', { leadId: 'ana', fazer: 'autorizar' })).status).toBe(409);
  });

  it('o resumo sai mesmo desligada, com a sugestão e quem está sem o nome', async () => {
    ctx.membro = { id: 'uid-1', name: 'Gestor', role: 'admin' };
    expect((await equipe('comunidade-resumo')).corpo).toMatchObject({
      mes: '2027-01', proximo: '2027-02', total: 16, alvo: 10, sugerida: 10, noRanking: 2, semNome: [{ id: 'caio', nome: 'Caio Lima', motivo: 'menor' }],
    });
  });

  it('recusa sem login, sem permissão, no Stronilead e pedido torto', async () => {
    expect((await equipe('comunidade-resumo')).status).toBe(403); // o consultor não monta
    expect((await equipe('comunidade-nome', { leadId: 'ana', fazer: 'apagar' })).status).toBe(400);
    expect((await equipe('comunidade-nome', { leadId: 'ninguem', fazer: 'tirar' })).status).toBe(404);
    ctx.banco.semear(`tenants/${ACAD}`, { status: 'active', modules: [] });
    expect((await equipe('comunidade-nome', { leadId: 'ana', fazer: 'tirar' })).status).toBe(403);
    ctx.auth = null;
    expect((await equipe('comunidade-nome', { leadId: 'ana', fazer: 'tirar' })).status).toBe(401);
  });
});
