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
//   3. a leitura e a criação pedem o módulo e barram o professor, e nenhum
//      update nem delete passa (o recebimento é do PR 2);
//   4. sem títulos, o lote da venda é o de antes.
// Mudou a gravação, o teste quebra até a regra acompanhar. Aí é mudar a regra,
// publicar no console e só depois fazer o merge.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ writes: [], seq: 0 }));

vi.mock('../firebase.js', () => ({
  appId: 'acad',
  LEADS_PATH: 'stronix_leads',
  INTERACTIONS_PATH: 'stronix_interactions',
  CONTRACTS_PATH: 'stronix_contratos',
  TITULOS_PATH: 'stronix_titulos',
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
  writeBatch: () => ({
    set: (ref, data) => { m.writes.push({ path: ref.path, data }); },
    update: (ref, data) => { m.writes.push({ path: ref.path, data }); },
    commit: async () => {},
  }),
}));

const { commitMatricula } = await import('../contractsWrites.js');
const { titulosDaVenda, gerarParcelas } = await import('../financeiro/titulos.js');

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

const D = (y, mo, d) => new Date(y, mo - 1, d);
const appUser = { id: 'c1', name: 'Bia', authUid: 'u1' };
const plan = { id: 'p1', name: 'Clube+ Start', value: 1307.88, durationMonths: 12 };
const lead = { id: 'l1', name: 'Ana', consultantId: 'c1', consultantName: 'Bia', consultantAuthUid: 'u1', status: 'Negociação' };
const titulosGravados = () => m.writes.filter((w) => w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));

beforeEach(() => { m.writes.length = 0; m.seq = 0; });

describe('regra de stronix_titulos contra o que a venda grava', () => {
  it('o hasOnly e o hasAll são a mesma lista, e são as chaves de cada título gravado', async () => {
    const parcelas = gerarParcelas({ totalCentavos: 130788, vezes: 3, primeiroVencimento: '2026-12-01' });
    const titulos = titulosDaVenda({ parcelar: true, parcelas, totalCentavos: 130788, inicio: '2026-12-01' });
    const { contractId } = await commitMatricula({ db: {}, lead, appUser, plan, value: 1307.88, startsAt: D(2026, 12, 1), titulos, now: D(2026, 11, 29) });
    const so = lista('hasOnly');
    const todas = lista('hasAll');
    expect(new Set(so).size).toBe(so.length);
    expect([...so].sort()).toEqual([...todas].sort());
    const gravados = titulosGravados();
    expect(gravados).toHaveLength(3);
    for (const w of gravados) {
      expect(Object.keys(w.data).sort()).toEqual([...so].sort());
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

  it('ler e criar pedem o módulo e barram o professor, e ninguém altera nem apaga', () => {
    for (const acao of ['read', 'create']) {
      expect(regraDe(acao), acao).toContain("hasModule(appId, 'faltosos')");
      expect(regraDe(acao), acao).toContain('!isProfessor(appId)');
    }
    expect(bloco).toMatch(/allow update, delete: if false;/);
  });

  it('sem títulos, o lote da venda é o de antes', async () => {
    await commitMatricula({ db: {}, lead, appUser, plan, value: 1307.88, startsAt: D(2026, 12, 1), now: D(2026, 11, 29) });
    expect(titulosGravados()).toHaveLength(0);
  });
});
