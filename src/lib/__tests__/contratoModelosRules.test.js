// Os modelos de contrato (stronix_contrato_modelos e as versões em
// stronix_contrato_modelo_versoes) moram no firestore.rules, publicado à mão.
// No molde do metasRules.test.js, o teste chama as gravações de verdade com um
// Firestore falso e cobra:
//   1. as chaves gravadas são as do hasOnly e do hasAll de cada regra;
//   2. o modelo nasce na versão 0, sem publicação, com a hora do servidor;
//   3. publicar grava a versão {modeloId}_{n} e sobe o número na mesma
//      transação, e a versão seguinte é n + 1;
//   4. o modelo publicado não se apaga, e a versão nunca muda nem se apaga;
//   5. quem grava tem cfg.contratos e o módulo; quem lê é da academia.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ store: new Map(), writes: [], n: 0 }));

vi.mock('../firebase.js', () => ({
  appId: 'acad',
  CONTRATO_MODELOS_PATH: 'stronix_contrato_modelos',
  CONTRATO_MODELO_VERSOES_PATH: 'stronix_contrato_modelo_versoes',
}));
vi.mock('firebase/firestore', () => {
  const doc = (base, ...p) => {
    if (base && base.__col) return { id: `novo${++m.n}`, path: `${base.path}/novo${m.n}` };
    return { id: p[p.length - 1], path: p.join('/') };
  };
  const salvar = (path, data, merge) => {
    const atual = merge ? m.store.get(path) || {} : {};
    const novo = { ...atual, ...data };
    m.writes.push({ path, data: novo, tipo: merge ? 'update' : 'set' });
    m.store.set(path, novo);
  };
  return {
    doc,
    collection: (_db, ...p) => ({ __col: true, path: p.join('/') }),
    serverTimestamp: () => 'SERVIDOR',
    setDoc: async (ref, data) => salvar(ref.path, data, false),
    updateDoc: async (ref, data) => salvar(ref.path, data, true),
    runTransaction: async (_db, fn) => {
      const pend = [];
      const r = await fn({
        get: async (ref) => ({ exists: () => m.store.has(ref.path), data: () => m.store.get(ref.path) }),
        set: (ref, data) => { pend.push(() => salvar(ref.path, data, false)); },
        update: (ref, data) => { pend.push(() => salvar(ref.path, data, true)); },
        delete: (ref) => { pend.push(() => { m.writes.push({ path: ref.path, tipo: 'delete' }); m.store.delete(ref.path); }); },
      });
      pend.forEach((f) => f());
      return r;
    },
  };
});

const { criarModelo, salvarModelo, publicarVersao, apagarModelo, arquivarModelo } = await import('../contratoModelos/modelosWrites.js');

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
const MODELOS = blocoDe('stronix_contrato_modelos');
const VERSOES = blocoDe('stronix_contrato_modelo_versoes');

const appUser = { id: 'g1', name: 'Johnny' };
const blocos = [{ t: 'p', c: [{ x: 'Eu, ' }, { k: 'aluno.nome' }] }];

beforeEach(() => { m.store.clear(); m.writes.length = 0; m.n = 0; });

describe('regras dos modelos de contrato contra o que se grava', () => {
  it('criar: as chaves da regra, versão 0, sem publicação, hora do servidor', async () => {
    const id = await criarModelo({ db: {}, nome: '  Planos longos ', blocos, origem: 'word', appUser });
    const [w] = m.writes;
    expect(w.path).toBe(`artifacts/acad/public/data/stronix_contrato_modelos/${id}`);
    expect(lista(MODELOS, 'hasOnly')).toEqual(lista(MODELOS, 'hasAll'));
    expect(Object.keys(w.data).sort()).toEqual(lista(MODELOS, 'hasOnly'));
    expect(w.data).toMatchObject({ tenantId: 'acad', nome: 'Planos longos', versao: 0, alterado: true, origem: 'word', arquivado: false, publicadoEm: null, criadoEm: 'SERVIDOR', atualizadoEm: 'SERVIDOR' });
    expect(regraDe(MODELOS, 'create')).toContain('request.resource.data.versao == 0');
  });

  it('salvar e arquivar mantêm as chaves e não mexem na versão', async () => {
    const id = await criarModelo({ db: {}, nome: 'A', blocos, appUser });
    await salvarModelo({ db: {}, id, nome: 'B', blocos, appUser });
    await arquivarModelo({ db: {}, id, arquivado: true, appUser });
    const d = m.store.get(`artifacts/acad/public/data/stronix_contrato_modelos/${id}`);
    expect(Object.keys(d).sort()).toEqual(lista(MODELOS, 'hasOnly'));
    expect(d).toMatchObject({ nome: 'B', versao: 0, arquivado: true, alterado: true });
  });

  it('publicar grava a versão {id}_{n} com as chaves da regra e sobe o número junto', async () => {
    const id = await criarModelo({ db: {}, nome: 'A', blocos, appUser });
    m.writes.length = 0;
    expect(await publicarVersao({ db: {}, id, nome: 'A', blocos, appUser })).toBe(1);
    const [versao, modelo] = m.writes;
    expect(versao.path).toBe(`artifacts/acad/public/data/stronix_contrato_modelo_versoes/${id}_1`);
    expect(lista(VERSOES, 'hasOnly')).toEqual(lista(VERSOES, 'hasAll'));
    expect(Object.keys(versao.data).sort()).toEqual(lista(VERSOES, 'hasOnly'));
    expect(versao.data).toMatchObject({ tenantId: 'acad', modeloId: id, versao: 1, publicadoEm: 'SERVIDOR', publicadoPorId: 'g1' });
    expect(modelo.data).toMatchObject({ versao: 1, alterado: false, publicadoEm: 'SERVIDOR' });
    expect(await publicarVersao({ db: {}, id, nome: 'A', blocos, appUser })).toBe(2);
    expect(regraDe(MODELOS, 'update')).toContain("existsAfter(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_contrato_modelo_versoes/$(id + '_' + string(request.resource.data.versao)))");
    expect(regraDe(VERSOES, 'create')).toContain("vid == request.resource.data.modeloId + '_' + string(request.resource.data.versao)");
    expect(regraDe(VERSOES, 'create')).toContain('.data.versao == request.resource.data.versao');
  });

  it('o modelo publicado não se apaga; a versão nunca muda nem se apaga', async () => {
    const id = await criarModelo({ db: {}, nome: 'A', blocos, appUser });
    await publicarVersao({ db: {}, id, nome: 'A', blocos, appUser });
    await expect(apagarModelo({ db: {}, id })).rejects.toMatchObject({ code: 'publicado' });
    expect(regraDe(MODELOS, 'delete')).toContain('resource.data.versao == 0');
    expect(VERSOES).toContain('allow update, delete: if false;');
    const outro = await criarModelo({ db: {}, nome: 'Rascunho', blocos, appUser });
    await apagarModelo({ db: {}, id: outro });
    expect(m.store.has(`artifacts/acad/public/data/stronix_contrato_modelos/${outro}`)).toBe(false);
  });

  it('publicar sem texto é recusado antes de gravar', async () => {
    const id = await criarModelo({ db: {}, nome: 'A', blocos: [], appUser });
    m.writes.length = 0;
    await expect(publicarVersao({ db: {}, id, nome: 'A', blocos: [], appUser })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.writes).toEqual([]);
  });

  it('quem grava tem cfg.contratos e o módulo; quem lê é da academia com o módulo', () => {
    for (const bloco of [MODELOS, VERSOES]) {
      expect(regraDe(bloco, 'read')).toContain("hasModule(appId, 'faltosos')");
      expect(regraDe(bloco, 'create')).toContain("pode(appId, ['cfg.contratos'])");
      expect(regraDe(bloco, 'create')).toContain("hasModule(appId, 'faltosos')");
    }
    expect(regraDe(MODELOS, 'update')).toContain("pode(appId, ['cfg.contratos'])");
    expect(regraDe(MODELOS, 'delete')).toContain("pode(appId, ['cfg.contratos'])");
  });
});
