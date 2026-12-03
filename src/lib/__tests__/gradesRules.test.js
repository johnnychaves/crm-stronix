// src/lib/__tests__/gradesRules.test.js
// A grade de horários (stronix_grades) mora no firestore.rules, que o Johnny
// publica à mão no console (spec 2026-12-03-agendas). No molde do
// metasRules.test.js, chama a gravação de verdade com um Firestore falso e cobra:
//   1. as chaves gravadas são as do hasOnly e do hasAll da regra;
//   2. o documento leva a academia e a hora do servidor;
//   3. criar dá order = maior + 1, editar mantém order e id;
//   4. a regra exige a permissão e o módulo, e o professor também lê;
//   5. excluir apaga o documento certo.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ sets: [], deletes: [] }));

vi.mock('../firebase.js', () => ({ appId: 'acad', GRADES_PATH: 'stronix_grades' }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...p) => ({ path: p.join('/') }),
  doc: (a, id = 'novo1') => ({ id, path: `${a.path}/${id}` }),
  serverTimestamp: () => 'SERVIDOR',
  setDoc: async (ref, data, opts) => { m.sets.push({ path: ref.path, data, opts }); },
  deleteDoc: async (ref) => { m.deletes.push(ref.path); },
}));

const { salvarGrade, excluirGrade } = await import('../agenda/gradesWrites.js');

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const bloco = (() => {
  const i = RULES.indexOf('match /artifacts/{appId}/public/data/stronix_grades/{id}');
  expect(i).toBeGreaterThan(-1);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i));
})();
const lista = (nome) => {
  const achado = bloco.match(new RegExp(`request\\.resource\\.data\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`));
  expect(achado, nome).toBeTruthy();
  return achado[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
};
const regraDe = (acao) => bloco.match(new RegExp(`allow ${acao}: if ([\\s\\S]*?);(?:\\n|$)`))?.[1] ?? '';

const appUser = { id: 'g1' };
const payload = {
  name: 'Pilates manhã', modalidadeId: 'mod1', unitId: null, professorId: 'p1', professorName: 'Leo',
  ativo: true, order: null, prazos: { checkinAbreDias: 3 }, horarios: [{ id: 'h1' }],
};

beforeEach(() => { m.sets.length = 0; m.deletes.length = 0; });

describe('regra de stronix_grades contra o que a grade grava', () => {
  it('o documento tem exatamente as chaves da regra, com a academia e a hora do servidor', async () => {
    await salvarGrade({ db: {}, payload, appUser });
    const [w] = m.sets;
    expect(w.opts).toBeUndefined();
    expect(lista('hasOnly')).toEqual(lista('hasAll'));
    expect(Object.keys(w.data).sort()).toEqual(lista('hasOnly'));
    expect(w.data.tenantId).toBe('acad');
    expect(w.data.atualizadoEm).toBe('SERVIDOR');
    expect(w.data.atualizadoPorId).toBe('g1');
    expect(w.path).toBe('artifacts/acad/public/data/stronix_grades/novo1');
  });

  it('criar dá order = maior + 1 e devolve o id; lista vazia dá 1', async () => {
    expect(await salvarGrade({ db: {}, payload, appUser })).toBe('novo1');
    expect(m.sets[0].data.order).toBe(1);
    await salvarGrade({ db: {}, payload, grades: [{ id: 'a', order: 4 }, { id: 'b' }], appUser });
    expect(m.sets[1].data.order).toBe(5);
  });

  it('editar mantém o order e o id', async () => {
    const id = await salvarGrade({ db: {}, id: 'g9', payload, grades: [{ id: 'g9', order: 7 }, { id: 'x', order: 9 }], appUser });
    expect(id).toBe('g9');
    expect(m.sets[0].path).toBe('artifacts/acad/public/data/stronix_grades/g9');
    expect(m.sets[0].data.order).toBe(7);
  });

  it('a regra exige a permissão e o módulo, e o professor também lê', () => {
    expect(regraDe('create, update')).toContain("pode(appId, ['agenda.grade'])");
    expect(regraDe('delete')).toContain("pode(appId, ['agenda.grade'])");
    for (const a of ['read', 'create, update', 'delete']) expect(regraDe(a), a).toContain("hasModule(appId, 'faltosos')");
    expect(regraDe('read')).not.toContain('isProfessor');
  });

  it('excluir apaga o documento certo', async () => {
    await excluirGrade({}, 'g9');
    expect(m.deletes).toEqual(['artifacts/acad/public/data/stronix_grades/g9']);
  });
});
