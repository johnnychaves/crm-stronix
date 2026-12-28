// src/lib/__tests__/registroRules.test.js
// O Registro geral (stronix_registro) mora no firestore.rules, que o Johnny
// publica à mão no console. A linha vai no MESMO lote da mudança: se a regra
// recusar a linha, recusa a mudança junto (a troca de consultor, a correção do
// contrato, o recebimento). Por isso este teste chama as gravações de verdade,
// com um Firestore falso, e cobra:
//   1. o hasOnly e o hasAll da regra são as chaves de CHAVES_DO_REGISTRO, e
//      cada linha gravada tem exatamente essas chaves;
//   2. a linha nasce com a academia, a hora do servidor e o uid de quem grava;
//   3. ninguém edita nem apaga; ler pede "Ver o Registro geral" e barra o
//      professor;
//   4. cada caminho da fase 1 grava a sua linha (contrato, parcelas,
//      consultor), e sem o Stronix 2.0 nenhum grava.
// Mudou a gravação ou a regra, o teste quebra. Aí é mudar a regra, publicar
// no console e só depois fazer o merge.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ writes: [], seq: 0, store: new Map() }));

vi.mock('../firebase.js', () => ({
  appId: 'acad',
  LEADS_PATH: 'stronix_leads',
  INTERACTIONS_PATH: 'stronix_interactions',
  CONTRACTS_PATH: 'stronix_contratos',
  TITULOS_PATH: 'stronix_titulos',
  COMPROVANTES_PATH: 'stronix_comprovantes',
  REGISTRO_PATH: 'stronix_registro',
}));
vi.mock('../aulasWrites.js', () => ({ markConvertingAula: vi.fn(async () => {}) }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...p) => ({ path: p.join('/') }),
  doc: (parent, ...p) => {
    if (p.length === 0) {
      m.seq += 1;
      return { id: `novo${m.seq}`, path: `${parent.path}/novo${m.seq}` };
    }
    return { id: p[p.length - 1], path: p.join('/') };
  },
  increment: (n) => ({ increment: n }),
  serverTimestamp: () => 'SERVIDOR',
  deleteField: () => 'APAGAR',
  arrayUnion: (...v) => ({ arrayUnion: v }),
  arrayRemove: (...v) => ({ arrayRemove: v }),
  query: (col, ...condicoes) => ({ col, condicoes }),
  where: (campo, op, valor) => ({ campo, op, valor }),
  getDoc: async (ref) => ({ exists: () => m.store.has(ref.path), data: () => m.store.get(ref.path) }),
  getDocs: async (q) => {
    const prefixo = `${q.col.path}/`;
    const docs = [...m.store.entries()]
      .filter(([p, d]) => p.startsWith(prefixo) && q.condicoes.every((c) => (c.op === 'array-contains' ? (d[c.campo] || []).includes(c.valor) : d[c.campo] === c.valor)))
      .map(([p, d]) => ({ id: p.split('/').pop(), ref: { path: p }, data: () => d }));
    return { docs };
  },
  updateDoc: async (ref, data) => { m.writes.push({ op: 'update', path: ref.path, data }); },
  runTransaction: async (_db, fn) => {
    await fn({
      get: async (ref) => ({ exists: () => m.store.has(ref.path), data: () => m.store.get(ref.path) }),
      update: (ref, data) => { m.writes.push({ op: 'update', path: ref.path, data }); },
      set: (ref, data) => { m.writes.push({ op: 'set', path: ref.path, data }); },
    });
  },
  writeBatch: () => ({
    set: (ref, data) => { m.writes.push({ op: 'set', path: ref.path, data }); },
    update: (ref, data) => { m.writes.push({ op: 'update', path: ref.path, data }); },
    commit: async () => {},
  }),
}));

const { CHAVES_DO_REGISTRO, CATEGORIAS_REGISTRO, LIMITES_DO_REGISTRO } = await import('../registro.js');
const { commitContractPatch, commitMatricula } = await import('../contractsWrites.js');
const { receberTitulo, desfazerRecebimento, cancelarTitulo, trocarVencimento, renegociar, lancarCobranca } = await import('../financeiro/titulosWrites.js');
const { saveContextField } = await import('../contextWrites.js');
const { commitOpsInChunks } = await import('../funnels.js');
const { opDoRegistro } = await import('../registroWrites.js');
const { registroDoConsultor } = await import('../registro.js');
const { gravarTransferencia } = await import('../transferenciaWrites.js');
const { planoDaTransferencia, montarValidade } = await import('../transferencia.js');

vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date(Date.UTC(2026, 11, 2, 15)));

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const bloco = (() => {
  const i = RULES.indexOf('match /artifacts/{appId}/public/data/stronix_registro/{id}');
  expect(i).toBeGreaterThan(-1);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i));
})();
const lista = (nome) => {
  const achado = bloco.match(new RegExp(`request\\.resource\\.data\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`));
  expect(achado, nome).toBeTruthy();
  return achado[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
};
const regraDe = (acao) => bloco.match(new RegExp(`allow ${acao}: if ([\\s\\S]*?);\\n`))?.[1] ?? '';

const MOD = ['faltosos'];
const appUser = { id: 'c1', name: 'Bia', authUid: 'u1', tenantModules: MOD };
const gestor = { ...appUser, role: 'admin' };
const lead = { id: 'l1', name: 'Ana', consultantId: 'c1', consultantName: 'Bia', consultantAuthUid: 'u1', status: 'Negociação' };
const T = (id) => `artifacts/acad/public/data/stronix_titulos/${id}`;
const entrada = { tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Entrada', ordem: 0, valorCentavos: 24900, vencimento: '2026-12-05', status: 'aberto' };
const registros = () => m.writes.filter((w) => w.path.startsWith('artifacts/acad/public/data/stronix_registro/'));
const D = (y, mo, d) => new Date(y, mo - 1, d, 12);

// Cada linha gravada cabe na regra.
function dentroDaRegra(w) {
  expect(w.op).toBe('set');
  expect(Object.keys(w.data).sort()).toEqual(lista('hasOnly'));
  expect(w.data.tenantId).toBe('acad');
  expect(w.data.em).toBe('SERVIDOR');
  expect(w.data.porAuthUid).toBe('u1');
  expect(w.data.origem).toBe('tela');
  expect(CATEGORIAS_REGISTRO).toContain(w.data.categoria);
  expect(typeof w.data.leadId).toBe('string');
  expect(w.data.titulo.length).toBeLessThanOrEqual(120);
  expect(w.data.mudancas.length).toBeLessThanOrEqual(20);
  expect(w.data.linhas.length).toBeLessThanOrEqual(20);
  expect(w.data.dias === null || Number.isInteger(w.data.dias)).toBe(true);
}

beforeEach(() => { m.writes.length = 0; m.seq = 0; m.store.clear(); });

describe('a regra de stronix_registro', () => {
  it('o hasOnly e o hasAll são as chaves do registro.js', () => {
    expect(lista('hasOnly')).toEqual([...CHAVES_DO_REGISTRO].sort());
    expect(lista('hasAll')).toEqual([...CHAVES_DO_REGISTRO].sort());
  });

  it('a lista de categorias e os limites são os do registro.js', () => {
    const cats = bloco.match(/categoria in \[([^\]]*)\]/)[1].split(',').map((s) => s.trim().replace(/'/g, ''));
    expect(cats.sort()).toEqual([...CATEGORIAS_REGISTRO].sort());
    expect(bloco).toContain(`titulo.size() <= ${LIMITES_DO_REGISTRO.titulo}`);
    expect(bloco).toContain(`motivo.size() <= ${LIMITES_DO_REGISTRO.motivo}`);
    expect(bloco).toContain(`mudancas.size() <= ${LIMITES_DO_REGISTRO.itens}`);
    expect(bloco).toContain(`tituloIds.size() <= ${LIMITES_DO_REGISTRO.tituloIds}`);
  });

  it('cria só no nome de quem grava, com a hora do servidor, em toda academia; ninguém edita nem apaga', () => {
    const criar = regraDe('create');
    // O Stronilead grava e lê o registro desde 11/12/2026: a regra não pede o módulo.
    expect(bloco).not.toContain("hasModule(appId, 'faltosos')");
    for (const t of ['inTenant(appId)', 'mexeNoFinanceiro(appId)', 'request.resource.data.porAuthUid == request.auth.uid', 'request.resource.data.em == request.time', 'request.resource.data.tenantId == appId']) {
      expect(criar, t).toContain(t);
    }
    expect(bloco).toMatch(/allow update, delete: if false;$/);
    const ler = regraDe('read');
    expect(ler).toContain("podePadrao(appId, ['ficha.registro'])");
    expect(ler).toContain('!professorDeFabrica(appId)');
  });
});

describe('cada caminho grava a sua linha', () => {
  it('a venda: contrato lançado, com as parcelas', async () => {
    await commitMatricula({
      db: {}, lead, appUser, plan: { id: 'p1', name: 'Clube+ Start', value: 1200, durationMonths: 12 }, value: 1200,
      startsAt: D(2026, 12, 3), now: D(2026, 12, 2),
      titulos: [{ rotulo: 'Parcela única', ordem: 0, valorCentavos: 120000, vencimento: '2026-12-03' }],
    });
    const [r, ...resto] = registros();
    expect(resto).toHaveLength(0);
    dentroDaRegra(r);
    expect(r.data).toMatchObject({ tipo: 'contrato_lancado', alvo: 'Clube+ Start', leadId: 'l1' });
    expect(r.data.linhas.find((l) => l.rotulo === 'Parcelas').valor).toBe('1 parcela, R$ 1.200,00');
  });

  it('o Corrigir: o fim que andou, os dias, o motivo e as parcelas refeitas', async () => {
    await commitContractPatch({
      db: {}, lead, appUser: gestor, contractId: 'k1',
      contractPatch: { endsAt: D(2027, 1, 29) }, leadPatch: {}, interactionText: 'Contrato corrigido',
      titulosCorrigidos: [{ id: 't1', rotulo: 'Parcela 5 de 12', vencimento: '2026-12-15', de: 18990, para: 20000, correcoesValor: [] }],
      registro: { acao: 'corrigir', contract: { planName: 'Anual', endsAt: D(2027, 1, 15) }, motivo: 'Reforma' },
    });
    const [contrato, parcelas] = registros();
    dentroDaRegra(contrato);
    dentroDaRegra(parcelas);
    expect(contrato.data).toMatchObject({ tipo: 'contrato_corrigido', dias: 14, motivo: 'Reforma', contratoId: 'k1' });
    expect(contrato.data.mudancas).toEqual([{ rotulo: 'Fim do contrato', antes: '15/01/2027', depois: '29/01/2027' }]);
    expect(parcelas.data).toMatchObject({ tipo: 'parcelas_corrigidas', tituloIds: ['t1'] });
  });

  it('o Cancelar com as parcelas em aberto: duas linhas, e sem `registro` nenhuma', async () => {
    await commitContractPatch({
      db: {}, lead, appUser, contractId: 'k1', contractPatch: { status: 'cancelado' }, leadPatch: {}, interactionText: 'x',
      titulosCancelados: ['t1'], registro: { acao: 'cancelar', contract: { status: 'ativo' }, motivo: 'Mudou de cidade', parcelas: [{ id: 't1', ...entrada }] },
    });
    expect(registros().map((w) => w.data.tipo)).toEqual(['contrato_cancelado', 'parcelas_canceladas_contrato']);
    registros().forEach(dentroDaRegra);
    m.writes.length = 0;
    await commitContractPatch({ db: {}, lead, appUser, contractId: 'k1', contractPatch: { status: 'cancelado' }, leadPatch: {}, interactionText: 'x' });
    expect(registros()).toHaveLength(0);
  });

  it('as parcelas: receber, desfazer, cancelar, trocar o vencimento, renegociar e lançar', async () => {
    m.store.set(T('t1'), { ...entrada });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: { valorCentavos: 24900, forma: 'Pix', vezesCartao: null, data: '2026-12-02' } });
    m.store.set(T('t2'), { ...entrada, status: 'pago', recebimento: { valorCentavos: 24900, forma: 'Pix', data: '2026-12-01', restanteId: null } });
    await desfazerRecebimento({ db: {}, lead, appUser: gestor, titulo: { id: 't2' }, motivo: 'engano' });
    m.store.set(T('t3'), { ...entrada });
    await cancelarTitulo({ db: {}, lead, appUser: gestor, titulo: { id: 't3' }, motivo: 'Lançada por engano' });
    m.store.set(T('t4'), { ...entrada });
    await trocarVencimento({ db: {}, lead, appUser, titulo: { id: 't4', vencimento: '2026-12-05' }, para: '2026-12-15', motivo: 'Salário dia 15', agora: new Date(Date.UTC(2026, 11, 2, 15)) });
    m.store.set(T('t5'), { ...entrada });
    await renegociar({
      db: {}, lead, appUser: gestor, agora: new Date(Date.UTC(2026, 11, 2, 15)), totalCentavos: 24900, vezes: 2, primeiroVencimento: '2026-12-10', motivo: 'Desemprego',
      titulos: [{ id: 't5', contratoId: 'k1', status: 'aberto', valorCentavos: 24900 }],
    });
    await lancarCobranca({ db: {}, lead, appUser, contratoId: null, descricao: 'Camiseta', rotulo: '', valorCentavos: 6900, vencimento: '2026-12-10' });
    const rs = registros();
    rs.forEach(dentroDaRegra);
    expect(rs.map((w) => w.data.tipo)).toEqual([
      'parcela_recebida', 'recebimento_desfeito', 'parcela_cancelada', 'vencimento_trocado', 'parcelas_renegociadas', 'cobranca_lancada',
    ]);
    expect(rs[3].data.mudancas).toEqual([{ rotulo: 'Vencimento', antes: '05/12/2026', depois: '15/12/2026' }]);
    expect(rs[3].data.motivo).toBe('Salário dia 15');
  });

  it('a troca de consultor na ficha vai no lote da nota, com o de antes e o de depois', async () => {
    m.store.set('artifacts/acad/public/data/stronix_leads/l1', { ...lead });
    const usersList = [{ id: 'c2', name: 'Ana Souza', authUid: 'u2', role: 'consultor', active: true }];
    const r = await saveContextField({ db: {}, lead, appUser, field: 'consultantId', value: 'c2', usersList });
    expect(r.ok).toBe(true);
    const [linha] = registros();
    dentroDaRegra(linha);
    expect(linha.data).toMatchObject({ tipo: 'consultor_trocado', mudancas: [{ rotulo: 'Consultor', antes: 'Bia', depois: 'Ana Souza' }] });
  });

  it('o Migrar leads põe cada lead e a linha dele no mesmo lote', async () => {
    const ops = ['l1', 'l2', 'l3'].flatMap((id) => [
      { ref: { path: `artifacts/acad/public/data/stronix_leads/${id}` }, data: { consultantId: 'c2' } },
      opDoRegistro({}, appUser, registroDoConsultor({ lead: { id, name: id }, appUser, deNome: 'Bia', paraNome: 'Ana', via: 'migrar' })),
    ]);
    await commitOpsInChunks({}, ops, 4);
    const rs = registros();
    expect(rs).toHaveLength(3);
    rs.forEach(dentroDaRegra);
    expect(rs[0].data.tipo).toBe('consultor_migrado');
  });
});

// A transferência (fase 2) grava as duas fichas num lote: cada linha do
// Registro geral cabe na regra, e cada parcela nova tem só as chaves que a
// regra de create de stronix_titulos aceita, com o dono do lead de quem fica
// com ela. Nenhuma regra nova é precisa.
describe('a transferência e o Mudar validade', () => {
  const titulosBloco = (() => {
    const i = RULES.indexOf('match /artifacts/{appId}/public/data/stronix_titulos/{id}');
    const j = RULES.indexOf('allow create:', i);
    return RULES.slice(j, RULES.indexOf('allow update:', j));
  })();
  const chavesDoTitulo = titulosBloco.match(/request\.resource\.data\.keys\(\)\.hasOnly\(\[([^\]]*)\]\)/)[1].split(',').map((x) => x.trim().replace(/'/g, ''));
  const obrigatorias = titulosBloco.match(/request\.resource\.data\.keys\(\)\.hasAll\(\[([^\]]*)\]\)/)[1].split(',').map((x) => x.trim().replace(/'/g, ''));
  const contrato = { id: 'k1', leadId: 'l1', planId: 'p1', planName: 'Anual', status: 'ativo', startsAt: D(2026, 4, 26), endsAt: D(2027, 4, 26), consultantAuthUid: 'u1' };
  const origem = { ...lead, currentContractId: 'k1', status: 'Venda', lifecycleBucket: 'cliente' };
  const pedro = { id: 'l2', name: 'Pedro', status: 'Agendado', consultantId: 'c2', consultantName: 'Rui', consultantAuthUid: 'u2' };
  const agora = new Date(Date.UTC(2026, 11, 4, 15));
  const titulos = [{ ...entrada, id: 't1', vencimento: '2026-12-10' }, { ...entrada, id: 't2', ordem: 1, vencimento: '2027-01-10' }];

  it('todos os dias, com as parcelas passando e a taxa: um lote que cabe nas regras', async () => {
    const taxa = { ligada: true, centavos: 5000, quem: 'destino' };
    const entradaDoPlano = { contrato, lead: origem, destinoLead: pedro, modo: 'todos', parcelas: 'passam', taxa, motivo: 'Mudou.', titulos, podePassarParcelas: true, agora };
    const plano = planoDaTransferencia(entradaDoPlano);
    expect(plano.problema).toBeNull();
    const r = await gravarTransferencia({ db: {}, appUser: gestor, plano, contrato, lead: origem, destinoLead: pedro, modo: 'todos', parcelas: 'passam', taxa, motivo: 'Mudou.', agora });
    const rs = registros();
    rs.forEach(dentroDaRegra);
    expect(rs.map((w) => [w.data.tipo, w.data.leadId, w.data.dias])).toEqual([
      ['contrato_transferido', 'l1', -143], ['contrato_recebido', 'l2', 143], ['cobranca_lancada', 'l2', null],
    ]);
    const novos = m.writes.filter((w) => w.op === 'set' && w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));
    expect(novos).toHaveLength(3);
    for (const w of novos) {
      for (const k of Object.keys(w.data)) expect(chavesDoTitulo, k).toContain(k);
      for (const k of obrigatorias) expect(w.data, k).toHaveProperty(k);
      expect(w.data.leadId).toBe('l2');
      expect(w.data.donoAuthUid).toBe('u2');
      expect(w.data.criadoEm).toBe('SERVIDOR');
    }
    expect(novos.filter((w) => w.data.contratoId === r.contratoId)).toHaveLength(2);
    expect(novos.find((w) => w.data.contratoId === null).data).toMatchObject({ origem: 'cobranca', descricao: 'Taxa de transferência', valorCentavos: 5000 });
    const canceladas = m.writes.filter((w) => w.op === 'update' && w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));
    expect(canceladas.map((w) => w.path.split('/').pop())).toEqual(['t1', 't2']);
    expect(canceladas[0].data.status).toBe('cancelado');
    // O contrato novo é sem valor e do dono de quem recebe.
    const novo = m.writes.find((w) => w.path === `artifacts/acad/public/data/stronix_contratos/${r.contratoId}`);
    expect(novo.data).toMatchObject({ leadId: 'l2', value: 0, consultantId: 'c2', consultantAuthUid: 'u2' });
  });

  it('o Mudar validade grava a linha Validade mudada', async () => {
    const built = montarValidade({ contrato, lead: origem, dias: 15, motivo: 'Cortesia', appUser: gestor, agora });
    await commitContractPatch({
      db: {}, lead: origem, appUser: gestor, contractId: 'k1', contractPatch: built.contractPatch, leadPatch: built.leadPatch,
      interactionText: built.interactionText, registro: { acao: 'darDias', contract: contrato, motivo: built.motivoDoRegistro, parcelas: [] },
    });
    const [linha, ...resto] = registros();
    expect(resto).toHaveLength(0);
    dentroDaRegra(linha);
    expect(linha.data).toMatchObject({ tipo: 'dias_dados', dias: 15, motivo: 'Cortesia', contratoId: 'k1' });
    expect(linha.data.mudancas).toEqual([{ rotulo: 'Fim do contrato', antes: '26/04/2027', depois: '11/05/2027' }]);
  });
});

describe('sem o Stronix 2.0 (o Stronilead), o registro grava, menos o trancamento', () => {
  it('a correção grava a linha e o trancamento fica de fora', async () => {
    const semModulo = { ...appUser, tenantModules: [] };
    await commitContractPatch({ db: {}, lead, appUser: semModulo, contractId: 'k1', contractPatch: { status: 'trancado' }, leadPatch: {}, interactionText: 'x', registro: { acao: 'trancar', contract: {} } });
    await commitContractPatch({ db: {}, lead, appUser: semModulo, contractId: 'k1', contractPatch: { status: 'ativo' }, leadPatch: {}, interactionText: 'x', registro: { acao: 'reativar', contract: {} } });
    expect(registros()).toHaveLength(0);
    await commitContractPatch({
      db: {}, lead, appUser: semModulo, contractId: 'k1', contractPatch: { endsAt: D(2027, 1, 29) }, leadPatch: {}, interactionText: 'Contrato corrigido',
      registro: { acao: 'corrigir', contract: { planName: 'Anual', endsAt: D(2027, 1, 15) }, motivo: 'Reforma' },
    });
    const [r, ...resto] = registros();
    expect(resto).toHaveLength(0);
    dentroDaRegra(r);
    expect(r.data).toMatchObject({ tipo: 'contrato_corrigido', dias: 14 });
  });
});

describe('sem login vinculado, nada vai para o registro', () => {
  it('a mudança grava como antes', async () => {
    const semLogin = { ...appUser, authUid: null };
    await commitContractPatch({ db: {}, lead, appUser: semLogin, contractId: 'k1', contractPatch: { status: 'trancado' }, leadPatch: {}, interactionText: 'x', registro: { acao: 'trancar', contract: {} } });
    expect(registros()).toHaveLength(0);
    expect(m.writes.length).toBeGreaterThan(0);
  });
});

// Todo desfecho de contrato da tela passa o `registro` ao commitContractPatch:
// sem ele, a mudança grava e o Registro geral fica sem a linha.
describe('varredura: quem chama o commitContractPatch manda o registro', () => {
  it('cada chamada fora dos testes leva `registro:`', async () => {
    const { readdirSync, statSync } = await import('node:fs');
    const raiz = fileURLToPath(new URL('../../', import.meta.url));
    const arquivos = [];
    const anda = (dir) => {
      for (const n of readdirSync(dir)) {
        const p = `${dir}/${n}`;
        if (n === '__tests__' || n === 'node_modules') continue;
        if (statSync(p).isDirectory()) anda(p);
        else if (/\.(js|jsx)$/.test(n)) arquivos.push(p);
      }
    };
    anda(raiz.replace(/\/$/, ''));
    const chamadas = [];
    for (const p of arquivos) {
      const src = readFileSync(p, 'utf8');
      for (const mt of src.matchAll(/await commitContractPatch\(\{([\s\S]*?)\n\s*\}\);/g)) chamadas.push({ p, corpo: mt[1] });
    }
    expect(chamadas.length).toBeGreaterThanOrEqual(3);
    for (const { p, corpo } of chamadas) expect(corpo, p).toContain('registro:');
  });
});
