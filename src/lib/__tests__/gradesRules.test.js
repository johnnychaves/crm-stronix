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
const {
  NOME_MAX, HORARIOS_MAX, rascunhoDaGrade, gerarHorarios, problemaDaGrade, gradeDoRascunho,
} = await import('../agenda/grades.js');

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

  // A grade de aula experimental e a de visita valem para todas as academias
  // (Johnny, 10/12/2026); a de aulas continua do Stronix 2.0.
  it('a regra exige a permissão; sem o módulo, só a grade de experimental ou de visita, e o professor também lê', () => {
    expect(regraDe('create, update')).toContain("pode(appId, ['agenda.grade'])");
    expect(regraDe('delete')).toContain("pode(appId, ['agenda.grade'])");
    expect(regraDe('read')).not.toContain('hasModule');
    expect(regraDe('read')).not.toContain('isProfessor');
    const junta = (t) => t.replace(/\s+/g, ' ');
    expect(junta(regraDe('create, update'))).toContain("(hasModule(appId, 'faltosos') || (gradeSoExp(request.resource.data) && (resource == null || gradeSoExp(resource.data))))");
    expect(regraDe('delete')).toContain("(hasModule(appId, 'faltosos') || gradeSoExp(resource.data))");
    expect(RULES).toContain("return data.get('tipo', 'aula') in ['experimental', 'visita'];");
  });

  it('os limites da regra são os da conta pura', () => {
    expect(Number(bloco.match(/name\.size\(\) <= (\d+)/)?.[1])).toBe(NOME_MAX);
    expect(Number(bloco.match(/horarios\.size\(\) <= (\d+)/)?.[1])).toBe(HORARIOS_MAX);
  });

  it('cada permissão exige a academia e o plano ativo, e o || só aparece na troca do módulo', () => {
    for (const a of ['read', 'create, update', 'delete']) {
      expect(regraDe(a), a).toContain('inTenant(appId) && tenantActive(appId)');
      const semOModulo = regraDe(a).replace(/\s+/g, ' ')
        .replace("(hasModule(appId, 'faltosos') || (gradeSoExp(request.resource.data) && (resource == null || gradeSoExp(resource.data))))", 'MODULO')
        .replace("(hasModule(appId, 'faltosos') || gradeSoExp(resource.data))", 'MODULO');
      expect(semOModulo, a).not.toContain('||');
    }
    const gravar = regraDe('create, update');
    for (const t of [
      'request.resource.data.tenantId == appId', 'request.resource.data.atualizadoEm == request.time',
      'request.resource.data.ativo is bool', 'request.resource.data.prazos is map', 'request.resource.data.horarios is list',
      "request.resource.data.tipo in ['aula', 'experimental', 'visita']",
    ]) expect(gravar).toContain(t);
  });

  it('o tipo da regra é o da conta pura, e a grade sem tipo grava como de aulas', async () => {
    const { TIPOS_DE_GRADE } = await import('../agenda/grades.js');
    const naRegra = bloco.match(/request\.resource\.data\.tipo in \[([^\]]*)\]/)[1].split(',').map((x) => x.trim().replace(/'/g, ''));
    expect(naRegra.sort()).toEqual(Object.values(TIPOS_DE_GRADE).sort());
    await salvarGrade({ db: {}, payload, appUser });
    expect(m.sets[0].data.tipo).toBe('aula');
    await salvarGrade({ db: {}, payload: { ...payload, tipo: 'visita' }, appUser });
    expect(m.sets[1].data.tipo).toBe('visita');
  });

  it('salvarGrade com a lista ainda carregando (null) grava order 1', async () => {
    await expect(salvarGrade({ db: {}, payload, grades: null, appUser })).resolves.toBe('novo1');
    expect(m.sets[0].data.order).toBe(1);
  });

  it('o payload real do gradeDoRascunho não leva undefined e tem as chaves da regra', async () => {
    const professores = [{ id: 'p1', nome: 'Leo', modalidadeIds: ['m1'] }];
    const ctx = { grades: [], modalities: [{ id: 'm1', name: 'Pilates' }], professores };
    const r = rascunhoDaGrade(null);
    r.name = 'Pilates manhã'; r.modalidadeId = 'm1'; r.professorId = 'p1';
    r.horarios = gerarHorarios({ dias: [1, 3], de: '08:00', ate: '10:00', intervaloMin: 60, duracaoMin: 50, vagas: 4 });
    expect(r.horarios.length).toBeGreaterThan(0);
    expect(problemaDaGrade(r, ctx)).toBeNull();
    await salvarGrade({ db: {}, payload: gradeDoRascunho(r, { professores }), appUser });
    const { data } = m.sets[0];
    expect(Object.keys(data).sort()).toEqual(lista('hasOnly'));
    expect(Object.keys(data)).toHaveLength(13);
    expect(Object.values(data).every((v) => v !== undefined)).toBe(true);
    for (const h of data.horarios) expect(Object.values(h).every((v) => v !== undefined)).toBe(true);
  });

  it('excluir apaga o documento certo', async () => {
    await excluirGrade({}, 'g9');
    expect(m.deletes).toEqual(['artifacts/acad/public/data/stronix_grades/g9']);
  });
});
