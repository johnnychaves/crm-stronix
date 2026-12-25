// src/lib/__tests__/titulosWrites.test.js
// As gravações do Financeiro depois da venda (spec
// 2026-11-29-financeiro-do-cliente, seções 3 a 5), contra um Firestore falso
// em memória: o receber (inteiro e parcial, com o restante), o desfazer (com o
// restante em aberto cancelado e o restante pago recusando), o cancelar e as
// parcelas no lote do cancelamento do contrato.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ store: new Map(), writes: [], seq: 0 }));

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
vi.mock('firebase/firestore', () => {
  const snap = (path) => ({ exists: () => m.store.has(path), data: () => m.store.get(path) });
  const aplicar = (w) => {
    m.writes.push(w);
    if (w.op === 'update') {
      const atual = { ...(m.store.get(w.path) || {}) };
      for (const [k, v] of Object.entries(w.data)) {
        if (v === 'APAGAR') delete atual[k]; else atual[k] = v;
      }
      m.store.set(w.path, atual);
    } else m.store.set(w.path, w.data);
  };
  return {
    collection: (_db, ...p) => ({ path: p.join('/') }),
    doc: (parent, ...p) => {
      if (p.length === 0) { m.seq += 1; return { id: `novo${m.seq}`, path: `${parent.path}/novo${m.seq}` }; }
      return { id: p[p.length - 1], path: p.join('/') };
    },
    serverTimestamp: () => 'SERVIDOR',
    deleteField: () => 'APAGAR',
    increment: (n) => ({ increment: n }),
    query: (col, ...condicoes) => ({ col, condicoes }),
    where: (campo, op, valor) => ({ campo, op, valor }),
    getDocs: async (q) => {
      const prefixo = `${q.col.path}/`;
      const docs = [...m.store.entries()]
        .filter(([p, d]) => p.startsWith(prefixo) && !p.slice(prefixo.length).includes('/') && q.condicoes.every((c) => (c.op === 'array-contains' ? (d[c.campo] || []).includes(c.valor) : d[c.campo] === c.valor)))
        .map(([p, d]) => ({ id: p.split('/').pop(), data: () => d }));
      return { docs };
    },
    runTransaction: async (_db, fn) => {
      // Simula outra aba gravando entre uma consulta e a transação.
      if (m.antesDaTx) { const f = m.antesDaTx; m.antesDaTx = null; f(); }
      const pend = [];
      await fn({
        get: async (ref) => snap(ref.path),
        update: (ref, data) => { pend.push({ op: 'update', path: ref.path, data }); },
        set: (ref, data) => { pend.push({ op: 'set', path: ref.path, data }); },
      });
      pend.forEach(aplicar);
    },
    writeBatch: () => {
      const pend = [];
      return {
        set: (ref, data) => { pend.push({ op: 'set', path: ref.path, data }); },
        update: (ref, data) => { pend.push({ op: 'update', path: ref.path, data }); },
        commit: async () => { pend.forEach(aplicar); },
      };
    },
  };
});

const { receberTitulo, receberTitulos, desfazerRecebimento, cancelarTitulo, trocarVencimento, renegociar, lancarCobranca, completarCartao } = await import('../financeiro/titulosWrites.js');
const { idDoComprovanteGerado } = await import('../financeiro/comprovante.js');
const { ORIGENS_MISTURADAS } = await import('../financeiro/cobranca.js');
const { commitContractPatch } = await import('../contractsWrites.js');

const T = (id) => `artifacts/acad/public/data/stronix_titulos/${id}`;
const C = (id) => `artifacts/acad/public/data/stronix_comprovantes/${id}`;
const appUser = { id: 'c1', name: 'Bia', authUid: 'u1' };
const lead = { id: 'l1', name: 'Mariana Souza', consultantId: 'c1', consultantName: 'Bia', consultantAuthUid: 'u1' };
const entrada = { tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Entrada', ordem: 0, valorCentavos: 24900, vencimento: '2026-09-05', status: 'aberto' };
const pix = (valorCentavos, extra = {}) => ({ valorCentavos, forma: 'Pix', vezesCartao: null, data: '2026-09-05', vencimentoRestante: null, ...extra });
// O "hoje" padrão do receber: a data do recebimento não passa dele e o
// vencimento do restante não fica antes dele.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date(Date.UTC(2026, 8, 5, 15)));
const escritasEm = (prefixo) => m.writes.filter((w) => w.path.startsWith(`artifacts/acad/public/data/${prefixo}/`));

beforeEach(() => {
  m.store.clear(); m.writes.length = 0; m.seq = 0; m.antesDaTx = null;
  m.store.set(T('t1'), { ...entrada });
});

describe('receberTitulo', () => {
  it('o valor inteiro paga o título, sem restante, e grava a linha do tempo', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    expect(m.store.get(T('t1'))).toMatchObject({
      status: 'pago',
      recebimento: { valorCentavos: 24900, forma: 'Pix', vezesCartao: null, data: '2026-09-05', porId: 'c1', porNome: 'Bia', registradoEm: 'SERVIDOR', restanteId: null },
    });
    expect(escritasEm('stronix_titulos')).toHaveLength(1);
    const [i] = escritasEm('stronix_interactions');
    expect(i.data).toMatchObject({ leadId: 'l1', type: 'financeiro', tituloId: 't1', text: 'Entrada recebida: R$ 249,00 no Pix.', actorId: 'c1', createdAt: 'SERVIDOR' });
  });

  it('recebendo menos, cria o restante e aponta para ele', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(15000, { vencimentoRestante: '2026-10-05' }) });
    const pago = m.store.get(T('t1'));
    expect(pago.valorCentavos).toBe(24900);
    expect(pago.recebimento.valorCentavos).toBe(15000);
    const restanteId = pago.recebimento.restanteId;
    expect(m.store.get(T(restanteId))).toEqual({
      tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Restante', ordem: 0, valorCentavos: 9900, vencimento: '2026-10-05',
      status: 'aberto', restanteDe: 't1', donoAuthUid: 'u1', criadoPorId: 'c1', criadoPorNome: 'Bia', criadoEm: 'SERVIDOR',
    });
    expect(escritasEm('stronix_interactions')[0].data.text).toBe('Entrada recebida: R$ 150,00 no Pix. Ficou um restante de R$ 99,00, vencendo em 05/10/2026.');
  });

  it('recusa o título que não está mais em aberto, sem gravar nada', async () => {
    m.store.set(T('t1'), { ...entrada, status: 'pago' });
    await expect(receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) })).rejects.toMatchObject({ code: 'nao-aberto' });
    expect(m.writes).toHaveLength(0);
  });
});

const CHAVES_DO_RECEBIMENTO = [
  'acrescimoDispensado', 'autorizacao', 'bandeira', 'data', 'detalhe', 'forma', 'jurosCentavos', 'multaCentavos', 'nsu', 'obs',
  'porId', 'porNome', 'registradoEm', 'restanteId', 'taxaCentavos', 'titularCpf', 'titularNome', 'valorCentavos', 'vezesCartao',
];

describe('receberTitulos', () => {
  const t2 = { ...entrada, rotulo: '1 de 2', ordem: 1, valorCentavos: 20000, vencimento: '2026-10-05' };
  const cartao = (valorCentavos, extra = {}) => ({
    valorCentavos, forma: 'Cartão de crédito', vezesCartao: 3, bandeira: 'Visa', autorizacao: '123456', nsu: '98765',
    detalhe: 'Maquininha 1', obs: 'Cliente pagou os dois', titularNome: 'Maria Souza', titularCpf: '529.982.247-25',
    data: '2026-09-05', vencimentoRestante: '2026-11-05', ...extra,
  });
  const lote = (extra = {}) => ({ db: {}, lead, appUser, titulos: [{ id: 't1' }, { id: 't2' }], ...extra });
  beforeEach(() => { m.store.set(T('t2'), { ...t2 }); });

  it('paga os dois títulos inteiros, cada um com o próprio valor e os dados do cartão', async () => {
    await receberTitulos(lote({ recebimento: cartao(44900) }));
    for (const [id, valor] of [['t1', 24900], ['t2', 20000]]) {
      const t = m.store.get(T(id));
      expect(t.status).toBe('pago');
      expect(Object.keys(t.recebimento).sort()).toEqual(CHAVES_DO_RECEBIMENTO);
      expect(t.recebimento).toMatchObject({
        valorCentavos: valor, forma: 'Cartão de crédito', vezesCartao: 3, bandeira: 'Visa', autorizacao: '123456', nsu: '98765',
        detalhe: 'Maquininha 1', obs: 'Cliente pagou os dois', titularNome: 'Maria Souza', titularCpf: '52998224725',
        data: '2026-09-05', porId: 'c1', porNome: 'Bia', registradoEm: 'SERVIDOR', restanteId: null,
      });
    }
    const textos = escritasEm('stronix_interactions').map((w) => w.data.text);
    expect(textos).toEqual([
      'Entrada recebida: R$ 249,00 no cartão de crédito Visa, 3x.',
      'Parcela 1 de 2 recebida: R$ 200,00 no cartão de crédito Visa, 3x.',
    ]);
    expect(escritasEm('stronix_interactions').map((w) => w.data.tituloId)).toEqual(['t1', 't2']);
  });

  it('o último título fica em parte: nasce o restante com a mesma ordem e o vencimento escolhido', async () => {
    await receberTitulos(lote({ recebimento: cartao(34900) }));
    expect(m.store.get(T('t1')).recebimento).toMatchObject({ valorCentavos: 24900, restanteId: null });
    const parcial = m.store.get(T('t2'));
    expect(parcial.recebimento).toMatchObject({ valorCentavos: 10000 });
    expect(m.store.get(T(parcial.recebimento.restanteId))).toEqual({
      tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Restante', ordem: 1, valorCentavos: 10000, vencimento: '2026-11-05',
      status: 'aberto', restanteDe: 't2', donoAuthUid: 'u1', criadoPorId: 'c1', criadoPorNome: 'Bia', criadoEm: 'SERVIDOR',
    });
    expect(escritasEm('stronix_interactions')[1].data.text).toContain('Ficou um restante de R$ 100,00, vencendo em 05/11/2026.');
  });

  it('quem não recebe nada fica como estava', async () => {
    await receberTitulos(lote({ recebimento: cartao(10000) }));
    expect(m.store.get(T('t1')).recebimento.valorCentavos).toBe(10000);
    expect(m.store.get(T('t2'))).toEqual(t2);
    expect(escritasEm('stronix_interactions')).toHaveLength(1);
  });

  it('um título que deixou de estar em aberto recusa o lote inteiro, sem gravar nada', async () => {
    m.store.set(T('t2'), { ...t2, status: 'pago' });
    await expect(receberTitulos(lote({ recebimento: cartao(44900) }))).rejects.toMatchObject({ code: 'nao-aberto' });
    expect(m.writes).toHaveLength(0);
  });

  it('recusa o valor que passa da soma lida na transação', async () => {
    m.store.set(T('t2'), { ...t2, valorCentavos: 10000 });
    await expect(receberTitulos(lote({ recebimento: cartao(44900) }))).rejects.toMatchObject({
      code: 'valor', message: 'O valor recebido passa do total dos títulos marcados.',
    });
    expect(m.writes).toHaveLength(0);
  });

  it('o CPF sem nome do titular não é gravado, e o que falta vira null', async () => {
    await receberTitulos(lote({ recebimento: { ...pix(44900), titularCpf: '529.982.247-25' } }));
    expect(m.store.get(T('t1')).recebimento).toMatchObject({
      forma: 'Pix', bandeira: null, autorizacao: null, nsu: null, detalhe: null, obs: null, titularNome: null, titularCpf: null,
    });
  });

  it('o débito grava uma vez só, para a regra aceitar', async () => {
    await receberTitulos(lote({ titulos: [{ id: 't1' }], recebimento: { ...pix(24900), forma: 'Cartão de débito', bandeira: 'Elo' } }));
    expect(m.store.get(T('t1')).recebimento).toMatchObject({ forma: 'Cartão de débito', vezesCartao: 1, bandeira: 'Elo' });
    expect(escritasEm('stronix_interactions')[0].data.text).toBe('Entrada recebida: R$ 249,00 no cartão de débito Elo.');
  });

  it('descarta a bandeira fora do cartão, a que não é da lista e corta os textos nos tamanhos da regra', async () => {
    await receberTitulos(lote({ titulos: [{ id: 't1' }], recebimento: { ...pix(24900), bandeira: 'Visa', autorizacao: '123', nsu: '456', obs: 'y'.repeat(400) } }));
    const r = m.store.get(T('t1')).recebimento;
    expect(r.bandeira).toBeNull();
    // Autorização e NSU só no cartão.
    expect(r.autorizacao).toBeNull();
    expect(r.nsu).toBeNull();
    expect(r.obs).toHaveLength(300);
    m.store.set(T('t1'), { ...entrada });
    await receberTitulos(lote({ titulos: [{ id: 't1' }], recebimento: cartao(24900, { bandeira: 'Diners', autorizacao: ' ab-12 3c ', nsu: `nsu ${'9'.repeat(60)}` }) }));
    const c = m.store.get(T('t1')).recebimento;
    expect(c.bandeira).toBeNull();
    // Só letras e números, em maiúscula, até 40 (a regra de stronix_titulos).
    expect(c.autorizacao).toBe('AB123C');
    expect(c.nsu).toBe(`NSU${'9'.repeat(37)}`);
  });

  it('recusa o mesmo título marcado duas vezes, sem gravar nada', async () => {
    await expect(receberTitulos(lote({ titulos: [{ id: 't1' }, { id: 't1' }], recebimento: cartao(24900) }))).rejects.toMatchObject({ code: 'repetido' });
    expect(m.writes).toHaveLength(0);
  });

  it('recusa título de outro cliente, sem gravar nada', async () => {
    m.store.set(T('t2'), { ...t2, leadId: 'outro' });
    await expect(receberTitulos(lote({ recebimento: cartao(44900) }))).rejects.toMatchObject({ code: 'outro-lead' });
    expect(m.writes).toHaveLength(0);
  });

  it('com um título só, o aviso de valor fala da parcela', async () => {
    await expect(receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(30000) })).rejects.toMatchObject({
      code: 'valor', message: 'O valor recebido passa do valor da parcela.',
    });
  });
});

describe('receberTitulos com multa e juros (Financeiro C)', () => {
  // t1 vence em 05/09; hoje é 15/09: 10 dias. 2% de R$ 249,00 = R$ 4,98; 1% ao mês por 10 dias = R$ 0,83.
  const AGORA = new Date(Date.UTC(2026, 8, 15, 15));
  const CFG = { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 };
  const hoje = (v) => pix(v, { data: '2026-09-15' });
  const receber = (extra = {}) => receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: CFG, agora: AGORA, recebimento: hoje(25481), ...extra });

  it('cobra o acréscimo primeiro e grava a multa e os juros na parcela', async () => {
    await receber();
    expect(m.store.get(T('t1')).recebimento).toMatchObject({ valorCentavos: 24900, multaCentavos: 498, jurosCentavos: 83, acrescimoDispensado: null, restanteId: null });
    expect(escritasEm('stronix_interactions')[0].data.text).toBe('Entrada recebida: R$ 249,00 no Pix, com multa e juros de R$ 5,81.');
  });

  it('a dispensa grava zero e guarda o motivo com o que seria cobrado', async () => {
    await receber({ cobrarAcrescimo: false, motivoDispensa: 'Primeira vez', recebimento: hoje(24900) });
    expect(m.store.get(T('t1')).recebimento).toMatchObject({
      valorCentavos: 24900, multaCentavos: 0, jurosCentavos: 0, acrescimoDispensado: { motivo: 'Primeira vez', multaCentavos: 498, jurosCentavos: 83 },
    });
    expect(escritasEm('stronix_interactions')[0].data.text).toBe('Entrada recebida: R$ 249,00 no Pix. Multa e juros dispensados: Primeira vez.');
  });

  it('a dispensa sem motivo é recusada, sem gravar nada', async () => {
    await expect(receber({ cobrarAcrescimo: false, motivoDispensa: '  ', recebimento: hoje(24900) })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.writes).toHaveLength(0);
  });

  it('o valor que não cobre o acréscimo é recusado', async () => {
    await expect(receber({ recebimento: hoje(500) })).rejects.toMatchObject({ code: 'valor', message: 'O valor não cobre a multa e os juros.' });
  });

  it('o atraso conta até a data do recebimento, não até o dia do lançamento', async () => {
    // Pagou em 07/09, dois dias depois do vencimento e dentro da tolerância de 3, e foi lançado em 15/09.
    await receber({ config: { ...CFG, toleranciaDias: 3 }, recebimento: pix(24900, { data: '2026-09-07' }) });
    expect(m.store.get(T('t1')).recebimento).toMatchObject({ valorCentavos: 24900, multaCentavos: 0, jurosCentavos: 0, acrescimoDispensado: null });
  });

  it('pago em 10/09 e lançado em 15/09: os juros contam os 5 dias até o pagamento', async () => {
    await receber({ recebimento: pix(24900 + 498 + 42, { data: '2026-09-10' }) });
    expect(m.store.get(T('t1')).recebimento).toMatchObject({ multaCentavos: 498, jurosCentavos: 42 });
  });

  it('sem configuração, grava zero e nenhuma dispensa', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    expect(m.store.get(T('t1')).recebimento).toMatchObject({ multaCentavos: 0, jurosCentavos: 0, acrescimoDispensado: null });
  });
});

describe('receberTitulos cria o comprovante (Financeiro C, PR 2)', () => {
  it('grava o comprovante na mesma transação e devolve a cópia com o id', async () => {
    const r = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900), plano: 'Clube+ Flow' });
    // novo1 é a interação; novo2, o comprovante, criado por último.
    expect(m.store.get(C('novo2'))).toEqual({
      tenantId: 'acad', leadId: 'l1', contratoId: 'k1', codigo: 'REC-20260905-NOVO', status: 'valido',
      aluno: 'Mariana Souza', plano: 'Clube+ Flow',
      itens: [{ tituloId: 't1', rotulo: 'Entrada', descricao: null, vencimento: '2026-09-05', valorCentavos: 24900, multaCentavos: 0, jurosCentavos: 0 }],
      acrescimoDispensado: null, totalCentavos: 24900, forma: 'Pix', vezesCartao: null, bandeira: null, autorizacao: null, nsu: null, data: '2026-09-05',
      recebidoPorId: 'c1', recebidoPorNome: 'Bia', tituloIds: ['t1'], criadoEm: 'SERVIDOR', cancelamento: null, donoAuthUid: null,
    });
    expect(r.comprovante).toMatchObject({ id: 'novo2', codigo: 'REC-20260905-NOVO', totalCentavos: 24900 });
    expect('criadoEm' in r.comprovante).toBe(false);
    expect(escritasEm('stronix_comprovantes')).toHaveLength(1);
  });

  it('no parcial, a linha é o que foi pago, e o comprovante vem depois do restante', async () => {
    const r = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(15000, { vencimentoRestante: '2026-10-05' }) });
    // novo1 é o restante; novo2, a interação; novo3, o comprovante.
    expect(r.comprovante.id).toBe('novo3');
    expect(m.store.get(C('novo3'))).toMatchObject({ totalCentavos: 15000, plano: null, itens: [expect.objectContaining({ tituloId: 't1', valorCentavos: 15000 })] });
  });

  it('o comprovante leva o dono da parcela, para o "Só os dele" no Financeiro', async () => {
    m.store.set(T('t1'), { ...entrada, donoAuthUid: 'u1' });
    const r = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    expect(r.comprovante.donoAuthUid).toBe('u1');
  });

  it('vários títulos viram um comprovante só, na ordem do pagamento', async () => {
    m.store.set(T('t2'), { ...entrada, rotulo: '1 de 10', ordem: 1, vencimento: '2026-10-05' });
    const r = await receberTitulos({ db: {}, lead, appUser, titulos: [{ id: 't1' }, { id: 't2' }], recebimento: pix(49800), plano: 'Clube+ Flow' });
    expect(r.comprovante).toMatchObject({ tituloIds: ['t1', 't2'], totalCentavos: 49800 });
    expect(r.comprovante.itens.map((i) => i.rotulo)).toEqual(['Entrada', '1 de 10']);
    expect(escritasEm('stronix_comprovantes')).toHaveLength(1);
  });

  it('com multa e juros, a linha guarda o acréscimo e o total soma tudo; a dispensa guarda o motivo', async () => {
    // t1 vence em 05/09 e foi pago em 15/09: 10 dias. Multa R$ 4,98 e juros
    // R$ 0,83 (plano 1: o atraso conta até a data do recebimento).
    const AGORA = new Date(Date.UTC(2026, 8, 15, 15));
    const CFG = { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 };
    const r = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: CFG, agora: AGORA, recebimento: pix(25481, { data: '2026-09-15' }) });
    expect(r.comprovante.itens[0]).toMatchObject({ valorCentavos: 24900, multaCentavos: 498, jurosCentavos: 83 });
    expect(r.comprovante).toMatchObject({ totalCentavos: 25481, acrescimoDispensado: null });
    m.store.set(T('t3'), { ...entrada });
    const d = await receberTitulo({
      db: {}, lead, appUser, titulo: { id: 't3' }, config: CFG, agora: AGORA, cobrarAcrescimo: false, motivoDispensa: 'Primeira vez', recebimento: pix(24900, { data: '2026-09-15' }),
    });
    expect(d.comprovante).toMatchObject({ totalCentavos: 24900, acrescimoDispensado: { motivo: 'Primeira vez' } });
    expect(d.comprovante.itens[0]).toMatchObject({ multaCentavos: 0, jurosCentavos: 0 });
  });

  it('a avulsa vai sem contrato', async () => {
    m.store.set(T('a1'), { ...entrada, contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta', ordem: 1 });
    const r = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 'a1' }, recebimento: pix(24900) });
    expect(r.comprovante).toMatchObject({ contratoId: null, plano: null });
    expect(r.comprovante.itens[0]).toMatchObject({ rotulo: 'Avulsa', descricao: 'Camiseta' });
  });

  it('recusado, não grava comprovante', async () => {
    await expect(receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(30000) })).rejects.toMatchObject({ code: 'valor' });
    expect(escritasEm('stronix_comprovantes')).toHaveLength(0);
  });
});

describe('receberTitulos com a taxa da maquininha (Financeiro C, PR 3)', () => {
  const TAXAS = { Pix: 1, 'Cartão de débito': 1.2, credito: { 1: 3.2, 2: 4.1 } };
  const credito = (vezesCartao) => ({ valorCentavos: 24900, forma: 'Cartão de crédito', vezesCartao, bandeira: 'Visa', data: '2026-09-05', vencimentoRestante: null });

  it('grava a taxa da forma sobre o valor recebido', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: { taxas: TAXAS }, recebimento: pix(24900) });
    expect(m.store.get(T('t1')).recebimento.taxaCentavos).toBe(249);
  });

  it('no crédito, a taxa da vez; sem ela, a da vez anterior', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: { taxas: TAXAS }, recebimento: credito(3) });
    // 4,1% de R$ 249,00 = R$ 10,209.
    expect(m.store.get(T('t1')).recebimento.taxaCentavos).toBe(1021);
  });

  it('no débito, a taxa do débito', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: { taxas: TAXAS }, recebimento: { ...pix(24900), forma: 'Cartão de débito', vezesCartao: 1 } });
    expect(m.store.get(T('t1')).recebimento.taxaCentavos).toBe(299);
  });

  it('a taxa incide sobre a parcela, a multa e os juros', async () => {
    // t1 vence em 05/09; pago em 15/09: multa R$ 4,98 e juros R$ 0,83; total R$ 254,81; 1% = R$ 2,55.
    await receberTitulo({
      db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(25481, { data: '2026-09-15' }),
      config: { multaPercent: 2, jurosMesPercent: 1, taxas: TAXAS }, agora: new Date(Date.UTC(2026, 8, 15, 15)),
    });
    expect(m.store.get(T('t1')).recebimento).toMatchObject({ valorCentavos: 24900, multaCentavos: 498, jurosCentavos: 83, taxaCentavos: 255 });
  });

  it('sem taxa configurada, grava zero', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    expect(m.store.get(T('t1')).recebimento.taxaCentavos).toBe(0);
  });

  it('o parcial cobra a taxa só do que entrou', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: { taxas: TAXAS }, recebimento: pix(15000, { vencimentoRestante: '2026-10-05' }) });
    const pago = m.store.get(T('t1'));
    expect(pago.recebimento.taxaCentavos).toBe(150);
    expect(m.store.get(T(pago.recebimento.restanteId))).not.toHaveProperty('taxaCentavos');
  });

  it('a taxa não entra no comprovante, que fica no valor bruto', async () => {
    const { comprovante } = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: { taxas: TAXAS }, recebimento: pix(24900) });
    expect(JSON.stringify(m.store.get(C(comprovante.id)))).not.toContain('taxa');
  });
});

describe('desfazerRecebimento', () => {
  it('volta o título a aberto, guarda o estorno e cancela o restante em aberto', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(15000, { vencimentoRestante: '2026-10-05' }) });
    const pago = m.store.get(T('t1'));
    m.writes.length = 0;
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'lançado no aluno errado' });
    const volta = m.store.get(T('t1'));
    expect(volta.status).toBe('aberto');
    expect('recebimento' in volta).toBe(false);
    expect(volta.estornos).toHaveLength(1);
    expect(volta.estornos[0]).toMatchObject({ motivo: 'lançado no aluno errado', porId: 'c1', porNome: 'Bia', recebimento: pago.recebimento });
    expect(volta.estornos[0].em).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(m.store.get(T(pago.recebimento.restanteId))).toMatchObject({
      status: 'cancelado', cancelamento: { motivo: 'Recebimento desfeito', porId: 'c1', porNome: 'Bia', em: 'SERVIDOR' },
    });
    expect(escritasEm('stronix_interactions')[0].data).toMatchObject({ type: 'financeiro', text: 'Recebimento desfeito: Entrada, R$ 150,00. Motivo: lançado no aluno errado.' });
  });

  it('cancela o comprovante válido do título, no mesmo lote (Financeiro C, PR 2)', async () => {
    const { comprovante } = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    m.writes.length = 0;
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'lançado no aluno errado' });
    expect(m.store.get(C(comprovante.id))).toMatchObject({
      status: 'cancelado', cancelamento: { motivo: 'lançado no aluno errado', porId: 'c1', porNome: 'Bia', em: 'SERVIDOR' },
    });
    const [w] = escritasEm('stronix_comprovantes');
    expect(Object.keys(w.data).sort()).toEqual(['cancelamento', 'status']);
  });

  it('no comprovante de vários títulos, desfazer um cancela o antigo e refaz o comprovante com os que continuam pagos', async () => {
    m.store.set(T('t2'), { ...entrada, rotulo: '1 de 10', ordem: 1, vencimento: '2026-10-05' });
    const outroRecebedor = { id: 'c7', name: 'Ana', authUid: 'u7' };
    const { comprovante } = await receberTitulos({
      db: {}, lead, appUser: outroRecebedor, titulos: [{ id: 't1' }, { id: 't2' }],
      recebimento: pix(49800, { forma: 'Cartão de crédito', vezesCartao: 2, bandeira: 'Visa' }), plano: 'Clube+ Flow',
    });
    m.writes.length = 0;
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'lançado errado' });
    expect(m.store.get(C(comprovante.id))).toMatchObject({ status: 'cancelado', cancelamento: { motivo: 'lançado errado' } });
    const criados = escritasEm('stronix_comprovantes').filter((w) => w.op === 'set');
    expect(criados).toHaveLength(1);
    const novo = criados[0].data;
    expect(novo).toMatchObject({
      status: 'valido', tituloIds: ['t2'], totalCentavos: 24900, leadId: 'l1', contratoId: 'k1', plano: 'Clube+ Flow', aluno: 'Mariana Souza',
      forma: 'Cartão de crédito', vezesCartao: 2, bandeira: 'Visa', data: '2026-09-05',
      recebidoPorId: 'c7', recebidoPorNome: 'Ana', cancelamento: null, criadoEm: 'SERVIDOR',
    });
    expect(novo.itens).toEqual([comprovante.itens[1]]);
    expect(novo.codigo).toMatch(/^REC-20260905-[A-Z0-9]{4}$/);
    expect(Object.keys(novo).sort()).toEqual(Object.keys(m.store.get(C(comprovante.id))).sort());
    // Desfazer o último título cancela o comprovante refeito, sem criar outro.
    m.writes.length = 0;
    const novoId = criados[0].path.split('/').pop();
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't2' }, motivo: 'também' });
    expect(m.store.get(C(novoId)).status).toBe('cancelado');
    expect(escritasEm('stronix_comprovantes').filter((w) => w.op === 'set')).toHaveLength(0);
  });

  it('o comprovante já cancelado fica como está, e o recebimento sem comprovante desfaz como antes', async () => {
    m.store.set(T('t1'), { ...entrada, status: 'pago', recebimento: { valorCentavos: 24900, forma: 'Pix', data: '2026-09-05', restanteId: null } });
    m.store.set(C('velho'), { status: 'cancelado', tituloIds: ['t1'], cancelamento: { motivo: 'x' } });
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'engano' });
    expect(escritasEm('stronix_comprovantes')).toHaveLength(0);
    expect(m.store.get(T('t1')).status).toBe('aberto');
  });

  it('cancela também o comprovante gerado em outra aba entre a busca e a transação', async () => {
    m.store.set(T('t1'), { ...entrada, status: 'pago', recebimento: { valorCentavos: 24900, forma: 'Pix', data: '2026-09-05', restanteId: null } });
    const fixo = idDoComprovanteGerado('t1');
    m.antesDaTx = () => m.store.set(C(fixo), { status: 'valido', tituloIds: ['t1'], itens: [{ tituloId: 't1' }], cancelamento: null });
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'engano' });
    expect(m.store.get(C(fixo))).toMatchObject({ status: 'cancelado', cancelamento: { motivo: 'engano' } });
    expect(escritasEm('stronix_comprovantes').filter((w) => w.op === 'set')).toHaveLength(0);
  });

  it('o motivo do cancelamento do comprovante vai até 200 caracteres', async () => {
    const { comprovante } = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'x'.repeat(300) });
    expect(m.store.get(C(comprovante.id)).cancelamento.motivo).toHaveLength(200);
  });

  it('recusa quando o restante já foi pago', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(15000, { vencimentoRestante: '2026-10-05' }) });
    const restanteId = m.store.get(T('t1')).recebimento.restanteId;
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: restanteId }, recebimento: pix(9900) });
    m.writes.length = 0;
    await expect(desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'x' })).rejects.toMatchObject({ code: 'restante-pago' });
    expect(m.writes).toHaveLength(0);
  });

  it('recusa quando o restante já foi renegociado, sem gravar nada', async () => {
    // Reabrir a parcela pelo valor cheio com o restante em parcelas novas faria
    // o aluno dever duas vezes (10.000 recebidos em parte viravam 15.000).
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(15000, { vencimentoRestante: '2026-10-05' }) });
    const restanteId = m.store.get(T('t1')).recebimento.restanteId;
    m.store.set(T(restanteId), { ...m.store.get(T(restanteId)), status: 'cancelado', renegociacaoId: 'r1', renegociadoPara: 'n1' });
    m.writes.length = 0;
    await expect(desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'x' }))
      .rejects.toMatchObject({ code: 'restante-renegociado', message: 'O restante já foi renegociado. Cancele antes as parcelas da renegociação.' });
    expect(m.writes).toHaveLength(0);
  });

  it('na avulsa, a linha do tempo usa a descrição, como o recebimento', async () => {
    m.store.set(T('a1'), { ...entrada, contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta', ordem: 1 });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 'a1' }, recebimento: pix(24900) });
    m.writes.length = 0;
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 'a1' }, motivo: 'engano' });
    expect(escritasEm('stronix_interactions')[0].data.text).toBe('Recebimento desfeito: Camiseta, R$ 249,00. Motivo: engano.');
  });

  it('com multa e juros, a linha do tempo diz o total que entrou', async () => {
    await receberTitulo({
      db: {}, lead, appUser, titulo: { id: 't1' }, config: { multaPercent: 2, jurosMesPercent: 1 },
      agora: new Date(Date.UTC(2026, 8, 15, 15)), recebimento: pix(25481, { data: '2026-09-15' }),
    });
    m.writes.length = 0;
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'engano' });
    expect(escritasEm('stronix_interactions')[0].data.text).toBe('Recebimento desfeito: Entrada, R$ 254,81. Motivo: engano.');
  });

  it('recusa o título que não está pago', async () => {
    await expect(desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'x' })).rejects.toMatchObject({ code: 'nao-pago' });
  });

  it('um segundo estorno entra no fim da lista', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'primeiro' });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900, { forma: 'Dinheiro' }) });
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'segundo' });
    expect(m.store.get(T('t1')).estornos.map((e) => e.motivo)).toEqual(['primeiro', 'segundo']);
  });
});

describe('cancelarTitulo', () => {
  it('cancela a parcela em aberto com o motivo', async () => {
    await cancelarTitulo({ db: {}, appUser, titulo: { id: 't1' }, motivo: 'Lançada por engano' });
    expect(m.store.get(T('t1'))).toMatchObject({ status: 'cancelado', cancelamento: { motivo: 'Lançada por engano', porId: 'c1', porNome: 'Bia', em: 'SERVIDOR' } });
  });

  it('recusa a parcela que não está em aberto', async () => {
    m.store.set(T('t1'), { ...entrada, status: 'pago' });
    await expect(cancelarTitulo({ db: {}, appUser, titulo: { id: 't1' }, motivo: 'x' })).rejects.toMatchObject({ code: 'nao-aberto' });
  });
});

// 01/12/2026 ao meio-dia de Brasília.
const AGORA = new Date(Date.UTC(2026, 11, 1, 15));
const MUDOU = 'Essa parcela mudou. Feche e abra de novo.';

describe('trocarVencimento', () => {
  const troca = (extra = {}) => trocarVencimento({ db: {}, lead, appUser, titulo: { id: 't1', vencimento: '2026-09-05' }, para: '2026-12-10', motivo: 'Cliente recebe dia 10', agora: AGORA, ...extra });

  it('troca o vencimento, guarda a troca e grava a linha do tempo', async () => {
    await troca();
    const t = m.store.get(T('t1'));
    expect(t.status).toBe('aberto');
    expect(t.vencimento).toBe('2026-12-10');
    expect(t.trocasVencimento).toHaveLength(1);
    expect(t.trocasVencimento[0]).toMatchObject({ de: '2026-09-05', para: '2026-12-10', motivo: 'Cliente recebe dia 10', porId: 'c1', porNome: 'Bia' });
    expect(t.trocasVencimento[0].em).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const [i] = escritasEm('stronix_interactions');
    expect(i.data).toMatchObject({ type: 'financeiro', tituloId: 't1', text: 'Vencimento de Entrada trocado de 05/09 para 10/12. Motivo: Cliente recebe dia 10.' });
  });

  it('a segunda troca entra no fim da lista', async () => {
    await troca();
    await troca({ titulo: { id: 't1', vencimento: '2026-12-10' }, para: '2026-12-20', motivo: 'De novo' });
    expect(m.store.get(T('t1')).trocasVencimento.map((x) => [x.de, x.para])).toEqual([['2026-09-05', '2026-12-10'], ['2026-12-10', '2026-12-20']]);
  });

  it('recusa a parcela que não está em aberto ou cujo vencimento mudou, sem gravar nada', async () => {
    m.store.set(T('t1'), { ...entrada, status: 'pago' });
    await expect(troca()).rejects.toMatchObject({ code: 'nao-aberto', message: MUDOU });
    m.store.set(T('t1'), { ...entrada });
    await expect(troca({ titulo: { id: 't1', vencimento: '2026-09-01' } })).rejects.toMatchObject({ code: 'nao-aberto' });
    expect(m.writes).toHaveLength(0);
  });

  it('recusa o vencimento no passado e o motivo vazio', async () => {
    await expect(troca({ para: '2026-11-30' })).rejects.toMatchObject({ code: 'invalido', message: 'O novo vencimento é hoje ou depois.' });
    await expect(troca({ motivo: ' ' })).rejects.toMatchObject({ code: 'invalido', message: 'Escreva o motivo.' });
    expect(m.writes).toHaveLength(0);
  });
});

describe('renegociar', () => {
  const t2 = { ...entrada, rotulo: '1 de 10', ordem: 1, valorCentavos: 27390, vencimento: '2026-10-05' };
  const pagoAlto = { ...entrada, rotulo: '7 de 10', ordem: 7, status: 'pago' };
  const escolhidos = [{ id: 't1', contratoId: 'k1', status: 'aberto', valorCentavos: 24900 }, { id: 't2', contratoId: 'k1', status: 'aberto', valorCentavos: 27390 }];
  const gestor = { ...appUser, role: 'admin' };
  const pedido = (extra = {}) => renegociar({
    db: {}, lead, appUser: gestor, titulos: escolhidos, totalCentavos: 45000, vezes: 3, primeiroVencimento: '2026-12-05', motivo: 'Ficou desempregado', agora: AGORA, ...extra,
  });
  beforeEach(() => { m.store.set(T('t2'), { ...t2 }); m.store.set(T('t7'), { ...pagoAlto }); });

  it('cancela as escolhidas e cria as novas no mesmo contrato, a partir da maior ordem', async () => {
    const r = await pedido();
    // novo1 é o renegociacaoId; novo2 a novo4, as parcelas novas.
    expect(r).toEqual({ renegociacaoId: 'novo1', ids: ['novo2', 'novo3', 'novo4'] });
    expect(m.store.get(T('novo2'))).toEqual({
      tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Renegociação 1 de 3', ordem: 8, valorCentavos: 15000, vencimento: '2026-12-05',
      status: 'aberto', renegociacaoId: 'novo1', renegociadoDe: ['t1', 't2'], donoAuthUid: 'u1', criadoPorId: 'c1', criadoPorNome: 'Bia', criadoEm: 'SERVIDOR',
    });
    expect(m.store.get(T('novo3'))).toMatchObject({ ordem: 9, vencimento: '2027-01-05', rotulo: 'Renegociação 2 de 3' });
    expect(m.store.get(T('novo4'))).toMatchObject({ ordem: 10, vencimento: '2027-02-05', rotulo: 'Renegociação 3 de 3' });
    for (const id of ['t1', 't2']) {
      expect(m.store.get(T(id))).toMatchObject({
        status: 'cancelado',
        cancelamento: { motivo: 'Renegociada: Ficou desempregado', porId: 'c1', porNome: 'Bia', em: 'SERVIDOR' },
        renegociacaoId: 'novo1',
        renegociadoPara: 'novo2',
      });
    }
    const [i] = escritasEm('stronix_interactions');
    expect(i.data).toMatchObject({
      type: 'financeiro', tituloId: 'novo2',
      text: 'Renegociação de 2 parcelas (R$ 522,90) em 3x de R$ 150,00, a primeira em 05/12. Motivo: Ficou desempregado.',
    });
  });

  it('recusa juntar parcela da venda e cobrança lançada à mão, com a origem lida na hora, sem gravar nada', async () => {
    // A tela leu as duas como da venda; outra aba não muda origem, mas a
    // conferência é feita com o que a transação leu.
    m.store.set(T('t2'), { ...t2, origem: 'cobranca' });
    await expect(pedido()).rejects.toMatchObject({ code: 'invalido', message: ORIGENS_MISTURADAS });
    expect(m.writes).toHaveLength(0);
    await expect(pedido({ titulos: [escolhidos[0], { ...escolhidos[1], origem: 'cobranca' }] })).rejects.toMatchObject({ code: 'invalido', message: ORIGENS_MISTURADAS });
  });

  it('a renegociação só de cobranças lançadas à mão continua fora da comissão', async () => {
    m.store.set(T('t1'), { ...entrada, origem: 'cobranca' });
    m.store.set(T('t2'), { ...t2, origem: 'cobranca' });
    await pedido({ titulos: escolhidos.map((t) => ({ ...t, origem: 'cobranca' })) });
    expect(m.store.get(T('novo2')).origem).toBe('cobranca');
  });

  it('o motivo com quebra de linha vira uma linha só no cancelamento', async () => {
    await pedido({ motivo: 'linha 1\nlinha 2' });
    expect(m.store.get(T('t1')).cancelamento.motivo).toBe('Renegociada: linha 1 linha 2');
  });

  it('recusa quando uma escolhida deixou de estar em aberto, sem gravar nada', async () => {
    m.store.set(T('t2'), { ...t2, status: 'pago' });
    await expect(pedido()).rejects.toMatchObject({ code: 'nao-aberto', message: MUDOU });
    expect(m.writes).toHaveLength(0);
  });

  it('quem vende não dá desconto: o total novo abaixo do que cancela é recusado, sem gravar nada', async () => {
    await expect(pedido({ appUser })).rejects.toMatchObject({ code: 'desconto', message: 'Só o gestor dá desconto na renegociação.' });
    expect(m.writes).toHaveLength(0);
  });

  it('o perfil com o Cancelar parcela dá desconto como o gestor', async () => {
    await pedido({ appUser: { ...appUser, acesso: { permissoes: ['fin.renegociar', 'fin.cancelar'] } } });
    expect(m.store.get(T('t1')).status).toBe('cancelado');
  });

  it('quem vende renegocia sem desconto, e o total é conferido contra os valores lidos', async () => {
    await pedido({ appUser, totalCentavos: 52290 });
    expect(m.store.get(T('t1')).status).toBe('cancelado');
    // A parcela subiu de valor em outra aba: o total da tela já não cobre.
    m.store.clear(); m.writes.length = 0;
    m.store.set(T('t1'), { ...entrada, valorCentavos: 30000 });
    m.store.set(T('t2'), { ...t2 });
    await expect(pedido({ appUser, totalCentavos: 52290 })).rejects.toMatchObject({ code: 'desconto' });
    expect(m.writes).toHaveLength(0);
  });

  it('recusa parcelas de contratos diferentes e o primeiro vencimento no passado', async () => {
    await expect(pedido({ titulos: [escolhidos[0], { ...escolhidos[1], contratoId: 'k2' }] })).rejects.toMatchObject({ code: 'invalido', message: 'As parcelas precisam ser do mesmo contrato.' });
    await expect(pedido({ primeiroVencimento: '2026-11-30' })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.writes).toHaveLength(0);
  });
});

describe('lancarCobranca', () => {
  it('a avulsa nasce sem contrato, com a descrição e a ordem 1', async () => {
    const r = await lancarCobranca({ db: {}, lead, appUser, contratoId: null, descricao: ' Reavaliação física ', rotulo: 'ignorado', valorCentavos: 6900, vencimento: '2026-12-01' });
    const gravado = {
      tenantId: 'acad', leadId: 'l1', contratoId: null, rotulo: 'Avulsa', ordem: 1, valorCentavos: 6900, vencimento: '2026-12-01',
      status: 'aberto', donoAuthUid: 'u1', criadoPorId: 'c1', criadoPorNome: 'Bia', criadoEm: 'SERVIDOR', descricao: 'Reavaliação física',
      origem: 'cobranca',
    };
    expect(r).toEqual({ id: 'novo1', titulo: { id: 'novo1', ...gravado } });
    expect(m.store.get(T('novo1'))).toEqual(gravado);
    const [i] = escritasEm('stronix_interactions');
    expect(i.data).toMatchObject({ type: 'financeiro', tituloId: 'novo1', text: 'Cobrança lançada: Reavaliação física, R$ 69,00, vence 01/12.' });
  });

  it('no contrato, o rótulo digitado, a ordem depois da maior e sem descrição quando ela fica vazia', async () => {
    await lancarCobranca({ db: {}, lead, appUser, contratoId: 'k1', descricao: '', rotulo: ' Diferença ', valorCentavos: 5000, vencimento: '2026-12-10' });
    const t = m.store.get(T('novo1'));
    expect(t).toMatchObject({ contratoId: 'k1', rotulo: 'Diferença', ordem: 1 });
    expect('descricao' in t).toBe(false);
  });

  it('recusa sem escolher o contrato e sem gravar nada', async () => {
    await expect(lancarCobranca({ db: {}, lead, appUser, contratoId: undefined, descricao: 'x', rotulo: '', valorCentavos: 100, vencimento: '2026-12-01' }))
      .rejects.toMatchObject({ code: 'invalido', message: 'Escolha de qual contrato é a cobrança.' });
    expect(m.writes).toHaveLength(0);
  });
});

describe('receber a avulsa', () => {
  const avulsa = { tenantId: 'acad', leadId: 'l1', contratoId: null, rotulo: 'Avulsa', descricao: 'Reavaliação física', ordem: 1, valorCentavos: 6900, vencimento: '2026-12-01', status: 'aberto' };

  it('a linha do tempo fala pela descrição, e o restante leva a descrição', async () => {
    m.store.set(T('a1'), { ...avulsa });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 'a1' }, recebimento: pix(4000, { vencimentoRestante: '2026-12-10' }) });
    const restanteId = m.store.get(T('a1')).recebimento.restanteId;
    expect(m.store.get(T(restanteId))).toMatchObject({ contratoId: null, rotulo: 'Restante', descricao: 'Reavaliação física', valorCentavos: 2900 });
    expect(escritasEm('stronix_interactions')[0].data.text).toBe('Reavaliação física recebida: R$ 40,00 no Pix. Ficou um restante de R$ 29,00, vencendo em 10/12/2026.');
  });

  it('o restante da avulsa fica com quem criou a cobrança, para o aviso de vencida seguir com ela', async () => {
    m.store.set(T('a1'), { ...avulsa, criadoPorId: 'ana', criadoPorNome: 'Ana' });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 'a1' }, recebimento: pix(4000, { vencimentoRestante: '2026-12-10' }) });
    const restanteId = m.store.get(T('a1')).recebimento.restanteId;
    expect(m.store.get(T(restanteId))).toMatchObject({ criadoPorId: 'ana', criadoPorNome: 'Ana' });
  });
});

describe('commitContractPatch com as parcelas', () => {
  const patch = { db: {}, lead, appUser, contractId: 'k1', contractPatch: { status: 'cancelado' }, leadPatch: {}, interactionText: 'Contrato cancelado — Plano X.' };

  it('cancela as parcelas da lista no mesmo lote, com o motivo "Contrato cancelado"', async () => {
    m.store.set(T('t2'), { ...entrada, rotulo: '1 de 10' });
    await commitContractPatch({ ...patch, titulosCancelados: ['t1', 't2'] });
    for (const id of ['t1', 't2']) {
      expect(m.store.get(T(id))).toMatchObject({ status: 'cancelado', cancelamento: { motivo: 'Contrato cancelado', porId: 'c1', porNome: 'Bia', em: 'SERVIDOR' } });
    }
  });

  it('sem a lista, o lote é o de antes', async () => {
    await commitContractPatch(patch);
    expect(escritasEm('stronix_titulos')).toHaveLength(0);
  });

  it('o Corrigir que baixa o total em aberto é só do gestor', async () => {
    const corrigir = { ...patch, contractPatch: { value: 100 } };
    const baixa = [{ id: 't1', de: 24900, para: 20000, correcoesValor: [] }];
    await expect(commitContractPatch({ ...corrigir, titulosCorrigidos: baixa })).rejects.toMatchObject({ code: 'desconto' });
    await expect(commitContractPatch({ ...corrigir, titulosCanceladosPorCorrecao: ['t1'] })).rejects.toMatchObject({ code: 'desconto' });
    expect(m.writes).toHaveLength(0);
    // Subir o total passa, mesmo com uma parcela baixando na divisão igual.
    await commitContractPatch({ ...corrigir, titulosCorrigidos: [{ id: 't1', de: 24900, para: 20000, correcoesValor: [] }, { id: 't2', de: 5000, para: 10000, correcoesValor: [] }] });
    await commitContractPatch({ ...corrigir, appUser: { ...appUser, role: 'admin' }, titulosCorrigidos: baixa });
    expect(m.store.get(T('t1')).valorCentavos).toBe(20000);
  });
});

describe('receberTitulos: as datas e o teto de multa e juros', () => {
  it('recusa a data do recebimento depois de hoje e o vencimento do restante antes de hoje, sem gravar nada', async () => {
    await expect(receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900, { data: '2026-09-06' }) }))
      .rejects.toMatchObject({ code: 'invalido', message: 'A data do recebimento não pode ser depois de hoje.' });
    await expect(receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(15000, { vencimentoRestante: '2026-09-04' }) }))
      .rejects.toMatchObject({ code: 'invalido', message: 'O vencimento do restante é hoje ou depois.' });
    await expect(receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(15000, { vencimentoRestante: '05/10/2026' }) }))
      .rejects.toMatchObject({ code: 'invalido' });
    await expect(receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(15000) }))
      .rejects.toMatchObject({ code: 'invalido', message: 'Escolha o vencimento do restante.' });
    expect(m.writes).toHaveLength(0);
  });

  it('juros acima de 3 vezes a parcela são recusados com uma frase clara; até lá, passa', async () => {
    const config = { jurosMesPercent: 10 };
    // 05/09/2026 a 01/03/2029: 908 dias, 302,7% da parcela.
    const longe = new Date(Date.UTC(2029, 2, 1, 15));
    await expect(receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config, agora: longe, recebimento: pix(200000, { data: '2029-03-01' }) }))
      .rejects.toMatchObject({ code: 'acrescimo-limite', message: 'Multa e juros passaram do limite. Fale com o gestor.' });
    expect(m.writes).toHaveLength(0);
    // 400 dias depois (133%), que a regra antiga de 100% recusava.
    const depois = new Date(Date.UTC(2027, 9, 10, 15));
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config, agora: depois, recebimento: pix(24900 + 33200, { data: '2027-10-10' }) });
    expect(m.store.get(T('t1')).recebimento).toMatchObject({ valorCentavos: 24900, jurosCentavos: 33200 });
  });
});

// Quem cobra e devolve a mensalidade do Fit é o aplicativo, pela Stripe. Mexer
// aqui faria a Gestão dizer uma coisa e o banco do aluno outra.
describe('a mensalidade do STRONIX Fit', () => {
  it('não se desfaz nem se completa por aqui, e nada é gravado', async () => {
    m.store.set(T('t1'), { ...entrada, contratoId: null, origem: 'fit', status: 'pago', recebimento: { valorCentavos: 3990, forma: 'Cartão de crédito', vezesCartao: 1, data: '2026-12-10', porId: 'stronix-fit', porNome: 'STRONIX Fit' } });
    m.writes.length = 0;
    await expect(desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'engano' })).rejects.toMatchObject({ code: 'fit' });
    await expect(completarCartao({ db: {}, lead, appUser, titulo: { id: 't1' }, autorizacao: 'a1', nsu: '1' })).rejects.toMatchObject({ code: 'fit' });
    expect(m.writes).toHaveLength(0);
  });
});

describe('completarCartao (autorização e NSU depois do Receber)', () => {
  const appUser = { id: 'c1', name: 'Bia', authUid: 'u1', tenantModules: ['faltosos'] };
  const gestor = { id: 'g1', name: 'Gestor', authUid: 'ug', role: 'admin', tenantModules: ['faltosos'] };
  const t2 = { ...entrada, rotulo: '1 de 2', ordem: 1, valorCentavos: 20000, vencimento: '2026-10-05' };
  const recebimento = { valorCentavos: 24900, forma: 'Cartão de crédito', vezesCartao: 1, bandeira: 'Visa', autorizacao: null, nsu: null, data: '2026-09-05', porId: 'c1', porNome: 'Bia' };
  const pago = (extra = {}) => ({ ...entrada, status: 'pago', recebimento: { ...recebimento, ...extra } });
  const C = 'artifacts/acad/public/data/stronix_comprovantes/cp1';
  const completar = (extra = {}) => completarCartao({ db: {}, lead, appUser, titulo: { id: 't1' }, autorizacao: 'a1b2', nsu: '9988', ...extra });

  it('preenche os títulos do mesmo recebimento e o comprovante, e grava o Registro geral', async () => {
    m.store.set(T('t1'), pago());
    m.store.set(T('t2'), { ...t2, status: 'pago', recebimento: { ...recebimento } });
    m.store.set(C, { status: 'valido', forma: 'Cartão de crédito', tituloIds: ['t1', 't2'] });
    await completar({ tituloIds: ['t1', 't2'], comprovanteId: 'cp1' });
    const ts = escritasEm('stronix_titulos');
    expect(ts.map((w) => w.path)).toEqual([T('t1'), T('t2')]);
    for (const w of ts) expect(w.data).toEqual({ 'recebimento.autorizacao': 'A1B2', 'recebimento.nsu': '9988' });
    expect(escritasEm('stronix_comprovantes')[0].data).toEqual({ autorizacao: 'A1B2', nsu: '9988' });
    const [reg] = escritasEm('stronix_registro');
    expect(reg.data).toMatchObject({ tipo: 'cartao_completado', tituloIds: ['t1', 't2'] });
    expect(reg.data.mudancas).toEqual([{ rotulo: 'Autorização', antes: '—', depois: 'A1B2' }, { rotulo: 'NSU', antes: '—', depois: '9988' }]);
  });

  it('deixa de fora o título de outro recebimento e o comprovante cancelado', async () => {
    m.store.set(T('t1'), pago());
    m.store.set(T('t2'), { ...t2, status: 'pago', recebimento: { ...recebimento, data: '2026-09-06' } });
    m.store.set(C, { status: 'cancelado', forma: 'Cartão de crédito', tituloIds: ['t1', 't2'] });
    await completar({ tituloIds: ['t1', 't2'], comprovanteId: 'cp1' });
    expect(escritasEm('stronix_titulos').map((w) => w.path)).toEqual([T('t1')]);
    expect(escritasEm('stronix_comprovantes')).toHaveLength(0);
  });

  it('quem recebe não troca o que já foi preenchido; o gestor troca', async () => {
    m.store.set(T('t1'), pago({ autorizacao: 'X1', nsu: null }));
    await expect(completar()).rejects.toMatchObject({ code: 'so-gestor' });
    expect(m.writes).toHaveLength(0);
    // Mantendo a autorização, completa o NSU.
    await completar({ autorizacao: 'X1' });
    expect(escritasEm('stronix_titulos')[0].data).toEqual({ 'recebimento.autorizacao': 'X1', 'recebimento.nsu': '9988' });
    m.writes.length = 0;
    m.store.set(T('t1'), pago({ autorizacao: 'X1', nsu: null }));
    await completarCartao({ db: {}, lead, appUser: gestor, titulo: { id: 't1' }, autorizacao: 'y2', nsu: '' });
    expect(escritasEm('stronix_titulos')[0].data).toEqual({ 'recebimento.autorizacao': 'Y2', 'recebimento.nsu': null });
  });

  it('quem recebe pula a parcela com outro código, e o comprovante só muda se a primeira parcela dele foi gravada', async () => {
    m.store.set(T('t1'), pago());
    m.store.set(T('t2'), { ...t2, status: 'pago', recebimento: { ...recebimento, autorizacao: 'OUTRA' } });
    m.store.set(C, { status: 'valido', forma: 'Cartão de crédito', tituloIds: ['t2', 't1'] });
    await completar({ tituloIds: ['t1', 't2'], comprovanteId: 'cp1' });
    expect(escritasEm('stronix_titulos').map((w) => w.path)).toEqual([T('t1')]);
    expect(escritasEm('stronix_comprovantes')).toHaveLength(0);
    expect(escritasEm('stronix_registro')[0].data.tituloIds).toEqual(['t1']);
  });

  it('recusa o que não é cartão ou não está pago, e não grava sem mudança', async () => {
    m.store.set(T('t1'), { ...pago(), recebimento: { ...recebimento, forma: 'Pix', bandeira: null } });
    await expect(completar()).rejects.toMatchObject({ code: 'invalido' });
    m.store.set(T('t1'), { ...entrada });
    await expect(completar()).rejects.toMatchObject({ code: 'nao-pago' });
    m.store.set(T('t1'), pago({ autorizacao: 'A1B2', nsu: '9988' }));
    await expect(completar()).resolves.toEqual({ mudou: false });
    expect(m.writes).toHaveLength(0);
  });
});
