// api/__tests__/assinaturaPublica.test.js
// A página pública do contrato para assinar (Modelos de contrato, etapa 2):
// as ações assinatura-info, assinatura-abrir e assinatura-assinar da
// api/tenant-resolve.js, com um banco falso que imita o SDK de servidor
// (snap.exists é propriedade). Link ruim tem uma resposta só; CPF ou data
// errados, uma frase só; assinar grava o registro e o resumo no contrato.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const banco = vi.hoisted(() => ({ docs: new Map() }));
const limitador = vi.hoisted(() => ({ ok: true, chaves: [] }));

vi.mock('../_firebaseAdmin.js', () => {
  const chave = (caminho) => caminho.join('/');
  const snapDoc = (caminho) => {
    const d = banco.docs.get(chave(caminho));
    return { id: caminho.at(-1), exists: d !== undefined, data: () => (d === undefined ? undefined : structuredClone(d)) };
  };
  const aplicar = (caminho, patch) => {
    const k = chave(caminho);
    const atual = structuredClone(banco.docs.get(k));
    if (atual === undefined) throw new Error(`update em documento que não existe: ${k}`);
    for (const [campo, valor] of Object.entries(patch)) {
      const partes = campo.split('.');
      let alvo = atual;
      for (const p of partes.slice(0, -1)) { alvo[p] = alvo[p] && typeof alvo[p] === 'object' ? alvo[p] : {}; alvo = alvo[p]; }
      const ultimo = partes.at(-1);
      alvo[ultimo] = valor && valor.__inc ? (Number(alvo[ultimo]) || 0) + valor.__inc : valor;
    }
    banco.docs.set(k, atual);
  };
  const docRef = (caminho) => ({
    id: caminho.at(-1), caminho,
    collection: (n) => colecao([...caminho, n]),
    get: async () => snapDoc(caminho),
    update: async (patch) => aplicar(caminho, patch),
  });
  const colecao = (caminho) => ({ doc: (id) => docRef([...caminho, id]) });
  const runTransaction = async (fn) => {
    const updates = [];
    await fn({ get: async (ref) => snapDoc(ref.caminho), update: (ref, patch) => { updates.push([ref.caminho, patch]); } });
    for (const [c, p] of updates) aplicar(c, p);
  };
  return {
    adminDb: { collection: (n) => colecao([n]), runTransaction },
    adminAuth: {},
    admin: { firestore: { FieldValue: { serverTimestamp: () => 'TS', increment: (n) => ({ __inc: n }) } } },
  };
});
vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (k) => { limitador.chaves.push(k); return { ok: limitador.ok }; },
  clientIp: () => '203.0.113.7',
}));
vi.mock('../_sentry.js', () => ({ withSentry: (h) => h, captureError: async () => {} }));

const { default: handler } = await import('../tenant-resolve.js');
const { hashDoTexto } = await import('../_assinaturaBase.js');
const { termosDoContrato } = await import('../../src/lib/contratoModelos/assinatura.js');

const T = 'academia-teste';
const ID = 'Ab12Cd34Ef56Gh78Ij90Kl12';
const CPF = '52998224725';
const BASE = `artifacts/${T}/public/data`;
const BLOCOS = [{ t: 'h1', c: [{ x: 'Contrato' }] }, { t: 'p', c: [{ x: 'Eu, Bia Souza, aceito.' }] }];
const HASH = hashDoTexto(BLOCOS);
const DESENHO = 'data:image/png;base64,iVBORw0KGgo=';
const ENVIO = {
  tenantId: T, leadId: 'lead-bia', contratoId: 'k1', versao: 2, codigo: 'CTR-20261214-K7P2', papel: 'aluno', nome: 'Bia Souza', nomeDoAluno: 'Bia Souza',
  conferir: { cpf: CPF, nascimento: '1990-12-13' }, blocos: BLOCOS, hash: HASH, status: 'enviado',
  expiraEm: new Date(Date.now() + 5 * 86400000),
};

beforeEach(() => {
  banco.docs = new Map();
  limitador.ok = true;
  limitador.chaves = [];
  banco.docs.set(`tenants/${T}`, { displayName: 'Academia Teste', modules: ['faltosos'], settings: { logoUrl: 'https://x/logo.png' } });
  banco.docs.set(`${BASE}/stronix_assinaturas/${ID}`, ENVIO);
  banco.docs.set(`${BASE}/stronix_contratos/k1`, { assinatura: { ultimoId: ID, ultimoStatus: 'enviado' } });
});

const chamar = async (body, headers = { 'content-type': 'application/json', 'user-agent': 'Celular de teste' }) => {
  const res = { statusCode: 0, body: undefined, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method: 'POST', headers, query: {}, body }, res);
  return res;
};
const pedido = (action, over = {}) => ({ action, slug: T, id: ID, ...over });
const certo = { cpf: '529.982.247-25', nascimento: '13/12/1990' };

describe('assinatura-info', () => {
  it('mostra a academia e o primeiro nome, sem o texto nem o CPF', async () => {
    const r = await chamar(pedido('assinatura-info'));
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatchObject({ found: true, academia: 'Academia Teste', papel: 'aluno', primeiroNome: 'Bia', situacao: 'aguardando' });
    const json = JSON.stringify(r.body);
    for (const segredo of [CPF, '1990-12-13', 'aceito', 'lead-bia']) expect(json).not.toContain(segredo);
  });

  it('link quebrado, outra academia, academia sem o módulo e envio trocado: a mesma resposta', async () => {
    expect((await chamar(pedido('assinatura-info', { id: 'curto' }))).body).toEqual({ found: false });
    expect((await chamar(pedido('assinatura-info', { id: 'Zz12Cd34Ef56Gh78Ij90Kl12' }))).body).toEqual({ found: false });
    banco.docs.set(`${BASE}/stronix_assinaturas/${ID}`, { ...ENVIO, status: 'substituido' });
    expect((await chamar(pedido('assinatura-info'))).body).toEqual({ found: false });
    banco.docs.set(`${BASE}/stronix_assinaturas/${ID}`, { ...ENVIO, tenantId: 'outra' });
    expect((await chamar(pedido('assinatura-info'))).body).toEqual({ found: false });
    banco.docs.set(`${BASE}/stronix_assinaturas/${ID}`, ENVIO);
    banco.docs.set(`tenants/${T}`, { displayName: 'Academia Teste', modules: [] });
    expect((await chamar(pedido('assinatura-info'))).body).toEqual({ found: false });
  });

  it('pedido que não é JSON recebe 415', async () => {
    expect((await chamar(pedido('assinatura-info'), {})).statusCode).toBe(415);
  });
});

describe('assinatura-abrir', () => {
  it('CPF ou data errados: uma frase só, e nada é gravado', async () => {
    for (const errado of [{ ...certo, cpf: '111.444.777-35' }, { ...certo, nascimento: '14/12/1990' }]) {
      const r = await chamar(pedido('assinatura-abrir', errado));
      expect(r.statusCode).toBe(403);
      expect(r.body.message).toBe('O CPF ou a data de nascimento não conferem.');
    }
    expect(banco.docs.get(`${BASE}/stronix_assinaturas/${ID}`).aberturas).toBeUndefined();
  });

  it('com os dados certos devolve o texto e guarda a abertura', async () => {
    const r = await chamar(pedido('assinatura-abrir', certo));
    expect(r.statusCode).toBe(200);
    expect(r.body.documento).toMatchObject({ codigo: 'CTR-20261214-K7P2', blocos: BLOCOS, hash: HASH, assinatura: null });
    expect(JSON.stringify(r.body)).not.toContain(CPF);
    expect(banco.docs.get(`${BASE}/stronix_assinaturas/${ID}`)).toMatchObject({ aberturas: 1, abertoEm: 'TS' });
    expect(limitador.chaves).toEqual([`assinatura-cpf:203.0.113.7`, `assinatura-doc:${T}:${ID}`]);
  });

  it('no limite, 429 antes de conferir', async () => {
    limitador.ok = false;
    expect((await chamar(pedido('assinatura-abrir', certo))).statusCode).toBe(429);
  });
});

describe('assinatura-assinar', () => {
  const assinar = (over = {}) => chamar(pedido('assinatura-assinar', { ...certo, concordo: true, desenho: DESENHO, hash: HASH, ...over }));

  it('pede o "concordo" e o desenho', async () => {
    expect((await assinar({ concordo: false })).body.error).toBe('concordo');
    expect((await assinar({ desenho: 'javascript:alert(1)' })).body.error).toBe('desenho');
  });

  it('grava quem assinou (só o final do CPF), o IP, o aparelho e o resumo no contrato', async () => {
    const r = await assinar();
    expect(r.statusCode).toBe(200);
    const doc = banco.docs.get(`${BASE}/stronix_assinaturas/${ID}`);
    expect(doc.status).toBe('assinado');
    expect(doc.assinatura).toEqual({ nome: 'Bia Souza', cpfFinal: '***.***.247-25', papel: 'aluno', em: 'TS', ip: '203.0.113.7', aparelho: 'Celular de teste', desenho: DESENHO, hash: HASH });
    expect(banco.docs.get(`${BASE}/stronix_contratos/k1`).assinatura).toEqual({ ultimoId: ID, ultimoStatus: 'assinado', assinadoId: ID, assinadoEm: 'TS', assinadaVersao: 2, assinadoTermos: null });
    expect((await assinar()).statusCode).toBe(409);
  });

  it('a versão nova assinada passa a valer, e a antiga fica como trocada', async () => {
    const VELHO = 'Velho2Cd34Ef56Gh78Ij90Kl';
    banco.docs.set(`${BASE}/stronix_assinaturas/${VELHO}`, { ...ENVIO, versao: 1, status: 'assinado' });
    banco.docs.set(`${BASE}/stronix_contratos/k1`, { assinatura: { ultimoId: ID, ultimoStatus: 'enviado', assinadoId: VELHO, assinadaVersao: 1 } });
    await assinar();
    expect(banco.docs.get(`${BASE}/stronix_assinaturas/${VELHO}`)).toMatchObject({ status: 'substituido', substituidoPor: ID });
    expect(banco.docs.get(`${BASE}/stronix_contratos/k1`).assinatura).toMatchObject({ assinadoId: ID, assinadaVersao: 2 });
  });

  // Code review de 15/12/2026: o envio recusa contrato cancelado, mas o link
  // mandado antes do cancelamento continuava assinável.
  it('contrato cancelado depois do envio: recusa sem gravar', async () => {
    banco.docs.set(`${BASE}/stronix_contratos/k1`, { status: 'cancelado', assinatura: { ultimoId: ID, ultimoStatus: 'enviado' } });
    const r = await assinar();
    expect(r.statusCode).toBe(410);
    expect(r.body.error).toBe('cancelado');
    expect(banco.docs.get(`${BASE}/stronix_assinaturas/${ID}`).status).toBe('enviado');
    expect(banco.docs.get(`${BASE}/stronix_contratos/k1`).assinatura.ultimoStatus).toBe('enviado');
  });

  // Code review de 15/12/2026: o Corrigir mudava o valor depois do envio, e o
  // link antigo assinava o texto com o valor velho.
  it('contrato corrigido depois do envio: o link não abre nem assina', async () => {
    const VENDIDO = { planId: 'p1', value: 1200, listValue: 1200, durationMonths: 12, startsAt: new Date('2026-12-15T12:00:00Z') };
    banco.docs.set(`${BASE}/stronix_assinaturas/${ID}`, { ...ENVIO, termos: termosDoContrato(VENDIDO) });
    banco.docs.set(`${BASE}/stronix_contratos/k1`, { ...VENDIDO, value: 1000, assinatura: { ultimoId: ID, ultimoStatus: 'enviado' } });
    const aberto = await chamar(pedido('assinatura-abrir', certo));
    expect(aberto.statusCode).toBe(409);
    expect(aberto.body.error).toBe('mudou');
    const r = await assinar();
    expect(r.statusCode).toBe(409);
    expect(r.body.error).toBe('mudou');
    expect(banco.docs.get(`${BASE}/stronix_assinaturas/${ID}`).status).toBe('enviado');
    // Trancar ou Mudar validade mexem só no fim: o link continua valendo.
    banco.docs.set(`${BASE}/stronix_contratos/k1`, { ...VENDIDO, endsAt: new Date('2028-01-01T12:00:00Z'), assinatura: { ultimoId: ID, ultimoStatus: 'enviado' } });
    expect((await assinar()).statusCode).toBe(200);
    expect(banco.docs.get(`${BASE}/stronix_contratos/k1`).assinatura.assinadoTermos).toBe(termosDoContrato(VENDIDO));
  });

  it('link vencido e texto mexido são recusados sem gravar', async () => {
    banco.docs.set(`${BASE}/stronix_assinaturas/${ID}`, { ...ENVIO, expiraEm: new Date(Date.now() - 1000) });
    expect((await assinar()).statusCode).toBe(410);
    banco.docs.set(`${BASE}/stronix_assinaturas/${ID}`, { ...ENVIO, blocos: [{ t: 'p', c: [{ x: 'Outro texto' }] }] });
    expect((await assinar()).body.error).toBe('texto');
    expect((await assinar({ hash: 'outro' })).body.error).toBe('texto');
    expect(banco.docs.get(`${BASE}/stronix_assinaturas/${ID}`).status).toBe('enviado');
  });
});
