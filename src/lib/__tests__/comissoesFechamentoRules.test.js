// src/lib/__tests__/comissoesFechamentoRules.test.js
// O fechamento das Comissões (stronix_comissao_fechamentos/AAAA-MM e
// .../pessoas/{userId}) mora no firestore.rules, que é publicado à mão no
// console (spec 2026-11-29-comissoes, seção 5). No molde do
// titulosRules.test.js, este teste chama as gravações de verdade, com um
// Firestore falso, e cobra:
//   1. o mês e cada pessoa gravados com exatamente as chaves do hasOnly e do
//      hasAll, com a academia e a hora do servidor;
//   2. quem ganha documento ao fechar;
//   3. o mês fechado não fecha de novo; reabrir pede motivo, só vale no mês
//      fechado, acrescenta a reabertura e passa as pessoas para "reaberto";
//   4. só o gestor grava, ninguém apaga, o mês só o gestor lê, e a pessoa o
//      gestor ou o próprio consultor (pelo authUid), nunca o professor.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ store: new Map(), writes: [] }));

vi.mock('../firebase.js', () => ({ appId: 'acad', COMISSAO_FECHAMENTOS_PATH: 'stronix_comissao_fechamentos', CONTAS_PAGAR_PATH: 'stronix_contas_pagar' }));
vi.mock('firebase/firestore', () => {
  const caminho = (first, rest) => [first?.path, ...rest].filter(Boolean).join('/');
  return {
    collection: (first, ...rest) => ({ path: caminho(first, rest) }),
    doc: (first, ...rest) => ({ path: caminho(first, rest) }),
    serverTimestamp: () => 'SERVIDOR',
    getDocs: async (col) => ({
      docs: [...m.store.keys()].filter((k) => k.startsWith(`${col.path}/`) && !k.slice(col.path.length + 1).includes('/'))
        .map((k) => ({ id: k.slice(col.path.length + 1), data: () => m.store.get(k) })),
    }),
    runTransaction: async (_db, fn) => {
      const pend = [];
      const devolve = await fn({
        // Como no Firestore de verdade, não se lê depois de gravar.
        get: async (ref) => (pend.length ? Promise.reject(new Error('leitura depois da gravação')) : { exists: () => m.store.has(ref.path), data: () => m.store.get(ref.path) }),
        set: (ref, data) => { pend.push({ path: ref.path, data, tipo: 'set' }); },
        update: (ref, data) => { pend.push({ path: ref.path, data, tipo: 'update' }); },
      });
      for (const w of pend) {
        m.writes.push(w);
        m.store.set(w.path, w.tipo === 'update' ? { ...m.store.get(w.path), ...w.data } : w.data);
      }
      return devolve;
    },
  };
});

const { fecharMes, lancarContasDoMes, reabrirMes } = await import('../comissoes/fechamentoWrites.js');

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const blocoDe = (cabeca) => {
  const i = RULES.indexOf(`match /artifacts/{appId}/public/data/${cabeca}`);
  expect(i, cabeca).toBeGreaterThan(-1);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i));
};
const MES = blocoDe('stronix_comissao_fechamentos/{mes} {');
const PESSOA = blocoDe('stronix_comissao_fechamentos/{mes}/pessoas/{userId}');
const lista = (bloco, nome) => {
  const achado = bloco.match(new RegExp(`request\\.resource\\.data\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`));
  expect(achado, nome).toBeTruthy();
  return achado[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
};
const regraDe = (bloco, acao) => bloco.match(new RegExp(`allow ${acao}: if ([\\s\\S]*?);(?:\\n|$)`))?.[1] ?? '';

const BASE = 'artifacts/acad/public/data/stronix_comissao_fechamentos';
const appUser = { id: 'g1', name: 'Johnny' };
const usersList = [{ id: 'ana', name: 'Ana Souza', authUid: 'uid-ana' }, { id: 'bruno', name: 'Bruno Lima', authUid: 'uid-bruno' }, { id: 'carla', name: 'Carla Dias' }];
const resultado = {
  pessoas: [{
    userId: 'ana',
    vendas: [{ chave: 'contrato:k1', contratoId: 'k1', cliente: 'Lucas', plano: undefined, regras: [{ id: 'r', nome: 'Nova', valor: 6000 }], valor: 6000, quando: '2026-10-03T13:00:00.000Z' }],
    metas: [], descontos: [], porVenda: 6000, porMeta: 0, descontoTotal: 0, total: 6000,
  }],
};
const regras = [{ id: 'r', tipo: 'venda', nome: 'Nova', percentual: 5 }];
const config = { quando: 'venda', canceladaDepois: 'descontar', migrado: true };
const fechar = () => fecharMes({ db: {}, mes: '2026-10', resultado, regras, config, vendedores: [usersList[0], usersList[1]], usersList, appUser });

beforeEach(() => { m.store.clear(); m.writes.length = 0; });

describe('fechar o mês', () => {
  it('grava o mês e cada pessoa com exatamente as chaves das regras, a academia e a hora do servidor', async () => {
    await fechar();
    const mes = m.store.get(`${BASE}/2026-10`);
    expect(lista(MES, 'hasOnly')).toEqual(lista(MES, 'hasAll'));
    expect(Object.keys(mes).sort()).toEqual(lista(MES, 'hasOnly'));
    expect(mes).toMatchObject({ tenantId: 'acad', mes: '2026-10', status: 'fechado', regras, config: { quando: 'venda', canceladaDepois: 'descontar' }, fechadoPorId: 'g1', fechadoPorNome: 'Johnny', fechadoEm: 'SERVIDOR', reaberturas: [] });
    // Quem bate mais de um nível da mesma meta (spec 2026-11-29-niveis-de-meta) fica congelado junto.
    expect(mes.config).toEqual({ quando: 'venda', canceladaDepois: 'descontar', niveisMeta: 'alto', quandoAntes: [] });
    expect(lista(PESSOA, 'hasOnly')).toEqual(lista(PESSOA, 'hasAll'));
    const ana = m.store.get(`${BASE}/2026-10/pessoas/ana`);
    expect(Object.keys(ana).sort()).toEqual(lista(PESSOA, 'hasOnly'));
    expect(ana).toMatchObject({ tenantId: 'acad', mes: '2026-10', userId: 'ana', nome: 'Ana Souza', authUid: 'uid-ana', status: 'fechado', porVenda: 6000, total: 6000, fechadoEm: 'SERVIDOR' });
    // O undefined da linha não chega ao Firestore.
    expect('plano' in ana.vendas[0]).toBe(false);
  });

  it('quem vende e está ativo ganha documento zerado, e quem tinha documento antes também', async () => {
    m.store.set(`${BASE}/2026-10/pessoas/carla`, { status: 'reaberto' });
    m.store.set(`${BASE}/2026-10`, { status: 'reaberto', reaberturas: [{ motivo: 'x' }] });
    await fechar();
    expect(m.store.get(`${BASE}/2026-10/pessoas/bruno`)).toMatchObject({ status: 'fechado', vendas: [], total: 0, authUid: 'uid-bruno' });
    expect(m.store.get(`${BASE}/2026-10/pessoas/carla`)).toMatchObject({ status: 'fechado', total: 0, authUid: null });
    // A reabertura anterior fica.
    expect(m.store.get(`${BASE}/2026-10`).reaberturas).toEqual([{ motivo: 'x' }]);
  });

  it('o mês fechado não fecha de novo', async () => {
    await fechar();
    const antes = m.writes.length;
    await expect(fechar()).rejects.toMatchObject({ code: 'ja-fechado' });
    expect(m.writes).toHaveLength(antes);
  });
});

describe('reabrir o mês', () => {
  it('pede o motivo e só vale no mês fechado', async () => {
    await expect(reabrirMes({ db: {}, mes: '2026-10', motivo: ' ', appUser })).rejects.toMatchObject({ code: 'sem-motivo' });
    await expect(reabrirMes({ db: {}, mes: '2026-10', motivo: 'Erro', appUser })).rejects.toMatchObject({ code: 'nao-fechado' });
  });

  it('acrescenta a reabertura e passa as pessoas para reaberto, sem apagar nada', async () => {
    await fechar();
    await reabrirMes({ db: {}, mes: '2026-10', motivo: 'Venda lançada no mês errado', appUser });
    const mes = m.store.get(`${BASE}/2026-10`);
    expect(mes.status).toBe('reaberto');
    expect(mes.reaberturas).toEqual([expect.objectContaining({ motivo: 'Venda lançada no mês errado', porId: 'g1', porNome: 'Johnny' })]);
    expect(typeof mes.reaberturas[0].em).toBe('string');
    expect(Object.keys(mes).sort()).toEqual(lista(MES, 'hasOnly'));
    const ana = m.store.get(`${BASE}/2026-10/pessoas/ana`);
    expect(ana).toMatchObject({ status: 'reaberto', total: 6000 });
    expect(Object.keys(ana).sort()).toEqual(lista(PESSOA, 'hasOnly'));
    // Fechar de novo vale, e a reabertura fica registrada.
    await fechar();
    expect(m.store.get(`${BASE}/2026-10`)).toMatchObject({ status: 'fechado', reaberturas: [expect.objectContaining({ motivo: 'Venda lançada no mês errado' })] });
  });
});

describe('o prêmio da equipe no fechamento', () => {
  it('a pessoa grava premios e porPremio, e a regra exige as duas chaves', async () => {
    await fechar();
    const ana = m.store.get(`${BASE}/2026-10/pessoas/ana`);
    expect(ana).toMatchObject({ premios: [], porPremio: 0 });
    expect(lista(PESSOA, 'hasOnly')).toEqual(expect.arrayContaining(['premios', 'porPremio']));
    expect(lista(PESSOA, 'hasAll')).toEqual(expect.arrayContaining(['premios', 'porPremio']));
    expect(PESSOA).toContain('request.resource.data.premios is list');
    expect(PESSOA).toContain('request.resource.data.porPremio is number');
  });

  it('reabrir o documento de antes do prêmio completa as duas chaves vazias', async () => {
    await fechar();
    const { premios, porPremio, ...antigo } = m.store.get(`${BASE}/2026-10/pessoas/ana`);
    expect([premios, porPremio]).toEqual([[], 0]);
    m.store.set(`${BASE}/2026-10/pessoas/ana`, antigo);
    await reabrirMes({ db: {}, mes: '2026-10', motivo: 'Erro', appUser });
    const ana = m.store.get(`${BASE}/2026-10/pessoas/ana`);
    expect(ana).toMatchObject({ status: 'reaberto', premios: [], porPremio: 0, total: 6000 });
    expect(Object.keys(ana).sort()).toEqual(lista(PESSOA, 'hasOnly'));
  });
});

describe('as regras do Firestore', () => {
  it('só o gestor grava, ninguém apaga, e o mês só o gestor lê', () => {
    for (const bloco of [MES, PESSOA]) {
      expect(regraDe(bloco, 'create, update')).toContain("pode(appId, ['cfg.metas'])");
      expect(regraDe(bloco, 'create, update')).toContain("hasModule(appId, 'faltosos')");
      expect(bloco).toMatch(/allow delete: if false;/);
    }
    expect(regraDe(MES, 'read')).toContain("pode(appId, ['cfg.metas'])");
    expect(regraDe(MES, 'read')).not.toContain('isProfessor');
  });

  it('a pessoa: o gestor ou o próprio consultor pelo authUid, nunca o professor', () => {
    const ler = regraDe(PESSOA, 'read');
    expect(ler).toContain("pode(appId, ['cfg.metas'])");
    expect(ler).toContain('(atende(appId) &&');
    expect(ler).toContain("resource.data.get('authUid', null) == request.auth.uid");
  });

  it('o mês fechado não muda, e a reabertura só cresce; a pessoa muda junto com o mês', () => {
    const grava = regraDe(MES, 'create, update');
    for (const trecho of [
      'request.resource.data.fechadoEm == request.time',
      "resource.data.status == 'reaberto'",
      'request.resource.data.reaberturas.size() == resource.data.reaberturas.size() + 1',
    ]) expect(grava, trecho).toContain(trecho);
    const pessoa = regraDe(PESSOA, 'create, update');
    expect(pessoa).toContain('mesDepois().fechadoEm == request.time');
    expect(pessoa).toContain("mesDepois().status == 'reaberto'");
    expect(pessoa).toContain('request.resource.data.userId == userId');
  });
});

describe('a comissão em Contas a pagar', () => {
  const CONTAS = 'artifacts/acad/public/data/stronix_contas_pagar';
  const conta = (id) => m.store.get(`${CONTAS}/${id}`);
  const contasGravadas = () => m.writes.filter((w) => w.path.startsWith(`${CONTAS}/`));
  const com = (total, o) => fecharMes({
    db: {}, mes: '2026-10', resultado: { pessoas: [{ ...resultado.pessoas[0], total }] }, regras, config,
    vendedores: [usersList[0], usersList[1]], usersList, appUser, contas: { vencimento: '2026-11-05' }, ...o,
  });
  const pagar = (id) => m.store.set(`${CONTAS}/${id}`, { ...conta(id), status: 'pago' });

  it('fechar cria uma conta por pessoa com comissão, com as chaves da regra, e quem ficou em zero não ganha', async () => {
    const plano = await com(6000);
    expect(plano).toMatchObject({ totalCentavos: 6000, criar: [{ id: 'com-2026-10-ana-0' }] });
    expect(contasGravadas()).toHaveLength(1);
    const c = conta('com-2026-10-ana-0');
    expect(c).toMatchObject({
      tenantId: 'acad', descricao: 'Comissão de Ana Souza', categoriaId: 'pessoal', valorCentavos: 6000, vencimento: '2026-11-05',
      competencia: '2026-10', status: 'aberto', origem: 'comissao', recorrenciaId: null, valorEstimado: false, parcela: null, criadoEm: 'SERVIDOR', criadoPorId: 'g1',
    });
    const contas = blocoDe('stronix_contas_pagar/{contaId}');
    expect(Object.keys(c).sort()).toEqual(lista(contas, 'hasOnly'));
    expect(contas).toContain("contaId.matches('com-' + d.competencia + '-.+-[0-9]+')");
  });

  it('sem pedir as contas, o mês fecha como sempre; depois dá para lançar, uma vez só', async () => {
    await fechar();
    expect(contasGravadas()).toHaveLength(0);
    expect((await lancarContasDoMes({ db: {}, mes: '2026-10', vencimento: '2026-11-05', appUser })).criar).toHaveLength(1);
    expect((await lancarContasDoMes({ db: {}, mes: '2026-10', vencimento: '2026-11-05', appUser })).criar).toHaveLength(0);
    expect(contasGravadas()).toHaveLength(1);
  });

  it('reabrir cancela a que está em aberto, e fechar de novo lança o valor novo inteiro', async () => {
    await com(6000);
    expect(await reabrirMes({ db: {}, mes: '2026-10', motivo: 'Venda errada', appUser, cancelarContas: true })).toEqual({ canceladas: 1 });
    expect(conta('com-2026-10-ana-0')).toMatchObject({ status: 'cancelado', cancelamento: { motivo: 'Mês da comissão reaberto: Venda errada', porId: 'g1', porNome: 'Johnny', em: 'SERVIDOR' } });
    await com(8000);
    expect(conta('com-2026-10-ana-1')).toMatchObject({ valorCentavos: 8000, status: 'aberto' });
  });

  it('a que já foi paga fica, e fechar de novo lança só a diferença', async () => {
    await com(6000);
    pagar('com-2026-10-ana-0');
    expect(await reabrirMes({ db: {}, mes: '2026-10', motivo: 'Faltou uma venda', appUser, cancelarContas: true })).toEqual({ canceladas: 0 });
    expect(conta('com-2026-10-ana-0').status).toBe('pago');
    await com(8000);
    expect(conta('com-2026-10-ana-1').valorCentavos).toBe(2000);
  });

  it('quem reabre sem poder cancelar deixa a conta, e ela conta no fechamento seguinte', async () => {
    await com(6000);
    await reabrirMes({ db: {}, mes: '2026-10', motivo: 'Conferir', appUser });
    expect(conta('com-2026-10-ana-0').status).toBe('aberto');
    const plano = await com(5000);
    expect(plano.criar).toEqual([]);
    expect(plano.aMais).toEqual([{ userId: 'ana', nome: 'Ana Souza', centavos: 1000 }]);
  });

  it('mês aberto não lança, e vencimento ruim não fecha o mês', async () => {
    await expect(lancarContasDoMes({ db: {}, mes: '2026-10', vencimento: '2026-11-05', appUser })).rejects.toMatchObject({ code: 'nao-fechado' });
    await expect(com(6000, { contas: { vencimento: '2026-09-30' } })).rejects.toMatchObject({ code: 'vencimento' });
    expect(m.writes).toHaveLength(0);
  });
});
