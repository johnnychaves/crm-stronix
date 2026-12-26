// As contas a pagar (stronix_contas_pagar) moram no firestore.rules, publicado
// à mão. O teste chama as gravações de verdade com um Firestore falso e cobra:
//   1. as chaves gravadas são as do hasOnly e do hasAll de cada caminho;
//   2. os limites e as listas da regra são os do contas.js;
//   3. cada caminho pede a permissão dele, e ninguém apaga;
//   4. a conta que mudou em outra aba é recusada, sem gravar nada.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ store: new Map(), n: 0, gravou: [] }));
vi.mock('../firebase.js', () => ({ appId: 'acad', CONTAS_PAGAR_PATH: 'stronix_contas_pagar' }));
vi.mock('firebase/firestore', () => {
  const aplicar = (ref, dados) => {
    const novo = { ...m.store.get(ref.id), ...dados };
    for (const k of Object.keys(novo)) if (novo[k] === 'APAGAR') delete novo[k];
    m.store.set(ref.id, novo);
    m.gravou.push({ id: ref.id, dados });
  };
  return {
    collection: (_db, ...p) => ({ path: p.join('/') }),
    doc: (a, ...p) => (p.length ? { id: p[p.length - 1] } : { id: `novo${(m.n += 1)}`, path: a.path }),
    deleteField: () => 'APAGAR',
    serverTimestamp: () => 'SERVIDOR',
    writeBatch: () => {
      const ops = [];
      return { set: (r, d) => ops.push([r, d]), commit: async () => ops.forEach(([r, d]) => aplicar(r, d)) };
    },
    runTransaction: async (_db, fn) => {
      const ops = [];
      const r = await fn({
        get: async (ref) => ({ exists: () => m.store.has(ref.id), data: () => m.store.get(ref.id) }),
        update: (ref, d) => ops.push([ref, d]),
      });
      ops.forEach(([ref, d]) => aplicar(ref, d));
      return r;
    },
  };
});

const w = await import('../contasPagar/contasWrites.js');
const { contaVazia, FORMAS_DE_PAGAR, LIMITES_DA_CONTA, VEZES_MIN } = await import('../contasPagar/contas.js');

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const inicio = RULES.indexOf('/stronix_contas_pagar/{contaId} {');
const BLOCO = RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
const funcao = (nome) => {
  const i = BLOCO.indexOf(`function ${nome}(`);
  return BLOCO.slice(i, BLOCO.indexOf('\n      }\n', i));
};
const allow = (acao) => BLOCO.slice(BLOCO.indexOf(`allow ${acao}:`)).split(';')[0];
const lista = (trecho, nome) => trecho.match(new RegExp(`\\.${nome}\\(\\[([^\\]]*)\\]\\)`))[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
const chaves = (o) => Object.keys(o).sort();

const db = {};
const appUser = { id: 'g1', name: 'Gestora' };
const HOJE = '2026-12-26';
const rascunho = (o) => ({ ...contaVazia({ vencimento: '2026-12-10' }), descricao: 'Luz', categoriaId: 'utilidades', valor: '100,00', ...o });
const lancar = async (o) => w.lancarConta({ db, appUser, rascunho: rascunho(o) });
const pagar = (contas, o) => w.pagarContas({ db, appUser, contas, pagoCentavos: 10000, forma: 'Pix', data: HOJE, hoje: HOJE, ...o });
const agora = (c) => ({ ...m.store.get(c.id), id: c.id });

beforeEach(() => { m.store.clear(); m.gravou.length = 0; });

describe('lançar', () => {
  it('grava exatamente as chaves da regra, na única e na parcelada', async () => {
    const regra = allow('create');
    expect(lista(regra, 'hasOnly')).toEqual(lista(regra, 'hasAll'));
    const [uma] = await lancar();
    const parcelas = await lancar({ repete: 'parcelas', vezes: '3', valor: '100,00', competencia: '2026-11' });
    for (const c of [uma, ...parcelas]) expect(chaves(m.store.get(c.id))).toEqual(lista(regra, 'hasOnly'));
    expect(m.store.get(uma.id)).toMatchObject({ status: 'aberto', origem: 'manual', parcela: null, grupoId: null, criadoEm: 'SERVIDOR', competencia: '2026-12' });
    expect(parcelas.map((c) => c.valorCentavos)).toEqual([3334, 3333, 3333]);
    expect(parcelas.map((c) => c.competencia)).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(new Set(parcelas.map((c) => c.grupoId)).size).toBe(1);
  });

  it('os limites da regra são os do código', () => {
    const campos = funcao('camposOk');
    expect(campos).toContain(`texto(d.descricao, ${LIMITES_DA_CONTA.descricao})`);
    expect(campos).toContain(`textoOuNada(d.fornecedorNome, ${LIMITES_DA_CONTA.fornecedor})`);
    expect(campos).toContain(`textoOuNada(d.codigoBarras, ${LIMITES_DA_CONTA.codigoBarras})`);
    expect(campos).toContain(`textoOuNada(d.pix, ${LIMITES_DA_CONTA.pix})`);
    expect(campos).toContain(`textoOuNada(d.obs, ${LIMITES_DA_CONTA.obs})`);
    expect(campos).toContain(`d.valorCentavos <= ${LIMITES_DA_CONTA.valorCentavos}`);
    expect(funcao('parcelaOk')).toContain(`d.parcela.de >= ${VEZES_MIN} && d.parcela.de <= ${LIMITES_DA_CONTA.vezes}`);
    expect(funcao('pagamentoOk')).toContain(`p.forma in [${FORMAS_DE_PAGAR.map((f) => `'${f}'`).join(', ')}]`);
    expect(funcao('contaCancelada')).toContain(`motivo, ${LIMITES_DA_CONTA.motivo})`);
    expect(funcao('estornoOk')).toContain(`e.motivo, ${LIMITES_DA_CONTA.motivo})`);
  });

  it('rascunho com problema não grava', async () => {
    await expect(lancar({ valor: '' })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.gravou).toEqual([]);
  });
});

describe('o que muda depois', () => {
  it('editar só mexe nas chaves da edição', async () => {
    const [c] = await lancar();
    m.gravou.length = 0;
    await w.editarConta({ db, appUser, conta: c, rascunho: rascunho({ valor: '120,00', obs: 'nova' }) });
    expect(chaves(m.gravou[0].dados)).toEqual(lista(funcao('contaEditada'), 'hasOnly'));
    expect(agora(c)).toMatchObject({ valorCentavos: 12000, obs: 'nova', status: 'aberto' });
  });

  it('pagar guarda o valor pago, os juros e quem pagou', async () => {
    const [c] = await lancar();
    m.gravou.length = 0;
    await pagar([c], { pagoCentavos: 10350 });
    const [{ dados }] = m.gravou;
    expect(chaves(dados)).toEqual(lista(funcao('contaPaga'), 'hasOnly'));
    expect(chaves(dados.pagamento)).toEqual(lista(funcao('pagamentoOk'), 'hasOnly'));
    expect(lista(funcao('pagamentoOk'), 'hasAll')).toEqual(lista(funcao('pagamentoOk'), 'hasOnly'));
    expect(dados.pagamento).toMatchObject({ valorCentavos: 10350, jurosCentavos: 350, descontoCentavos: 0, porId: 'g1', registradoEm: 'SERVIDOR' });
  });

  it('várias juntas pagam cada uma o próprio valor', async () => {
    const contas = await lancar({ repete: 'parcelas', vezes: '3' });
    await pagar(contas, { pagoCentavos: 999 });
    expect(contas.map((c) => agora(c).pagamento.valorCentavos)).toEqual([3334, 3333, 3333]);
  });

  it('desfazer volta a conta e guarda o pagamento inteiro', async () => {
    const [c] = await lancar();
    await pagar([c]);
    const pagamento = agora(c).pagamento;
    m.gravou.length = 0;
    await w.desfazerPagamento({ db, appUser, conta: agora(c), motivo: ' Paguei a errada ', agora: new Date('2026-12-26T12:00:00Z') });
    expect(chaves(m.gravou[0].dados)).toEqual(lista(funcao('pagamentoDesfeito'), 'hasOnly'));
    const d = agora(c);
    expect(d).toMatchObject({ status: 'aberto' });
    expect('pagamento' in d).toBe(false);
    expect(chaves(d.estornos[0])).toEqual(lista(funcao('estornoOk'), 'hasOnly'));
    expect(d.estornos[0]).toMatchObject({ motivo: 'Paguei a errada', pagamento });
  });

  it('cancelar leva as próximas em aberto e pula a que já foi paga', async () => {
    const [a, b, c] = await lancar({ repete: 'parcelas', vezes: '3' });
    await pagar([b]);
    m.gravou.length = 0;
    expect(await w.cancelarContas({ db, appUser, conta: a, proximas: [b, c], motivo: 'Lançada por engano' })).toBe(2);
    const regra = funcao('contaCancelada');
    for (const { dados } of m.gravou) {
      expect(chaves(dados)).toEqual(['cancelamento', 'status']);
      expect(chaves(dados.cancelamento)).toEqual(lista(regra, 'hasAll'));
    }
    expect([a, b, c].map((x) => agora(x).status)).toEqual(['cancelado', 'pago', 'cancelado']);
  });

  it('a conta que mudou em outra aba é recusada, sem gravar', async () => {
    const [c] = await lancar();
    await w.editarConta({ db, appUser, conta: c, rascunho: rascunho({ valor: '90,00' }) });
    m.gravou.length = 0;
    await expect(pagar([c])).rejects.toMatchObject({ code: 'mudou', message: w.CONTA_MUDOU });
    await pagar([agora(c)]);
    m.gravou.length = 0;
    await expect(pagar([agora(c)])).rejects.toMatchObject({ code: 'mudou' });
    await expect(w.cancelarContas({ db, appUser, conta: agora(c), motivo: 'x' })).rejects.toMatchObject({ code: 'mudou' });
    await expect(w.desfazerPagamento({ db, appUser, conta: agora(c), motivo: '  ' })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.gravou).toEqual([]);
  });
});

it('cada caminho pede a permissão dele, na academia e com o módulo', () => {
  for (const t of ['inTenant(appId)', 'tenantActive(appId)', "hasModule(appId, 'faltosos')"]) expect(funcao('daAcademia')).toContain(t);
  for (const acao of ['read', 'create', 'update']) expect(allow(acao)).toContain('daAcademia()');
  expect(allow('read')).toContain("pode(appId, ['pagar.ver'])");
  expect(allow('create')).toContain("pode(appId, ['pagar.lancar'])");
  expect(funcao('contaEditada')).toContain("pode(appId, ['pagar.lancar'])");
  expect(funcao('contaPaga')).toContain("pode(appId, ['pagar.pagar'])");
  expect(funcao('pagamentoDesfeito')).toContain("pode(appId, ['pagar.cancelar'])");
  expect(funcao('contaCancelada')).toContain("pode(appId, ['pagar.cancelar'])");
  expect(allow('delete')).toContain('if false');
});
