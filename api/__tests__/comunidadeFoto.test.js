import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A foto do cadastro na Comunidade: o link cifrado e quem pode abrir. O banco e o
// Storage são de mentira.
const ctx = vi.hoisted(() => ({ banco: null }));
vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => null };
});

const { cifrarFoto, decifrarFoto, FOTO_MAX_BYTES, handleComunidadeFoto, linksDasFotos } = await import('../_comunidadeFoto.js');
const { versaoDaFoto } = await import('../_comunidadeDados.js');

const ACAD = 'acad';
const por = (nome, id, d) => ctx.banco.semear(`artifacts/${ACAD}/public/data/${nome}/${id}`, d);
const URL_DA_FOTO = 'https://firebasestorage.googleapis.com/v0/b/x/o/leads%2Fana%2Favatar.jpg?alt=media&token=abc';
const cliente = (over = {}) => por('stronix_leads', 'ana', { name: 'Ana Souza', lifecycleBucket: 'cliente', photoUrl: URL_DA_FOTO, ...over });
const token = (url = URL_DA_FOTO) => cifrarFoto(ACAD, 'ana', versaoDaFoto(url));

async function pedir(f = token()) {
  const s = { cabecalhos: {} };
  const res = {
    setHeader(k, v) { s.cabecalhos[k] = v; },
    status(c) { s.status = c; return this; },
    json(b) { s.corpo = b; return this; },
    send(b) { s.corpo = b; return this; },
  };
  await handleComunidadeFoto({ query: { f } }, res);
  return s;
}
const imagem = (over = {}) => new Response(over.corpo ?? new Uint8Array([1, 2, 3]), {
  status: over.status ?? 200, headers: { 'content-type': over.tipo ?? 'image/jpeg', ...over.cabecalhos },
});

beforeEach(() => {
  vi.stubEnv('FIREBASE_ADMIN_PRIVATE_KEY', 'segredo-de-teste');
  vi.stubGlobal('fetch', vi.fn(async () => imagem()));
  ctx.banco.limpar();
  por('stronix_config', 'comunidade', { ligada: true });
  cliente();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('o link', () => {
  it('é sempre o mesmo para a mesma foto, muda com a foto e não mostra de quem é', () => {
    expect(token()).toBe(token());
    expect(token()).not.toBe(token(`${URL_DA_FOTO}2`));
    expect(decifrarFoto(token())).toEqual({ tenantId: ACAD, leadId: 'ana', versao: versaoDaFoto(URL_DA_FOTO) });
    const link = linksDasFotos({ modules: ['faltosos'] }, ACAD, { ana: 'v1' });
    expect(link('ana')).toMatch(/^https:\/\/gestaostronix\.com\.br\/api\/zap\?acao=comunidade-foto&f=/);
    expect(Buffer.from(link('ana').split('f=')[1], 'base64url').toString('latin1')).not.toContain('ana');
    expect(link('bia')).toBeNull();
  });

  it('mexido, de outro segredo ou torto não abre', async () => {
    const t = token();
    const mexido = t.slice(0, 30) + (t[30] === 'A' ? 'B' : 'A') + t.slice(31);
    for (const ruim of [mexido, cifrarFoto(ACAD, 'ana', 'v1', 'outro'), 'x', '', undefined, ['a']]) {
      expect(decifrarFoto(ruim)).toBeNull();
      expect((await pedir(ruim ?? null)).status).toBe(404);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('quem abre', () => {
  it('devolve a imagem, que o celular guarda', async () => {
    const r = await pedir();
    expect(r.status).toBe(200);
    expect([...r.corpo]).toEqual([1, 2, 3]);
    expect(r.cabecalhos).toMatchObject({ 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' });
    expect(r.cabecalhos['Cache-Control']).toContain('s-maxage=3600');
    expect(fetch).toHaveBeenCalledWith(URL_DA_FOTO, expect.objectContaining({ redirect: 'error' }));
  });

  it.each([
    ['quem pediu para sair', () => cliente({ comunidadeSemNome: true })],
    ['o menor sem autorização', () => cliente({ isMinor: true })],
    ['quem não é mais cliente', () => cliente({ lifecycleBucket: 'perda' })],
    ['quem trocou de foto', () => cliente({ photoUrl: `${URL_DA_FOTO}2` })],
    ['a foto de fora do Storage', () => cliente({ photoUrl: 'https://outro.site/a.jpg' })],
    ['a Comunidade desligada', () => por('stronix_config', 'comunidade', { ligada: false })],
  ])('não abre: %s', async (_, mudar) => {
    mudar();
    const r = await pedir();
    expect(r).toMatchObject({ status: 404, cabecalhos: { 'Cache-Control': 'no-store' } });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('o menor autorizado abre', async () => {
    cliente({ isMinor: true, comunidadeResponsavelOk: true });
    expect((await pedir()).status).toBe(200);
  });

  it.each([
    ['página no lugar da imagem', () => imagem({ tipo: 'text/html' })],
    ['svg, que pode levar código', () => imagem({ tipo: 'image/svg+xml' })],
    ['arquivo grande demais', () => imagem({ corpo: new Uint8Array(FOTO_MAX_BYTES + 1) })],
    ['foto apagada', () => imagem({ status: 404 })],
    ['Storage fora', () => { throw new Error('rede'); }],
  ])('responde 404: %s', async (_, resposta) => {
    fetch.mockImplementation(async () => resposta());
    expect((await pedir()).status).toBe(404);
  });
});
