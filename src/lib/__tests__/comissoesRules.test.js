// src/lib/__tests__/comissoesRules.test.js
// As Comissões (stronix_comissao_regras e stronix_config/comissoes) moram no
// firestore.rules, que é publicado à mão no console (spec 2026-11-29-comissoes,
// seção 5). No molde do metasRules.test.js, este teste chama as gravações de
// verdade, com um Firestore falso, e cobra:
//   1. a regra gravada tem exatamente as chaves do hasOnly e do hasAll, com a
//      academia e a hora do servidor;
//   2. a configuração gravada só tem chaves do hasOnly da regra dela;
//   3. a migração cria as regras e a marca na mesma transação, e não roda de
//      novo com a marca;
//   4. só o gestor grava, quem lê é da academia com o módulo e sem ser
//      professor, e a configuração não se apaga;
//   5. a regra geral de stronix_config deixa o id "comissoes" de fora;
//   6. o nível da regra por meta (metaNivelId) e a escolha de quem bate mais de
//      um nível (niveisMeta) entram nas chaves aceitas (spec 2026-11-29-niveis-
//      de-meta, seção 5).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ store: new Map(), writes: [], transacoes: 0 }));

vi.mock('../firebase.js', () => ({
  appId: 'acad', COMISSAO_REGRAS_PATH: 'stronix_comissao_regras', CONFIG_COMISSOES_ID: 'comissoes',
  CONFIG_PATH: 'stronix_config', PLANS_PATH: 'stronix_planos',
}));
vi.mock('firebase/firestore', () => {
  const merge = (path, data, opts) => (opts?.merge ? { ...(m.store.get(path) || {}), ...data } : data);
  return {
    collection: (_db, ...p) => ({ path: p.join('/') }),
    doc: (col, id) => ({ id, path: `${col.path}/${id}` }),
    serverTimestamp: () => 'SERVIDOR',
    setDoc: async (ref, data, opts) => { m.writes.push({ path: ref.path, data, opts }); m.store.set(ref.path, merge(ref.path, data, opts)); },
    deleteDoc: async (ref) => { m.store.delete(ref.path); },
    getDocs: async (col) => ({
      docs: [...m.store.entries()].filter(([k]) => k.startsWith(`${col.path}/`)).map(([k, v]) => ({ id: k.slice(col.path.length + 1), data: () => v })),
    }),
    runTransaction: async (_db, fn) => {
      m.transacoes += 1;
      const pend = [];
      const r = await fn({
        get: async (ref) => ({ exists: () => m.store.has(ref.path), data: () => m.store.get(ref.path) }),
        set: (ref, data, opts) => { pend.push({ path: ref.path, data, opts }); },
      });
      for (const w of pend) { m.writes.push(w); m.store.set(w.path, merge(w.path, w.data, w.opts)); }
      return r;
    },
  };
});

const { excluirRegra, gravarConfigComissoes, migrarComissaoDosContratos, salvarRegra } = await import('../comissoes/comissoesWrites.js');
const { rascunhoDaRegra, regraParaGravar } = await import('../comissoes/regras.js');

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const blocoDe = (cabeca) => {
  const i = RULES.indexOf(`match /artifacts/{appId}/public/data/${cabeca}`);
  expect(i, cabeca).toBeGreaterThan(-1);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i));
};
const REGRAS = blocoDe('stronix_comissao_regras/{id}');
const CONFIG = blocoDe('stronix_config/comissoes {');
const GERAL = blocoDe('stronix_config/{id}');
const lista = (bloco, nome) => {
  const achado = bloco.match(new RegExp(`request\\.resource\\.data\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`));
  expect(achado, nome).toBeTruthy();
  return achado[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
};
const regraDe = (bloco, acao) => bloco.match(new RegExp(`allow ${acao}: if ([\\s\\S]*?);(?:\\n|$)`))?.[1] ?? '';

const R = 'artifacts/acad/public/data/stronix_comissao_regras';
const C = 'artifacts/acad/public/data/stronix_config/comissoes';
const appUser = { id: 'g1', name: 'Johnny' };
const venda = regraParaGravar({ ...rascunhoDaRegra(null), nome: 'Matrícula nova', percentual: '5', tiposVenda: ['nova'] });

beforeEach(() => { m.store.clear(); m.writes.length = 0; m.transacoes = 0; });

describe('regra de stronix_comissao_regras contra o que as Comissões gravam', () => {
  it('a regra tem exatamente as chaves da regra, com a academia e a hora do servidor', async () => {
    await salvarRegra({ db: {}, id: 'r1', regra: venda, appUser });
    const [w] = m.writes;
    expect(w.path).toBe(`${R}/r1`);
    expect(w.opts).toBeUndefined();
    expect(lista(REGRAS, 'hasOnly')).toEqual(lista(REGRAS, 'hasAll'));
    expect(Object.keys(w.data).sort()).toEqual(lista(REGRAS, 'hasOnly'));
    expect(w.data).toMatchObject({ tenantId: 'acad', atualizadoPorId: 'g1', atualizadoEm: 'SERVIDOR', tipo: 'venda', percentual: 5 });
    for (const trecho of ['d.tenantId == appId', "d.tipo in ['venda', 'meta', 'equipe']", 'd.atualizadoEm == request.time', 'd.fixoCentavos != null || d.percentual != null']) {
      expect(REGRAS, trecho).toContain(trecho);
    }
  });

  it('a regra por meta batida grava o nível, e a regra confere o nível só na meta', async () => {
    const porNivel = regraParaGravar({ ...rascunhoDaRegra({ tipo: 'meta' }), nome: 'Supermeta', metaTipo: 'faturamento', fixo: '300', metaNivelId: 'nivel-ab12cd' });
    await salvarRegra({ db: {}, id: 'r2', regra: porNivel, appUser });
    const w = m.writes.at(-1);
    expect(Object.keys(w.data).sort()).toEqual(lista(REGRAS, 'hasOnly'));
    expect(w.data.metaNivelId).toBe('nivel-ab12cd');
    expect(lista(REGRAS, 'hasOnly')).toContain('metaNivelId');
    expect(REGRAS).toContain("(d.metaNivelId == null || (d.tipo in ['meta', 'equipe'] && d.metaNivelId is string && d.metaNivelId.size() > 0 && d.metaNivelId.size() <= 40))");
  });

  it('o prêmio da equipe grava o rateio e o prêmio no fixo, sem percentual, e a regra confere isso', async () => {
    const premio = regraParaGravar({ ...rascunhoDaRegra({ tipo: 'equipe' }), nome: 'Prêmio', metaTipo: 'faturamento', fixo: '2500', metaNivelId: 'nivel-ab12cd', rateio: 'igual' });
    await salvarRegra({ db: {}, id: 'p1', regra: premio, appUser });
    const w = m.writes.at(-1);
    expect(Object.keys(w.data).sort()).toEqual(lista(REGRAS, 'hasOnly'));
    expect(lista(REGRAS, 'hasAll')).toContain('rateio');
    expect(w.data).toMatchObject({ tipo: 'equipe', fixoCentavos: 250000, percentual: null, rateio: 'igual', metaNivelId: 'nivel-ab12cd' });
    expect(REGRAS).toContain("((d.tipo == 'equipe' && d.rateio in ['proporcional', 'igual']");
    expect(REGRAS).toContain("&& ((d.fixoCentavos != null && d.percentual == null) || (d.fixoCentavos == null && d.percentual != null)))");
    expect(REGRAS).toContain("|| (d.tipo != 'equipe' && d.rateio == null))");
    // A regra por venda grava rateio null.
    expect(venda.rateio).toBeNull();
  });

  it('a regra por meta batida com percentual grava a base e as pessoas, e a regra confere a base pelo tipo e pelo percentual', async () => {
    const individual = regraParaGravar({
      ...rascunhoDaRegra({ tipo: 'meta' }), nome: 'Meta individual da Ana', metaTipo: 'faturamento', metaValor: 'percentual', percentual: '1',
      percentualBase: 'excedente', pessoasModo: 'escolher', pessoas: ['ana'],
    });
    await salvarRegra({ db: {}, id: 'mi', regra: individual, appUser });
    const w = m.writes.at(-1);
    expect(Object.keys(w.data).sort()).toEqual(lista(REGRAS, 'hasOnly'));
    expect(lista(REGRAS, 'hasAll')).toContain('percentualBase');
    expect(w.data).toMatchObject({ tipo: 'meta', percentual: 1, fixoCentavos: null, percentualBase: 'excedente', pessoas: ['ana'] });
    expect(REGRAS).toContain("((d.tipo == 'meta' && d.percentual != null && d.percentualBase in ['feito', 'excedente', 'alvo'])");
    expect(REGRAS).toContain("|| ((d.tipo == 'venda' || d.percentual == null) && d.percentualBase == null))");
    // A regra por venda, o prêmio e a regra por meta de valor fixo gravam null.
    expect(venda.percentualBase).toBeNull();
    expect(regraParaGravar({ ...rascunhoDaRegra({ tipo: 'equipe' }), nome: 'P', metaTipo: 'faturamento', fixo: '10' }).percentualBase).toBeNull();
    expect(regraParaGravar({ ...rascunhoDaRegra({ tipo: 'meta' }), nome: 'F', metaTipo: 'faturamento', fixo: '10' }).percentualBase).toBeNull();
  });

  it('o prêmio em percentual grava o percentual e a base sem o fixo, e só o prêmio aceita a base do primeiro nível', async () => {
    const pctMeta = regraParaGravar({
      ...rascunhoDaRegra({ tipo: 'equipe' }), nome: 'Prêmio da Supermeta', metaTipo: 'faturamento', metaNivelId: 'nivel-ab12cd', metaValor: 'percentual', percentual: '1,5',
    });
    await salvarRegra({ db: {}, id: 'pp', regra: pctMeta, appUser });
    const w = m.writes.at(-1);
    expect(Object.keys(w.data).sort()).toEqual(lista(REGRAS, 'hasOnly'));
    expect(w.data).toMatchObject({ tipo: 'equipe', fixoCentavos: null, percentual: 1.5, percentualBase: 'alvoBase' });
    expect(REGRAS).toContain("|| (d.tipo == 'equipe' && d.percentual != null && d.percentualBase in ['alvoBase', 'alvo'])");
    // A regra por meta batida continua só com as três bases dela.
    expect(REGRAS).toContain("((d.tipo == 'meta' && d.percentual != null && d.percentualBase in ['feito', 'excedente', 'alvo'])");
    // Nenhuma chave nova.
    expect(lista(REGRAS, 'hasOnly')).toEqual(['atualizadoEm', 'atualizadoPorId', 'contratos', 'fixoCentavos', 'metaNivelId', 'metaPlanoId', 'metaTipo', 'nome', 'origemPlanoId', 'percentual', 'percentualBase', 'pessoas', 'rateio', 'tenantId', 'tipo', 'tiposVenda']);
  });

  it('excluir apaga o documento', async () => {
    await salvarRegra({ db: {}, id: 'r1', regra: venda, appUser });
    await excluirRegra({ db: {}, id: 'r1' });
    expect(m.store.has(`${R}/r1`)).toBe(false);
  });

  it('só o gestor grava e apaga; quem lê é da academia com o módulo e sem ser professor', () => {
    expect(regraDe(REGRAS, 'create, update')).toContain("pode(appId, ['cfg.metas'])");
    expect(regraDe(REGRAS, 'create, update')).toContain("hasModule(appId, 'faltosos')");
    expect(regraDe(REGRAS, 'delete')).toContain("pode(appId, ['cfg.metas'])");
    expect(regraDe(REGRAS, 'read')).toContain("hasModule(appId, 'faltosos')");
    expect(regraDe(REGRAS, 'read')).toContain("(atende(appId) || pode(appId, ['cfg.metas', 'tela.gerencial']))");
  });
});

describe('regra de stronix_config/comissoes contra o que as Comissões gravam', () => {
  it('cada campo grava com merge, só com as chaves da regra', async () => {
    await gravarConfigComissoes({ db: {}, campo: 'quando', valor: 'recebimento', appUser });
    await gravarConfigComissoes({ db: {}, campo: 'canceladaDepois', valor: 'manter', appUser });
    await gravarConfigComissoes({ db: {}, campo: 'niveisMeta', valor: 'soma', appUser });
    for (const w of m.writes) {
      expect(w.path).toBe(C);
      expect(w.opts).toEqual({ merge: true });
      for (const k of Object.keys(w.data)) expect(lista(CONFIG, 'hasOnly'), k).toContain(k);
    }
    expect(m.store.get(C)).toMatchObject({ tenantId: 'acad', quando: 'recebimento', canceladaDepois: 'manter', niveisMeta: 'soma', atualizadoEm: 'SERVIDOR' });
    // A escolha de antes fica guardada com o dia da troca.
    expect(m.store.get(C).quandoAntes).toEqual([{ quando: 'venda', ate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }]);
    // Escolher a mesma opção não grava nada, e voltar atrás no mesmo dia não deixa rastro.
    const gravadas = m.writes.length;
    await gravarConfigComissoes({ db: {}, campo: 'quando', valor: 'recebimento', appUser });
    expect(m.writes).toHaveLength(gravadas);
    await gravarConfigComissoes({ db: {}, campo: 'quando', valor: 'venda', appUser });
    expect(m.store.get(C)).toMatchObject({ quando: 'venda', quandoAntes: [], canceladaDepois: 'manter' });
    expect(() => gravarConfigComissoes({ db: {}, campo: 'quando', valor: 'sempre', appUser })).toThrow();
    expect(() => gravarConfigComissoes({ db: {}, campo: 'niveisMeta', valor: 'tudo', appUser })).toThrow();
    for (const trecho of ["request.resource.data.get('quando', 'venda') in ['venda', 'recebimento']", "request.resource.data.get('canceladaDepois', 'descontar') in ['descontar', 'manter']", "request.resource.data.get('niveisMeta', 'alto') in ['alto', 'soma']", 'request.resource.data.atualizadoEm == request.time', "request.resource.data.get('quandoAntes', []) is list", "request.resource.data.get('quando', 'venda') == (resource == null ? 'venda' : resource.data.get('quando', 'venda'))", "|| request.resource.data.get('quandoAntes', []) != (resource == null ? [] : resource.data.get('quandoAntes', []))"]) {
      expect(CONFIG, trecho).toContain(trecho);
    }
  });

  it('só o gestor grava, o professor não lê e ninguém apaga', () => {
    expect(regraDe(CONFIG, 'create, update')).toContain("pode(appId, ['cfg.metas'])");
    expect(regraDe(CONFIG, 'create, update')).toContain("hasModule(appId, 'faltosos')");
    expect(regraDe(CONFIG, 'read')).toContain("(atende(appId) || pode(appId, ['cfg.metas', 'tela.gerencial']))");
    expect(CONFIG).toMatch(/allow delete: if false;/);
  });

  it('a regra geral de stronix_config deixa o id "comissoes" de fora', () => {
    expect(regraDe(GERAL, 'read')).toMatch(/^id != 'comissoes' && /);
    expect(regraDe(GERAL, 'write')).toMatch(/^id != 'comissoes' && /);
  });
});

describe('migração da comissão por venda dos contratos', () => {
  it('cria as regras e a marca na mesma transação, e não roda de novo', async () => {
    m.store.set('artifacts/acad/public/data/stronix_planos/p1', { name: 'Clube+ Start', comissaoPorVendaCentavos: 3000 });
    m.store.set('artifacts/acad/public/data/stronix_planos/p2', { name: 'Flex', comissaoPorVendaCentavos: 0 });
    expect(await migrarComissaoDosContratos({ db: {}, appUser })).toBe(1);
    expect(m.transacoes).toBe(1);
    const regra = m.store.get(`${R}/contrato-p1`);
    expect(Object.keys(regra).sort()).toEqual(lista(REGRAS, 'hasOnly'));
    expect(regra).toMatchObject({ nome: 'Venda de Clube+ Start', fixoCentavos: 3000, contratos: ['p1'], origemPlanoId: 'p1', tenantId: 'acad' });
    const marca = m.writes.find((w) => w.path === C);
    expect(marca.opts).toEqual({ merge: true });
    for (const k of Object.keys(marca.data)) expect(lista(CONFIG, 'hasOnly'), k).toContain(k);
    expect(m.store.get(C).migrado).toBe(true);
    // Os planos não mudam.
    expect(m.store.get('artifacts/acad/public/data/stronix_planos/p1')).toEqual({ name: 'Clube+ Start', comissaoPorVendaCentavos: 3000 });

    const antes = m.writes.length;
    expect(await migrarComissaoDosContratos({ db: {}, appUser })).toBe(0);
    expect(m.writes).toHaveLength(antes);
  });
});
