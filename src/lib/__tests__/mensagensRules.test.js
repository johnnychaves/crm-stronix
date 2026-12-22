// As mensagens automáticas (stronix_mensagens_automacoes e os ajustes em
// stronix_mensagens_config/ajustes) moram no firestore.rules, publicado à mão.
// No molde do contratoModelosRules.test.js, o teste chama as gravações de
// verdade com um Firestore falso e cobra:
//   1. as chaves gravadas são as do hasOnly e do hasAll de cada regra;
//   2. a automação nasce desligada, e só o ligarAutomacao muda a chave;
//   3. os valores gravados cabem nas listas e nos limites da regra;
//   4. quem lê e grava tem mensagens.montar e o módulo.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ store: new Map(), writes: [], n: 0 }));

vi.mock('../firebase.js', () => ({
  appId: 'acad',
  MENSAGENS_AUTOMACOES_PATH: 'stronix_mensagens_automacoes',
  MENSAGENS_CONFIG_PATH: 'stronix_mensagens_config',
  MENSAGENS_AJUSTES_ID: 'ajustes',
}));
vi.mock('firebase/firestore', () => {
  const doc = (base, ...p) => {
    if (base && base.__col) {
      if (p.length) return { id: p[0], path: `${base.path}/${p[0]}` };
      return { id: `novo${++m.n}`, path: `${base.path}/novo${m.n}` };
    }
    return { id: p[p.length - 1], path: p.join('/') };
  };
  const salvar = (path, data) => {
    m.writes.push({ path, data: { ...data } });
    m.store.set(path, { ...data });
  };
  return {
    doc,
    collection: (_db, ...p) => ({ __col: true, path: p.join('/') }),
    serverTimestamp: () => 'SERVIDOR',
    setDoc: async (ref, data) => salvar(ref.path, data),
    deleteDoc: async (ref) => { m.writes.push({ path: ref.path, tipo: 'delete' }); m.store.delete(ref.path); },
    writeBatch: () => {
      const pend = [];
      return { set: (ref, data) => pend.push(() => salvar(ref.path, data)), commit: async () => pend.forEach((f) => f()) };
    },
    runTransaction: async (_db, fn) => {
      const pend = [];
      const r = await fn({
        get: async (ref) => ({ exists: () => m.store.has(ref.path), data: () => m.store.get(ref.path) }),
        set: (ref, data) => { pend.push(() => salvar(ref.path, data)); },
      });
      pend.forEach((f) => f());
      return r;
    },
  };
});

const { criarAutomacao, salvarAutomacao, ligarAutomacao, apagarAutomacao, comecar, salvarAjustes, escolherNumero } = await import('../mensagens/mensagensWrites.js');
const { MODELOS, MODELOS_RECOMENDADOS, modeloDe } = await import('../mensagens/modelos.js');
const { GATILHO_IDS } = await import('../mensagens/catalogo.js');
const { rascunhoDoModelo, TEXTO_MAX } = await import('../mensagens/automacoes.js');
const { AJUSTES_PADRAO } = await import('../mensagens/ajustes.js');

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const blocoDe = (colecao) => {
  const i = RULES.indexOf(`match /artifacts/{appId}/public/data/${colecao}/`);
  expect(i, colecao).toBeGreaterThan(-1);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i) + 1);
};
const lista = (bloco, nome) => {
  const achado = bloco.match(new RegExp(`request\\.resource\\.data\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`));
  expect(achado, nome).toBeTruthy();
  return achado[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
};
const regraDe = (bloco, acao) => bloco.match(new RegExp(`allow ${acao}: if ([\\s\\S]*?);\\n`))?.[1] ?? '';
const listaDaRegra = (bloco, campo) => {
  const achado = bloco.match(new RegExp(`${campo.replace(/\./g, '\\.')} in \\[([^\\]]*)\\]`));
  expect(achado, campo).toBeTruthy();
  return achado[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
};
const AUTOMACOES = blocoDe('stronix_mensagens_automacoes');
const CONFIG = blocoDe('stronix_mensagens_config');
const PATH = 'artifacts/acad/public/data/stronix_mensagens_automacoes';
const AJUSTES = 'artifacts/acad/public/data/stronix_mensagens_config/ajustes';

const appUser = { id: 'g1', name: 'Johnny' };
const rascunho = rascunhoDoModelo(modeloDe('parcela_3_dias'));

beforeEach(() => { m.store.clear(); m.writes.length = 0; m.n = 0; });

describe('regras das mensagens automáticas contra o que se grava', () => {
  it('criar: as chaves da regra, desligada, hora do servidor', async () => {
    const id = await criarAutomacao({ db: {}, appUser, rascunho });
    const [w] = m.writes;
    expect(w.path).toBe(`${PATH}/${id}`);
    expect(lista(AUTOMACOES, 'hasOnly')).toEqual(lista(AUTOMACOES, 'hasAll'));
    expect(Object.keys(w.data).sort()).toEqual(lista(AUTOMACOES, 'hasOnly'));
    expect(w.data).toMatchObject({ tenantId: 'acad', ligada: false, criadoPorId: 'g1', criadoEm: 'SERVIDOR', atualizadoEm: 'SERVIDOR', atualizadoPorNome: 'Johnny', modeloId: 'parcela_3_dias' });
    expect(AUTOMACOES).toContain('&& d.ligada is bool');
    expect(regraDe(AUTOMACOES, 'create')).toContain('request.resource.data.criadoEm == request.time');
    expect(regraDe(AUTOMACOES, 'create')).toContain('request.resource.data.ligada == false');
  });

  it('salvar grava por cima, guarda quem criou e continua desligada', async () => {
    const id = await criarAutomacao({ db: {}, appUser, rascunho });
    await salvarAutomacao({ db: {}, appUser: { id: 'c2', name: 'Ana' }, id, rascunho: { ...rascunho, nome: 'Outro nome' } });
    const d = m.store.get(`${PATH}/${id}`);
    expect(Object.keys(d).sort()).toEqual(lista(AUTOMACOES, 'hasOnly'));
    expect(d).toMatchObject({ nome: 'Outro nome', ligada: false, criadoPorId: 'g1', atualizadoPorId: 'c2' });
    expect(regraDe(AUTOMACOES, 'update')).toContain('request.resource.data.criadoEm == resource.data.criadoEm');
  });

  it('ligar e desligar mantêm o resto e as chaves da regra; salvar mantém a ligada', async () => {
    const id = await criarAutomacao({ db: {}, appUser, rascunho });
    await ligarAutomacao({ db: {}, appUser: { id: 'c2', name: 'Ana' }, id, ligada: true });
    let d = m.store.get(`${PATH}/${id}`);
    expect(Object.keys(d).sort()).toEqual(lista(AUTOMACOES, 'hasOnly'));
    expect(d).toMatchObject({ ligada: true, nome: rascunho.nome, criadoPorId: 'g1', atualizadoPorId: 'c2' });
    await salvarAutomacao({ db: {}, appUser, id, rascunho: { ...rascunho, nome: 'Outro' } });
    expect(m.store.get(`${PATH}/${id}`)).toMatchObject({ ligada: true, nome: 'Outro' });
    await ligarAutomacao({ db: {}, appUser, id, ligada: false });
    d = m.store.get(`${PATH}/${id}`);
    expect(d.ligada).toBe(false);
    await expect(ligarAutomacao({ db: {}, appUser, id: 'sumiu', ligada: true })).rejects.toMatchObject({ code: 'sumiu' });
  });

  it('salvar a automação apagada em outra aba recusa', async () => {
    await expect(salvarAutomacao({ db: {}, appUser, id: 'sumiu', rascunho })).rejects.toMatchObject({ code: 'sumiu' });
    expect(m.writes).toEqual([]);
  });

  it('rascunho inválido não grava', async () => {
    await expect(criarAutomacao({ db: {}, appUser, rascunho: { ...rascunho, canais: [] } })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.writes).toEqual([]);
  });

  it('apagar tira o documento', async () => {
    const id = await criarAutomacao({ db: {}, appUser, rascunho });
    await apagarAutomacao({ db: {}, id });
    expect(m.store.has(`${PATH}/${id}`)).toBe(false);
    expect(regraDe(AUTOMACOES, 'delete')).toContain("pode(appId, ['mensagens.montar'])");
  });

  it('começar pelos modelos: um documento desligado por modelo e os ajustes com a marca', async () => {
    expect(await comecar({ db: {}, appUser, modeloIds: MODELOS_RECOMENDADOS, ajustes: AJUSTES_PADRAO })).toBe(MODELOS_RECOMENDADOS.length);
    const automacoes = m.writes.filter((w) => w.path.startsWith(PATH));
    expect(automacoes).toHaveLength(MODELOS_RECOMENDADOS.length);
    for (const w of automacoes) {
      expect(Object.keys(w.data).sort()).toEqual(lista(AUTOMACOES, 'hasOnly'));
      expect(w.data.ligada).toBe(false);
    }
    const ajustes = m.store.get(AJUSTES);
    // O número das automações é opcional na regra (aba aberta antes da parte 3 grava sem ele).
    expect(lista(CONFIG, 'hasOnly').filter((k) => !k.startsWith('zapCanal'))).toEqual(lista(CONFIG, 'hasAll'));
    expect(Object.keys(ajustes).sort()).toEqual(lista(CONFIG, 'hasOnly'));
    expect(ajustes).toMatchObject({ comecou: true, horaInicio: '08:00', horaFim: '20:00', dias: [1, 2, 3, 4, 5, 6], maxPorAluno: 2 });
  });

  it('começar em branco só grava os ajustes', async () => {
    expect(await comecar({ db: {}, appUser, modeloIds: [], ajustes: null })).toBe(0);
    expect(m.writes.map((w) => w.path)).toEqual([AJUSTES]);
  });

  it('salvar ajustes confere antes e grava as chaves da regra', async () => {
    await expect(salvarAjustes({ db: {}, appUser, ajustes: { ...AJUSTES_PADRAO, horaFim: '07:00' } })).rejects.toMatchObject({ code: 'invalido' });
    await salvarAjustes({ db: {}, appUser, ajustes: { ...AJUSTES_PADRAO, dias: [6, 1], comecou: true } });
    const d = m.store.get(AJUSTES);
    expect(Object.keys(d).sort()).toEqual(lista(CONFIG, 'hasOnly'));
    expect(d.dias).toEqual([1, 6]);
    expect(regraDe(CONFIG, 'delete')).toBe('false');
    expect(CONFIG).toContain("id == 'ajustes'");
  });

  it('escolher o WhatsApp das automações grava os ajustes salvos com o número, e tirar volta a null', async () => {
    const canal = { id: '0f8e2c1a-1b2c-4d5e-8f90-123456789abc', nome: 'Automações' };
    await escolherNumero({ db: {}, appUser, ajustes: { ...AJUSTES_PADRAO, maxPorAluno: 3, comecou: true }, canal });
    let d = m.store.get(AJUSTES);
    expect(Object.keys(d).sort()).toEqual(lista(CONFIG, 'hasOnly'));
    expect(d).toMatchObject({ zapCanalId: canal.id, zapCanalNome: 'Automações', maxPorAluno: 3, comecou: true });
    await escolherNumero({ db: {}, appUser, ajustes: d, canal: null });
    d = m.store.get(AJUSTES);
    expect(d).toMatchObject({ zapCanalId: null, zapCanalNome: null, maxPorAluno: 3 });
    await expect(escolherNumero({ db: {}, appUser, ajustes: d, canal: { id: '../x', nome: 'X' } })).rejects.toMatchObject({ code: 'invalido' });
    // A regra confere o mesmo formato e o nome até 60.
    const update = regraDe(CONFIG, 'create, update');
    expect(update).toContain("request.resource.data.zapCanalNome.size() <= 60");
    expect(update).toContain("request.resource.data.get('zapCanalId', null) == null");
    expect(lista(CONFIG, 'hasAll')).not.toContain('zapCanalId');
  });

  it('todo modelo cabe na regra: gatilho, tipo, quando, canais e tamanhos', () => {
    expect(listaDaRegra(AUTOMACOES, 'd.gatilho')).toEqual([...GATILHO_IDS].sort());
    expect(listaDaRegra(AUTOMACOES, 'd.tipo')).toEqual(['relacionamento', 'servico']);
    expect(listaDaRegra(AUTOMACOES, 'd.quando.referencia')).toEqual(['antes', 'depois', 'fato', 'no_dia']);
    for (const [c, max] of Object.entries(TEXTO_MAX)) expect(AUTOMACOES).toContain(`d.textos.${c}.size() <= ${max}`);
    for (const mo of MODELOS) {
      expect(mo.quando.dias.length).toBeLessThanOrEqual(3);
      expect(mo.id.length).toBeLessThanOrEqual(40);
    }
  });

  it('quem lê e grava tem mensagens.montar e o módulo', () => {
    for (const acao of ['read', 'create', 'update', 'delete']) {
      expect(regraDe(AUTOMACOES, acao)).toContain("pode(appId, ['mensagens.montar'])");
      expect(regraDe(AUTOMACOES, acao)).toContain("hasModule(appId, 'faltosos')");
    }
    for (const acao of ['read', 'create, update']) {
      expect(regraDe(CONFIG, acao)).toContain("pode(appId, ['mensagens.montar'])");
      expect(regraDe(CONFIG, acao)).toContain("hasModule(appId, 'faltosos')");
    }
  });
});
