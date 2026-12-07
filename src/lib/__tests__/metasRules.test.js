// src/lib/__tests__/metasRules.test.js
// As Metas da academia (stronix_metas) moram no firestore.rules, que o Johnny
// publica à mão no console (spec 2026-11-29-comissao-no-contrato-e-metas). A
// regra confere as chaves do documento do mês que o metasWrites.js grava, e
// nada no código ligava os dois. No molde do titulosRules.test.js, este teste
// chama as gravações de verdade, com um Firestore falso, e cobra:
//   1. as chaves gravadas são as do hasOnly e do hasAll da regra;
//   2. o documento leva a academia, o mês do id e a hora do servidor;
//   3. a segunda meta é acrescentada e a meta editada é trocada;
//   4. a cópia do mês anterior recusa o mês que já tem metas;
//   5. só o gestor grava, quem lê é da academia com o módulo e sem ser
//      professor, e ninguém apaga.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ store: new Map(), writes: [] }));

vi.mock('../firebase.js', () => ({ appId: 'acad', METAS_PATH: 'stronix_metas' }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...p) => ({ id: p[p.length - 1], path: p.join('/') }),
  serverTimestamp: () => 'SERVIDOR',
  runTransaction: async (_db, fn) => {
    const pend = [];
    await fn({
      get: async (ref) => ({ exists: () => m.store.has(ref.path), data: () => m.store.get(ref.path) }),
      set: (ref, data) => { pend.push({ path: ref.path, data }); },
    });
    for (const w of pend) { m.writes.push(w); m.store.set(w.path, w.data); }
  },
}));

const { salvarMeta, copiarMesAnterior } = await import('../metas/metasWrites.js');

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const bloco = (() => {
  const i = RULES.indexOf('match /artifacts/{appId}/public/data/stronix_metas/{mes}');
  expect(i).toBeGreaterThan(-1);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i));
})();
const lista = (nome) => {
  const achado = bloco.match(new RegExp(`request\\.resource\\.data\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`));
  expect(achado, nome).toBeTruthy();
  return achado[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
};
const regraDe = (acao) => bloco.match(new RegExp(`allow ${acao}: if ([\\s\\S]*?);\\n`))?.[1] ?? '';

const D = 'artifacts/acad/public/data/stronix_metas/2026-11';
const appUser = { id: 'g1', name: 'Johnny' };
const fat = { id: 'm1', tipo: 'faturamento', alvo: 6000000, divisao: [] };
const alunos = { id: 'm2', tipo: 'alunos', alvo: 600, divisao: [{ userId: 'a', alvo: 300 }] };

beforeEach(() => { m.store.clear(); m.writes.length = 0; });

describe('regra de stronix_metas contra o que as Metas gravam', () => {
  it('o documento do mês tem exatamente as chaves da regra, com a academia, o mês e a hora do servidor', async () => {
    await salvarMeta({ db: {}, mes: '2026-11', meta: fat, appUser });
    const [w] = m.writes;
    expect(w.path).toBe(D);
    expect(lista('hasOnly')).toEqual(lista('hasAll'));
    expect(Object.keys(w.data).sort()).toEqual(lista('hasOnly'));
    expect(w.data).toEqual({ tenantId: 'acad', mes: '2026-11', metas: [fat], atualizadoPorId: 'g1', atualizadoEm: 'SERVIDOR' });
    const grava = regraDe('create, update');
    for (const trecho of [
      'request.resource.data.tenantId == appId',
      'request.resource.data.mes == mes',
      'request.resource.data.metas is list',
      'request.resource.data.atualizadoEm == request.time',
    ]) expect(grava, trecho).toContain(trecho);
  });

  it('a segunda meta entra no fim, e a editada troca pelo id', async () => {
    await salvarMeta({ db: {}, mes: '2026-11', meta: fat, appUser });
    await salvarMeta({ db: {}, mes: '2026-11', meta: alunos, appUser });
    expect(m.store.get(D).metas).toEqual([fat, alunos]);
    await salvarMeta({ db: {}, mes: '2026-11', meta: { ...fat, alvo: 7000000 }, appUser });
    expect(m.store.get(D).metas.map((x) => x.alvo)).toEqual([7000000, 600]);
  });

  it('copiar grava o mês vazio e recusa o mês que já tem metas', async () => {
    await copiarMesAnterior({ db: {}, mes: '2026-11', metas: [fat, alunos], appUser });
    expect(m.store.get(D).metas).toEqual([fat, alunos]);
    expect(Object.keys(m.writes[0].data).sort()).toEqual(lista('hasOnly'));
    await expect(copiarMesAnterior({ db: {}, mes: '2026-11', metas: [fat], appUser })).rejects.toMatchObject({ code: 'mes-com-metas' });
    expect(m.writes).toHaveLength(1);
  });

  it('só o gestor grava; quem lê é da academia com o módulo e sem ser professor; ninguém apaga', () => {
    expect(regraDe('create, update')).toContain("pode(appId, ['cfg.metas'])");
    expect(regraDe('create, update')).toContain("hasModule(appId, 'faltosos')");
    expect(regraDe('read')).toContain("hasModule(appId, 'faltosos')");
    expect(regraDe('read')).toContain("(atende(appId) || pode(appId, ['cfg.metas', 'tela.gerencial']))");
    expect(bloco).toMatch(/allow delete: if false;/);
  });
});
