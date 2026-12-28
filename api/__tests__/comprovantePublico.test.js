// api/__tests__/comprovantePublico.test.js
// A página pública do comprovante (Financeiro C, PR 2): a ação
// comprovante-info da api/tenant-resolve.js, com um banco falso que imita o
// SDK de servidor (snap.exists é propriedade). A resposta leva só o que a
// página desenha, e todo caso de link inválido tem a mesma resposta.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const banco = vi.hoisted(() => ({ docs: new Map(), falhar: null }));
const limitador = vi.hoisted(() => ({ ok: true, chaves: [] }));
const sentry = vi.hoisted(() => ({ erros: [] }));

vi.mock('../_firebaseAdmin.js', () => {
  const chave = (caminho) => caminho.join('/');
  const snapDoc = (caminho) => {
    if (banco.falhar) throw banco.falhar;
    const d = banco.docs.get(chave(caminho));
    return { id: caminho.at(-1), exists: d !== undefined, data: () => (d === undefined ? undefined : structuredClone(d)) };
  };
  const lista = (caminho, filtros) => {
    if (banco.falhar) throw banco.falhar;
    const prefixo = `${chave(caminho)}/`;
    const docs = [...banco.docs.entries()]
      .filter(([k]) => k.startsWith(prefixo) && !k.slice(prefixo.length).includes('/'))
      .filter(([, d]) => filtros.every(([c, v]) => d[c] === v))
      .map(([k, d]) => ({ id: k.slice(prefixo.length), data: () => structuredClone(d) }));
    return { empty: docs.length === 0, docs };
  };
  const consulta = (caminho, filtros) => ({
    where: (c, _op, v) => consulta(caminho, [...filtros, [c, v]]),
    limit: () => consulta(caminho, filtros),
    get: async () => lista(caminho, filtros),
  });
  const docRef = (caminho) => ({ id: caminho.at(-1), caminho, collection: (n) => colecao([...caminho, n]), get: async () => snapDoc(caminho) });
  const colecao = (caminho) => ({ ...consulta(caminho, []), doc: (id) => docRef([...caminho, id]) });
  return { adminDb: { collection: (n) => colecao([n]) }, adminAuth: {}, admin: { firestore: { FieldValue: { serverTimestamp: () => 'TS' } } } };
});
vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (k) => { limitador.chaves.push(k); return { ok: limitador.ok }; },
  clientIp: () => '203.0.113.7',
}));
vi.mock('../_sentry.js', () => ({
  withSentry: (h) => h,
  captureError: async (err) => { sentry.erros.push(err); },
}));

const { default: handler } = await import('../tenant-resolve.js');

const T = 'academia-teste';
const ID = 'Ab12Cd34Ef56Gh78Ij90';
const CAMINHO = `artifacts/${T}/public/data/stronix_comprovantes/${ID}`;
const COMP = {
  tenantId: T, leadId: 'lead-ana', contratoId: 'contrato-k1', codigo: 'REC-20261201-AB12', status: 'valido',
  aluno: 'Mariana Teste', plano: 'Clube+ Start',
  itens: [{ tituloId: 'titulo-t2', rotulo: '2 de 10', descricao: null, vencimento: '2026-11-20', valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 }],
  acrescimoDispensado: null, totalCentavos: 13390, forma: 'Cartão de crédito', vezesCartao: 1, bandeira: null, data: '2026-12-01',
  recebidoPorId: 'consultora-c1', recebidoPorNome: 'Ana Souza', tituloIds: ['titulo-t2'], criadoEm: new Date('2026-12-01T13:00:00Z'), cancelamento: null,
};

beforeEach(() => {
  banco.docs = new Map();
  banco.falhar = null;
  limitador.ok = true;
  limitador.chaves = [];
  sentry.erros = [];
  banco.docs.set(`tenants/${T}`, {
    displayName: 'Academia Teste', modules: ['faltosos'],
    settings: { logoUrl: 'https://x/logo.png', logoFundoEscuroUrl: 'https://x/escuro.png', accentColor: '#EA5636', city: 'Porto Alegre', state: 'RS' },
  });
  banco.docs.set(CAMINHO, COMP);
});

const chamar = async (body) => {
  const res = { statusCode: 0, body: undefined, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method: 'POST', headers: {}, query: {}, body }, res);
  return res;
};
const info = (over = {}) => chamar({ action: 'comprovante-info', slug: T, id: ID, ...over });

describe('comprovante-info', () => {
  it('devolve a academia e só o que a página desenha', async () => {
    const r = await info();
    expect(r.statusCode).toBe(200);
    expect(r.body).toEqual({
      found: true,
      academia: 'Academia Teste',
      logoUrl: 'https://x/logo.png',
      cor: '#EA5636',
      local: 'Porto Alegre - RS',
      comprovante: {
        codigo: 'REC-20261201-AB12', status: 'valido', aluno: 'Mariana Teste', plano: 'Clube+ Start', comContrato: true,
        itens: [{ rotulo: '2 de 10', descricao: null, vencimento: '2026-11-20', valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 }],
        dispensado: false, totalCentavos: 13390, forma: 'Cartão de crédito', vezesCartao: 1, bandeira: null, autorizacao: null, nsu: null, data: '2026-12-01',
        recebidoPorNome: 'Ana Souza', canceladoEm: null, notas: [],
      },
    });
    const json = JSON.stringify(r.body);
    for (const interno of ['lead-ana', 'contrato-k1', 'titulo-t2', 'consultora-c1', T]) expect(json, interno).not.toContain(interno);
    expect(limitador.chaves).toEqual(['comprovante-info:203.0.113.7']);
  });

  describe('a nota fiscal do recebimento', () => {
    const nota = (parte, over = {}) => banco.docs.set(`artifacts/${T}/public/data/stronix_notas/${ID}_${parte}`, {
      tenantId: T, comprovanteId: ID, leadId: 'lead-ana', tituloIds: ['titulo-t2'], parte, status: 'autorizada', donoAuthUid: 'uid-dono',
      tomador: { nome: 'Mariana Teste', cpfFinal: '09' },
      emissor: { ref: 'ref-interna', numero: `48${parte}`, codigoVerificacao: `COD${parte}`, pdfUrl: `https://focus/nota${parte}.pdf`, xmlUrl: 'https://focus/x.xml' }, ...over,
    });

    it('vai só com o número, o código e o PDF das emitidas, na ordem das partes', async () => {
      nota(2);
      nota(1);
      nota(3, { status: 'agendada', emissor: null });
      nota(4, { status: 'cancelada' });
      nota(5, { comprovanteId: 'outro' });
      const r = await info();
      expect(r.body.comprovante.notas).toEqual([
        { numero: '481', verificacao: 'COD1', pdf: 'https://focus/nota1.pdf' },
        { numero: '482', verificacao: 'COD2', pdf: 'https://focus/nota2.pdf' },
      ]);
      for (const interno of ['ref-interna', 'uid-dono', 'cpfFinal', 'x.xml', 'lead-ana']) expect(JSON.stringify(r.body), interno).not.toContain(interno);
    });

    it('sem PDF, vale a página da nota; endereço que não é https não sai', async () => {
      nota(1, { emissor: { numero: '481', url: 'https://nfse/481' } });
      nota(2, { emissor: { numero: '482', pdfUrl: 'javascript:alert(1)' } });
      expect((await info()).body.comprovante.notas).toEqual([
        { numero: '481', verificacao: null, pdf: 'https://nfse/481' }, { numero: '482', verificacao: null, pdf: null },
      ]);
    });

    it('o comprovante cancelado não mostra nota', async () => {
      nota(1);
      banco.docs.set(CAMINHO, { ...COMP, status: 'cancelado' });
      expect((await info()).body.comprovante.notas).toEqual([]);
    });
  });

  it('a dispensa vira só "dispensado", sem o motivo', async () => {
    banco.docs.set(CAMINHO, { ...COMP, acrescimoDispensado: { motivo: 'Combinado com o gestor' } });
    const r = await info();
    expect(r.body.comprovante.dispensado).toBe(true);
    expect(JSON.stringify(r.body)).not.toContain('Combinado');
  });

  it('o cancelado diz o dia do cancelamento em Brasília, sem o motivo', async () => {
    // 01:30 UTC do dia 03 é 22:30 do dia 02 em Brasília.
    banco.docs.set(CAMINHO, { ...COMP, status: 'cancelado', cancelamento: { motivo: 'lançado no aluno errado', porId: 'g1', porNome: 'Johnny', em: new Date('2026-12-03T01:30:00Z') } });
    const r = await info();
    expect(r.body.comprovante).toMatchObject({ status: 'cancelado', canceladoEm: '2026-12-02' });
    expect(JSON.stringify(r.body)).not.toContain('aluno errado');
  });

  it('a avulsa vai sem contrato e sem plano', async () => {
    banco.docs.set(CAMINHO, { ...COMP, contratoId: null, plano: null, itens: [{ ...COMP.itens[0], rotulo: 'Avulsa', descricao: 'Camiseta' }] });
    const r = await info();
    expect(r.body.comprovante).toMatchObject({ comContrato: false, plano: null });
    expect(r.body.comprovante.itens[0]).toMatchObject({ rotulo: 'Avulsa', descricao: 'Camiseta' });
  });

  it('sem cidade, o local é null', async () => {
    banco.docs.set(`tenants/${T}`, { displayName: 'Academia Teste', modules: ['faltosos'], settings: {} });
    expect((await info()).body).toMatchObject({ found: true, local: null, logoUrl: null });
  });

  it.each([
    ['academia que não existe', () => banco.docs.delete(`tenants/${T}`)],
    ['academia suspensa', () => banco.docs.set(`tenants/${T}`, { modules: ['faltosos'], status: 'suspended' })],
    ['academia arquivada', () => banco.docs.set(`tenants/${T}`, { modules: ['faltosos'], archived: true })],
    ['academia sem o módulo', () => banco.docs.set(`tenants/${T}`, { modules: [] })],
    ['comprovante que não existe', () => banco.docs.delete(CAMINHO)],
    ['comprovante de outra academia', () => banco.docs.set(CAMINHO, { ...COMP, tenantId: 'outra' })],
  ])('%s: não encontrado', async (_nome, preparar) => {
    preparar();
    const r = await info();
    expect(r.statusCode).toBe(200);
    expect(r.body).toEqual({ found: false });
  });

  it('id ou academia fora do formato: não encontrado, sem ler o banco', async () => {
    banco.falhar = new Error('não devia ler o banco');
    for (const over of [{ id: 'curto' }, { id: `${ID}x` }, { id: undefined }, { slug: 'api' }, { slug: 'c' }, { slug: '../x' }]) {
      const r = await info(over);
      expect(r.statusCode, JSON.stringify(over)).toBe(200);
      expect(r.body).toEqual({ found: false });
    }
  });

  it('id fora do formato não gasta a cota do IP (o Wi-Fi da academia é compartilhado)', async () => {
    await info({ id: 'curto' });
    await info({ slug: '../x' });
    expect(limitador.chaves.filter((k) => k.startsWith('comprovante-info:'))).toHaveLength(0);
    await info();
    expect(limitador.chaves.filter((k) => k.startsWith('comprovante-info:'))).toHaveLength(1);
  });

  it('passou do limite por IP: 429', async () => {
    limitador.ok = false;
    expect((await info()).statusCode).toBe(429);
  });

  it('o erro inesperado vai ao Sentry sem o id', async () => {
    banco.falhar = Object.assign(new Error(`falhou ao ler ${CAMINHO}`), { code: 14 });
    const r = await info();
    expect(r.statusCode).toBe(500);
    expect(sentry.erros).toHaveLength(1);
    expect(sentry.erros[0].message).toBe('comprovante info falhou (14)');
    expect(sentry.erros[0].stack).not.toContain(ID);
  });
});
