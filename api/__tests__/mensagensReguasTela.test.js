// A aba Leads das réguas pelo servidor (parte 4): quem pode, o que volta para
// a tela e o Tirar da régua.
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

const { handleMensagensReguas } = await import('../_mensagensReguasLeads.js');
const { reguaDoModelo } = await import('../../src/lib/mensagens/reguas.js');

const em = (iso) => new Date(`${iso}-03:00`).getTime();
const AGORA = em('2026-12-21T09:00:00');
const gestor = { id: 'g1', role: 'admin', name: 'Johnny Chaves' };

function resposta() {
  const r = { statusCode: 0, corpo: null, headers: {} };
  r.status = (c) => { r.statusCode = c; return r; };
  r.json = (c) => { r.corpo = c; return r; };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  return r;
}
const pedido = (body) => ({ method: 'POST', headers: {}, body });

function banco() {
  const estados = new Map([
    ['a', { leadId: 'a', reguaId: 'faltou', status: 'ativa', entrouEm: em('2026-12-18T10:00:00'), base: em('2026-12-18T07:00:00'), feitas: { f1: 'enviada', f2: 'enviada' } }],
    ['b', { leadId: 'b', reguaId: 'faltou', status: 'parou', motivo: 'respondeu', entrouEm: em('2026-12-10T10:00:00'), base: em('2026-12-10T07:00:00') }],
  ]);
  return {
    estados,
    tirados: [],
    reguas: async () => [{ ...reguaDoModelo('faltou'), ligada: true }],
    ajustes: async () => ({ horaInicio: '08:00', horaFim: '20:00', dias: [1, 2, 3, 4, 5, 6] }),
    estadosAtivos: async () => [...estados.values()].filter((e) => e.status === 'ativa'),
    estadosDesde: async (_t, d) => [...estados.values()].filter((e) => e.entrouEm >= d),
    leadsPorIds: async (_t, ids) => ids.map((id) => ({ id, name: id === 'a' ? 'Bruna Costa' : 'Carla Dias', consultantName: 'Ana Souza', cpf: '12345678900', whatsapp: '51999990000' })),
    async tirar(_t, leadId, quem, agoraMs) {
      const e = estados.get(leadId);
      if (!e || e.status !== 'ativa') return false;
      Object.assign(e, { status: 'parou', motivo: 'tirado', paradaEm: agoraMs, tiradoPorNome: quem });
      this.tirados.push(leadId);
      return true;
    },
  };
}

beforeEach(() => {
  verifyRequest.mockResolvedValue({ tenantId: 'acad', uid: 'u1' });
  podeNoServidor.mockResolvedValue({ membro: gestor });
  lerAcademia.mockResolvedValue({ modules: ['faltosos'] });
  checkRateLimit.mockResolvedValue({ ok: true });
});

describe('a aba Leads das réguas', () => {
  it('devolve os números de 30 dias e quem está na régua agora, só com o que a tela usa', async () => {
    const res = resposta();
    await handleMensagensReguas(pedido({ action: 'mensagens-reguas-leads' }), res, banco(), () => AGORA);
    expect(res.statusCode).toBe(200);
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(res.corpo.resultados.faltou).toMatchObject({ entraram: 2, responderam: 1 });
    expect(res.corpo.total).toBe(1);
    expect(res.corpo.linhas[0]).toMatchObject({ leadId: 'a', nome: 'Bruna Costa', etapaN: 3, proxima: { nome: 'Ligação de Ana' } });
    const json = JSON.stringify(res.corpo);
    expect(json).not.toContain('12345678900');
    expect(json).not.toContain('51999990000');
  });

  it('sem login, sem a permissão ou fora da Gestão, nada', async () => {
    const db = banco();
    verifyRequest.mockResolvedValueOnce(null);
    let res = resposta();
    await handleMensagensReguas(pedido({ action: 'mensagens-reguas-leads' }), res, db, () => AGORA);
    expect(res.statusCode).toBe(401);
    podeNoServidor.mockResolvedValueOnce({ membro: { id: 'p1', role: 'professor' } });
    res = resposta();
    await handleMensagensReguas(pedido({ action: 'mensagens-reguas-tirar', leadId: 'a' }), res, db, () => AGORA);
    expect(res.statusCode).toBe(403);
    lerAcademia.mockResolvedValueOnce({ modules: [] });
    res = resposta();
    await handleMensagensReguas(pedido({ action: 'mensagens-reguas-leads' }), res, db, () => AGORA);
    expect(res.corpo.error).toBe('so_gestao');
    expect(db.tirados).toEqual([]);
  });

  it('Tirar da régua: para com o motivo tirado e o nome de quem tirou; de novo, 409', async () => {
    const db = banco();
    let res = resposta();
    await handleMensagensReguas(pedido({ action: 'mensagens-reguas-tirar', leadId: 'a' }), res, db, () => AGORA);
    expect(res.statusCode).toBe(200);
    expect(db.estados.get('a')).toMatchObject({ status: 'parou', motivo: 'tirado', tiradoPorNome: 'Johnny Chaves', paradaEm: AGORA });
    res = resposta();
    await handleMensagensReguas(pedido({ action: 'mensagens-reguas-tirar', leadId: 'a' }), res, db, () => AGORA);
    expect(res.statusCode).toBe(409);
    res = resposta();
    await handleMensagensReguas(pedido({ action: 'mensagens-reguas-tirar', leadId: '../x' }), res, db, () => AGORA);
    expect(res.statusCode).toBe(400);
  });

  it('limite por pessoa e ação desconhecida', async () => {
    checkRateLimit.mockResolvedValueOnce({ ok: false });
    let res = resposta();
    await handleMensagensReguas(pedido({ action: 'mensagens-reguas-leads' }), res, banco(), () => AGORA);
    expect(res.statusCode).toBe(429);
    res = resposta();
    await handleMensagensReguas(pedido({ action: 'mensagens-reguas-x' }), res, banco(), () => AGORA);
    expect(res.statusCode).toBe(400);
  });
});
