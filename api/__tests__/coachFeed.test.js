import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// O Feed da academia no app do aluno (coach-feed*), com o Firestore trocado
// pelo banco em memória da catraca (ver _catracaBanco.js).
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
const { FEED_LOTE } = await import('../_coachFeed.js');
const { nomeDoAluno, midiaParaOApp, textoDoAviso, postagemParaAvisar } = await import('../_coachFeedRegras.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const POST = (id) => A('stronix_feed_postagens', id);
const COM = (id) => A('stronix_feed_comentarios', id);
const { key: CHAVE, keyHash } = generateCoachKey();
const AGORA = new Date('2026-12-18T12:00:00-03:00');
const antes = (min) => new Date(AGORA.getTime() - min * 60000);
const depois = (min) => new Date(AGORA.getTime() + min * 60000);

async function chamar(action, corpo = {}, { chave = CHAVE, tenantId = ACAD } = {}) {
  const req = { method: 'POST', headers: chave ? { 'x-coach-key': chave } : {}, body: { action, tenant: tenantId, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCoach(req, res);
  return saida;
}
const feed = (leadId = 'ana', extra = {}) => chamar('coach-feed', { leadId, ...extra });

const postagem = (extra = {}) => ({
  tenantId: ACAD, texto: 'Bom dia!', midia: { tipo: 'nenhuma', fotos: [], video: null }, modalidades: [],
  comentarios: true, fixada: false, avisar: false, publicarEm: antes(60), criadoPorId: 'u1', criadoPorNome: 'Gestor',
  criadoEm: antes(60), atualizadoPorId: 'u1', atualizadoPorNome: 'Gestor', atualizadoEm: antes(60), ...extra,
});
const contrato = (leadId, planId, extra = {}) => ({
  leadId, planId, status: 'ativo', startsAt: new Date('2026-11-01T00:00:00-03:00'), endsAt: new Date('2027-11-01T00:00:00-03:00'), ...extra,
});

function semearBase() {
  ctx.banco.semear('tenants/acad', {
    status: 'active', displayName: 'STRONIX Academia', modules: ['faltosos'],
    integrations: { coach: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } },
  });
  for (const [id, name] of [['ana', 'ana souza'], ['bia', 'Beatriz Lima'], ['caio', 'Caio Prado'], ['ex', 'Ex Aluno']]) {
    ctx.banco.semear(A('stronix_leads', id), { name, lifecycleBucket: 'cliente' });
  }
  ctx.banco.semear(A('stronix_planos', 'func'), { name: 'Funcional', modalityIds: ['func'] });
  ctx.banco.semear(A('stronix_planos', 'pil'), { name: 'Pilates', modalityIds: ['pil'] });
  ctx.banco.semear(A('stronix_contratos', 'c-ana'), contrato('ana', 'func'));
  ctx.banco.semear(A('stronix_contratos', 'c-bia'), contrato('bia', 'pil'));
  ctx.banco.semear(A('stronix_contratos', 'c-caio'), contrato('caio', 'func', { status: 'trancado', pausedAt: new Date('2026-12-01T00:00:00-03:00') }));
  ctx.banco.semear(A('stronix_contratos', 'c-ex'), contrato('ex', 'func', { endsAt: new Date('2026-12-01T00:00:00-03:00') }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
  ctx.banco.limpar();
  ctx.limite.ok = true;
  ctx.limite.chamadas = [];
  semearBase();
});
afterEach(() => vi.useRealTimers());

describe('coach-feed (a lista)', () => {
  it('mostra só as postagens publicadas e do público do aluno, a fixada primeiro', async () => {
    ctx.banco.semear(POST('todos'), postagem({ texto: 'Para todos', publicarEm: antes(30) }));
    ctx.banco.semear(POST('func'), postagem({ texto: 'Só funcional', modalidades: ['func'], publicarEm: antes(10) }));
    ctx.banco.semear(POST('pil'), postagem({ texto: 'Só pilates', modalidades: ['pil'], publicarEm: antes(5) }));
    ctx.banco.semear(POST('agendada'), postagem({ texto: 'Amanhã', publicarEm: depois(60 * 24) }));
    ctx.banco.semear(POST('fixa'), postagem({ texto: 'Fixada', fixada: true, publicarEm: antes(60 * 24 * 5) }));

    const r = await feed('ana');
    expect(r.status).toBe(200);
    expect(r.corpo.academia).toBe('STRONIX Academia');
    expect(r.corpo.postagens.map((p) => p.id)).toEqual(['fixa', 'func', 'todos']);
    expect(r.corpo.proximo).toBeNull();
    expect(r.corpo.naoVistas).toBe(3);

    const bia = await feed('bia');
    expect(bia.corpo.postagens.map((p) => p.id)).toEqual(['fixa', 'pil', 'todos']);
  });

  it('o aluno trancado continua vendo; o ex-aluno não vê o Feed', async () => {
    ctx.banco.semear(POST('todos'), postagem());
    expect((await feed('caio')).corpo.postagens.map((p) => p.id)).toEqual(['todos']);
    const ex = await feed('ex');
    expect(ex.status).toBe(200);
    expect(ex.corpo).toMatchObject({ semContrato: true, postagens: [], proximo: null });
  });

  it('não manda o caminho do Storage, quem postou nem quem curtiu', async () => {
    ctx.banco.semear(POST('fotos'), postagem({
      midia: { tipo: 'fotos', fotos: [{ url: 'https://firebasestorage.googleapis.com/x.jpg', path: 'tenants/acad/feed/fotos/1.jpg', largura: 1600, altura: 1200 }], video: null },
      curtidas: 3, vistas: 9,
    }));
    const [p] = (await feed('ana')).corpo.postagens;
    expect(p.midia).toEqual({ tipo: 'fotos', fotos: [{ url: 'https://firebasestorage.googleapis.com/x.jpg', largura: 1600, altura: 1200 }] });
    expect(JSON.stringify(p)).not.toMatch(/tenants\/acad|criadoPor|Gestor|vistas":9/);
    expect(p).toMatchObject({ curtidas: 3, euCurti: false, vista: false, comentariosAbertos: true });
  });

  it('o vídeo vai com o endereço para tocar dentro do app', () => {
    const yt = midiaParaOApp({ tipo: 'video', fotos: [], video: { fonte: 'youtube', id: 'abc123def45', url: 'https://www.youtube.com/watch?v=abc123def45', vertical: false } });
    expect(yt.video).toMatchObject({ fonte: 'youtube', nomeDaFonte: 'YouTube', capa: 'https://i.ytimg.com/vi/abc123def45/hqdefault.jpg' });
    expect(yt.video.embed).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/abc123def45/);
    const ig = midiaParaOApp({ tipo: 'video', fotos: [], video: { fonte: 'instagram', id: 'C1xAbCdEfGh', url: 'https://www.instagram.com/reel/C1xAbCdEfGh/', vertical: true } });
    expect(ig.video).toMatchObject({ fonte: 'instagram', embed: 'https://www.instagram.com/reel/C1xAbCdEfGh/embed/', capa: null });
    expect(midiaParaOApp({ tipo: 'video', video: { url: 'https://exemplo.com/v' } })).toEqual({ tipo: 'nenhuma' });
  });

  describe('o produto', () => {
    const fotos = { tipo: 'fotos', fotos: [{ url: 'https://firebasestorage.googleapis.com/c.jpg', path: 'tenants/acad/feed/c/1.jpg', largura: 1200, altura: 1500 }], video: null };
    const produto = { nome: 'Camiseta STRONIX', precoCentavos: 8990, botao: 'whatsapp', link: null };
    const semearNumero = () => ctx.banco.semear(A('stronix_feed_config', 'pedidos'), { tenantId: ACAD, whatsapp: '51999990000', atualizadoPorNome: 'Gestor' });

    it('vai com os quatro campos e o endereço pronto; na postagem comum vai null', async () => {
      semearNumero();
      ctx.banco.semear(POST('camiseta'), postagem({ texto: 'P, M e G', midia: fotos, produto, publicarEm: antes(1) }));
      ctx.banco.semear(POST('whey'), postagem({ midia: fotos, produto: { nome: 'Whey', precoCentavos: null, botao: 'link', link: 'https://loja.com.br/whey' }, publicarEm: antes(2) }));
      ctx.banco.semear(POST('nova'), postagem({ produto: null, publicarEm: antes(3) }));
      ctx.banco.semear(POST('antiga'), postagem({ publicarEm: antes(4) }));
      const [camiseta, whey, nova, antiga] = (await feed('ana')).corpo.postagens;
      expect(camiseta).toMatchObject({ texto: 'P, M e G', midia: { tipo: 'fotos' } });
      expect({ ...camiseta.produto, url: null }).toEqual({ nome: 'Camiseta STRONIX', precoCentavos: 8990, botao: 'whatsapp', url: null });
      const u = new URL(camiseta.produto.url);
      expect(u.origin + u.pathname).toBe('https://wa.me/5551999990000');
      expect(u.searchParams.get('text').replace(/\s/g, ' ')).toBe('Oi! Vi no app e quero: Camiseta STRONIX, R$ 89,90.');
      expect(whey.produto).toEqual({ nome: 'Whey', precoCentavos: null, botao: 'link', url: 'https://loja.com.br/whey' });
      expect(nova.produto).toBeNull();
      expect(antiga.produto).toBeNull();
    });

    it('sem número gravado, ou com o link estragado no banco, vai como postagem de fotos', async () => {
      ctx.banco.semear(POST('camiseta'), postagem({ midia: fotos, produto, publicarEm: antes(1) }));
      ctx.banco.semear(POST('ruim'), postagem({ midia: fotos, produto: { ...produto, botao: 'link', link: 'http://loja.com.br' }, publicarEm: antes(2) }));
      const r = await feed('ana');
      expect(r.corpo.postagens.map((p) => [p.midia.tipo, p.produto])).toEqual([['fotos', null], ['fotos', null]]);
    });
  });

  it('pagina por antesDe, pulando as postagens de outra modalidade', async () => {
    for (let i = 0; i < FEED_LOTE + 10; i += 1) {
      ctx.banco.semear(POST(`p${String(i).padStart(3, '0')}`), postagem({ publicarEm: antes(i + 1), modalidades: i % 2 ? ['pil'] : [] }));
    }
    const um = await feed('ana', { limite: 20 });
    expect(um.corpo.postagens).toHaveLength(20);
    expect(um.corpo.postagens[0].id).toBe('p000');
    expect(um.corpo.proximo).toBe(antes(39).toISOString());
    const dois = await feed('ana', { limite: 20, antesDe: um.corpo.proximo });
    expect(dois.corpo.postagens[0].id).toBe('p040');
    expect(dois.corpo.postagens).toHaveLength(10);
    expect(dois.corpo.proximo).toBeNull();
  });

  it('conta os comentários que o aluno vê', async () => {
    ctx.banco.semear(POST('p1'), postagem());
    ctx.banco.semear(COM('c1'), { tenantId: ACAD, postId: 'p1', texto: 'oi', autor: { tipo: 'aluno', leadId: 'bia', nome: 'Beatriz L.' }, respondeA: null, oculto: false, criadoEm: antes(5) });
    ctx.banco.semear(COM('c2'), { tenantId: ACAD, postId: 'p1', texto: 'feio', autor: { tipo: 'aluno', leadId: 'bia', nome: 'Beatriz L.' }, respondeA: null, oculto: true, criadoEm: antes(4) });
    expect((await feed('ana')).corpo.postagens[0].comentariosTotal).toBe(1);
    expect((await feed('bia')).corpo.postagens[0].comentariosTotal).toBe(2);
  });

  it('recusa pedido inválido e credencial errada', async () => {
    expect((await feed('ana', { limite: 99 })).status).toBe(400);
    expect((await feed('ana', { antesDe: 'ontem' })).status).toBe(400);
    expect((await feed('a/b')).status).toBe(400);
    expect((await feed('ninguem')).status).toBe(404);
    expect((await chamar('coach-feed', { leadId: 'ana' }, { chave: 'sck_errada' })).status).toBe(401);
    ctx.limite.ok = false;
    expect((await feed('ana')).status).toBe(429);
  });
});

describe('coach-feed-curtir e coach-feed-vistas', () => {
  it('curte uma vez, descurte, e o contador acompanha', async () => {
    ctx.banco.semear(POST('p1'), postagem({ curtidas: 2 }));
    const curtir = (v, leadId = 'ana') => chamar('coach-feed-curtir', { leadId, postId: 'p1', curtir: v });
    expect((await curtir(true)).corpo).toEqual({ ok: true, curtidas: 3, euCurti: true });
    expect((await curtir(true)).corpo).toEqual({ ok: true, curtidas: 3, euCurti: true });
    expect(ctx.banco.ler(POST('p1')).curtidas).toBe(3);
    expect(ctx.banco.ler(A('stronix_feed_curtidas', 'p1_ana'))).toMatchObject({ postId: 'p1', leadId: 'ana' });
    expect((await feed('ana')).corpo.postagens[0].euCurti).toBe(true);
    expect((await curtir(false)).corpo).toEqual({ ok: true, curtidas: 2, euCurti: false });
    expect(ctx.banco.ler(A('stronix_feed_curtidas', 'p1_ana'))).toBeUndefined();
    expect((await chamar('coach-feed-curtir', { leadId: 'ana', postId: 'p1' })).status).toBe(400);
  });

  it('não deixa curtir a postagem que o aluno não vê', async () => {
    ctx.banco.semear(POST('pil'), postagem({ modalidades: ['pil'] }));
    ctx.banco.semear(POST('agendada'), postagem({ publicarEm: depois(30) }));
    expect((await chamar('coach-feed-curtir', { leadId: 'ana', postId: 'pil', curtir: true })).status).toBe(404);
    expect((await chamar('coach-feed-curtir', { leadId: 'ana', postId: 'agendada', curtir: true })).status).toBe(404);
    expect(ctx.banco.ler(POST('pil')).curtidas).toBeUndefined();
  });

  it('marca como vista uma vez por aluno, só o que ele vê', async () => {
    ctx.banco.semear(POST('p1'), postagem());
    ctx.banco.semear(POST('pil'), postagem({ modalidades: ['pil'] }));
    const ver = (leadId) => chamar('coach-feed-vistas', { leadId, ids: ['p1', 'pil', 'sumiu'] });
    expect((await ver('ana')).corpo).toEqual({ ok: true, novas: 1 });
    expect((await ver('ana')).corpo).toEqual({ ok: true, novas: 0 });
    expect((await ver('bia')).corpo).toEqual({ ok: true, novas: 2 });
    expect(ctx.banco.ler(POST('p1')).vistas).toBe(2);
    expect(ctx.banco.ler(POST('pil')).vistas).toBe(1);
    const lista = await feed('ana');
    expect(lista.corpo.postagens[0]).toMatchObject({ id: 'p1', vista: true });
    expect(lista.corpo.naoVistas).toBe(0);
    expect((await chamar('coach-feed-vistas', { leadId: 'ana', ids: [] })).status).toBe(400);
  });
});

describe('comentários pelo app', () => {
  beforeEach(() => {
    ctx.banco.semear(POST('p1'), postagem());
  });
  const comentar = (texto, leadId = 'ana', postId = 'p1') => chamar('coach-feed-comentar', { leadId, postId, texto });
  const lista = (leadId = 'ana', postId = 'p1') => chamar('coach-feed-comentarios', { leadId, postId });

  it('o comentário sai na hora, com o nome curto, e sem o id do colega', async () => {
    const r = await comentar('  Bora treinar!  ', 'bia');
    expect(r.status).toBe(201);
    expect(r.corpo.comentario).toMatchObject({ texto: 'Bora treinar!', autor: { tipo: 'aluno', nome: 'Você' }, meu: true });
    const gravado = ctx.banco.ler(COM(r.corpo.comentario.id));
    expect(gravado).toMatchObject({ postId: 'p1', autor: { tipo: 'aluno', leadId: 'bia', nome: 'Beatriz L.' }, oculto: false, respondeA: null });

    const daAna = await lista('ana');
    expect(daAna.corpo.comentarios).toEqual([
      expect.objectContaining({ texto: 'Bora treinar!', autor: { tipo: 'aluno', nome: 'Beatriz L.' }, meu: false }),
    ]);
    expect(JSON.stringify(daAna.corpo)).not.toContain('bia');
  });

  it('a resposta da academia sai com o nome da academia', async () => {
    ctx.banco.semear(COM('c1'), { tenantId: ACAD, postId: 'p1', texto: 'Que bom!', autor: { tipo: 'academia', id: 'u1', nome: 'Johnny' }, respondeA: { id: 'c0', nome: 'Ana S.' }, oculto: false, criadoEm: antes(1) });
    const [c] = (await lista()).corpo.comentarios;
    expect(c).toMatchObject({ autor: { tipo: 'academia', nome: 'STRONIX Academia' }, respondeA: { nome: 'Ana S.' } });
    expect(JSON.stringify(c)).not.toContain('Johnny');
  });

  it('o comentário oculto some para os outros e continua para quem escreveu', async () => {
    ctx.banco.semear(COM('c1'), { tenantId: ACAD, postId: 'p1', texto: 'xingou', autor: { tipo: 'aluno', leadId: 'bia', nome: 'Beatriz L.' }, respondeA: null, oculto: true, criadoEm: antes(2) });
    expect((await lista('ana')).corpo.comentarios).toEqual([]);
    expect((await lista('bia')).corpo.comentarios.map((c) => c.texto)).toEqual(['xingou']);
    expect((await chamar('coach-feed-denunciar', { leadId: 'ana', comentarioId: 'c1' })).status).toBe(404);
  });

  it('recusa texto vazio ou longo e postagem com comentários fechados', async () => {
    expect((await comentar('   ')).status).toBe(400);
    expect((await comentar('a'.repeat(501))).status).toBe(400);
    ctx.banco.semear(POST('fechada'), postagem({ comentarios: false }));
    expect((await comentar('oi', 'ana', 'fechada')).status).toBe(409);
    expect((await lista('ana', 'fechada')).corpo).toEqual({ comentariosAbertos: false, comentarios: [] });
  });

  it('o aluno apaga só o próprio comentário', async () => {
    const { corpo } = await comentar('meu', 'ana');
    const id = corpo.comentario.id;
    expect((await chamar('coach-feed-apagar-comentario', { leadId: 'bia', comentarioId: id })).status).toBe(404);
    expect(ctx.banco.ler(COM(id))).toBeDefined();
    expect((await chamar('coach-feed-apagar-comentario', { leadId: 'ana', comentarioId: id })).corpo).toEqual({ ok: true });
    expect(ctx.banco.ler(COM(id))).toBeUndefined();
  });

  it('denuncia uma vez por aluno, e ninguém denuncia o próprio', async () => {
    const { corpo } = await comentar('polêmico', 'bia');
    const id = corpo.comentario.id;
    const denunciar = (leadId) => chamar('coach-feed-denunciar', { leadId, comentarioId: id });
    expect((await denunciar('bia')).status).toBe(409);
    expect((await denunciar('ana')).corpo).toEqual({ ok: true });
    expect((await denunciar('ana')).corpo).toEqual({ ok: true });
    expect((await denunciar('caio')).corpo).toEqual({ ok: true });
    expect(ctx.banco.ler(COM(id))).toMatchObject({ denuncias: 2, denunciadoPor: ['ana', 'caio'] });
  });

  it('nome curto do aluno', () => {
    expect(nomeDoAluno('ana maria souza')).toBe('Ana S.');
    expect(nomeDoAluno('Caio')).toBe('Caio');
    expect(nomeDoAluno('  ')).toBe('Aluno');
  });
});

describe('coach-feed-avisos (aviso no celular)', () => {
  const avisos = (opts) => chamar('coach-feed-avisos', {}, opts);

  it('devolve a postagem que saiu, com quem vê, e só uma vez', async () => {
    ctx.banco.semear(POST('todos'), postagem({ texto: 'Aula especial sábado!', avisar: true, publicarEm: antes(2) }));
    ctx.banco.semear(POST('func'), postagem({ texto: 'Só funcional', avisar: true, modalidades: ['func'], publicarEm: antes(1) }));
    const r = await avisos();
    expect(r.status).toBe(200);
    expect(r.corpo.academia).toBe('STRONIX Academia');
    expect(r.corpo.avisos).toEqual([
      { postId: 'todos', texto: 'Aula especial sábado!', leadIds: ['ana', 'bia', 'caio'] },
      { postId: 'func', texto: 'Só funcional', leadIds: ['ana', 'caio'] },
    ]);
    expect(ctx.banco.ler(POST('todos')).avisadaEm).toBeTruthy();
    expect((await avisos()).corpo.avisos).toEqual([]);
  });

  it('não avisa sem a chave, agendada, velha ou já avisada', async () => {
    ctx.banco.semear(POST('sem'), postagem({ avisar: false, publicarEm: antes(1) }));
    ctx.banco.semear(POST('agendada'), postagem({ avisar: true, publicarEm: depois(30) }));
    ctx.banco.semear(POST('velha'), postagem({ avisar: true, publicarEm: antes(60 * 25) }));
    ctx.banco.semear(POST('ja'), postagem({ avisar: true, publicarEm: antes(3), avisadaEm: antes(2) }));
    expect((await avisos()).corpo.avisos).toEqual([]);
    expect(ctx.banco.ler(POST('agendada')).avisadaEm).toBeUndefined();
  });

  it('a agendada avisa quando chega a hora', async () => {
    ctx.banco.semear(POST('agendada'), postagem({ avisar: true, publicarEm: depois(10) }));
    expect((await avisos()).corpo.avisos).toEqual([]);
    vi.setSystemTime(depois(11));
    expect((await avisos()).corpo.avisos.map((a) => a.postId)).toEqual(['agendada']);
  });

  it('o texto do aviso', () => {
    expect(textoDoAviso({ texto: '  Oi  ' })).toBe('Oi');
    expect(textoDoAviso({ texto: 'a'.repeat(200) })).toHaveLength(120);
    expect(textoDoAviso({ texto: 'a'.repeat(200) }).endsWith('…')).toBe(true);
    expect(textoDoAviso({ texto: '', midia: { tipo: 'fotos', fotos: [{}] } })).toBe('A academia postou uma foto nova.');
    expect(textoDoAviso({ texto: '', midia: { tipo: 'fotos', fotos: [{}, {}] } })).toBe('A academia postou fotos novas.');
    expect(textoDoAviso({ texto: '', midia: { tipo: 'video' } })).toBe('A academia postou um vídeo novo.');
    // O produto sem descrição avisa com o nome dele.
    const produto = { nome: 'Camiseta STRONIX', precoCentavos: 8990, botao: 'whatsapp', link: null };
    expect(textoDoAviso({ texto: '', produto, midia: { tipo: 'fotos', fotos: [{}] } })).toBe('Camiseta STRONIX');
    expect(textoDoAviso({ texto: 'Chegou!', produto, midia: { tipo: 'fotos', fotos: [{}] } })).toBe('Chegou!');
    expect(postagemParaAvisar(null)).toBe(false);
  });

  it('recusa credencial errada e respeita o limite', async () => {
    expect((await avisos({ chave: 'sck_errada' })).status).toBe(401);
    ctx.limite.ok = false;
    expect((await avisos()).status).toBe(429);
  });
});
