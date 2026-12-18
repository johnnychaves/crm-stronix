// api/__tests__/mensagensZap.test.js
// O WhatsApp das mensagens automáticas (parte 3): quem pode, o que passa da
// ponte com o Stronizap para a tela e as recusas com a nossa frase.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const verifyRequest = vi.fn();
const podeNoServidor = vi.fn();
const lerAcademia = vi.fn();
const checkRateLimit = vi.fn();
vi.mock('../_firebaseAdmin.js', () => ({ adminDb: {}, verifyRequest: (...a) => verifyRequest(...a) }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: (...a) => podeNoServidor(...a) }));
vi.mock('../_coachDados.js', () => ({ lerAcademia: (...a) => lerAcademia(...a) }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: (...a) => checkRateLimit(...a) }));
vi.mock('../_sentry.js', () => ({ captureError: vi.fn() }));
vi.mock('../_loja.js', () => ({ chamarStronizap: vi.fn() }));

const { handleMensagensZap, canalParaATela, qrParaATela, recusaDaPonteZap } = await import('../_mensagensZap.js');

const ID = '0f8e2c1a-1b2c-4d5e-8f90-123456789abc';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const gestor = { id: 'g1', role: 'admin', name: 'Johnny' };

function resposta() {
  const r = { statusCode: 0, corpo: null, headers: {} };
  r.status = (c) => { r.statusCode = c; return r; };
  r.json = (c) => { r.corpo = c; return r; };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  return r;
}
const pedido = (body) => ({ method: 'POST', headers: {}, body });

beforeEach(() => {
  verifyRequest.mockResolvedValue({ tenantId: 'acad', uid: 'u1' });
  podeNoServidor.mockResolvedValue({ membro: gestor });
  lerAcademia.mockResolvedValue({ modules: ['faltosos'] });
  checkRateLimit.mockResolvedValue({ ok: true });
});

describe('o WhatsApp das automações', () => {
  it('lista os números só com os campos da tela, nada além', async () => {
    const ponte = vi.fn().mockResolvedValue({ ok: true, status: 200, dados: { canais: [
      { id: ID, nome: 'Recepção', telefone: '5551999990000', status: 'CONNECTED', conectado: true, sessionPath: '/opt/x' },
      { id: 'nao-e-uuid', nome: 'X' },
    ] } });
    const res = resposta();
    await handleMensagensZap(pedido({ action: 'mensagens-zap-canais' }), res, ponte);
    expect(ponte).toHaveBeenCalledWith('canais-whatsapp', { tenantId: 'acad' });
    expect(res.statusCode).toBe(200);
    expect(res.corpo.canais).toEqual([{ id: ID, nome: 'Recepção', telefone: '5551999990000', status: 'CONNECTED', conectado: true }]);
    expect(res.headers['Cache-Control']).toBe('no-store');
  });

  it('sem login, sem a permissão ou fora da Gestão não chega ao Stronizap', async () => {
    const ponte = vi.fn();
    verifyRequest.mockResolvedValueOnce(null);
    let res = resposta();
    await handleMensagensZap(pedido({ action: 'mensagens-zap-canais' }), res, ponte);
    expect(res.statusCode).toBe(401);
    podeNoServidor.mockResolvedValueOnce({ membro: { id: 'p1', role: 'professor' } });
    res = resposta();
    await handleMensagensZap(pedido({ action: 'mensagens-zap-canais' }), res, ponte);
    expect(res.statusCode).toBe(403);
    lerAcademia.mockResolvedValueOnce({ modules: [] });
    res = resposta();
    await handleMensagensZap(pedido({ action: 'mensagens-zap-canais' }), res, ponte);
    expect(res.corpo.error).toBe('so_gestao');
    expect(ponte).not.toHaveBeenCalled();
  });

  it('criar pede um nome e limita por academia; sem lugar no plano, a frase do plano', async () => {
    const ponte = vi.fn().mockResolvedValue({ ok: true, status: 201, dados: { canal: { id: ID, nome: 'Automações', status: 'AWAITING_QR', conectado: false } } });
    let res = resposta();
    await handleMensagensZap(pedido({ action: 'mensagens-zap-criar', nome: '' }), res, ponte);
    expect(res.statusCode).toBe(400);
    res = resposta();
    await handleMensagensZap(pedido({ action: 'mensagens-zap-criar', nome: ' Automações ' }), res, ponte);
    expect(ponte).toHaveBeenCalledWith('canal-criar', { tenantId: 'acad', nome: 'Automações' });
    expect(res.statusCode).toBe(201);
    expect(checkRateLimit.mock.calls.at(-1)[0]).toBe('mensagens-zap-criar:acad');
    ponte.mockResolvedValueOnce({ ok: false, status: 409, dados: { code: 'limite_do_plano', error: 'frase de lá' } });
    res = resposta();
    await handleMensagensZap(pedido({ action: 'mensagens-zap-criar', nome: 'Outro' }), res, ponte);
    expect(res.statusCode).toBe(409);
    expect(res.corpo.message).toMatch(/plano do Stronizap/);
  });

  it('o QR só passa como PNG, e some quando o número conecta', async () => {
    const ponte = vi.fn().mockResolvedValue({ ok: true, status: 200, dados: { canal: { id: ID, nome: 'A', status: 'AWAITING_QR', conectado: false }, qr: PNG } });
    let res = resposta();
    await handleMensagensZap(pedido({ action: 'mensagens-zap-qr', canalId: ID, religar: true }), res, ponte);
    expect(ponte).toHaveBeenCalledWith('canal-qr', { tenantId: 'acad', canalId: ID, religar: true });
    expect(res.corpo.qr).toBe(PNG);
    ponte.mockResolvedValueOnce({ ok: true, status: 200, dados: { canal: { id: ID, nome: 'A', status: 'CONNECTED', conectado: true }, qr: PNG } });
    res = resposta();
    await handleMensagensZap(pedido({ action: 'mensagens-zap-qr', canalId: ID }), res, ponte);
    expect(res.corpo.qr).toBeNull();
    res = resposta();
    await handleMensagensZap(pedido({ action: 'mensagens-zap-qr', canalId: '../x' }), res, ponte);
    expect(res.statusCode).toBe(400);
  });

  it('peças puras: QR que não é PNG, canal sem id e recusa desconhecida', () => {
    expect(qrParaATela('javascript:alert(1)')).toBeNull();
    expect(qrParaATela('data:image/png;base64,<script>')).toBeNull();
    expect(canalParaATela({ id: 'x' })).toBeNull();
    expect(canalParaATela({ id: ID, nome: '', telefone: '+55 (51) 9' })).toMatchObject({ nome: 'WhatsApp', telefone: '55519', conectado: false });
    expect(recusaDaPonteZap({ ok: false, status: 0, dados: {} })).toMatchObject({ status: 502, corpo: { error: 'stronizap_fora' } });
    expect(recusaDaPonteZap({ ok: false, status: 404, dados: { code: 'canal_sumiu' } })).toMatchObject({ status: 404, corpo: { error: 'canal_sumiu' } });
  });
});
