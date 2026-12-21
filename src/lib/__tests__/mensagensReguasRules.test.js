// As réguas de follow-up dos leads (stronix_mensagens_reguas e a configuração
// em stronix_mensagens_reguas_config/leads) moram no firestore.rules,
// publicado à mão. No molde do mensagensRules.test.js, o teste chama as
// gravações de verdade com um Firestore falso e cobra:
//   1. as chaves gravadas são as do hasOnly e do hasAll de cada regra;
//   2. a régua nasce desligada, só o ligarRegua a liga, e salvar não mexe nisso;
//   3. os valores gravados cabem nas listas e nos limites da regra;
//   4. quem lê e grava tem mensagens.montar e o módulo, e ninguém apaga.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ store: new Map(), writes: [] }));

vi.mock('../firebase.js', () => ({
  appId: 'acad',
  MENSAGENS_REGUAS_PATH: 'stronix_mensagens_reguas',
  MENSAGENS_REGUAS_CONFIG_PATH: 'stronix_mensagens_reguas_config',
  MENSAGENS_REGUAS_CONFIG_ID: 'leads',
}));
vi.mock('firebase/firestore', () => {
  const doc = (base, ...p) => (base && base.__col ? { id: p[0], path: `${base.path}/${p[0]}` } : { id: p[p.length - 1], path: p.join('/') });
  const salvar = (path, data) => {
    m.writes.push({ path, data: { ...data } });
    m.store.set(path, { ...data });
  };
  return {
    doc,
    collection: (_db, ...p) => ({ __col: true, path: p.join('/') }),
    serverTimestamp: () => 'SERVIDOR',
    setDoc: async (ref, data) => salvar(ref.path, data),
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

const { comecarReguas, trazerRegua, salvarRegua, salvarConfigDasReguas, ligarRegua } = await import('../mensagens/reguasWrites.js');
const { CONFIG_PADRAO, ETAPAS_MAX, FUNIS_MAX, FIM_SEM_RESPOSTA, NOME_MAX, PASSES_SEMANA_MAX, PASSE_ESGOTADO, PRECOS_MAX, REGUA_IDS, reguaDoModelo } = await import('../mensagens/reguas.js');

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
const listaDe = (bloco, expr) => {
  const achado = bloco.match(new RegExp(`${expr.replace(/[.()]/g, '\\$&')} in \\[([^\\]]*)\\]`));
  expect(achado, expr).toBeTruthy();
  return achado[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
};
const REGUAS = blocoDe('stronix_mensagens_reguas');
const CONFIG = blocoDe('stronix_mensagens_reguas_config');
const PATH = 'artifacts/acad/public/data/stronix_mensagens_reguas';
const CONFIG_DOC = 'artifacts/acad/public/data/stronix_mensagens_reguas_config/leads';

const appUser = { id: 'g1', name: 'Johnny' };
const config = { ...CONFIG_PADRAO, precos: { m1: 10900 } };

beforeEach(() => { m.store.clear(); m.writes.length = 0; });

describe('regras das réguas de leads contra o que se grava', () => {
  it('a primeira vez: as réguas escolhidas, desligadas, e a configuração com a marca', async () => {
    expect(await comecarReguas({ db: {}, appUser, reguaIds: ['faltou', 'cadastro'], config })).toBe(2);
    expect(lista(REGUAS, 'hasOnly')).toEqual(lista(REGUAS, 'hasAll'));
    for (const id of ['faltou', 'cadastro']) {
      const d = m.store.get(`${PATH}/${id}`);
      expect(Object.keys(d).sort()).toEqual(lista(REGUAS, 'hasOnly'));
      expect(d).toMatchObject({ tenantId: 'acad', ligada: false, criadoPorId: 'g1', criadoEm: 'SERVIDOR', atualizadoEm: 'SERVIDOR', atualizadoPorNome: 'Johnny' });
    }
    expect(m.store.has(`${PATH}/veio`)).toBe(false);
    const c = m.store.get(CONFIG_DOC);
    expect(lista(CONFIG, 'hasOnly')).toEqual(lista(CONFIG, 'hasAll'));
    expect(Object.keys(c).sort()).toEqual(lista(CONFIG, 'hasOnly'));
    expect(c).toMatchObject({ comecou: true, passesSemana: 10, passeEsgotado: 'pular', precos: { m1: 10900 } });
    expect(regraDe(REGUAS, 'create')).toContain('request.resource.data.ligada == false');
    expect(regraDe(REGUAS, 'create')).toContain('request.resource.data.criadoEm == request.time');
  });

  it('a régua que outra aba já criou fica como está', async () => {
    await comecarReguas({ db: {}, appUser, reguaIds: ['faltou'], config });
    m.writes.length = 0;
    expect(await comecarReguas({ db: {}, appUser: { id: 'c2', name: 'Ana' }, reguaIds: [...REGUA_IDS], config })).toBe(2);
    expect(m.writes.map((w) => w.path)).not.toContain(`${PATH}/faltou`);
    expect(m.store.get(`${PATH}/faltou`).criadoPorId).toBe('g1');
  });

  it('configuração inválida não grava nada', async () => {
    await expect(comecarReguas({ db: {}, appUser, reguaIds: ['faltou'], config: { ...config, passesSemana: 0 } })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.writes).toEqual([]);
  });

  it('trazer uma régua que não está na lista, e recusar a que já está', async () => {
    await trazerRegua({ db: {}, appUser, id: 'veio' });
    expect(Object.keys(m.store.get(`${PATH}/veio`)).sort()).toEqual(lista(REGUAS, 'hasOnly'));
    await expect(trazerRegua({ db: {}, appUser, id: 'veio' })).rejects.toMatchObject({ code: 'existe' });
    await expect(trazerRegua({ db: {}, appUser, id: 'outra' })).rejects.toMatchObject({ code: 'invalido' });
    expect(listaDe(REGUAS, 'id')).toEqual([...REGUA_IDS].sort());
  });

  it('salvar grava por cima, guarda quem criou e continua desligada', async () => {
    await trazerRegua({ db: {}, appUser, id: 'faltou' });
    const r = reguaDoModelo('faltou');
    await salvarRegua({ db: {}, appUser: { id: 'c2', name: 'Ana' }, rascunho: { ...r, nome: 'Faltou' } });
    const d = m.store.get(`${PATH}/faltou`);
    expect(Object.keys(d).sort()).toEqual(lista(REGUAS, 'hasOnly'));
    expect(d).toMatchObject({ nome: 'Faltou', ligada: false, criadoPorId: 'g1', atualizadoPorId: 'c2' });
    const update = regraDe(REGUAS, 'update');
    expect(update).not.toContain('request.resource.data.ligada == false');
    expect(update).toContain('request.resource.data.criadoEm == resource.data.criadoEm');
  });

  it('ligar confere a régua, grava as mesmas chaves, e salvar depois continua ligada', async () => {
    await trazerRegua({ db: {}, appUser, id: 'faltou' });
    await ligarRegua({ db: {}, appUser, id: 'faltou', ligada: true });
    const d = m.store.get(`${PATH}/faltou`);
    expect(Object.keys(d).sort()).toEqual(lista(REGUAS, 'hasOnly'));
    expect(d).toMatchObject({ ligada: true, criadoPorId: 'g1' });
    await salvarRegua({ db: {}, appUser, rascunho: reguaDoModelo('faltou') });
    expect(m.store.get(`${PATH}/faltou`).ligada).toBe(true);
    await ligarRegua({ db: {}, appUser, id: 'faltou', ligada: false });
    expect(m.store.get(`${PATH}/faltou`).ligada).toBe(false);
    await expect(ligarRegua({ db: {}, appUser, id: 'veio', ligada: true })).rejects.toMatchObject({ code: 'sumiu' });
  });

  it('ligar uma régua que ficou inválida (hora fora da janela de agora) recusa', async () => {
    await trazerRegua({ db: {}, appUser, id: 'veio' });
    const ajustes = { horaInicio: '08:00', horaFim: '09:00', dias: [1, 2, 3, 4, 5, 6], maxPorAluno: 2, comecou: true };
    await expect(ligarRegua({ db: {}, appUser, id: 'veio', ligada: true, ajustes })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.store.get(`${PATH}/veio`).ligada).toBe(false);
  });

  it('salvar a régua que sumiu ou inválida recusa sem gravar', async () => {
    const r = reguaDoModelo('veio');
    await expect(salvarRegua({ db: {}, appUser, rascunho: r })).rejects.toMatchObject({ code: 'sumiu' });
    await expect(salvarRegua({ db: {}, appUser, rascunho: { ...r, etapas: [] } })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.writes).toEqual([]);
  });

  it('salvar os preços e os passes', async () => {
    await salvarConfigDasReguas({ db: {}, appUser, config: { ...config, passesSemana: 15, passeEsgotado: 'esperar', comecou: true, passes: { m1: 'fp_7dias' } } });
    const c = m.store.get(CONFIG_DOC);
    expect(Object.keys(c).sort()).toEqual(lista(CONFIG, 'hasOnly'));
    expect(c).toMatchObject({ passesSemana: 15, passeEsgotado: 'esperar', comecou: true, passes: { m1: 'fp_7dias' } });
    await expect(salvarConfigDasReguas({ db: {}, appUser, config: { ...config, passes: { m1: 'não é id' } } })).rejects.toMatchObject({ code: 'invalido' });
    await expect(salvarConfigDasReguas({ db: {}, appUser, config: { ...config, precos: { m1: -5 } } })).rejects.toMatchObject({ code: 'invalido' });
  });

  it('salvar o WhatsApp das réguas: o número escolhido com o nome, ou os dois null', async () => {
    const ID = '0f8e2c1a-1b2c-4d5e-8f90-123456789abc';
    await salvarConfigDasReguas({ db: {}, appUser, config: { ...config, comecou: true, zapCanalId: ID, zapCanalNome: 'Pré-vendas' } });
    expect(m.store.get(CONFIG_DOC)).toMatchObject({ zapCanalId: ID, zapCanalNome: 'Pré-vendas' });
    await salvarConfigDasReguas({ db: {}, appUser, config: { ...config, comecou: true, zapCanalId: null, zapCanalNome: null } });
    expect(m.store.get(CONFIG_DOC)).toMatchObject({ zapCanalId: null, zapCanalNome: null });
    // A regra confere o mesmo formato do número dos Ajustes dos alunos.
    expect(CONFIG).toContain("request.resource.data.zapCanalId.matches('[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}')");
    expect(CONFIG).toContain('request.resource.data.zapCanalNome.size() <= 60');
  });

  it('os limites do código são os da regra', () => {
    expect(REGUAS).toContain(`d.nome.size() <= ${NOME_MAX}`);
    expect(REGUAS).toContain(`d.etapas.size() <= ${ETAPAS_MAX}`);
    expect(REGUAS).toContain(`d.entrada.funis.size() <= ${FUNIS_MAX}`);
    expect(listaDe(REGUAS, 'd.paradas.fimSemResposta')).toEqual([...FIM_SEM_RESPOSTA].sort());
    expect(listaDe(CONFIG, 'request.resource.data.passeEsgotado')).toEqual([...PASSE_ESGOTADO].sort());
    expect(CONFIG).toContain(`request.resource.data.passesSemana <= ${PASSES_SEMANA_MAX}`);
    expect(CONFIG).toContain(`request.resource.data.precos.size() <= ${PRECOS_MAX}`);
    expect(CONFIG).toContain(`request.resource.data.passes.size() <= ${PRECOS_MAX}`);
    expect(CONFIG).toContain("id == 'leads'");
  });

  it('quem lê e grava tem mensagens.montar e o módulo, e ninguém apaga', () => {
    for (const acao of ['read', 'create', 'update']) {
      expect(regraDe(REGUAS, acao)).toContain("pode(appId, ['mensagens.montar'])");
      expect(regraDe(REGUAS, acao)).toContain("hasModule(appId, 'faltosos')");
    }
    for (const acao of ['read', 'create, update']) {
      expect(regraDe(CONFIG, acao)).toContain("pode(appId, ['mensagens.montar'])");
      expect(regraDe(CONFIG, acao)).toContain("hasModule(appId, 'faltosos')");
    }
    expect(regraDe(REGUAS, 'delete')).toBe('false');
    expect(regraDe(CONFIG, 'delete')).toBe('false');
  });
});
