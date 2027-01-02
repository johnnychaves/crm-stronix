// O Feed da academia (stronix_feed_postagens, stronix_feed_comentarios e
// stronix_feed_curtidas) mora no firestore.rules, publicado à mão. No molde do
// mensagensRules.test.js, o teste chama as gravações de verdade com um
// Firestore falso e cobra:
//   1. as chaves gravadas são as do hasOnly e do hasAll de cada regra;
//   2. a edição só mexe nas chaves que a regra deixa mudar;
//   3. o que se grava cabe nos limites e nas listas da regra;
//   4. quem lê e grava tem feed.postar e o módulo, e curtida é só do servidor;
//   5. o produto é opcional, e o número dos pedidos tem documento próprio.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ store: new Map(), writes: [], n: 0, apagadas: [] }));

vi.mock('../firebase.js', () => ({
  appId: 'acad',
  FEED_POSTAGENS_PATH: 'stronix_feed_postagens',
  FEED_COMENTARIOS_PATH: 'stronix_feed_comentarios',
  FEED_CURTIDAS_PATH: 'stronix_feed_curtidas',
  FEED_CONFIG_PATH: 'stronix_feed_config',
  FEED_PEDIDOS_ID: 'pedidos',
}));
vi.mock('../feed/fotos.js', () => ({
  subirFotos: async ({ fotos, postagemId }) => fotos.map((f, i) => (f.arquivo
    ? { url: `https://x/${postagemId}/${i}.jpg`, path: `tenants/acad/feed/${postagemId}/k-${i}.jpg`, largura: 1200, altura: 1500 }
    : { url: f.url, path: f.path, largura: f.largura ?? null, altura: f.altura ?? null })),
  apagarFotos: async ({ paths }) => { m.apagadas.push(...paths); },
}));
vi.mock('firebase/firestore', () => {
  const doc = (base, ...p) => {
    if (base && base.__col) {
      if (p.length) return { id: p[0], path: `${base.path}/${p[0]}` };
      m.n += 1;
      return { id: `novo${m.n}`, path: `${base.path}/novo${m.n}` };
    }
    return { id: p[p.length - 1], path: p.join('/') };
  };
  const salvar = (path, data) => { m.writes.push({ path, tipo: 'set', data: { ...data } }); m.store.set(path, { ...data }); };
  const mudar = (path, data) => {
    if (!m.store.has(path)) throw Object.assign(new Error('not found'), { code: 'not-found' });
    m.writes.push({ path, tipo: 'update', data: { ...data } });
    m.store.set(path, { ...m.store.get(path), ...data });
  };
  const apagar = (path) => { m.writes.push({ path, tipo: 'delete' }); m.store.delete(path); };
  return {
    doc,
    collection: (_db, ...p) => ({ __col: true, path: p.join('/') }),
    query: (col, ...filtros) => ({ col, filtros }),
    where: (campo, op, valor) => ({ campo, op, valor }),
    getDocs: async ({ col, filtros }) => ({
      docs: [...m.store.entries()]
        .filter(([path, d]) => path.startsWith(`${col.path}/`) && filtros.every((f) => d[f.campo] === f.valor))
        .map(([path, d]) => ({ id: path.split('/').pop(), ref: { path }, data: () => d })),
    }),
    serverTimestamp: () => 'SERVIDOR',
    Timestamp: { fromDate: (d) => ({ quando: d.getTime() }) },
    setDoc: async (ref, data) => salvar(ref.path, data),
    updateDoc: async (ref, data) => mudar(ref.path, data),
    deleteDoc: async (ref) => apagar(ref.path),
    writeBatch: () => {
      const pend = [];
      return {
        set: (ref, data) => pend.push(() => salvar(ref.path, data)),
        update: (ref, data) => pend.push(() => mudar(ref.path, data)),
        delete: (ref) => pend.push(() => apagar(ref.path)),
        commit: async () => pend.forEach((f) => f()),
      };
    },
  };
});

const w = await import('../feed/feedWrites.js');
const { rascunhoVazio, TEXTO_MAX, COMENTARIO_MAX, FOTOS_MAX } = await import('../feed/postagens.js');
const { FONTES_DE_VIDEO } = await import('../feed/video.js');
const { BOTOES_DO_PRODUTO, PRODUTO_LINK_MAX, PRODUTO_NOME_MAX, PRODUTO_PRECO_MAX } = await import('../feed/produto.js');

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const blocoDe = (colecao) => {
  const i = RULES.indexOf(`match /artifacts/{appId}/public/data/${colecao}/`);
  expect(i, colecao).toBeGreaterThan(-1);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i) + 1);
};
const listaDe = (texto) => texto.split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean).sort();
const lista = (bloco, nome) => {
  const achado = bloco.match(new RegExp(`request\\.resource\\.data\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`));
  expect(achado, nome).toBeTruthy();
  return listaDe(achado[1]);
};
const mudaveis = (bloco) => {
  const achado = bloco.match(/affectedKeys\(\)\.hasOnly\(\[([^\]]*)\]\)/);
  expect(achado).toBeTruthy();
  return listaDe(achado[1]);
};
const regraDe = (bloco, acao) => bloco.match(new RegExp(`allow ${acao}: if ([\\s\\S]*?);\\n`))?.[1] ?? '';

const POSTAGENS = blocoDe('stronix_feed_postagens');
const COMENTARIOS = blocoDe('stronix_feed_comentarios');
const CURTIDAS = blocoDe('stronix_feed_curtidas');
const VISTAS = blocoDe('stronix_feed_vistas');
const CONFIG = blocoDe('stronix_feed_config');
const P = 'artifacts/acad/public/data/stronix_feed_postagens';
const C = 'artifacts/acad/public/data/stronix_feed_comentarios';

const appUser = { id: 'g1', name: 'Johnny Bittencourt' };
const AGORA = Date.parse('2026-12-18T17:00:00Z');
const texto = { ...rascunhoVazio(), texto: 'Sábado tem Aulão de Natal!' };

beforeEach(() => { m.store.clear(); m.writes.length = 0; m.apagadas.length = 0; m.n = 0; });

describe('regras do Feed contra o que se grava', () => {
  it('criar: as chaves da regra, hora do servidor e a mídia no formato', async () => {
    const id = await w.criarPostagem({ db: {}, storage: {}, appUser, rascunho: texto, agora: AGORA });
    const d = m.store.get(`${P}/${id}`);
    // O produto é opcional: a aba aberta com a versão antiga não o manda.
    expect(lista(POSTAGENS, 'hasOnly')).toEqual([...lista(POSTAGENS, 'hasAll'), 'produto'].sort());
    expect(d.produto).toBeNull();
    expect(Object.keys(d).sort()).toEqual(lista(POSTAGENS, 'hasOnly'));
    expect(d).toMatchObject({ tenantId: 'acad', publicarEm: 'SERVIDOR', criadoEm: 'SERVIDOR', atualizadoEm: 'SERVIDOR', criadoPorId: 'g1', midia: { tipo: 'nenhuma', fotos: [], video: null } });
    expect(Object.keys(d.midia).sort()).toEqual(['fotos', 'tipo', 'video']);
    expect(regraDe(POSTAGENS, 'create')).toContain('request.resource.data.criadoEm == request.time');
  });

  it('vídeo: as chaves e o endereço que a regra aceita, das três fontes', async () => {
    for (const link of ['https://youtu.be/Xk3b9QmVb2E', 'https://vimeo.com/123456789/abc123def0', 'https://www.instagram.com/reel/C1a2B3c4D5e/']) {
      const id = await w.criarPostagem({ db: {}, storage: {}, appUser, rascunho: { ...texto, midia: 'video', videoLink: link }, agora: AGORA });
      const v = m.store.get(`${P}/${id}`).midia.video;
      expect(Object.keys(v).sort()).toEqual(['fonte', 'id', 'url', 'vertical']);
      expect(v.url).toMatch(/^https:\/\/(www[.])?(youtube[.]com|vimeo[.]com|instagram[.]com)\/.*$/);
      expect(v.url.length).toBeLessThanOrEqual(300);
    }
    expect(POSTAGENS).toContain(`m.video.fonte in [${FONTES_DE_VIDEO.map((f) => `'${f}'`).join(', ')}]`);
  });

  it('fotos sobem antes e vão no formato', async () => {
    const r = { ...texto, midia: 'fotos', fotos: [{ arquivo: {} }, { arquivo: {} }] };
    const id = await w.criarPostagem({ db: {}, storage: {}, appUser, rascunho: r, agora: AGORA });
    expect(m.store.get(`${P}/${id}`).midia.fotos).toHaveLength(2);
    expect(POSTAGENS).toContain(`m.fotos.size() <= ${FOTOS_MAX}`);
  });

  it('produto: as chaves exatas, os limites da regra e as fotos em midia', async () => {
    const base = { ...texto, midia: 'produto', fotos: [{ arquivo: {} }] };
    const regra = POSTAGENS.slice(POSTAGENS.indexOf('function produtoOk'), POSTAGENS.indexOf('function postagemOk'));
    const chaves = (nome) => listaDe(regra.match(new RegExp(`p\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`))[1]);
    for (const produto of [
      { nome: 'Camiseta STRONIX', preco: '89,90', botao: 'whatsapp', link: '' },
      { nome: 'Whey', preco: '', botao: 'link', link: 'https://loja.com.br/whey' },
    ]) {
      const id = await w.criarPostagem({ db: {}, storage: {}, appUser, rascunho: { ...base, produto }, agora: AGORA });
      const d = m.store.get(`${P}/${id}`);
      expect(d.midia).toMatchObject({ tipo: 'fotos', video: null });
      expect(Object.keys(d.produto).sort()).toEqual(chaves('hasOnly'));
      expect(chaves('hasAll')).toEqual(chaves('hasOnly'));
      expect(d.produto.link === null || /^https:\/\/[^ ]+$/.test(d.produto.link)).toBe(true);
      expect(d.produto.precoCentavos === null || Number.isInteger(d.produto.precoCentavos)).toBe(true);
    }
    expect(POSTAGENS).toContain("produtoOk(d.get('produto', null), d.midia)");
    expect(regra).toContain(`p.nome.size() > 0 && p.nome.size() <= ${PRODUTO_NOME_MAX}`);
    expect(regra).toContain(`p.precoCentavos is int && p.precoCentavos > 0 && p.precoCentavos <= ${PRODUTO_PRECO_MAX}`);
    expect(regra).toContain(`p.link.size() <= ${PRODUTO_LINK_MAX}`);
    expect(regra).toContain("p.link.matches('https://[^ ]+')");
    expect(regra).toContain(`p.botao in [${BOTOES_DO_PRODUTO.map((b) => `'${b.id}'`).join(', ')}]`);
    expect(regra).toContain("m.tipo == 'fotos'");
  });

  it('editar troca o produto, e virar outro tipo grava null', async () => {
    const rascunho = { ...texto, midia: 'produto', fotos: [{ arquivo: {} }], produto: { nome: 'Camiseta', preco: '89,90', botao: 'whatsapp', link: '' } };
    const id = await w.criarPostagem({ db: {}, storage: {}, appUser, rascunho, agora: AGORA });
    const salva = { ...m.store.get(`${P}/${id}`), id, publicarEm: new Date(AGORA - 1000) };
    m.writes.length = 0;
    await w.salvarPostagem({ db: {}, storage: {}, appUser, postagem: salva, rascunho: { ...rascunho, fotos: salva.midia.fotos, produto: { ...rascunho.produto, preco: '79,90' } }, agora: AGORA });
    for (const k of Object.keys(m.writes[0].data)) expect(mudaveis(POSTAGENS)).toContain(k);
    expect(m.store.get(`${P}/${id}`).produto.precoCentavos).toBe(7990);
    await w.salvarPostagem({ db: {}, storage: {}, appUser, postagem: salva, rascunho: { ...rascunho, midia: 'nenhuma' }, agora: AGORA });
    expect(m.store.get(`${P}/${id}`)).toMatchObject({ produto: null, midia: { tipo: 'nenhuma' } });
    expect(m.apagadas).toEqual([salva.midia.fotos[0].path]);
  });

  it('o WhatsApp dos pedidos: um documento, só o número, de quem posta', async () => {
    await w.gravarWhatsappDosPedidos({ db: {}, appUser, whatsapp: '(51) 9 9999-0000' });
    const [g] = m.writes;
    expect(g.path).toBe('artifacts/acad/public/data/stronix_feed_config/pedidos');
    expect(lista(CONFIG, 'hasOnly')).toEqual(lista(CONFIG, 'hasAll'));
    expect(Object.keys(g.data).sort()).toEqual(lista(CONFIG, 'hasOnly'));
    expect(g.data).toMatchObject({ tenantId: 'acad', whatsapp: '51999990000', atualizadoPorId: 'g1', atualizadoEm: 'SERVIDOR' });
    expect(CONFIG).toContain("request.resource.data.whatsapp.matches('[1-9][1-9][0-9]{8,9}')");
    expect(g.data.whatsapp).toMatch(/^[1-9][1-9][0-9]{8,9}$/);
    for (const acao of ['read', 'create, update']) {
      for (const trava of ["id == 'pedidos'", "pode(appId, ['feed.postar'])", "hasModule(appId, 'faltosos')", 'tenantActive(appId)', 'inTenant(appId)']) expect(regraDe(CONFIG, acao)).toContain(trava);
    }
    expect(regraDe(CONFIG, 'delete')).toBe('false');
    m.writes.length = 0;
    await expect(w.gravarWhatsappDosPedidos({ db: {}, appUser, whatsapp: '123' })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.writes).toEqual([]);
  });

  it('agendar grava o dia escolhido; a regra aceita até 91 dias', async () => {
    const quando = new Date(AGORA + 86400000);
    const id = await w.criarPostagem({ db: {}, storage: {}, appUser, rascunho: { ...texto, quando: 'agendar', publicarEm: quando }, agora: AGORA });
    expect(m.store.get(`${P}/${id}`).publicarEm).toEqual({ quando: quando.getTime() });
    expect(POSTAGENS).toContain("d.publicarEm < request.time + duration.value(91, 'd')");
  });

  it('fixar solta a outra fixada no mesmo lote, mexendo só no fixada', async () => {
    const a = await w.criarPostagem({ db: {}, storage: {}, appUser, rascunho: { ...texto, fixada: true }, agora: AGORA });
    m.writes.length = 0;
    const b = await w.criarPostagem({ db: {}, storage: {}, appUser, rascunho: { ...texto, fixada: true }, agora: AGORA });
    expect(m.store.get(`${P}/${a}`).fixada).toBe(false);
    expect(m.writes.find((x) => x.path === `${P}/${a}`).data).toEqual({ fixada: false });
    await w.fixarPostagem({ db: {}, id: a, fixar: true });
    expect(m.store.get(`${P}/${b}`).fixada).toBe(false);
    expect(m.store.get(`${P}/${a}`).fixada).toBe(true);
  });

  it('editar: só as chaves que a regra deixa mudar; a data só antes de sair', async () => {
    const id = await w.criarPostagem({ db: {}, storage: {}, appUser, rascunho: texto, agora: AGORA });
    const salva = { ...m.store.get(`${P}/${id}`), id, publicarEm: new Date(AGORA - 3600000) };
    m.writes.length = 0;
    await w.salvarPostagem({ db: {}, storage: {}, appUser: { id: 'c2', name: 'Ana' }, postagem: salva, rascunho: { ...texto, texto: 'Mudou', comentarios: false }, agora: AGORA });
    const [u] = m.writes;
    expect(u.tipo).toBe('update');
    for (const k of Object.keys(u.data)) expect(mudaveis(POSTAGENS)).toContain(k);
    expect(u.data).not.toHaveProperty('publicarEm');
    expect(u.data).toMatchObject({ texto: 'Mudou', comentarios: false, atualizadoPorId: 'c2', atualizadoEm: 'SERVIDOR' });

    const agendada = { ...salva, publicarEm: new Date(AGORA + 7200000) };
    m.writes.length = 0;
    await w.salvarPostagem({ db: {}, storage: {}, appUser, postagem: agendada, rascunho: { ...texto, quando: 'agora' }, agora: AGORA });
    expect(m.writes[0].data.publicarEm).toBe('SERVIDOR');
    expect(regraDe(POSTAGENS, 'update')).toContain('resource.data.publicarEm > request.time');
  });

  it('editar a postagem apagada em outra aba avisa; as fotos tiradas saem do Storage', async () => {
    await expect(w.salvarPostagem({ db: {}, storage: {}, appUser, postagem: { id: 'sumiu', publicarEm: new Date(AGORA - 1000) }, rascunho: texto, agora: AGORA }))
      .rejects.toMatchObject({ code: 'sumiu' });
    const id = await w.criarPostagem({ db: {}, storage: {}, appUser, rascunho: { ...texto, midia: 'fotos', fotos: [{ arquivo: {} }, { arquivo: {} }] }, agora: AGORA });
    const salva = { ...m.store.get(`${P}/${id}`), id, publicarEm: new Date(AGORA - 1000) };
    await w.salvarPostagem({ db: {}, storage: {}, appUser, postagem: salva, rascunho: { ...texto, midia: 'fotos', fotos: [salva.midia.fotos[1]] }, agora: AGORA });
    expect(m.apagadas).toEqual([salva.midia.fotos[0].path]);
  });

  it('rascunho inválido não grava', async () => {
    await expect(w.criarPostagem({ db: {}, storage: {}, appUser, rascunho: rascunhoVazio(), agora: AGORA })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.writes).toEqual([]);
    expect(POSTAGENS).toContain(`d.texto.size() <= ${TEXTO_MAX}`);
  });

  it('apagar tira a postagem, os comentários dela e as fotos', async () => {
    const id = await w.criarPostagem({ db: {}, storage: {}, appUser, rascunho: { ...texto, midia: 'fotos', fotos: [{ arquivo: {} }] }, agora: AGORA });
    const post = { ...m.store.get(`${P}/${id}`), id };
    m.store.set(`${C}/c1`, { postId: id, texto: 'oi', autor: { tipo: 'aluno' } });
    m.store.set(`${C}/c2`, { postId: 'outra', texto: 'oi', autor: { tipo: 'aluno' } });
    await w.apagarPostagem({ db: {}, storage: {}, postagem: post });
    expect(m.store.has(`${P}/${id}`)).toBe(false);
    expect(m.store.has(`${C}/c1`)).toBe(false);
    expect(m.store.has(`${C}/c2`)).toBe(true);
    expect(m.apagadas).toEqual([post.midia.fotos[0].path]);
    expect(regraDe(COMENTARIOS, 'delete')).toContain('!exists(');
  });

  it('responder: comentário da academia com as chaves da regra e a marca no do aluno', async () => {
    const id = await w.criarPostagem({ db: {}, storage: {}, appUser, rascunho: texto, agora: AGORA });
    m.store.set(`${C}/doaluno`, { postId: id, texto: 'Vai ter spinning?', autor: { tipo: 'aluno', leadId: 'l1', nome: 'Diego R.' }, oculto: false });
    m.writes.length = 0;
    await w.responderComentario({ db: {}, appUser, comentario: { id: 'doaluno', postId: id, autor: { nome: 'Diego R.' } }, texto: ' Vai sim! ' });
    const nova = m.writes.find((x) => x.tipo === 'set');
    expect(lista(COMENTARIOS, 'hasOnly')).toEqual(lista(COMENTARIOS, 'hasAll'));
    expect(Object.keys(nova.data).sort()).toEqual(lista(COMENTARIOS, 'hasOnly'));
    expect(nova.data).toMatchObject({ texto: 'Vai sim!', autor: { tipo: 'academia', id: 'g1', nome: 'Johnny Bittencourt' }, respondeA: { id: 'doaluno', nome: 'Diego R.' }, oculto: false, criadoEm: 'SERVIDOR' });
    expect(Object.keys(nova.data.autor).sort()).toEqual(['id', 'nome', 'tipo']);
    const marca = m.writes.find((x) => x.tipo === 'update');
    expect(Object.keys(marca.data)).toEqual(['respondido']);
    for (const k of Object.keys(marca.data)) expect(mudaveis(COMENTARIOS)).toContain(k);
    expect(COMENTARIOS).toContain(`request.resource.data.texto.size() <= ${COMENTARIO_MAX}`);
    expect(COMENTARIOS).toContain("request.resource.data.autor.tipo == 'academia'");
  });

  it('ocultar e mostrar mexem só nas chaves da regra; o do aluno não se apaga', async () => {
    m.store.set(`${C}/c1`, { postId: 'p', texto: 'spam', autor: { tipo: 'aluno' }, oculto: false });
    await w.ocultarComentario({ db: {}, appUser, id: 'c1', ocultar: true });
    await w.ocultarComentario({ db: {}, appUser, id: 'c1', ocultar: false });
    for (const u of m.writes) for (const k of Object.keys(u.data)) expect(mudaveis(COMENTARIOS)).toContain(k);
    expect(m.store.get(`${C}/c1`)).toMatchObject({ oculto: false, ocultoPorId: null, ocultoEm: null });
    await expect(w.apagarComentarioDaAcademia({ db: {}, comentario: { id: 'c1', autor: { tipo: 'aluno' } } })).rejects.toMatchObject({ code: 'invalido' });
    expect(regraDe(COMENTARIOS, 'delete')).toContain("resource.data.autor.tipo == 'academia'");
  });

  it('quem lê e grava tem feed.postar e o módulo; curtida e vista só o servidor', () => {
    for (const bloco of [POSTAGENS, COMENTARIOS]) {
      for (const acao of ['read', 'create', 'update', 'delete']) {
        expect(regraDe(bloco, acao)).toContain("pode(appId, ['feed.postar'])");
        expect(regraDe(bloco, acao)).toContain("hasModule(appId, 'faltosos')");
        expect(regraDe(bloco, acao)).toContain('tenantActive(appId)');
      }
    }
    expect(regraDe(CURTIDAS, 'read, write')).toBe('false');
    expect(regraDe(VISTAS, 'read, write')).toBe('false');
  });
});
