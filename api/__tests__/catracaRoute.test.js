import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A rota inteira, com o Firestore trocado por um banco em memória (ver
// _catracaBanco.js, que lista o que ele imita e o que não).
const ctx = vi.hoisted(() => ({ banco: null, bucket: null, auth: null, admin: false, limite: { ok: true, chamadas: [] }, erros: [] }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminBucket: () => ctx.bucket, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async (e) => { ctx.erros.push(e); } }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => ctx.admin }));
// Quem cuida das conexões: o gestor (ctx.admin) ou a cópia do perfil com a
// permissão (ctx.permissoes, perfis de acesso, PR 4c).
vi.mock('../_perfis.js', () => ({
  podeNoServidor: async (_t, _uid, p) => ({ pode: ctx.admin || (ctx.permissoes || []).includes(p), gestor: ctx.admin, membro: null }),
}));
vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (chave) => {
    ctx.limite.chamadas.push(chave);
    return ctx.limite.ok ? { ok: true } : { ok: false, retryAfterMs: 1000 };
  },
}));

const { handleCatraca } = await import('../_catraca.js');
const { generateCatracaKey, verifyCatracaKey } = await import('../_catracaKey.js');
const { generateZapKey } = await import('../_zapAuth.js');
const { hashDoCpf, hashDoNome } = await import('../_catracaVinculo.js');
const { hojeEmBrasilia: hojeDaRota } = await import('../../src/lib/faltosos/dias.js');

// O Storage do Admin SDK, só no que as fotos usam: file(caminho).save e .delete.
function criarBucket() {
  const arquivos = new Map();
  return {
    name: 'crm-teste.appspot.com',
    arquivos,
    file: (caminho) => ({
      save: async (bytes, opcoes) => { arquivos.set(caminho, { bytes, opcoes }); },
      delete: async ({ ignoreNotFound } = {}) => {
        if (!arquivos.has(caminho) && !ignoreNotFound) throw Object.assign(new Error('No such object'), { code: 404 });
        arquivos.delete(caminho);
      },
    }),
  };
}

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCatracaKey();

const tenant = (extra = {}) => ({
  status: 'active', modules: ['faltosos'],
  integrations: { catraca: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } },
  ...extra,
});

// Chama o roteador como a Vercel chamaria, e devolve { status, corpo }.
async function chamar(action, corpo = {}, { chave = CHAVE, tenantId = ACAD } = {}) {
  const req = { method: 'POST', headers: chave ? { 'x-catraca-key': chave } : {}, body: { action, tenant: tenantId, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCatraca(req, res);
  return saida;
}

beforeEach(() => {
  ctx.banco.limpar();
  ctx.auth = null;
  ctx.admin = false;
  ctx.permissoes = [];
  ctx.limite = { ok: true, chamadas: [] };
  ctx.erros = [];
  ctx.banco.semear('tenants/acad', tenant());
  ctx.bucket = criarBucket();
  // Segunda, 30/11/2026, meio-dia em Brasília.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-30T15:00:00Z'));
});
afterEach(() => { vi.useRealTimers(); });

describe('autenticação pela chave', () => {
  const corpoStatus = { versao: '0.1.0' };

  it('sem chave ou sem academia: 401', async () => {
    expect((await chamar('catraca-status', corpoStatus, { chave: null })).status).toBe(401);
    expect((await chamar('catraca-status', corpoStatus, { tenantId: null })).status).toBe(401);
  });

  it('chave errada, chave do Zap e academia que não existe respondem igual: 401', async () => {
    const errada = await chamar('catraca-status', corpoStatus, { chave: generateCatracaKey().key });
    const doZap = await chamar('catraca-status', corpoStatus, { chave: generateZapKey().key });
    const semAcademia = await chamar('catraca-status', corpoStatus, { tenantId: 'outra' });
    for (const r of [errada, doZap, semAcademia]) expect(r).toEqual({ status: 401, corpo: { error: 'credencial_invalida', message: 'Credencial inválida.' } });
  });

  it('identificador fora do formato nem chega ao banco', async () => {
    const r = await chamar('catraca-status', corpoStatus, { tenantId: 'a/b' });
    expect(r.status).toBe(401);
    expect(ctx.banco.gravacoes).toHaveLength(0);
  });

  it('chave revogada: 401', async () => {
    ctx.banco.semear('tenants/acad', tenant({ integrations: { catraca: { keyHash, revokedAt: new Date() } } }));
    expect((await chamar('catraca-status', corpoStatus)).status).toBe(401);
  });

  it('academia suspensa: 403 academia_bloqueada', async () => {
    ctx.banco.semear('tenants/acad', tenant({ status: 'suspended' }));
    const r = await chamar('catraca-status', corpoStatus);
    expect(r.status).toBe(403);
    expect(r.corpo.error).toBe('academia_bloqueada');
  });

  it('sem o Stronix 2.0 ligado: 403 modulo_desligado', async () => {
    ctx.banco.semear('tenants/acad', tenant({ modules: [] }));
    const r = await chamar('catraca-status', corpoStatus);
    expect(r.status).toBe(403);
    expect(r.corpo.error).toBe('modulo_desligado');
  });

  it('ação desconhecida: 400', async () => {
    const r = await chamar('catraca-xyz');
    expect(r.status).toBe(400);
  });
});

describe('catraca-status', () => {
  const sinal = (extra = {}) => ({ versao: '0.1.0', ultimaPassagem: '2026-11-30T14:55:00.000Z', naoEntendidas: 2, formatoMudou: false, ...extra });

  it('grava o sinal do programa e devolve a chave da foto facial', async () => {
    const r = await chamar('catraca-status', sinal());
    expect(r).toEqual({ status: 200, corpo: { ok: true, usarFotoFacial: true } });
    const c = ctx.banco.ler('tenants/acad').integrations.catraca;
    expect(c).toMatchObject({ version: '0.1.0', unparsed: 2, formatChanged: false, keyHash });
    expect(c.lastSeenAt).toBeInstanceOf(Date);
    expect(c.lastPassAt).toEqual(new Date('2026-11-30T14:55:00.000Z'));
  });

  it('sem última passagem, não apaga a que já estava', async () => {
    await chamar('catraca-status', sinal());
    await chamar('catraca-status', sinal({ ultimaPassagem: null }));
    expect(ctx.banco.ler('tenants/acad').integrations.catraca.lastPassAt).toEqual(new Date('2026-11-30T14:55:00.000Z'));
  });

  it('formatoMudou verdadeiro fica gravado, e passagem no futuro é ignorada', async () => {
    await chamar('catraca-status', sinal({ formatoMudou: true, ultimaPassagem: '2030-01-01T00:00:00.000Z' }));
    const c = ctx.banco.ler('tenants/acad').integrations.catraca;
    expect(c.formatChanged).toBe(true);
    expect(c.lastPassAt).toBeUndefined();
  });

  it('devolve usarFotoFacial falso quando a academia desligou', async () => {
    ctx.banco.semear('tenants/acad', tenant({ integrations: { catraca: { keyHash, revokedAt: null, usarFotoFacial: false } } }));
    expect((await chamar('catraca-status', sinal())).corpo.usarFotoFacial).toBe(false);
  });

  it('versão e contagem fora do formato viram valores seguros', async () => {
    await chamar('catraca-status', { versao: 12, naoEntendidas: -3 });
    const c = ctx.banco.ler('tenants/acad').integrations.catraca;
    expect(c.version).toBeNull();
    expect(c.unparsed).toBe(0);
  });

  it('conta no limite por academia e responde 429 quando estoura', async () => {
    await chamar('catraca-status', sinal());
    expect(ctx.limite.chamadas).toContain('catraca-status:acad');
    ctx.limite.ok = false;
    expect((await chamar('catraca-status', sinal())).status).toBe(429);
  });
});

describe('catraca-vinculos e catraca-rotulos', () => {
  const lead = (id, name, cpfDigits = '') => ctx.banco.semear(A('stronix_leads', id), { name, cpfDigits });
  const cli = (idCliente, { cpf = null, nome = null, ativo = true } = {}) => ({
    idCliente, cpf: cpf && hashDoCpf(CHAVE, cpf), nome: nome && hashDoNome(CHAVE, nome), ativo,
  });
  const vinculo = (id) => ctx.banco.ler(A('stronix_catraca_vinculos', id));

  it('liga pelo CPF, grava o vínculo e devolve quem ficou ligado', async () => {
    lead('l1', 'Ana Souza', '52998224725');
    lead('l2', 'Bia Lima', '11144477735');
    const r = await chamar('catraca-vinculos', { clientes: [cli(10, { cpf: '52998224725' })] });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ ok: true, vinculados: [10], semVinculo: [], conflitos: [], gravados: 1 });
    expect(vinculo(10)).toMatchObject({ idCliente: 10, leadId: 'l1', por: 'cpf', ativo: true, semVinculo: false, conflito: false });
  });

  it('o mesmo pedido de novo não grava nada', async () => {
    lead('l1', 'Ana Souza', '52998224725');
    const corpo = { clientes: [cli(10, { cpf: '52998224725' })] };
    await chamar('catraca-vinculos', corpo);
    const antes = ctx.banco.gravacoes.length;
    const r = await chamar('catraca-vinculos', corpo);
    expect(r.corpo.gravados).toBe(0);
    expect(ctx.banco.gravacoes.length).toBe(antes);
  });

  it('quem não casa e tem contrato valendo vai para a lista, e o rótulo guarda o nome só dele', async () => {
    lead('l1', 'Ana Souza', '52998224725');
    const r = await chamar('catraca-vinculos', {
      clientes: [cli(10, { cpf: '52998224725' }), cli(20, { cpf: '11144477735' }), cli(30, { cpf: '22233344405', ativo: false })],
    });
    expect(r.corpo.semVinculo).toEqual([20]);
    expect(vinculo(20)).toMatchObject({ leadId: null, semVinculo: true, ativo: true });
    expect(vinculo(30)).toBeUndefined();

    const rot = await chamar('catraca-rotulos', { rotulos: [{ idCliente: 20, nome: 'Carlos  Teste' }, { idCliente: 10, nome: 'Ana Souza' }, { idCliente: 99, nome: 'Fulano' }] });
    expect(rot.corpo).toEqual({ ok: true, guardados: 1 });
    expect(vinculo(20).nome).toBe('Carlos Teste');
    expect(vinculo(10).nome).toBeUndefined();
  });

  it('o nome em claro sai quando o vínculo automático liga o cliente ou ele deixa de ser ativo', async () => {
    ctx.banco.semear(A('stronix_catraca_vinculos', 10), { idCliente: 10, leadId: null, por: null, ativo: true, semVinculo: true, conflito: false, nome: 'Ana Souza' });
    ctx.banco.semear(A('stronix_catraca_vinculos', 20), { idCliente: 20, leadId: null, por: null, ativo: true, semVinculo: true, conflito: false, nome: 'Carlos Teste' });
    ctx.banco.semear(A('stronix_catraca_vinculos', 30), { idCliente: 30, leadId: null, por: null, ativo: true, semVinculo: true, conflito: false, nome: 'Bia Lima' });
    lead('l1', 'Ana Souza', '52998224725');
    await chamar('catraca-vinculos', {
      clientes: [cli(10, { cpf: '52998224725' }), cli(20, { cpf: '11144477735', ativo: false }), cli(30, { cpf: '22233344405' })],
    });
    expect(vinculo(10)).toMatchObject({ leadId: 'l1', semVinculo: false });
    expect(vinculo(10)).not.toHaveProperty('nome');
    expect(vinculo(20)).toMatchObject({ leadId: null, ativo: false, semVinculo: false });
    expect(vinculo(20)).not.toHaveProperty('nome');
    expect(vinculo(30)).toMatchObject({ semVinculo: true, nome: 'Bia Lima' });
  });

  it('conflito de CPF entra na lista com a marca de conflito', async () => {
    lead('l1', 'Ana Souza', '52998224725');
    const r = await chamar('catraca-vinculos', { clientes: [cli(10, { cpf: '52998224725' }), cli(11, { cpf: '52998224725' })] });
    expect(r.corpo.vinculados).toEqual([]);
    expect(r.corpo.conflitos.sort()).toEqual([10, 11]);
    expect(vinculo(10)).toMatchObject({ leadId: null, semVinculo: true, conflito: true, motivo: 'cpf-nextfit' });
  });

  it('CPF repetido na Next Fit liga o cadastro com contrato e deixa o outro em conflito', async () => {
    lead('l1', 'Ana Souza', '52998224725');
    ctx.banco.semear(A('stronix_catraca_vinculos', 10), { idCliente: 10, leadId: null, por: null, ativo: true, semVinculo: true, conflito: true, nome: 'Ana Souza' });
    const r = await chamar('catraca-vinculos', { clientes: [cli(10, { cpf: '52998224725' }), cli(11, { cpf: '52998224725', ativo: false })] });
    expect(r.corpo.vinculados).toEqual([10]);
    expect(r.corpo.conflitos).toEqual([11]);
    expect(vinculo(10)).toMatchObject({ leadId: 'l1', por: 'cpf', semVinculo: false, conflito: false, motivo: null });
    expect(vinculo(10)).not.toHaveProperty('nome');
    expect(vinculo(11)).toMatchObject({ leadId: null, semVinculo: false, conflito: true, motivo: 'cpf-nextfit' });
  });

  it('o vínculo manual nunca é sobrescrito, nem o desligamento manual', async () => {
    lead('l1', 'Ana Souza', '52998224725');
    lead('l2', 'Bia Lima');
    ctx.banco.semear(A('stronix_catraca_vinculos', 10), { idCliente: 10, leadId: 'l2', por: 'manual', ativo: true, semVinculo: false, conflito: false });
    ctx.banco.semear(A('stronix_catraca_vinculos', 11), { idCliente: 11, leadId: null, por: 'manual', ativo: true, semVinculo: false, conflito: false });
    const r = await chamar('catraca-vinculos', { clientes: [cli(10, { cpf: '52998224725' }), cli(11, { cpf: '52998224725' })] });
    expect(r.corpo.vinculados).toEqual([10]);
    expect(vinculo(10).leadId).toBe('l2');
    expect(vinculo(11).leadId).toBeNull();
    expect(vinculo(11).por).toBe('manual');
  });

  it('um vínculo automático que deixou de casar volta a não ter aluno', async () => {
    ctx.banco.semear(A('stronix_catraca_vinculos', 10), { idCliente: 10, leadId: 'l1', por: 'cpf', ativo: true, semVinculo: false, conflito: false });
    const r = await chamar('catraca-vinculos', { clientes: [cli(10, { cpf: '52998224725' })] });
    expect(r.corpo.semVinculo).toEqual([10]);
    expect(vinculo(10)).toMatchObject({ leadId: null, por: null, semVinculo: true });
  });

  it('pedido fora do formato: 400 com o campo, e nada é lido nem gravado', async () => {
    const r = await chamar('catraca-vinculos', { clientes: [{ idCliente: 1, cpf: '52998224725', nome: null, ativo: true }] });
    expect(r.status).toBe(400);
    expect(r.corpo).toMatchObject({ error: 'dados_invalidos', field: 'clientes' });
    expect((await chamar('catraca-rotulos', { rotulos: [] })).corpo.field).toBe('rotulos');
  });

  it('usa os limites próprios de cada ação', async () => {
    await chamar('catraca-vinculos', { clientes: [cli(10, { cpf: '52998224725' })] });
    await chamar('catraca-rotulos', { rotulos: [{ idCliente: 10, nome: 'Ana' }] });
    expect(ctx.limite.chamadas).toEqual(['catraca-vinculos:acad', 'catraca-rotulos:acad']);
  });
});

describe('catraca-presencas', () => {
  const semearAluno = () => {
    ctx.banco.semear(A('stronix_catraca_vinculos', 7), { idCliente: 7, leadId: 'l1', por: 'cpf', ativo: true, semVinculo: false, conflito: false });
    ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Ana Teste', consultantId: 'c1', consultantAuthUid: 'u1' });
  };
  const passagem = (extra = {}) => ({ idCliente: 7, dia: '2026-11-29', hora: '07:04', ...extra });
  const mes = () => ctx.banco.ler(A('stronix_presencas', 'l1_2026-11'));
  const contagens = (dia) => ctx.banco.ler('tenants/acad').integrations.catraca.contagens?.[dia];
  const lead = () => ctx.banco.ler(A('stronix_leads', 'l1'));

  it('grava o resumo da presença no lead junto com o dia', async () => {
    semearAluno();
    await chamar('catraca-presencas', { passagens: [passagem({ dia: '2026-11-28', hora: '18:40' }), passagem()] });
    expect(lead().presenca).toEqual({ ultimoDia: '2026-11-29', ultimaHora: '07:04', dias: ['2026-11-28', '2026-11-29'] });
    expect(lead().name).toBe('Ana Teste');
  });

  it('passagem que não muda o resumo não regrava o lead', async () => {
    semearAluno();
    await chamar('catraca-presencas', { passagens: [passagem()] });
    const antes = ctx.banco.gravacoesEm(A('stronix_leads', 'l1'));
    await chamar('catraca-presencas', { passagens: [passagem({ hora: '09:00' })] });
    expect(lead().presenca.ultimaHora).toBe('07:04');
    expect(ctx.banco.gravacoesEm(A('stronix_leads', 'l1'))).toBe(antes);
  });

  it('grava o dia da presença no formato da importação e conta a pessoa', async () => {
    semearAluno();
    const r = await chamar('catraca-presencas', { passagens: [passagem()] });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ ok: true, gravadas: 1, jaExistiam: 0, voltaram: 0, semVinculo: 0, ignoradas: [] });
    expect(mes()).toEqual({ leadId: 'l1', mes: '2026-11', dias: { '2026-11-29': { hora: '07:04', origens: ['catraca'], modalidades: [] } } });
    expect(contagens('2026-11-29')).toEqual({ pessoas: 1 });
  });

  it('a mesma passagem de novo não grava nem conta outra vez', async () => {
    semearAluno();
    await chamar('catraca-presencas', { passagens: [passagem()] });
    const r = await chamar('catraca-presencas', { passagens: [passagem()] });
    expect(r.corpo).toEqual({ ok: true, gravadas: 0, jaExistiam: 1, voltaram: 0, semVinculo: 0, ignoradas: [] });
    expect(contagens('2026-11-29')).toEqual({ pessoas: 1 });
  });

  it('soma a catraca ao dia que a agenda já tinha, sem perder a modalidade', async () => {
    semearAluno();
    ctx.banco.semear(A('stronix_presencas', 'l1_2026-11'), { leadId: 'l1', mes: '2026-11', dias: { '2026-11-29': { hora: '09:00', origens: ['agenda'], modalidades: ['Funcional'] } } });
    await chamar('catraca-presencas', { passagens: [passagem()] });
    expect(mes().dias['2026-11-29']).toEqual({ hora: '07:04', origens: ['agenda', 'catraca'], modalidades: ['Funcional'] });
  });

  it('passagem de quem não tem vínculo é descartada e contada', async () => {
    semearAluno();
    const r = await chamar('catraca-presencas', { passagens: [passagem(), passagem({ idCliente: 99 })] });
    expect(r.corpo).toMatchObject({ gravadas: 1, semVinculo: 1 });
    expect(contagens('2026-11-29')).toEqual({ pessoas: 1, semVinculo: 1 });
    expect(ctx.banco.listar('artifacts/acad/public/data/stronix_presencas')).toHaveLength(1);
  });

  it('aluno apagado depois do vínculo também conta como sem vínculo', async () => {
    ctx.banco.semear(A('stronix_catraca_vinculos', 7), { idCliente: 7, leadId: 'sumiu', por: 'cpf', ativo: true, semVinculo: false, conflito: false });
    const r = await chamar('catraca-presencas', { passagens: [passagem()] });
    expect(r.corpo).toMatchObject({ gravadas: 0, semVinculo: 1 });
    expect(ctx.banco.listar('artifacts/acad/public/data/stronix_presencas')).toHaveLength(0);
  });

  it('aluno apagado solta o vínculo, manual ou automático, como automático e mantendo o ativo', async () => {
    ctx.banco.semear(A('stronix_catraca_vinculos', 7), { idCliente: 7, leadId: 'sumiu', por: 'manual', ativo: true, semVinculo: false, conflito: false });
    ctx.banco.semear(A('stronix_catraca_vinculos', 8), { idCliente: 8, leadId: 'sumiu2', por: 'cpf', ativo: false, semVinculo: false, conflito: true });
    const r = await chamar('catraca-presencas', { passagens: [passagem(), passagem({ idCliente: 8 })] });
    expect(r.corpo).toMatchObject({ gravadas: 0, semVinculo: 2 });
    expect(ctx.banco.ler(A('stronix_catraca_vinculos', 7))).toMatchObject({ leadId: null, por: null, conflito: false, ativo: true, semVinculo: true });
    expect(ctx.banco.ler(A('stronix_catraca_vinculos', 8))).toMatchObject({ leadId: null, por: null, conflito: false, ativo: false, semVinculo: false });
  });

  it('aluno apagado: solta todos os vínculos dele, menos o que outra gravação ligou a outro aluno no meio', async () => {
    ctx.banco.semear(A('stronix_catraca_vinculos', 7), { idCliente: 7, leadId: 'sumiu', por: 'manual', ativo: true, semVinculo: false, conflito: false });
    ctx.banco.semear(A('stronix_catraca_vinculos', 17), { idCliente: 17, leadId: 'sumiu', por: 'cpf', ativo: true, semVinculo: false, conflito: false });
    ctx.banco.semear(A('stronix_leads', 'l2'), { name: 'Bia' });
    // Depois da primeira leitura do vínculo 7, o gestor o liga a outro aluno.
    ctx.banco.depoisDeLer(A('stronix_catraca_vinculos', 7), () => {
      ctx.banco.semear(A('stronix_catraca_vinculos', 7), { idCliente: 7, leadId: 'l2', por: 'manual', ativo: true, semVinculo: false, conflito: false });
    });
    await chamar('catraca-presencas', { passagens: [passagem(), passagem({ idCliente: 17 })] });
    expect(ctx.banco.ler(A('stronix_catraca_vinculos', 7))).toMatchObject({ leadId: 'l2', por: 'manual' });
    expect(ctx.banco.ler(A('stronix_catraca_vinculos', 17))).toMatchObject({ leadId: null, por: null, semVinculo: true });
  });

  it('o vínculo manual solto volta a ser automático no catraca-vinculos seguinte', async () => {
    const cpf = '52998224725';
    const cli = { idCliente: 7, cpf: hashDoCpf(CHAVE, cpf), nome: null, ativo: true };
    ctx.banco.semear(A('stronix_catraca_vinculos', 7), { idCliente: 7, leadId: 'sumiu', por: 'manual', ativo: true, semVinculo: false, conflito: false });
    await chamar('catraca-presencas', { passagens: [passagem()] });
    // Sem aluno com o CPF: volta na lista dos sem vínculo, para o programa mandar o rótulo.
    expect((await chamar('catraca-vinculos', { clientes: [cli] })).corpo.semVinculo).toEqual([7]);
    ctx.banco.semear(A('stronix_leads', 'l9'), { name: 'Ana Nova', cpfDigits: cpf });
    const r = await chamar('catraca-vinculos', { clientes: [cli] });
    expect(r.corpo.vinculados).toEqual([7]);
    expect(ctx.banco.ler(A('stronix_catraca_vinculos', 7))).toMatchObject({ leadId: 'l9', por: 'cpf', semVinculo: false });
  });

  it('sem vínculo conta uma vez por cliente e dia no pedido', async () => {
    const r = await chamar('catraca-presencas', { passagens: [passagem({ idCliente: 99 }), passagem({ idCliente: 99, hora: '12:00' }), passagem({ idCliente: 99, hora: '18:30' })] });
    expect(r.corpo.semVinculo).toBe(3);
    expect(contagens('2026-11-29')).toEqual({ semVinculo: 1 });
  });

  it('hora menor de quem já tinha a catraca no dia grava a hora, mas não conta a pessoa de novo', async () => {
    semearAluno();
    await chamar('catraca-presencas', { passagens: [passagem({ hora: '09:00' })] });
    const r = await chamar('catraca-presencas', { passagens: [passagem({ hora: '07:04' })] });
    expect(r.corpo.gravadas).toBe(1);
    expect(mes().dias['2026-11-29'].hora).toBe('07:04');
    expect(contagens('2026-11-29')).toEqual({ pessoas: 1 });
  });

  it('a catraca num dia que só a agenda tinha conta a pessoa', async () => {
    semearAluno();
    ctx.banco.semear(A('stronix_presencas', 'l1_2026-11'), { leadId: 'l1', mes: '2026-11', dias: { '2026-11-29': { hora: '06:00', origens: ['agenda'], modalidades: [] } } });
    await chamar('catraca-presencas', { passagens: [passagem(), passagem({ hora: '08:00' })] });
    expect(contagens('2026-11-29')).toEqual({ pessoas: 1 });
  });

  it('grava 45 alunos em grupos que andam juntos, até 20 de cada vez, e soma as contagens uma vez', async () => {
    const passagens = [];
    for (let i = 1; i <= 45; i += 1) {
      ctx.banco.semear(A('stronix_catraca_vinculos', i), { idCliente: i, leadId: `l${i}`, por: 'cpf', ativo: true, semVinculo: false, conflito: false });
      ctx.banco.semear(A('stronix_leads', `l${i}`), { name: `Aluno ${i}` });
      passagens.push({ idCliente: i, dia: '2026-11-29', hora: '07:04' });
    }
    const r = await chamar('catraca-presencas', { passagens });
    expect(r.corpo).toMatchObject({ gravadas: 45, semVinculo: 0 });
    expect(ctx.banco.listar('artifacts/acad/public/data/stronix_presencas')).toHaveLength(45);
    expect(ctx.banco.transacoes.maximo).toBeGreaterThan(1);
    expect(ctx.banco.transacoes.maximo).toBeLessThanOrEqual(20);
    expect(ctx.banco.gravacoes.filter((g) => g.caminho === 'tenants/acad')).toHaveLength(1);
    expect(contagens('2026-11-29')).toEqual({ pessoas: 45 });
  });

  it('uma transação que falha não perde as contagens dos outros alunos, e a resposta é erro', async () => {
    semearAluno();
    ctx.banco.semear(A('stronix_catraca_vinculos', 8), { idCliente: 8, leadId: 'l2', por: 'cpf', ativo: true, semVinculo: false, conflito: false });
    ctx.banco.semear(A('stronix_leads', 'l2'), { name: 'Bia' });
    ctx.banco.depoisDeLer(A('stronix_leads', 'l2'), () => { throw Object.assign(new Error('falhou'), { code: 'aborted' }); });
    await expect(chamar('catraca-presencas', { passagens: [passagem(), passagem({ idCliente: 8 }), passagem({ idCliente: 99 })] }))
      .rejects.toThrow('zap catraca-presencas falhou (aborted)');
    expect(contagens('2026-11-29')).toEqual({ pessoas: 1, semVinculo: 1 });
    expect(mes().dias).toHaveProperty('2026-11-29');
  });

  describe('a volta do aluno faltoso', () => {
    const faltando = () => ({
      leadId: 'l1', status: 'faltando', ultimaPresenca: '2026-11-13', inicioFalta: '2026-11-14', urgente: true, professorId: 'p1',
      tarefa: { status: 'pendente', inicioFalta: '2026-11-14', marco: 14 },
    });

    it('fecha o período como voltou, fecha a tarefa e grava a linha da ficha', async () => {
      semearAluno();
      ctx.banco.semear(A('stronix_faltosos', 'l1'), faltando());
      const r = await chamar('catraca-presencas', { passagens: [passagem()] });
      expect(r.corpo).toMatchObject({ gravadas: 1, voltaram: 1 });
      expect(ctx.banco.ler(A('stronix_faltosos', 'l1'))).toMatchObject({
        status: 'voltou', voltouEm: '2026-11-29', voltouEntre: null, ultimaPresenca: '2026-11-29', urgente: false,
        professorId: 'p1', atualizadoPor: 'catraca', tarefa: { status: 'voltou', marco: 14 },
      });
      const linha = ctx.banco.ler(A('stronix_interactions', 'volta_l1_2026-11-14'));
      expect(linha).toMatchObject({
        leadId: 'l1', type: 'presence_return', text: 'Voltou a treinar em 29/11', via: 'catraca', leadConsultantId: 'c1', consultantName: null,
      });
      expect(linha.createdAt).toBeInstanceOf(Date);
    });

    it('a segunda chamada não fecha de novo nem regrava a linha', async () => {
      semearAluno();
      ctx.banco.semear(A('stronix_faltosos', 'l1'), faltando());
      await chamar('catraca-presencas', { passagens: [passagem()] });
      const r = await chamar('catraca-presencas', { passagens: [passagem()] });
      expect(r.corpo).toMatchObject({ gravadas: 0, voltaram: 0 });
    });

    it('passagem de antes da última presença só grava o dia, sem voltar', async () => {
      semearAluno();
      ctx.banco.semear(A('stronix_faltosos', 'l1'), faltando());
      const r = await chamar('catraca-presencas', { passagens: [passagem({ dia: '2026-11-10' })] });
      expect(r.corpo).toMatchObject({ gravadas: 1, voltaram: 0 });
      expect(ctx.banco.ler(A('stronix_faltosos', 'l1')).status).toBe('faltando');
    });

    it('vários dias de uma vez: a volta é no primeiro dia depois da última presença', async () => {
      semearAluno();
      ctx.banco.semear(A('stronix_faltosos', 'l1'), faltando());
      await chamar('catraca-presencas', { passagens: [passagem({ dia: '2026-11-25' }), passagem({ dia: '2026-11-20', hora: '18:10' })] });
      expect(ctx.banco.ler(A('stronix_faltosos', 'l1'))).toMatchObject({ voltouEm: '2026-11-20', ultimaPresenca: '2026-11-25' });
    });

    it('meses diferentes no mesmo pedido gravam um documento por mês', async () => {
      semearAluno();
      await chamar('catraca-presencas', { passagens: [passagem({ dia: '2026-10-30' }), passagem({ dia: '2026-11-02' })] });
      expect(ctx.banco.ler(A('stronix_presencas', 'l1_2026-10')).dias).toHaveProperty('2026-10-30');
      expect(ctx.banco.ler(A('stronix_presencas', 'l1_2026-11')).dias).toHaveProperty('2026-11-02');
    });
  });

  it('lista vazia: 400 no campo passagens e nada gravado', async () => {
    semearAluno();
    const r = await chamar('catraca-presencas', { passagens: [] });
    expect(r.status).toBe(400);
    expect(r.corpo).toMatchObject({ error: 'dados_invalidos', field: 'passagens' });
    expect(ctx.banco.listar('artifacts/acad/public/data/stronix_presencas')).toHaveLength(0);
  });

  it('item fora do formato é pulado e devolvido em ignoradas, e os outros seguem', async () => {
    semearAluno();
    const r = await chamar('catraca-presencas', { passagens: [passagem({ dia: '2026-12-01' }), passagem(), passagem({ hora: '7h' })] });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({
      ok: true, gravadas: 1, jaExistiam: 0, voltaram: 0, semVinculo: 0,
      ignoradas: [{ indice: 0, motivo: 'dia' }, { indice: 2, motivo: 'hora' }],
    });
    expect(mes().dias).toHaveProperty('2026-11-29');
  });

  it('só itens ruins: 200 com tudo ignorado e nada lido nem gravado', async () => {
    semearAluno();
    const r = await chamar('catraca-presencas', { passagens: [passagem({ idCliente: -1 })] });
    expect(r.corpo).toEqual({ ok: true, gravadas: 0, jaExistiam: 0, voltaram: 0, semVinculo: 0, ignoradas: [{ indice: 0, motivo: 'idCliente' }] });
    expect(ctx.banco.gravacoes).toHaveLength(0);
  });

  it('usa o limite próprio das passagens', async () => {
    semearAluno();
    await chamar('catraca-presencas', { passagens: [passagem()] });
    expect(ctx.limite.chamadas).toContain('catraca-presencas:acad');
  });
});

describe('ações do gestor', () => {
  const comoGestor = () => { ctx.auth = { uid: 'u-admin', tenantId: 'acad', superAdmin: false }; ctx.admin = true; };
  const gestor = (action, corpo = {}) => chamar(action, corpo, { chave: null });
  const integracao = () => ctx.banco.ler('tenants/acad').integrations.catraca;

  it('sem login ou sem ser admin: 401 e 403', async () => {
    expect((await gestor('catraca-generate')).status).toBe(401);
    ctx.auth = { uid: 'u1', tenantId: 'acad' };
    expect((await gestor('catraca-generate')).status).toBe(403);
  });

  it('quem tem cfg.conexoes no perfil gera a chave sem ser gestor (PR 4c)', async () => {
    ctx.auth = { uid: 'u-coord', tenantId: 'acad', superAdmin: false };
    ctx.permissoes = ['cfg.conexoes'];
    expect((await gestor('catraca-generate')).status).toBe(200);
    ctx.permissoes = ['cfg.equipe'];
    expect((await gestor('catraca-generate')).status).toBe(403);
  });

  it('sem o Stronix 2.0: 403 modulo_desligado', async () => {
    comoGestor();
    ctx.banco.semear('tenants/acad', tenant({ modules: [] }));
    const r = await gestor('catraca-generate');
    expect(r.status).toBe(403);
    expect(r.corpo.error).toBe('modulo_desligado');
  });

  it('gerar devolve a chave uma vez, guarda só o hash e derruba a chave de antes', async () => {
    comoGestor();
    const r = await gestor('catraca-generate');
    expect(r.status).toBe(200);
    expect(r.corpo.key).toMatch(/^ctk_[0-9a-f]{48}$/);
    expect(r.corpo.keyPrefix).toBe(r.corpo.key.slice(0, 12));
    const c = integracao();
    expect(c.keyHash).not.toBe(keyHash);
    expect(verifyCatracaKey(r.corpo.key, c.keyHash)).toBe(true);
    expect(c.revokedAt).toBeNull();
    expect(JSON.stringify(ctx.banco.ler('tenants/acad'))).not.toContain(r.corpo.key);
    expect((await chamar('catraca-status', { versao: '1' }, { chave: CHAVE })).status).toBe(401);
    expect((await chamar('catraca-status', { versao: '1' }, { chave: r.corpo.key })).status).toBe(200);
  });

  it('a chave nova começa sem o sinal da anterior e mantém a configuração', async () => {
    comoGestor();
    ctx.banco.semear('tenants/acad', tenant({
      integrations: { catraca: {
        keyHash, revokedAt: null, lastSeenAt: new Date('2026-11-30T14:00:00Z'), lastPassAt: new Date('2026-11-30T13:59:00Z'),
        version: '0.1.0', formatChanged: true, unparsed: 9, usarFotoFacial: false,
        funcionamento: { dias: [1], de: '06:00', ate: '22:00' }, contagens: { '2026-11-29': { pessoas: 3 } },
      } },
    }));
    await gestor('catraca-generate');
    expect(integracao()).toMatchObject({
      lastSeenAt: null, lastPassAt: null, version: null, unparsed: 0, formatChanged: false,
      usarFotoFacial: false, funcionamento: { dias: [1], de: '06:00', ate: '22:00' }, contagens: { '2026-11-29': { pessoas: 3 } },
    });
  });

  it('revogar para de aceitar a chave', async () => {
    comoGestor();
    expect((await gestor('catraca-revoke')).corpo).toEqual({ ok: true });
    expect(integracao().revokedAt).toBeInstanceOf(Date);
    expect((await chamar('catraca-status', { versao: '1' })).status).toBe(401);
  });

  it('configurar grava a foto facial e o horário, e recusa o que está fora do formato', async () => {
    comoGestor();
    const ok = await gestor('catraca-config', { usarFotoFacial: false, funcionamento: { dias: [6, 1], de: '06:00', ate: '22:30' } });
    expect(ok.corpo).toEqual({ ok: true });
    expect(integracao()).toMatchObject({ usarFotoFacial: false, funcionamento: { dias: [1, 6], de: '06:00', ate: '22:30' }, keyHash });
    const ruim = await gestor('catraca-config', { funcionamento: { dias: [], de: '06:00', ate: '22:00' } });
    expect(ruim.status).toBe(400);
    expect(ruim.corpo).toMatchObject({ error: 'dados_invalidos', field: 'config' });
    expect((await gestor('catraca-config', {})).status).toBe(400);
  });

  describe('ligar à mão', () => {
    const semearLista = () => {
      comoGestor();
      ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Ana' });
      ctx.banco.semear(A('stronix_catraca_vinculos', 10), { idCliente: 10, leadId: null, por: null, ativo: true, semVinculo: true, conflito: false, nome: 'Ana Souza' });
    };
    const vinculo = () => ctx.banco.ler(A('stronix_catraca_vinculos', 10));

    it('liga o cliente ao aluno, tira da lista e marca como manual', async () => {
      semearLista();
      const r = await gestor('catraca-vincular', { idCliente: 10, leadId: 'l1' });
      expect(r.corpo).toEqual({ ok: true });
      expect(vinculo()).toMatchObject({ leadId: 'l1', por: 'manual', semVinculo: false, conflito: false });
      // O nome em claro só fica enquanto o cliente está sem vínculo.
      expect(vinculo()).not.toHaveProperty('nome');
    });

    it('desligar à mão apaga o nome em claro', async () => {
      semearLista();
      await gestor('catraca-vincular', { idCliente: 10, leadId: null });
      expect(vinculo()).toMatchObject({ leadId: null, por: 'manual', semVinculo: false });
      expect(vinculo()).not.toHaveProperty('nome');
    });

    it('desligar deixa sem aluno e fora da lista, ainda como manual', async () => {
      semearLista();
      await gestor('catraca-vincular', { idCliente: 10, leadId: 'l1' });
      await gestor('catraca-vincular', { idCliente: 10, leadId: null });
      expect(vinculo()).toMatchObject({ leadId: null, por: 'manual', semVinculo: false });
    });

    it('aluno que não existe e cliente desconhecido: 404', async () => {
      semearLista();
      expect((await gestor('catraca-vincular', { idCliente: 10, leadId: 'nao-existe' })).corpo.error).toBe('aluno_inexistente');
      const r = await gestor('catraca-vincular', { idCliente: 99, leadId: 'l1' });
      expect(r.status).toBe(404);
      expect(r.corpo.error).toBe('cliente_desconhecido');
    });

    it('pedido fora do formato: 400', async () => {
      semearLista();
      expect((await gestor('catraca-vincular', { idCliente: 'x', leadId: 'l1' })).status).toBe(400);
      expect((await gestor('catraca-vincular', { idCliente: 10, leadId: 'a/b' })).status).toBe(400);
    });

    it('leadId que não serve como id de documento: 400 no campo leadId', async () => {
      semearLista();
      for (const leadId of ['', '.', '..', '__x__', 'a'.repeat(1501), 'é'.repeat(751), 12]) {
        const r = await gestor('catraca-vincular', { idCliente: 10, leadId });
        expect(r.status).toBe(400);
        expect(r.corpo.field).toBe('leadId');
      }
      expect(vinculo().leadId).toBeNull();
      // __x sem os dois sublinhados no fim é um id válido (aqui só não existe).
      expect((await gestor('catraca-vincular', { idCliente: 10, leadId: '__x' })).corpo.error).toBe('aluno_inexistente');
    });
  });
});

describe('catraca-fotos', () => {
  const URL_FOTO = 'https://axabc123xyz.compat.objectstorage.sa-saopaulo-1.oraclecloud.com/nextfitprod/clientes/7/foto.jpg';
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const foto = (extra = {}) => ({ idCliente: 7, url: URL_FOTO, origem: 'perfil', ...extra });
  const lead = () => ctx.banco.ler(A('stronix_leads', 'l1'));
  const vinculo = (idCliente, leadId) => ctx.banco.semear(A('stronix_catraca_vinculos', idCliente), {
    idCliente, leadId, por: 'cpf', ativo: true, semVinculo: false, conflito: false,
  });
  const semear = (dadosDoLead = {}) => {
    vinculo(7, 'l1');
    ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Ana Teste', ...dadosDoLead });
  };
  const contagensDeHoje = () => ctx.banco.ler('tenants/acad').integrations.catraca.contagens?.[hojeDaRota()];
  let baixados;

  beforeEach(() => {
    vi.stubEnv('FIREBASE_STORAGE_BUCKET', 'crm-teste.appspot.com');
    baixados = [];
    vi.stubGlobal('fetch', vi.fn(async (url) => { baixados.push(url); return new Response(JPEG); }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('baixa, grava no objeto próprio e preenche a foto do aluno com a origem', async () => {
    semear();
    const r = await chamar('catraca-fotos', { fotos: [foto()] });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ ok: true, gravadas: 1, iguais: 0, puladas: 0, falharam: 0, resultados: [{ idCliente: 7, resultado: 'gravada' }] });
    const salvo = ctx.bucket.arquivos.get('tenants/acad/leads/l1/avatar-nextfit.jpg');
    expect(salvo.bytes).toEqual(JPEG);
    expect(salvo.opcoes).toMatchObject({ contentType: 'image/jpeg', resumable: false });
    const token = salvo.opcoes.metadata.metadata.firebaseStorageDownloadTokens;
    expect(lead()).toMatchObject({
      photoUrl: `https://firebasestorage.googleapis.com/v0/b/crm-teste.appspot.com/o/tenants%2Facad%2Fleads%2Fl1%2Favatar-nextfit.jpg?alt=media&token=${token}`,
      photoPath: 'tenants/acad/leads/l1/avatar-nextfit.jpg',
      photoSource: 'nextfit-perfil',
      photoSourceUrl: URL_FOTO,
    });
    expect(lead().photoUpdatedAt).toBeInstanceOf(Date);
    expect(contagensDeHoje()).toEqual({ fotosGravadas: 1 });
  });

  it('a mesma foto de novo é igual e não baixa nada', async () => {
    semear({ photoUrl: 'u', photoSource: 'nextfit-perfil', photoSourceUrl: URL_FOTO });
    const r = await chamar('catraca-fotos', { fotos: [foto()] });
    expect(r.corpo).toMatchObject({ gravadas: 0, iguais: 1, resultados: [{ idCliente: 7, resultado: 'igual' }] });
    expect(baixados).toEqual([]);
  });

  it('foto posta à mão nunca é trocada', async () => {
    semear({ photoUrl: 'manual-url', photoSource: 'manual' });
    const r = await chamar('catraca-fotos', { fotos: [foto()] });
    expect(r.corpo.resultados).toEqual([{ idCliente: 7, resultado: 'pulada', motivo: 'foto-manual' }]);
    expect(lead().photoUrl).toBe('manual-url');
    expect(contagensDeHoje()).toEqual({ fotosPuladas: 1 });
  });

  it('sem vínculo, endereço fora da lista e facial desligada são pulados, item a item', async () => {
    semear();
    ctx.banco.semear('tenants/acad', tenant({ integrations: { catraca: { keyHash, revokedAt: null, usarFotoFacial: false } } }));
    vinculo(8, 'l1');
    vinculo(9, 'l1');
    const r = await chamar('catraca-fotos', {
      fotos: [foto({ idCliente: 99 }), foto({ idCliente: 8, url: 'https://evil.com/nextfitprod/x.jpg' }), foto({ idCliente: 9, origem: 'facial' })],
    });
    expect(r.corpo.resultados).toEqual([
      { idCliente: 99, resultado: 'pulada', motivo: 'sem-vinculo' },
      { idCliente: 8, resultado: 'pulada', motivo: 'endereco' },
      { idCliente: 9, resultado: 'pulada', motivo: 'facial-desligada' },
    ]);
    expect(baixados).toEqual([]);
  });

  it('download que falha é contado como falha, e o resto do lote segue', async () => {
    semear();
    vinculo(8, 'l2');
    ctx.banco.semear(A('stronix_leads', 'l2'), { name: 'Bia Teste' });
    globalThis.fetch = vi.fn(async (url) => (url.includes('/7/') ? new Response('<html>') : new Response(JPEG)));
    const r = await chamar('catraca-fotos', { fotos: [foto(), foto({ idCliente: 8, url: URL_FOTO.replace('/7/', '/8/') })] });
    expect(r.corpo).toMatchObject({ gravadas: 1, falharam: 1 });
    expect(r.corpo.resultados[0]).toEqual({ idCliente: 7, resultado: 'falhou', motivo: 'nao-jpeg' });
    expect(lead().photoUrl).toBeUndefined();
  });

  it('erro do Storage numa foto vira falha do item, vai ao Sentry sem dado pessoal, e o lote responde 200', async () => {
    semear();
    vinculo(8, 'l2');
    ctx.banco.semear(A('stronix_leads', 'l2'), { name: 'Bia Teste' });
    const arquivo = ctx.bucket.file;
    ctx.bucket.file = (caminho) => (caminho.includes('/l1/')
      ? { save: async () => { throw Object.assign(new Error('Ana Teste falhou'), { code: 503 }); } }
      : arquivo(caminho));
    const r = await chamar('catraca-fotos', { fotos: [foto(), foto({ idCliente: 8, url: URL_FOTO.replace('/7/', '/8/') })] });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ gravadas: 1, falharam: 1 });
    expect(r.corpo.resultados[0]).toEqual({ idCliente: 7, resultado: 'falhou', motivo: 'erro' });
    expect(ctx.banco.ler(A('stronix_leads', 'l2')).photoSource).toBe('nextfit-perfil');
    expect(lead().photoUrl).toBeUndefined();
    expect(contagensDeHoje()).toEqual({ fotosGravadas: 1 });
    expect(ctx.erros).toHaveLength(1);
    expect(ctx.erros[0].message).toBe('zap catraca-fotos falhou (503)');
  });

  it('passado o prazo do lote, quem ainda não começou volta como falha por prazo', async () => {
    semear();
    vinculo(8, 'l2');
    ctx.banco.semear(A('stronix_leads', 'l2'), { name: 'Bia Teste' });
    // O primeiro download leva 21 s no relógio.
    globalThis.fetch = vi.fn(async () => { vi.setSystemTime(Date.now() + 21000); return new Response(JPEG); });
    const r = await chamar('catraca-fotos', { fotos: [foto(), foto({ idCliente: 8, url: URL_FOTO.replace('/7/', '/8/') })] });
    expect(r.status).toBe(200);
    expect(r.corpo.resultados).toEqual([
      { idCliente: 7, resultado: 'gravada' },
      { idCliente: 8, resultado: 'falhou', motivo: 'prazo' },
    ]);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('a foto facial desligada durante o download não é gravada', async () => {
    semear();
    globalThis.fetch = vi.fn(async () => {
      ctx.banco.semear('tenants/acad', tenant({ integrations: { catraca: { keyHash, revokedAt: null, usarFotoFacial: false } } }));
      return new Response(JPEG);
    });
    const r = await chamar('catraca-fotos', { fotos: [foto({ origem: 'facial' })] });
    expect(r.corpo.resultados).toEqual([{ idCliente: 7, resultado: 'pulada', motivo: 'facial-desligada' }]);
    expect(lead().photoUrl).toBeUndefined();
  });

  it('a foto posta à mão durante o download vence', async () => {
    semear();
    globalThis.fetch = vi.fn(async () => {
      ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Ana Teste', photoUrl: 'manual-url', photoSource: 'manual' });
      return new Response(JPEG);
    });
    const r = await chamar('catraca-fotos', { fotos: [foto()] });
    expect(r.corpo.resultados).toEqual([{ idCliente: 7, resultado: 'pulada', motivo: 'foto-manual' }]);
    expect(lead().photoUrl).toBe('manual-url');
  });

  it('sem o bucket configurado: 503, sem gravar nada', async () => {
    semear();
    vi.stubEnv('FIREBASE_STORAGE_BUCKET', '');
    const r = await chamar('catraca-fotos', { fotos: [foto()] });
    expect(r.status).toBe(503);
    expect(r.corpo.error).toBe('fotos_desligadas');
    expect(baixados).toEqual([]);
  });

  it('lote fora do formato: 400; e o limite por hora: 429', async () => {
    expect((await chamar('catraca-fotos', { fotos: [] })).status).toBe(400);
    ctx.limite.ok = false;
    expect((await chamar('catraca-fotos', { fotos: [foto()] })).status).toBe(429);
    expect(ctx.limite.chamadas).toContain('catraca-fotos:acad');
  });
});

describe('catraca-remover-fotos-faciais', () => {
  const caminho = (id) => `tenants/acad/leads/${id}/avatar-nextfit.jpg`;
  beforeEach(() => { vi.stubEnv('FIREBASE_STORAGE_BUCKET', 'crm-teste.appspot.com'); });
  afterEach(() => { vi.unstubAllEnvs(); });
  const gestorChama = () => {
    ctx.auth = { uid: 'g1', tenantId: 'acad' };
    ctx.admin = true;
    return chamar('catraca-remover-fotos-faciais', {}, { chave: null });
  };

  it('apaga só as fotos faciais (objeto e campos) e desliga a foto facial', async () => {
    ctx.banco.semear(A('stronix_leads', 'f1'), { photoUrl: 'u1', photoPath: caminho('f1'), photoSource: 'nextfit-facial', photoSourceUrl: 'x' });
    ctx.banco.semear(A('stronix_leads', 'p1'), { photoUrl: 'u2', photoPath: caminho('p1'), photoSource: 'nextfit-perfil', photoSourceUrl: 'y' });
    ctx.banco.semear(A('stronix_leads', 'm1'), { photoUrl: 'u3', photoPath: 'tenants/acad/leads/m1/avatar.jpg', photoSource: 'manual' });
    await ctx.bucket.file(caminho('f1')).save(Buffer.from([1]), {});
    await ctx.bucket.file(caminho('p1')).save(Buffer.from([1]), {});

    const r = await gestorChama();
    expect(r).toEqual({ status: 200, corpo: { ok: true, removidas: 1 } });
    expect(ctx.banco.ler(A('stronix_leads', 'f1'))).toMatchObject({ photoUrl: null, photoPath: null, photoSource: null, photoSourceUrl: null });
    expect(ctx.banco.ler(A('stronix_leads', 'p1')).photoSource).toBe('nextfit-perfil');
    expect(ctx.banco.ler(A('stronix_leads', 'm1')).photoSource).toBe('manual');
    expect(ctx.bucket.arquivos.has(caminho('f1'))).toBe(false);
    expect(ctx.bucket.arquivos.has(caminho('p1'))).toBe(true);
    expect(ctx.banco.ler('tenants/acad').integrations.catraca.usarFotoFacial).toBe(false);
  });

  it('photoPath fora do lugar da foto da catraca não é apagado, só os campos do aluno', async () => {
    const alheio = 'tenants/outra/leads/x1/avatar.jpg';
    ctx.banco.semear(A('stronix_leads', 'f1'), { photoUrl: 'u1', photoPath: alheio, photoSource: 'nextfit-facial' });
    await ctx.bucket.file(alheio).save(Buffer.from([1]), {});
    expect((await gestorChama()).corpo).toEqual({ ok: true, removidas: 1 });
    expect(ctx.bucket.arquivos.has(alheio)).toBe(true);
    expect(ctx.banco.ler(A('stronix_leads', 'f1'))).toMatchObject({ photoUrl: null, photoPath: null, photoSource: null });
  });

  it('foto posta à mão entre a consulta e a gravação não é zerada', async () => {
    ctx.banco.semear(A('stronix_leads', 'f1'), { photoUrl: 'u1', photoPath: caminho('f1'), photoSource: 'nextfit-facial' });
    await ctx.bucket.file(caminho('f1')).save(Buffer.from([1]), {});
    ctx.banco.depoisDeLer('artifacts/acad/public/data/stronix_leads', () => {
      ctx.banco.semear(A('stronix_leads', 'f1'), { photoUrl: 'manual-url', photoPath: 'tenants/acad/leads/f1/avatar.jpg', photoSource: 'manual' });
    });
    expect((await gestorChama()).corpo).toEqual({ ok: true, removidas: 0 });
    expect(ctx.banco.ler(A('stronix_leads', 'f1'))).toMatchObject({ photoUrl: 'manual-url', photoSource: 'manual' });
  });

  it('sem o bucket configurado: 503, sem desligar a foto facial', async () => {
    vi.stubEnv('FIREBASE_STORAGE_BUCKET', '');
    const r = await gestorChama();
    expect(r.status).toBe(503);
    expect(r.corpo.error).toBe('fotos_desligadas');
    expect(ctx.banco.ler('tenants/acad').integrations.catraca.usarFotoFacial).toBeUndefined();
  });

  it('objeto que já não existe no Storage não trava a remoção', async () => {
    ctx.banco.semear(A('stronix_leads', 'f1'), { photoUrl: 'u1', photoPath: caminho('f1'), photoSource: 'nextfit-facial' });
    expect((await gestorChama()).corpo).toEqual({ ok: true, removidas: 1 });
  });

  it('só o gestor: sem login, não vale', async () => {
    expect((await chamar('catraca-remover-fotos-faciais')).status).toBe(401);
  });
});
