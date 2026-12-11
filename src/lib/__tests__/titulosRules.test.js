// src/lib/__tests__/titulosRules.test.js
// Os títulos do Financeiro do cliente (stronix_titulos) moram no
// firestore.rules, que o Johnny publica à mão no console (spec
// docs/superpowers/specs/2026-11-29-financeiro-do-cliente-design.md). A regra
// de criação confere campo por campo o que o commitMatricula grava no lote da
// venda (src/lib/contractsWrites.js), e nada no código ligava os dois: um campo
// a mais ou a menos faria toda venda com parcelas cair em permission-denied em
// produção, sem nenhum teste quebrar. No molde do rotinaRules.test.js, este
// teste lê o texto da regra e cobra:
//   1. a lista do hasOnly e a do hasAll são a mesma, sem repetir, e são as
//      chaves que o commitMatricula grava em cada título;
//   2. o título nasce em aberto, com valor e ordem inteiros, vencimento
//      AAAA-MM-DD, o tenantId da academia e o criadoEm do servidor;
//   3. a leitura, a criação e o update pedem o módulo e barram o professor,
//      e ninguém apaga título;
//   4. sem títulos, o lote da venda é o de antes;
//   5. (PR 2) o restante, o recebimento, o estorno e o cancelamento gravam as
//      chaves que a regra aceita, e cada caminho pede quem pode fazê-lo.
// Mudou a gravação, o teste quebra até a regra acompanhar. Aí é mudar a regra,
// publicar no console e só depois fazer o merge.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ writes: [], seq: 0, store: new Map() }));

vi.mock('../firebase.js', () => ({
  appId: 'acad',
  LEADS_PATH: 'stronix_leads',
  INTERACTIONS_PATH: 'stronix_interactions',
  CONTRACTS_PATH: 'stronix_contratos',
  REGISTRO_PATH: 'stronix_registro',
  TITULOS_PATH: 'stronix_titulos',
  COMPROVANTES_PATH: 'stronix_comprovantes',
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
  query: (col, ...condicoes) => ({ col, condicoes }),
  where: (campo, op, valor) => ({ campo, op, valor }),
  getDocs: async (q) => {
    const prefixo = `${q.col.path}/`;
    const docs = [...m.store.entries()]
      .filter(([p, d]) => p.startsWith(prefixo) && q.condicoes.every((c) => (c.op === 'array-contains' ? (d[c.campo] || []).includes(c.valor) : d[c.campo] === c.valor)))
      .map(([p, d]) => ({ id: p.split('/').pop(), data: () => d }));
    return { docs };
  },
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

const { commitMatricula } = await import('../contractsWrites.js');
const { titulosDaVenda, gerarParcelas } = await import('../financeiro/titulos.js');
const { receberTitulo, desfazerRecebimento, cancelarTitulo, trocarVencimento, renegociar, lancarCobranca, completarCartao } = await import('../financeiro/titulosWrites.js');
const { commitContractPatch } = await import('../contractsWrites.js');
const { JUROS_TETO_VEZES, LIMITES, TAXA_MAX } = await import('../financeiro/config.js');

// O "hoje" padrão do receber (a data do recebimento não passa dele e o
// vencimento do restante não fica antes dele).
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date(Date.UTC(2026, 11, 2, 15)));

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const bloco = (() => {
  const i = RULES.indexOf('match /artifacts/{appId}/public/data/stronix_titulos/{id}');
  expect(i).toBeGreaterThan(-1);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i));
})();
const lista = (nome) => {
  const r = new RegExp(`request\\.resource\\.data\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`);
  const achado = bloco.match(r);
  expect(achado, nome).toBeTruthy();
  return achado[1].split(',').map((s) => s.trim().replace(/'/g, ''));
};
const regraDe = (acao) => {
  const r = new RegExp(`allow ${acao}: if ([\\s\\S]*?);\\n`);
  return bloco.match(r)?.[1] ?? '';
};
// O corpo de uma função do bloco (function nome() { return ...; }).
const funcao = (nome) => {
  const r = new RegExp(`function ${nome}\\(\\) \\{\\s*return ([\\s\\S]*?);\\n\\s*\\}`);
  const achado = bloco.match(r);
  expect(achado, nome).toBeTruthy();
  return achado[1];
};
// As chaves de um mapa na regra: `<campo>.keys().hasOnly([...])`.
const chavesDe = (trecho, metodo) => {
  const r = new RegExp(`\\.keys\\(\\)\\.${metodo}\\(\\[([^\\]]*)\\]\\)`);
  const achado = trecho.match(r);
  expect(achado, metodo).toBeTruthy();
  return achado[1].split(',').map((x) => x.trim().replace(/'/g, '')).sort();
};
const afetadas = (trecho) => {
  const achado = trecho.match(/affectedKeys\(\)\.hasOnly\(\[([^\]]*)\]\)/);
  expect(achado).toBeTruthy();
  return achado[1].split(',').map((x) => x.trim().replace(/'/g, '')).sort();
};

const D = (y, mo, d) => new Date(y, mo - 1, d);
const appUser = { id: 'c1', name: 'Bia', authUid: 'u1' };
const plan = { id: 'p1', name: 'Clube+ Start', value: 1307.88, durationMonths: 12 };
const lead = { id: 'l1', name: 'Ana', consultantId: 'c1', consultantName: 'Bia', consultantAuthUid: 'u1', status: 'Negociação' };
const titulosGravados = () => m.writes.filter((w) => w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));

beforeEach(() => { m.writes.length = 0; m.seq = 0; m.store.clear(); });

describe('regra de stronix_titulos contra o que a venda grava', () => {
  it('o hasOnly e o hasAll são a mesma lista, e são as chaves de cada título gravado', async () => {
    const parcelas = gerarParcelas({ totalCentavos: 130788, vezes: 3, primeiroVencimento: '2026-12-01' });
    const titulos = titulosDaVenda({ parcelar: true, parcelas, totalCentavos: 130788, inicio: '2026-12-01' });
    const { contractId } = await commitMatricula({ db: {}, lead, appUser, plan, value: 1307.88, startsAt: D(2026, 12, 1), titulos, now: D(2026, 11, 29) });
    const so = lista('hasOnly');
    const todas = lista('hasAll');
    expect(new Set(so).size).toBe(so.length);
    // donoAuthUid é opcional na regra (o app de antes do PR 5a não o grava), mas o app de agora sempre grava.
    expect([...so].sort()).toEqual([...todas, 'donoAuthUid', 'restanteDe', 'descricao', 'renegociacaoId', 'renegociadoDe', 'origem'].sort());
    const gravados = titulosGravados();
    expect(gravados).toHaveLength(3);
    for (const w of gravados) {
      expect(Object.keys(w.data).sort()).toEqual([...todas, 'donoAuthUid'].sort());
      expect(w.data).toMatchObject({ tenantId: 'acad', leadId: 'l1', contratoId: contractId, status: 'aberto', criadoEm: 'SERVIDOR', criadoPorId: 'c1', criadoPorNome: 'Bia' });
      expect(Number.isInteger(w.data.valorCentavos) && w.data.valorCentavos > 0).toBe(true);
      expect(Number.isInteger(w.data.ordem)).toBe(true);
      expect(w.data.vencimento).toMatch(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
    }
    expect(gravados.map((w) => w.data.rotulo)).toEqual(['1 de 3', '2 de 3', '3 de 3']);
  });

  it('a regra confere o que o app sempre grava', () => {
    const cria = regraDe('create');
    for (const trecho of [
      "request.resource.data.tenantId == appId",
      "request.resource.data.status == 'aberto'",
      'request.resource.data.valorCentavos is int',
      'request.resource.data.valorCentavos > 0',
      'request.resource.data.ordem is int',
      "request.resource.data.vencimento.matches('[0-9]{4}-[0-9]{2}-[0-9]{2}')",
      'request.resource.data.criadoEm == request.time',
    ]) expect(cria, trecho).toContain(trecho);
  });

  it('ler, criar e alterar pedem o módulo e barram o professor, e ninguém apaga', () => {
    for (const acao of ['read', 'create', 'update']) {
      expect(regraDe(acao), acao).toContain("hasModule(appId, 'faltosos')");
      expect(regraDe(acao), acao).toContain('mexeNoFinanceiro(appId)');
    }
    expect(bloco).toMatch(/allow delete: if false;/);
  });

  it('sem títulos, o lote da venda é o de antes', async () => {
    await commitMatricula({ db: {}, lead, appUser, plan, value: 1307.88, startsAt: D(2026, 12, 1), now: D(2026, 11, 29) });
    expect(titulosGravados()).toHaveLength(0);
  });
});

// A taxa da maquininha (Financeiro C, PR 3) é a única chave opcional do
// recebimento: com ela no hasAll, publicar a regra antes do código derrubava o
// Receber das abas abertas com o app antigo, e o código antes da regra era
// recusado. O app continua sempre gravando a chave, e a leitura trata a falta
// como "sem taxa registrada" (taxaRegistrada).
const OPCIONAIS_DO_RECEBIMENTO = ['taxaCentavos'];

describe('regra de stronix_titulos contra o recebimento, o estorno e o cancelamento (PR 2)', () => {
  const T = (id) => `artifacts/acad/public/data/stronix_titulos/${id}`;
  const entrada = { tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Entrada', ordem: 0, valorCentavos: 24900, vencimento: '2026-09-05', status: 'aberto' };
  const pix = (valorCentavos) => ({ valorCentavos, forma: 'Pix', vezesCartao: null, data: '2026-09-05', vencimentoRestante: '2026-12-10' });
  const atualizacoes = () => m.writes.filter((w) => w.op === 'update' && w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));
  const criados = () => m.writes.filter((w) => w.op === 'set' && w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));

  it('o recebimento grava só o status e o recebimento, com as chaves da regra', async () => {
    m.store.set(T('t1'), { ...entrada });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(15000) });
    const corpo = funcao('tituloRecebido');
    const [w] = atualizacoes();
    expect(Object.keys(w.data).sort()).toEqual(afetadas(corpo));
    expect(Object.keys(w.data.recebimento).sort()).toEqual(chavesDe(corpo, 'hasOnly'));
    expect(chavesDe(corpo, 'hasOnly')).toEqual([...chavesDe(corpo, 'hasAll'), ...OPCIONAIS_DO_RECEBIMENTO].sort());
    for (const k of OPCIONAIS_DO_RECEBIMENTO) expect(chavesDe(corpo, 'hasAll'), k).not.toContain(k);
    for (const trecho of [
      "resource.data.status == 'aberto'",
      "request.resource.data.status == 'pago'",
      'request.resource.data.recebimento.valorCentavos <= resource.data.valorCentavos',
      "request.resource.data.recebimento.forma in ['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Transferência']",
      'request.resource.data.recebimento.registradoEm == request.time',
      'restanteNovo()',
    ]) expect(corpo, trecho).toContain(trecho);
    expect(corpo).not.toContain('existsAfter(');
    expect(w.data.recebimento.registradoEm).toBe('SERVIDOR');
  });

  it('a regra confere os dados do cartão e do titular (as sete chaves novas)', async () => {
    m.store.set(T('t1'), { ...entrada });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: { ...pix(24900), bandeira: 'Visa' } });
    const corpo = funcao('tituloRecebido');
    const gravadas = Object.keys(atualizacoes()[0].data.recebimento);
    expect(gravadas).toHaveLength(19);
    // Bandeira com Pix não passa na regra: a gravação a descarta.
    expect(atualizacoes()[0].data.recebimento.bandeira).toBeNull();
    for (const k of ['bandeira', 'autorizacao', 'nsu', 'detalhe', 'obs', 'titularNome', 'titularCpf']) {
      expect(chavesDe(corpo, 'hasOnly'), k).toContain(k);
      expect(chavesDe(corpo, 'hasAll'), k).toContain(k);
    }
    // Sem emulador de regras aqui: os recusados (CPF sem nome, bandeira sem
    // cartão, débito fora de 1x) são conferidos pelo texto da regra.
    for (const trecho of [
      "['Visa', 'Mastercard', 'Elo', 'Hipercard', 'American Express', 'Outra']",
      "request.resource.data.recebimento.forma in ['Cartão de crédito', 'Cartão de débito']",
      "request.resource.data.recebimento.forma != 'Cartão de débito'",
      'request.resource.data.recebimento.vezesCartao == 1',
      "titularCpf.matches('[0-9]{11}')",
      'request.resource.data.recebimento.titularNome != null',
      'autorizacao.size() <= 40',
      'nsu.size() <= 40',
      'detalhe.size() <= 40',
      'obs.size() <= 300',
      'titularNome.size() <= 80',
    ]) expect(corpo, trecho).toContain(trecho);
  });

  it('a regra confere a multa, os juros e a dispensa (Financeiro C)', async () => {
    m.store.set(T('t1'), { ...entrada });
    await receberTitulo({
      db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: { ...pix(24900), data: '2026-09-15' },
      config: { multaPercent: 2, jurosMesPercent: 1 }, cobrarAcrescimo: false, motivoDispensa: 'Primeira vez', agora: new Date(Date.UTC(2026, 8, 15, 15)),
    });
    const corpo = funcao('tituloRecebido');
    const r = atualizacoes()[0].data.recebimento;
    for (const k of ['multaCentavos', 'jurosCentavos', 'acrescimoDispensado']) {
      expect(chavesDe(corpo, 'hasOnly'), k).toContain(k);
      expect(chavesDe(corpo, 'hasAll'), k).toContain(k);
    }
    expect(Object.keys(r.acrescimoDispensado).sort()).toEqual(['jurosCentavos', 'motivo', 'multaCentavos']);
    for (const trecho of [
      'request.resource.data.recebimento.multaCentavos is int',
      'request.resource.data.recebimento.multaCentavos >= 0',
      'request.resource.data.recebimento.jurosCentavos is int',
      'request.resource.data.recebimento.jurosCentavos >= 0',
      'request.resource.data.recebimento.acrescimoDispensado == null',
      "request.resource.data.recebimento.acrescimoDispensado.keys().hasOnly(['motivo', 'multaCentavos', 'jurosCentavos'])",
      "request.resource.data.recebimento.acrescimoDispensado.keys().hasAll(['motivo', 'multaCentavos', 'jurosCentavos'])",
      'request.resource.data.recebimento.acrescimoDispensado.motivo.size() <= 200',
      '(request.resource.data.recebimento.multaCentavos == 0 && request.resource.data.recebimento.jurosCentavos == 0)',
    ]) expect(corpo, trecho).toContain(trecho);
  });

  it('a regra confere a taxa da maquininha (Financeiro C, PR 3)', async () => {
    m.store.set(T('t1'), { ...entrada });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900), config: { taxas: { Pix: 1 } } });
    const corpo = funcao('tituloRecebido');
    const r = atualizacoes()[0].data.recebimento;
    expect(r.taxaCentavos).toBe(249);
    expect(chavesDe(corpo, 'hasOnly')).toContain('taxaCentavos');
    expect(chavesDe(corpo, 'hasAll')).not.toContain('taxaCentavos');
    for (const trecho of [
      "!('taxaCentavos' in request.resource.data.recebimento)",
      'request.resource.data.recebimento.taxaCentavos is int',
      'request.resource.data.recebimento.taxaCentavos >= 0',
    ]) expect(corpo, trecho).toContain(trecho);
  });

  it('a regra põe teto na taxa, o que o título recebeu, e o app cabe nele', async () => {
    const corpo = funcao('tituloRecebido');
    expect(corpo).toContain('request.resource.data.recebimento.taxaCentavos <= request.resource.data.recebimento.valorCentavos + request.resource.data.recebimento.multaCentavos + request.resource.data.recebimento.jurosCentavos');
    // O app cabe no teto com a maior taxa da tela (TAXA_MAX), com multa e juros.
    m.store.set(T('t1'), { ...entrada });
    await receberTitulo({
      db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: { ...pix(24900 + 498 + 249), data: '2026-10-05' },
      config: { multaPercent: 2, jurosMesPercent: 1, taxas: { Pix: TAXA_MAX } }, agora: new Date(Date.UTC(2026, 9, 5, 15)),
    });
    const r2 = atualizacoes()[0].data.recebimento;
    expect(r2.multaCentavos + r2.jurosCentavos).toBeGreaterThan(0);
    expect(r2.taxaCentavos).toBeGreaterThan(0);
    expect(r2.taxaCentavos).toBeLessThanOrEqual(r2.valorCentavos + r2.multaCentavos + r2.jurosCentavos);
  });

  it('a regra põe teto na multa e nos juros, sobre o valor original da parcela, e o app cabe nele', async () => {
    const corpo = funcao('tituloRecebido');
    for (const trecho of [
      'request.resource.data.recebimento.multaCentavos * 100 <= resource.data.valorCentavos * 20',
      'request.resource.data.recebimento.jurosCentavos <= resource.data.valorCentavos * 3',
    ]) expect(corpo, trecho).toContain(trecho);
    // O 20 da regra é o teto da multa da tela de Configurações.
    expect(LIMITES.multaPercent).toBe(20);
    // A configuração no máximo, 300 dias depois do vencimento (05/09/2026 a 02/07/2027),
    // no recebimento inteiro e no parcial com restante.
    const agora = new Date(Date.UTC(2027, 6, 2, 15));
    const config = { multaPercent: 20, jurosMesPercent: 10 };
    for (const valor of [24900 + 4980 + 24900, 4980 + 24900 + 10000]) {
      m.store.clear(); m.writes.length = 0;
      m.store.set(T('t1'), { ...entrada });
      await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: { ...pix(valor), data: '2027-07-02', vencimentoRestante: '2027-07-10' }, config, agora });
      const r = atualizacoes()[0].data.recebimento;
      expect(r.multaCentavos * 100).toBeLessThanOrEqual(entrada.valorCentavos * 20);
      expect(r.jurosCentavos).toBeLessThanOrEqual(entrada.valorCentavos * 3);
      expect(r.multaCentavos + r.jurosCentavos).toBe(4980 + 24900);
    }
    expect(atualizacoes()[0].data.recebimento.restanteId).toEqual(expect.any(String));
  });

  it('os números da regra são os da configuração: multa até LIMITES.multaPercent e juros até JUROS_TETO_VEZES a parcela', () => {
    const corpo = funcao('tituloRecebido');
    const multa = corpo.match(/multaCentavos \* 100 <= resource\.data\.valorCentavos \* (\d+)/);
    const juros = corpo.match(/jurosCentavos <= resource\.data\.valorCentavos \* (\d+)/);
    expect(Number(multa?.[1])).toBe(LIMITES.multaPercent);
    expect(Number(juros?.[1])).toBe(JUROS_TETO_VEZES);
    // O teto cobre o juros máximo da tela (10% ao mês) por 30 meses.
    expect(JUROS_TETO_VEZES * 100).toBe(LIMITES.jurosMesPercent * 30);
  });

  it('o restante do parcial nasce no mesmo lote, aponta para o título e tem o valor que faltou', async () => {
    const restanteNovo = bloco.slice(bloco.indexOf('function restanteNovo()'), bloco.indexOf('function tituloEstornado()'));
    for (const trecho of [
      '!exists(caminho)',
      'restante.restanteDe == id',
      'restante.leadId == resource.data.leadId',
      'restante.contratoId == resource.data.contratoId',
      'restante.valorCentavos == resource.data.valorCentavos - request.resource.data.recebimento.valorCentavos',
    ]) expect(restanteNovo, trecho).toContain(trecho);
    // O que a gravação faz bate com a regra, também com multa e juros (o
    // principal é o recebimento.valorCentavos; o acréscimo fica fora).
    for (const [config, valor, agora] of [[null, 15000, undefined], [{ multaPercent: 2, jurosMesPercent: 1 }, 15000, new Date(Date.UTC(2026, 11, 2, 15))]]) {
      m.store.clear(); m.writes.length = 0;
      m.store.set(T('t1'), { ...entrada });
      await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config, agora, recebimento: { ...pix(valor), data: '2026-11-05' } });
      const [w] = atualizacoes();
      if (config) expect(w.data.recebimento.multaCentavos).toBeGreaterThan(0);
      const [restante] = criados();
      expect(w.data.recebimento.restanteId).toBe(restante.path.split('/').pop());
      expect(restante.data.restanteDe).toBe('t1');
      expect(restante.data.leadId).toBe(entrada.leadId);
      expect(restante.data.contratoId).toBe(entrada.contratoId);
      expect(restante.data.valorCentavos).toBe(entrada.valorCentavos - w.data.recebimento.valorCentavos);
    }
  });

  it('o restante nasce com as chaves do hasOnly e só se o título de origem aponta para ele', async () => {
    m.store.set(T('t1'), { ...entrada });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(15000) });
    const [restante] = criados();
    // A descrição só vai no restante da avulsa; renegociacaoId e renegociadoDe, só nas parcelas da renegociação;
    // origem, só no que nasce de um título importado da Next Fit.
    const opcionais = ['descricao', 'renegociacaoId', 'renegociadoDe', 'origem'];
    expect(Object.keys(restante.data).sort()).toEqual(lista('hasOnly').filter((k) => !opcionais.includes(k)).sort());
    expect(restante.data).toMatchObject({ rotulo: 'Restante', restanteDe: 't1', status: 'aberto', tenantId: 'acad', criadoEm: 'SERVIDOR' });
    expect(atualizacoes()[0].data.recebimento.restanteId).toBe(restante.path.split('/').pop());
    const corpo = funcao('restanteDoRecebimento');
    expect(corpo).toContain("request.resource.data.rotulo == 'Restante'");
    expect(corpo).toContain('.data.recebimento.restanteId == id');
    expect(regraDe('create')).toContain("(!('restanteDe' in request.resource.data) || restanteDoRecebimento())");
  });

  it('o estorno grava o status, apaga o recebimento e acrescenta um estorno com as chaves da regra', async () => {
    const recebimento = { valorCentavos: 24900, forma: 'Pix', vezesCartao: null, data: '2026-09-05', porId: 'c1', porNome: 'Bia', registradoEm: 'TS', restanteId: null };
    m.store.set(T('t1'), { ...entrada, status: 'pago', recebimento });
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'engano' });
    const corpo = funcao('tituloEstornado');
    const [w] = atualizacoes();
    expect(Object.keys(w.data).sort()).toEqual(afetadas(corpo));
    expect(w.data.recebimento).toBe('APAGAR');
    const ultimo = w.data.estornos[w.data.estornos.length - 1];
    expect(Object.keys(ultimo).sort()).toEqual(chavesDe(corpo, 'hasOnly'));
    expect(chavesDe(corpo, 'hasOnly')).toEqual(chavesDe(corpo, 'hasAll'));
    expect(ultimo.recebimento).toEqual(recebimento);
    expect(typeof ultimo.em).toBe('string');
    expect(corpo).toContain("!('recebimento' in request.resource.data)");
    expect(corpo).toContain("request.resource.data.estornos.size() == resource.data.get('estornos', []).size() + 1");
    // O mês do Desfazer (comissão no recebimento): a lista só cresce, de um em um.
    expect(w.data.estornadoMeses).toHaveLength(1);
    expect(w.data.estornadoMeses[0]).toMatch(/^\d{4}-\d{2}$/);
    expect(corpo).toContain("request.resource.data.get('estornadoMeses', []).hasAll(resource.data.get('estornadoMeses', []))");
    expect(corpo).toContain("request.resource.data.get('estornadoMeses', []).size() <= resource.data.get('estornadoMeses', []).size() + 1");
  });

  it('o segundo Desfazer no mesmo mês não repete o mês na lista', async () => {
    const recebimento = { valorCentavos: 24900, forma: 'Pix', vezesCartao: null, data: '2026-09-05', porId: 'c1', porNome: 'Bia', registradoEm: 'TS', restanteId: null };
    const { hojeEmBrasilia } = await import('../financeiro/titulos.js');
    m.store.set(T('t1'), { ...entrada, status: 'pago', recebimento, estornadoMeses: [hojeEmBrasilia().slice(0, 7)] });
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'engano' });
    const [w] = atualizacoes();
    expect('estornadoMeses' in w.data).toBe(false);
  });

  it('o cancelamento grava o status e o cancelamento com as chaves da regra', async () => {
    m.store.set(T('t1'), { ...entrada });
    await cancelarTitulo({ db: {}, appUser, titulo: { id: 't1' }, motivo: 'Lançada por engano' });
    const corpo = funcao('tituloCancelado');
    const [w] = atualizacoes();
    expect(Object.keys(w.data).sort()).toEqual(afetadas(corpo));
    expect(Object.keys(w.data.cancelamento).sort()).toEqual(chavesDe(corpo, 'hasOnly'));
    expect(chavesDe(corpo, 'hasOnly')).toEqual(chavesDe(corpo, 'hasAll'));
    expect(w.data.cancelamento.em).toBe('SERVIDOR');
    expect(corpo).toContain('request.resource.data.cancelamento.em == request.time');
  });

  it('o cancelamento junto com o contrato usa o motivo que a regra libera a quem vende', async () => {
    await commitContractPatch({ db: {}, lead, appUser, contractId: 'k1', contractPatch: { status: 'cancelado' }, leadPatch: {}, interactionText: 'x', titulosCancelados: ['t1'] });
    const [w] = atualizacoes();
    expect(w.data.cancelamento.motivo).toBe('Contrato cancelado');
    const cancelaContrato = regraDe('update');
    expect(cancelaContrato).toContain("request.resource.data.cancelamento.motivo == 'Contrato cancelado'");
    expect(cancelaContrato).toContain('contratoCancelado()');
    const cancelado = funcao('contratoCancelado');
    expect(cancelado).toContain("getAfter(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_contratos/$(resource.data.contratoId)).data.status == 'cancelado'");
    // O contrato é cancelado neste lote: contrato que já estava cancelado não libera parcela.
    expect(cancelado).toContain("get(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_contratos/$(resource.data.contratoId)).data.get('status', null) != 'cancelado'");
    // O lote do cancelamento grava o contrato com o status cancelado (o que a regra lê no getAfter).
    const contrato = m.writes.find((x) => x.path.endsWith('stronix_contratos/k1'));
    expect(contrato.data.status).toBe('cancelado');
  });

  // Desde o PR 4 dos perfis de acesso, o estorno e o cancelamento comum pedem
  // a permissão (pode: o gestor ou o perfil que a tem) e o recebimento pede a
  // de receber (podePadrao: sem perfil gravado, quem vende, como sempre).
  it('o estorno e o cancelamento comum pedem a permissão; o recebimento é de quem vende', () => {
    const update = regraDe('update');
    expect(update).toContain("(pode(appId, ['fin.desfazer']) && tituloEstornado())");
    expect(update).toContain("(pode(appId, ['fin.cancelar']) && tituloCancelado())");
    expect(update).toContain("(tituloRecebido() && podePadrao(appId, ['fin.receber']))");
    expect(update).not.toContain('isAdmin(appId)');
  });
});

describe('regra de stronix_titulos contra o completar da autorização e do NSU do cartão', () => {
  const T = (id) => `artifacts/acad/public/data/stronix_titulos/${id}`;
  const pago = {
    tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Entrada', ordem: 0, valorCentavos: 24900, vencimento: '2026-09-05', status: 'pago',
    recebimento: { valorCentavos: 24900, forma: 'Cartão de crédito', vezesCartao: 1, bandeira: 'Visa', autorizacao: null, nsu: null, data: '2026-09-05', porId: 'c1', porNome: 'Bia' },
  };

  it('grava só a autorização e o NSU do recebimento, que é o que a regra deixa mudar', async () => {
    m.store.set(T('t1'), { ...pago });
    await completarCartao({ db: {}, lead, appUser, titulo: { id: 't1' }, autorizacao: '0482-13', nsu: '7721045' });
    const ws = m.writes.filter((w) => w.op === 'update' && w.path === T('t1'));
    expect(ws).toHaveLength(1);
    expect(ws[0].data).toEqual({ 'recebimento.autorizacao': '048213', 'recebimento.nsu': '7721045' });
    const corpo = funcao('cartaoCompletado');
    expect(afetadas(corpo)).toEqual(['recebimento']);
    const doRecebimento = corpo.match(/recebimento\.diff\(resource\.data\.recebimento\)\.affectedKeys\(\)\.hasOnly\(\[([^\]]*)\]\)/);
    expect(doRecebimento).toBeTruthy();
    expect(doRecebimento[1].split(',').map((x) => x.trim().replace(/'/g, '')).sort())
      .toEqual(Object.keys(ws[0].data).map((k) => k.replace('recebimento.', '')).sort());
    for (const trecho of [
      "resource.data.status == 'pago'",
      "resource.data.recebimento.forma in ['Cartão de crédito', 'Cartão de débito']",
      "codigoDoCartao('autorizacao')",
      "codigoDoCartao('nsu')",
    ]) expect(corpo, trecho).toContain(trecho);
    expect(RULES).toContain("novo.matches('[A-Z0-9]{1,40}')");
  });

  it('quem recebe só preenche o vazio; corrigir é de quem desfaz recebimento', () => {
    const update = regraDe('update');
    expect(update).toContain("(cartaoCompletado()\n            && (pode(appId, ['fin.desfazer']) || (podePadrao(appId, ['fin.receber']) && cartaoSoPreencheVazio())))");
    const vazio = funcao('cartaoSoPreencheVazio');
    expect(vazio).toContain("resource.data.recebimento.get('autorizacao', null) == null");
    expect(vazio).toContain("resource.data.recebimento.get('nsu', null) == null");
  });
});

describe('regra de stronix_titulos contra a cobrança, a troca de vencimento e a renegociação (Financeiro da academia)', () => {
  const gestor = { ...appUser, role: 'admin' };
  const T = (id) => `artifacts/acad/public/data/stronix_titulos/${id}`;
  const AGORA = new Date(Date.UTC(2026, 11, 1, 15));
  const entrada = { tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Entrada', ordem: 0, valorCentavos: 24900, vencimento: '2026-09-05', status: 'aberto' };
  const atualizacoes = () => m.writes.filter((w) => w.op === 'update' && w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));
  const criados = () => m.writes.filter((w) => w.op === 'set' && w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));
  const dentroDaRegra = (w) => {
    expect(lista('hasOnly')).toEqual(expect.arrayContaining(Object.keys(w.data)));
    expect(Object.keys(w.data)).toEqual(expect.arrayContaining(lista('hasAll')));
  };

  it('a cobrança avulsa e a do contrato nascem com as chaves que a regra aceita', async () => {
    await lancarCobranca({ db: {}, lead, appUser, contratoId: null, descricao: 'Reavaliação física', rotulo: '', valorCentavos: 6900, vencimento: '2026-12-01' });
    await lancarCobranca({ db: {}, lead, appUser, contratoId: 'k1', descricao: '', rotulo: 'Diferença', valorCentavos: 5000, vencimento: '2026-12-10' });
    const [avulsa, doContrato] = criados();
    dentroDaRegra(avulsa);
    dentroDaRegra(doContrato);
    expect(avulsa.data).toMatchObject({ contratoId: null, descricao: 'Reavaliação física', rotulo: 'Avulsa' });
    const cria = regraDe('create');
    for (const trecho of [
      "(!('descricao' in request.resource.data) || descricaoOk())",
      'request.resource.data.contratoId is string',
      "request.resource.data.contratoId == null && 'descricao' in request.resource.data",
    ]) expect(cria, trecho).toContain(trecho);
    expect(funcao('descricaoOk')).toContain('request.resource.data.descricao.size() <= 80');
  });

  it('o restante da avulsa leva a descrição, que a regra exige sem contrato', async () => {
    m.store.set(T('a1'), { ...entrada, contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta', ordem: 1 });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 'a1' }, recebimento: { valorCentavos: 10000, forma: 'Pix', vezesCartao: null, data: '2026-12-01', vencimentoRestante: '2026-12-10' } });
    const [restante] = criados();
    dentroDaRegra(restante);
    expect(restante.data).toMatchObject({ contratoId: null, descricao: 'Camiseta' });
  });

  it('a troca de vencimento grava só vencimento e trocasVencimento, com as chaves da regra', async () => {
    m.store.set(T('t1'), { ...entrada });
    await trocarVencimento({ db: {}, lead, appUser, titulo: { id: 't1', vencimento: '2026-09-05' }, para: '2026-12-10', motivo: 'Salário dia 10', agora: AGORA });
    const corpo = funcao('vencimentoTrocado');
    const [w] = atualizacoes();
    expect(Object.keys(w.data).sort()).toEqual(afetadas(corpo));
    const ultima = w.data.trocasVencimento[w.data.trocasVencimento.length - 1];
    expect(Object.keys(ultima).sort()).toEqual(chavesDe(corpo, 'hasOnly'));
    expect(chavesDe(corpo, 'hasOnly')).toEqual(chavesDe(corpo, 'hasAll'));
    expect(typeof ultima.em).toBe('string');
    for (const trecho of [
      "resource.data.status == 'aberto'",
      "request.resource.data.status == 'aberto'",
      "request.resource.data.trocasVencimento.size() == resource.data.get('trocasVencimento', []).size() + 1",
      '.de == resource.data.vencimento',
      '.para == request.resource.data.vencimento',
      '.motivo.size() <= 200',
      // Só acrescenta: as trocas de antes ficam como estavam.
      "request.resource.data.trocasVencimento.hasAll(resource.data.get('trocasVencimento', []))",
    ]) expect(corpo, trecho).toContain(trecho);
    expect(regraDe('update')).toContain('vencimentoTrocado()');
  });

  it('a renegociação: as novas com renegociacaoId e renegociadoDe, as antigas canceladas com as chaves de tituloRenegociado', async () => {
    m.store.set(T('t1'), { ...entrada });
    m.store.set(T('t2'), { ...entrada, rotulo: '1 de 10', ordem: 1 });
    await renegociar({
      db: {}, lead, appUser: gestor, agora: AGORA, totalCentavos: 30000, vezes: 2, primeiroVencimento: '2026-12-05', motivo: 'Desemprego',
      titulos: [{ id: 't1', contratoId: 'k1', status: 'aberto', valorCentavos: 24900 }, { id: 't2', contratoId: 'k1', status: 'aberto', valorCentavos: 24900 }],
    });
    const novas = criados();
    expect(novas).toHaveLength(2);
    for (const w of novas) {
      dentroDaRegra(w);
      expect(w.data.renegociadoDe).toEqual(['t1', 't2']);
    }
    const corpo = funcao('tituloRenegociado');
    const canceladas = atualizacoes();
    expect(canceladas).toHaveLength(2);
    for (const w of canceladas) {
      expect(Object.keys(w.data).sort()).toEqual(afetadas(corpo));
      expect(Object.keys(w.data.cancelamento).sort()).toEqual(chavesDe(corpo, 'hasOnly'));
      expect(w.data.cancelamento.motivo).toMatch(/^Renegociada: .+$/);
      expect(w.data.renegociadoPara).toBe(novas[0].path.split('/').pop());
    }
    expect(corpo).toContain("request.resource.data.cancelamento.motivo.matches('Renegociada: .+')");
    expect(corpo).toContain("$(request.resource.data.renegociadoPara)).data.get('renegociacaoId', null) == request.resource.data.renegociacaoId");
    expect(bloco).toContain("(!(('renegociacaoId' in request.resource.data) || ('renegociadoDe' in request.resource.data)) || novaDaRenegociacao())");
    expect(bloco).toContain('request.resource.data.renegociadoDe.size() <= 24');
    expect(bloco).toContain("alvo.status == 'cancelado'");
    expect(regraDe('update')).toContain('tituloRenegociado()');
    // "Renegociada: " (13) mais os 200 do motivo, que a gravação confere aparado.
    expect(corpo).toContain('request.resource.data.cancelamento.motivo.size() <= 213');
    expect(`Renegociada: ${'x'.repeat(200)}`.length).toBe(213);
  });

  it('a renegociação real casa com as conferências cruzadas: mesmo contrato, mesmo lead e a nova lista a cancelada', async () => {
    m.store.set(T('t1'), { ...entrada });
    await renegociar({
      db: {}, lead, appUser: gestor, agora: AGORA, totalCentavos: 24900, vezes: 1, primeiroVencimento: '2026-12-05', motivo: 'Desemprego',
      titulos: [{ id: 't1', contratoId: 'k1', status: 'aberto', valorCentavos: 24900 }],
    });
    const [nova] = criados();
    const [cancelada] = atualizacoes();
    const novaId = nova.path.split('/').pop();
    // O que tituloRenegociado lê do getAfter da nova e o que novaDaRenegociacao lê da cancelada.
    expect(cancelada.data.renegociadoPara).toBe(novaId);
    expect(nova.data.renegociadoDe).toContain('t1');
    expect(nova.data.contratoId).toBe(entrada.contratoId);
    expect(nova.data.leadId).toBe(entrada.leadId);
  });

  it('recusa a parcela cancelada que aponta para si mesma (ou para outra antiga) como renegociada', () => {
    // Sem as conferências, renegociadoPara = o próprio id passa: o getAfter
    // lê o próprio título, com o mesmo renegociacaoId. A nova de verdade
    // lista a cancelada em renegociadoDe e é do mesmo contrato e do mesmo lead.
    const corpo = funcao('tituloRenegociado');
    const novaApontada = "getAfter(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_titulos/$(request.resource.data.renegociadoPara)).data";
    for (const trecho of [
      'resource.data.contratoId is string',
      `id in ${novaApontada}.get('renegociadoDe', [])`,
      `${novaApontada}.contratoId == resource.data.contratoId`,
      `${novaApontada}.leadId == resource.data.leadId`,
    ]) expect(corpo, trecho).toContain(trecho);
    // E o simétrico: a nova só aponta para uma cancelada do mesmo contrato e lead.
    const nova = bloco.slice(bloco.indexOf('function novaDaRenegociacao()'), bloco.indexOf('allow read'));
    for (const trecho of [
      'alvo.contratoId == request.resource.data.contratoId',
      'alvo.leadId == request.resource.data.leadId',
    ]) expect(nova, trecho).toContain(trecho);
  });

  it('o restante de um título importado da Next Fit leva a origem, dentro do hasOnly', async () => {
    m.store.set(T('n1'), { ...entrada, rotulo: 'Next Fit, venc. 09/2026', origem: 'nextfit' });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 'n1' }, recebimento: { valorCentavos: 10000, forma: 'Pix', vezesCartao: null, data: '2026-12-01', vencimentoRestante: '2026-12-10' } });
    const [restante] = criados();
    dentroDaRegra(restante);
    expect(restante.data.origem).toBe('nextfit');
  });

  it('o restante de um título comum não ganha a chave origem', async () => {
    m.store.set(T('t1'), { ...entrada });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: { valorCentavos: 10000, forma: 'Pix', vezesCartao: null, data: '2026-12-01', vencimentoRestante: '2026-12-10' } });
    expect('origem' in criados()[0].data).toBe(false);
  });

  it('a renegociação de um título importado faz as parcelas novas levarem a origem', async () => {
    // Só importados: com uma parcela da venda junto, a renegociação é recusada
    // (ORIGENS_MISTURADAS), porque as novas levam uma origem só.
    m.store.set(T('n0'), { ...entrada, rotulo: 'Next Fit, venc. 08/2026', ordem: 1, origem: 'nextfit' });
    m.store.set(T('n1'), { ...entrada, rotulo: 'Next Fit, venc. 09/2026', ordem: 2, origem: 'nextfit' });
    await renegociar({
      db: {}, lead, appUser: gestor, agora: AGORA, totalCentavos: 40000, vezes: 2, primeiroVencimento: '2026-12-05', motivo: 'Desemprego',
      titulos: [{ id: 'n0', contratoId: 'k1', status: 'aberto', valorCentavos: 24900, origem: 'nextfit' }, { id: 'n1', contratoId: 'k1', status: 'aberto', valorCentavos: 24900, origem: 'nextfit' }],
    });
    const novas = criados();
    expect(novas).toHaveLength(2);
    for (const w of novas) {
      dentroDaRegra(w);
      expect(w.data.origem).toBe('nextfit');
    }
  });

  it('a renegociação sem título importado não grava origem', async () => {
    m.store.set(T('t1'), { ...entrada });
    await renegociar({
      db: {}, lead, appUser: gestor, agora: AGORA, totalCentavos: 24900, vezes: 1, primeiroVencimento: '2026-12-05', motivo: 'Desemprego',
      titulos: [{ id: 't1', contratoId: 'k1', status: 'aberto', valorCentavos: 24900 }],
    });
    expect('origem' in criados()[0].data).toBe(false);
  });

  it("a regra de create aceita a origem só como 'nextfit' ou 'cobranca' e não a exige", () => {
    expect(lista('hasOnly')).toContain('origem');
    expect(lista('hasAll')).not.toContain('origem');
    expect(regraDe('create')).toContain("(!('origem' in request.resource.data) || request.resource.data.origem in ['nextfit', 'cobranca'])");
  });

  it("a cobrança lançada à mão nasce com origem 'cobranca', e o restante e a renegociação dela a herdam", async () => {
    await lancarCobranca({ db: {}, lead, appUser, contratoId: 'k1', descricao: '', rotulo: 'Reavaliação', valorCentavos: 6900, vencimento: '2026-12-10' });
    const [cobranca] = criados();
    dentroDaRegra(cobranca);
    expect(cobranca.data.origem).toBe('cobranca');
    m.writes.length = 0;
    m.store.set(T('c1'), { ...entrada, ...cobranca.data, criadoEm: 'TS' });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 'c1' }, recebimento: { valorCentavos: 1000, forma: 'Pix', vezesCartao: null, data: '2026-12-01', vencimentoRestante: '2026-12-10' } });
    expect(criados()[0].data.origem).toBe('cobranca');
    m.writes.length = 0; m.store.clear();
    m.store.set(T('c1'), { ...entrada, origem: 'cobranca' });
    await renegociar({
      db: {}, lead, appUser: gestor, agora: AGORA, totalCentavos: 24900, vezes: 1, primeiroVencimento: '2026-12-05', motivo: 'x',
      titulos: [{ id: 'c1', contratoId: 'k1', status: 'aberto', valorCentavos: 24900 }],
    });
    expect(criados()[0].data.origem).toBe('cobranca');
  });

  it('trocar o vencimento e renegociar são de quem vende, sem o isAdmin', () => {
    const update = regraDe('update');
    const semAdmin = update.slice(0, update.indexOf('isAdmin(appId)'));
    expect(semAdmin).toContain('vencimentoTrocado()');
    expect(semAdmin).toContain('tituloRenegociado()');
  });
});

describe('regra de stronix_titulos contra o Corrigir do contrato (Financeiro B)', () => {
  const atualizacoes = () => m.writes.filter((w) => w.op === 'update' && w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));
  const criados = () => m.writes.filter((w) => w.op === 'set' && w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));
  const base = { db: {}, lead, appUser, contractId: 'k1', contractPatch: { value: 330 }, leadPatch: {}, interactionText: 'Contrato corrigido — x' };

  it('a parcela corrigida grava só valorCentavos e correcoesValor, com as chaves da regra', async () => {
    await commitContractPatch({ ...base, titulosCorrigidos: [{ id: 't1', de: 10000, para: 11500, correcoesValor: [] }] });
    const corpo = funcao('valorCorrigido');
    const [w] = atualizacoes();
    expect(Object.keys(w.data).sort()).toEqual(afetadas(corpo));
    expect(w.data.valorCentavos).toBe(11500);
    const ultima = w.data.correcoesValor[w.data.correcoesValor.length - 1];
    expect(Object.keys(ultima).sort()).toEqual(chavesDe(corpo, 'hasOnly'));
    expect(chavesDe(corpo, 'hasOnly')).toEqual(chavesDe(corpo, 'hasAll'));
    expect(ultima).toMatchObject({ de: 10000, para: 11500, porId: 'c1', porNome: 'Bia' });
    expect(typeof ultima.em).toBe('string');
    for (const trecho of [
      "resource.data.status == 'aberto'",
      "request.resource.data.status == 'aberto'",
      'request.resource.data.valorCentavos is int',
      'request.resource.data.valorCentavos > 0',
      "request.resource.data.correcoesValor.size() == resource.data.get('correcoesValor', []).size() + 1",
      "request.resource.data.correcoesValor.hasAll(resource.data.get('correcoesValor', []))",
      '.de == resource.data.valorCentavos',
      '.para == request.resource.data.valorCentavos',
      'contratoCorrigidoNoLote()',
    ]) expect(corpo, trecho).toContain(trecho);
  });

  it('a lista de correções vai inteira, com as de antes na frente', async () => {
    const antiga = { de: 9000, para: 10000, porId: 'x', porNome: 'X', em: '2026-11-01T10:00:00.000Z' };
    await commitContractPatch({ ...base, titulosCorrigidos: [{ id: 't1', de: 10000, para: 11500, correcoesValor: [antiga] }] });
    const [w] = atualizacoes();
    expect(w.data.correcoesValor[0]).toEqual(antiga);
    expect(w.data.correcoesValor).toHaveLength(2);
  });

  it('o contrato vai no mesmo lote, com o updatedAt do servidor que a regra confere', async () => {
    await commitContractPatch({ ...base, titulosCorrigidos: [{ id: 't1', de: 10000, para: 11500, correcoesValor: [] }] });
    const contrato = m.writes.find((w) => w.path.endsWith('stronix_contratos/k1'));
    expect(contrato.data.updatedAt).toBe('SERVIDOR');
    const corpo = funcao('contratoCorrigidoNoLote');
    expect(corpo).toContain('resource.data.contratoId is string');
    expect(corpo).toContain('stronix_contratos/$(resource.data.contratoId)).data.updatedAt == request.time');
    // O total do contrato muda no mesmo lote: só o updatedAt não libera a parcela.
    expect(corpo).toContain('stronix_contratos/$(resource.data.contratoId)).data.get(\'value\', null) != get(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_contratos/$(resource.data.contratoId)).data.get(\'value\', null)');
    expect(contrato.data.value).toBe(330);
  });

  it('o cancelamento por correção usa o motivo que a regra libera a quem vende', async () => {
    // Cancelar por correção só acontece quando o total cai: é desconto, só do gestor.
    await commitContractPatch({ ...base, appUser: { ...appUser, role: 'admin' }, titulosCanceladosPorCorrecao: ['t2'] });
    const [w] = atualizacoes();
    expect(w.data.cancelamento.motivo).toBe('Contrato corrigido');
    const update = regraDe('update');
    expect(update).toContain('valorCorrigido()');
    expect(update).toContain("request.resource.data.cancelamento.motivo == 'Contrato corrigido'");
    expect(update).toContain('contratoCorrigidoNoLote()');
  });

  it('a parcela nova da diferença nasce com as chaves que a regra de criação aceita', async () => {
    await commitContractPatch({ ...base, tituloNovo: { leadId: 'l1', contratoId: 'k1', valorCentavos: 8910, ordem: 4, vencimento: '2026-12-10' } });
    const [novo] = criados();
    expect(lista('hasOnly')).toEqual(expect.arrayContaining(Object.keys(novo.data)));
    expect(Object.keys(novo.data)).toEqual(expect.arrayContaining(lista('hasAll')));
    expect(novo.data).toMatchObject({ rotulo: 'Diferença do contrato', descricao: 'Correção do contrato', status: 'aberto', tenantId: 'acad', criadoEm: 'SERVIDOR', criadoPorId: 'c1', ordem: 4, valorCentavos: 8910 });
  });

  it('sem os parâmetros novos, o lote é o de antes', async () => {
    await commitContractPatch({ ...base });
    expect(atualizacoes()).toHaveLength(0);
    expect(criados()).toHaveLength(0);
  });
});

describe('o dono da parcela (perfis de acesso, PR 5)', () => {
  it('a parcela nasce com o dono de hoje do lead', () => {
    const regra = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
    expect(regra).toContain("request.resource.data.donoAuthUid == getAfter(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_leads/$(request.resource.data.leadId)).data.get('consultantAuthUid', null)");
    expect(regra).toContain("!('donoAuthUid' in request.resource.data)");
  });
});
