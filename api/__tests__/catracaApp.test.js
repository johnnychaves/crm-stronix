import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// As ações do STRONIX Catraca (api/_catracaRecepcao.js), pela rota inteira, com
// o Firestore trocado pelo banco em memória.
const ctx = vi.hoisted(() => ({ banco: null, auth: null, admin: false, limite: { ok: true }, fetch: null }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminBucket: () => null, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => ctx.admin }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ pode: ctx.admin, gestor: ctx.admin, membro: null }) }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => (ctx.limite.ok ? { ok: true } : { ok: false, retryAfterMs: 1000 }) }));

const { handleCatraca } = await import('../_catraca.js');
const { generateCatracaKey } = await import('../_catracaKey.js');
const { generateAparelhoKey, aparelhoDaChave } = await import('../_catracaAparelhoKey.js');
const { gravarPassagensDoAluno } = await import('../_catracaPassagens.js');
const { juntarAlunos, juntarChegadas, pedidoDosAlunos } = await import('../../catraca/app/main/mudancas.js');
const { MOTIVOS_DE_LIBERACAO } = await import('../../src/lib/catracaLiberacao.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE_ANTIGA, keyHash: hashAntigo } = generateCatracaKey();

function aparelho(modo, extra = {}) {
  const { id, key, keyHash } = generateAparelhoKey();
  ctx.banco.semear(A('stronix_catraca_aparelhos', id), { nome: modo === 'recepcao' ? 'Recepção' : 'Sala dos professores', modo, keyHash, revogadoEm: null, ...extra });
  return { id, key };
}

async function chamar(action, corpo = {}, { chave = null } = {}) {
  const req = { method: 'POST', headers: chave ? { 'x-catraca-key': chave } : {}, body: { action, tenant: ACAD, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCatraca(req, res);
  return saida;
}

const dia = (iso) => new Date(`${iso}T15:00:00Z`);

beforeEach(() => {
  ctx.banco.limpar();
  ctx.auth = null;
  ctx.admin = false;
  ctx.limite = { ok: true };
  ctx.banco.semear('tenants/acad', {
    status: 'active', modules: ['faltosos'], displayName: 'STRONIX Academia',
    integrations: { catraca: { keyHash: hashAntigo, keyPrefix: CHAVE_ANTIGA.slice(0, 12), revokedAt: null } },
  });
  // Segunda, 14/12/2026, 10h em Brasília.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-14T13:00:00Z'));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('ligar um computador', () => {
  it('só quem cuida das conexões liga, e a chave cta_ sai uma vez com a academia', async () => {
    ctx.auth = { uid: 'g1', tenantId: ACAD };
    expect((await chamar('catraca-aparelho-ligar', { nome: 'Recepção', modo: 'recepcao' })).status).toBe(403);
    ctx.admin = true;
    const r = await chamar('catraca-aparelho-ligar', { nome: '  Recepção   1 ', modo: 'recepcao' });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ ok: true, tenant: ACAD, academia: 'STRONIX Academia', modo: 'recepcao', nome: 'Recepção 1' });
    const id = aparelhoDaChave(r.corpo.chave);
    expect(id).toBe(r.corpo.aparelhoId);
    const doc = ctx.banco.ler(A('stronix_catraca_aparelhos', id));
    expect(doc).toMatchObject({ nome: 'Recepção 1', modo: 'recepcao', criadoPor: 'g1', revogadoEm: null });
    expect(JSON.stringify(doc)).not.toContain(r.corpo.chave);
  });

  it('recusa nome vazio e uso fora da lista', async () => {
    ctx.auth = { uid: 'g1', tenantId: ACAD };
    ctx.admin = true;
    expect((await chamar('catraca-aparelho-ligar', { nome: '', modo: 'recepcao' })).corpo.field).toBe('nome');
    expect((await chamar('catraca-aparelho-ligar', { nome: 'PC', modo: 'catraca' })).corpo.field).toBe('modo');
  });

  it('desligar revoga só aquele computador', async () => {
    ctx.auth = { uid: 'g1', tenantId: ACAD };
    ctx.admin = true;
    const a = aparelho('impressao');
    const b = aparelho('recepcao');
    expect((await chamar('catraca-aparelho-desligar', { aparelhoId: a.id })).status).toBe(200);
    expect((await chamar('catraca-alunos', {}, { chave: a.key })).status).toBe(401);
    expect((await chamar('catraca-alunos', {}, { chave: b.key })).status).toBe(200);
    const lista = await chamar('catraca-aparelhos');
    expect(lista.corpo.aparelhos.map((x) => [x.nome, x.revogado])).toEqual([['Recepção', false], ['Sala dos professores', true]]);
    expect((await chamar('catraca-aparelho-desligar', { aparelhoId: 'ffffffffffffffff' })).status).toBe(404);
  });
});

describe('a chave de cada computador', () => {
  it('o "só impressão" não manda passagem nem liberação; a recepção e a chave antiga mandam', async () => {
    const imp = aparelho('impressao');
    const rec = aparelho('recepcao');
    const passagens = { passagens: [{ idCliente: 1, dia: '2026-12-14', hora: '07:00' }] };
    expect((await chamar('catraca-presencas', passagens, { chave: imp.key })).corpo.error).toBe('so_impressao');
    expect((await chamar('catraca-presencas', passagens, { chave: rec.key })).status).toBe(200);
    expect((await chamar('catraca-presencas', passagens, { chave: CHAVE_ANTIGA })).status).toBe(200);
  });

  it('chave de outro computador, com segredo trocado, não entra', async () => {
    const rec = aparelho('recepcao');
    const falsa = `${rec.key.slice(0, 21)}${'0'.repeat(48)}`;
    expect((await chamar('catraca-alunos', {}, { chave: falsa })).status).toBe(401);
  });

  it('o sinal de vida do computador fica no documento dele', async () => {
    const rec = aparelho('recepcao');
    expect((await chamar('catraca-status', { versao: '1.0.0' }, { chave: rec.key })).status).toBe(200);
    expect(ctx.banco.ler(A('stronix_catraca_aparelhos', rec.id))).toMatchObject({ versao: '1.0.0' });
    expect(ctx.banco.ler(A('stronix_catraca_aparelhos', rec.id)).vistoEm).toBeInstanceOf(Date);
  });
});

describe('catraca-alunos', () => {
  it('lista os clientes com situação, avisos pela configuração e os códigos da catraca, sem CPF nem telefone', async () => {
    const imp = aparelho('impressao');
    ctx.banco.semear(A('stronix_leads', 'l1'), {
      name: 'Bruna Lima', lifecycleBucket: 'cliente', cpfDigits: '12345678901', whatsapp: '51999999999', photoUrl: 'https://x/foto.jpg',
      currentPlanName: 'Musculação', currentContractStatus: 'ativo', currentContractStartsAt: dia('2026-01-01'), currentContractEndsAt: dia('2026-12-10'),
      presenca: { ultimoDia: '2026-12-13', ultimaHora: '07:40', dias: ['2026-12-13'] }, professorName: 'Rafa',
    });
    ctx.banco.semear(A('stronix_leads', 'l2'), {
      name: 'Ana Souza', lifecycleBucket: 'cliente', currentContractStatus: 'ativo', currentContractStartsAt: dia('2026-06-01'), currentContractEndsAt: dia('2027-06-01'),
    });
    ctx.banco.semear(A('stronix_leads', 'l3'), { name: 'Lead só', lifecycleBucket: 'lead' });
    ctx.banco.semear(A('stronix_catraca_vinculos', '101'), { leadId: 'l1' });
    ctx.banco.semear(A('stronix_titulos', 't1'), { leadId: 'l2', status: 'aberto', vencimento: '2026-12-01' });
    ctx.banco.semear(A('stronix_titulos', 't2'), { leadId: 'l2', status: 'pago', vencimento: '2026-11-01' });

    const r = await chamar('catraca-alunos', {}, { chave: imp.key });
    expect(r.status).toBe(200);
    expect(r.corpo.alunos.map((a) => a.nome)).toEqual(['Ana Souza', 'Bruna Lima']);
    const [ana, bruna] = r.corpo.alunos;
    expect(bruna).toEqual({
      leadId: 'l1', nome: 'Bruna Lima', foto: 'https://x/foto.jpg', plano: 'Musculação', situacao: 'vencido', venceEm: '2026-12-10',
      professor: 'Rafa', ultimaPresenca: { dia: '2026-12-13', hora: '07:40' }, idsCliente: [101],
      avisos: [{ tipo: 'vencido', texto: 'Contrato venceu em 10/12' }],
    });
    expect(ana.avisos).toEqual([{ tipo: 'parcela', texto: 'Parcela vencida há 13 dias' }]);
    expect(JSON.stringify(r.corpo)).not.toMatch(/12345678901|51999999999/);
  });

  it('com o bloqueio por inadimplência ligado, o devedor aparece bloqueado, e o liberado não', async () => {
    const imp = aparelho('impressao');
    const base = { lifecycleBucket: 'cliente', currentContractStatus: 'ativo', currentContractStartsAt: dia('2026-06-01'), currentContractEndsAt: dia('2027-06-01') };
    ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Ana', ...base });
    ctx.banco.semear(A('stronix_leads', 'l2'), { name: 'Bia', ...base, bloqueioLiberado: { ate: '2026-12-16' } });
    ctx.banco.semear(A('stronix_leads', 'l3'), { name: 'Caio', ...base });
    ['l1', 'l2'].forEach((leadId) => ctx.banco.semear(A('stronix_titulos', `t-${leadId}`), { leadId, status: 'aberto', vencimento: '2026-12-01' }));
    ctx.banco.semear(A('stronix_config', 'financeiro'), { bloqueio: { ligado: true, dias: 5 } });
    const textos = async () => (await chamar('catraca-alunos', {}, { chave: imp.key })).corpo.alunos.map((a) => a.avisos.map((x) => x.texto));
    const [ana, bia, caio] = await textos();
    expect(ana).toEqual(['Bloqueado: parcela vencida há 13 dias']);
    expect(bia).toEqual(['Parcela vencida há 13 dias']);
    expect(caio).toEqual([]);
    ctx.banco.semear(A('stronix_config', 'financeiro'), { bloqueio: { ligado: true, dias: 5, recepcao: false } });
    expect((await textos())[0]).toEqual(['Parcela vencida há 13 dias']);
  });
});

describe('catraca-chegadas', () => {
  it('quem passou hoje, do mais recente ao mais antigo', async () => {
    const imp = aparelho('impressao');
    ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Bruna', presenca: { ultimoDia: '2026-12-14', ultimaHora: '07:40' } });
    ctx.banco.semear(A('stronix_leads', 'l2'), { name: 'Ana', presenca: { ultimoDia: '2026-12-14', ultimaHora: '09:05' } });
    ctx.banco.semear(A('stronix_leads', 'l3'), { name: 'Caio', presenca: { ultimoDia: '2026-12-13', ultimaHora: '10:00' } });
    const r = await chamar('catraca-chegadas', {}, { chave: imp.key });
    expect(r.corpo.chegadas.map((c) => [c.nome, c.hora])).toEqual([['Ana', '09:05'], ['Bruna', '07:40']]);
  });
});

// Johnny, 24/12/2026: o programa baixava tudo a cada 10 minutos (e as chegadas do
// dia a cada 20 segundos), e as leituras do Firebase dispararam.
describe('só o que mudou desde a última vez', () => {
  const valendo = { lifecycleBucket: 'cliente', currentContractStatus: 'ativo', currentContractStartsAt: dia('2026-06-01'), currentContractEndsAt: dia('2027-06-01') };
  const hora = (iso) => vi.setSystemTime(new Date(`2026-12-14T${iso}:00Z`));
  const registro = (id, leadId) => ctx.banco.semear(A('stronix_registro', id), { leadId, em: new Date() });
  let imp;
  const pedir = async (corpo) => (await chamar('catraca-alunos', corpo, { chave: imp.key })).corpo;

  // O que o computador guarda depois de juntar a resposta, contra a lista inteira.
  async function conferir(guardada) {
    const r = await pedir(pedidoDosAlunos(guardada, new Date()));
    const lista = r.parcial ? juntarAlunos(guardada.alunos, r) : r.alunos;
    const inteira = await pedir({});
    expect(lista).toEqual(inteira.alunos);
    return { r, guardada: { ...r, alunos: lista } };
  }

  beforeEach(() => {
    imp = aparelho('impressao');
    ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Ana', ...valendo });
    ctx.banco.semear(A('stronix_leads', 'l2'), { name: 'Bia', ...valendo });
    ctx.banco.semear(A('stronix_leads', 'l3'), { name: 'Caio', ...valendo });
    ctx.banco.semear(A('stronix_catraca_vinculos', '101'), { leadId: 'l1', atualizadoEm: new Date('2026-12-01T12:00:00Z') });
  });

  it('nada mudou: não vai aluno nenhum', async () => {
    const antes = await pedir({});
    expect(antes.parcial).toBeUndefined();
    hora('13:10');
    const { r } = await conferir(antes);
    expect(r).toMatchObject({ parcial: true, alunos: [], removidos: [], vinculosMudados: [], presencas: [] });
  });

  it('contrato, parcela, cliente novo, vínculo trocado, ex-cliente e presença: a lista guardada fica igual à inteira', async () => {
    const antes = await pedir({});
    hora('13:08');
    ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Ana', ...valendo, currentContractStatus: 'trancado' });
    registro('r1', 'l1');
    ctx.banco.semear(A('stronix_titulos', 't1'), { leadId: 'l1', status: 'aberto', vencimento: '2026-12-01' });
    ctx.banco.semear(A('stronix_titulos', 't2'), { leadId: 'l1', status: 'aberto', vencimento: '2027-01-01' });
    ctx.banco.semear(A('stronix_titulos', 't3'), { leadId: 'l1', status: 'pago', vencimento: '2026-10-01' });
    ctx.banco.semear(A('stronix_leads', 'l4'), { name: 'Abel', ...valendo });
    registro('r2', 'l4');
    ctx.banco.semear(A('stronix_catraca_vinculos', '101'), { leadId: 'l2', atualizadoEm: new Date() });
    ctx.banco.semear(A('stronix_leads', 'l3'), { name: 'Caio', lifecycleBucket: 'lead' });
    registro('r3', 'l3');
    hora('13:10');
    const { r, guardada } = await conferir(antes);
    expect(r.parcial).toBe(true);
    expect(r.alunos.map((a) => a.nome).sort()).toEqual(['Abel', 'Ana', 'Bia']);
    expect(r.removidos).toEqual(['l3']);
    expect(guardada.alunos.map((a) => [a.nome, a.idsCliente])).toEqual([['Abel', []], ['Ana', []], ['Bia', [101]]]);

    hora('13:18');
    await gravarPassagensDoAluno({ tenantId: ACAD, leadId: 'l1', passagens: [{ dia: '2026-12-14', hora: '10:18', idCliente: 101 }], hoje: '2026-12-14' });
    hora('13:20');
    const depois = await conferir(guardada);
    expect(depois.r.alunos).toEqual([]);
    expect(depois.r.presencas).toEqual([{ leadId: 'l1', dia: '2026-12-14', hora: '10:18' }]);
  });

  it('o vínculo solto sai de quem o tinha', async () => {
    const antes = await pedir({});
    hora('13:08');
    ctx.banco.semear(A('stronix_catraca_vinculos', '101'), { leadId: null, atualizadoEm: new Date() });
    hora('13:10');
    const { guardada } = await conferir(antes);
    expect(guardada.alunos[0].idsCliente).toEqual([]);
  });

  it('a gravação que terminou logo depois da última resposta não se perde', async () => {
    const antes = await pedir({});
    ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Ana', ...valendo, currentContractStatus: 'trancado' });
    ctx.banco.semear(A('stronix_registro', 'r1'), { leadId: 'l1', em: new Date('2026-12-14T12:59:30Z') });
    hora('13:10');
    await conferir(antes);
  });

  it('o contrato que começa no meio do dia: o programa pede para rever quando a hora passa', async () => {
    ctx.banco.semear(A('stronix_leads', 'l2'), { name: 'Bia', ...valendo, currentContractStartsAt: new Date('2026-12-14T15:00:00Z') });
    const antes = await pedir({});
    const bia = antes.alunos.find((a) => a.leadId === 'l2');
    expect(bia.mudaEm).toBe('2026-12-14T15:00:00.000Z');
    expect(bia.avisos.map((a) => a.tipo)).toEqual(['semContrato']);
    expect(pedidoDosAlunos(antes, new Date()).rever).toEqual([]);
    hora('15:05');
    const { guardada } = await conferir(antes);
    const agora = guardada.alunos.find((a) => a.leadId === 'l2');
    expect(agora.avisos).toEqual([]);
    expect(agora.mudaEm).toBeUndefined();
  });

  it('vai a lista inteira na virada do dia, quando os avisos mudam e quando mudou gente demais', async () => {
    const antes = await pedir({});
    hora('13:10');
    ctx.banco.semear(A('stronix_config', 'financeiro'), { bloqueio: { ligado: true, dias: 2 } });
    const mudou = await pedir(pedidoDosAlunos(antes, new Date()));
    expect(mudou.parcial).toBeUndefined();
    expect(mudou.alunos).toHaveLength(3);
    for (let i = 0; i < 151; i += 1) registro(`x${i}`, `y${i}`);
    expect((await pedir(pedidoDosAlunos(mudou, new Date()))).parcial).toBeUndefined();
    vi.setSystemTime(new Date('2026-12-15T03:01:00Z'));
    expect((await pedir(pedidoDosAlunos(mudou, new Date()))).parcial).toBeUndefined();
  });

  it('um `desde` torto ou do futuro recebe a lista inteira', async () => {
    const { versao } = await pedir({});
    for (const desde of ['ontem', 5, null, '2026-12-14T13:05:00Z']) expect((await pedir({ desde, versao })).parcial).toBeUndefined();
  });

  it('chegadas: só quem entrou depois da última pergunta, e a passagem atrasada de outro dia fica de fora', async () => {
    const entrar = (leadId, d, h) => gravarPassagensDoAluno({ tenantId: ACAD, leadId, passagens: [{ dia: d, hora: h }], hoje: '2026-12-14' });
    const chegadas = async (corpo) => (await chamar('catraca-chegadas', corpo, { chave: imp.key })).corpo;
    await entrar('l1', '2026-12-14', '10:00');
    hora('13:01');
    const antes = await chegadas({});
    expect(antes.chegadas.map((c) => c.nome)).toEqual(['Ana']);
    hora('13:02');
    const vazio = await chegadas({ desde: antes.geradoEm });
    expect(vazio).toMatchObject({ parcial: true, chegadas: [] });
    await entrar('l2', '2026-12-14', '10:01');
    await entrar('l3', '2026-12-13', '18:00');
    hora('13:03');
    const depois = await chegadas({ desde: vazio.geradoEm });
    expect(depois.chegadas.map((c) => c.nome)).toEqual(['Bia']);
    expect(juntarChegadas(antes.chegadas, depois.chegadas)).toEqual((await chegadas({})).chegadas);
    vi.setSystemTime(new Date('2026-12-15T03:01:00Z'));
    expect(await chegadas({ desde: depois.geradoEm })).toMatchObject({ hoje: '2026-12-15', chegadas: [] });
  });
});

describe('catraca-liberacoes', () => {
  const lib = (extra = {}) => ({ id: 'lib-0000000000000001', leadId: 'l1', motivo: MOTIVOS_DE_LIBERACAO[0], porNome: 'Carla', em: '2026-12-14T12:50:00Z', abriu: true, ...extra });

  it('grava a liberação, a linha do Registro geral e a presença do dia; reenviar não duplica', async () => {
    const rec = aparelho('recepcao');
    ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Bruna Lima', lifecycleBucket: 'cliente' });
    const r = await chamar('catraca-liberacoes', { liberacoes: [lib()] }, { chave: rec.key });
    expect(r.corpo).toEqual({ ok: true, gravadas: 1, jaExistiam: 0, semAluno: 0 });
    expect(ctx.banco.ler(A('stronix_catraca_liberacoes', 'lib-0000000000000001'))).toMatchObject({
      leadId: 'l1', nome: 'Bruna Lima', motivo: MOTIVOS_DE_LIBERACAO[0], porNome: 'Carla', aparelhoNome: 'Recepção', abriu: true,
    });
    const registro = ctx.banco.listar(`artifacts/${ACAD}/public/data/stronix_registro`).map((k) => ctx.banco.ler(k));
    expect(registro).toHaveLength(1);
    expect(registro[0]).toMatchObject({
      tipo: 'catraca_liberada', categoria: 'acesso', leadId: 'l1', porNome: 'Carla', porAuthUid: null, origem: 'catraca', motivo: MOTIVOS_DE_LIBERACAO[0],
    });
    expect(registro[0].linhas).toEqual([{ rotulo: 'Hora', valor: '09:50' }, { rotulo: 'Computador', valor: 'Recepção' }]);
    expect(ctx.banco.ler(A('stronix_presencas', 'l1_2026-12')).dias['2026-12-14'].hora).toBe('09:50');
    expect(ctx.banco.ler(A('stronix_leads', 'l1')).presenca).toMatchObject({ ultimoDia: '2026-12-14', ultimaHora: '09:50' });

    const de_novo = await chamar('catraca-liberacoes', { liberacoes: [lib()] }, { chave: rec.key });
    expect(de_novo.corpo).toEqual({ ok: true, gravadas: 0, jaExistiam: 1, semAluno: 0 });
    expect(ctx.banco.listar(`artifacts/${ACAD}/public/data/stronix_registro`)).toHaveLength(1);
  });

  it('quem não tem cadastro fica só na lista de liberações', async () => {
    const rec = aparelho('recepcao');
    const r = await chamar('catraca-liberacoes', { liberacoes: [lib({ leadId: null, nome: 'Entregador', motivo: MOTIVOS_DE_LIBERACAO[3] })] }, { chave: rec.key });
    expect(r.corpo.gravadas).toBe(1);
    expect(ctx.banco.ler(A('stronix_catraca_liberacoes', 'lib-0000000000000001'))).toMatchObject({ leadId: null, nome: 'Entregador' });
    expect(ctx.banco.listar(`artifacts/${ACAD}/public/data/stronix_registro`)).toHaveLength(0);
  });

  it('recusa liberação fora do formato e do computador só impressão', async () => {
    const rec = aparelho('recepcao');
    const imp = aparelho('impressao');
    expect((await chamar('catraca-liberacoes', { liberacoes: [lib({ motivo: 'nenhum' })] }, { chave: rec.key })).corpo.field).toBe('liberacoes');
    expect((await chamar('catraca-liberacoes', { liberacoes: [lib()] }, { chave: imp.key })).status).toBe(403);
  });
});

describe('catraca-config com os avisos', () => {
  it('grava os quatro avisos e recusa o formato errado', async () => {
    ctx.auth = { uid: 'g1', tenantId: ACAD };
    ctx.admin = true;
    const avisos = { vencido: { ligado: true, dias: 3 }, trancado: { ligado: false }, semContrato: { ligado: true }, parcela: { ligado: false, dias: 5 } };
    expect((await chamar('catraca-config', { avisos })).status).toBe(200);
    expect(ctx.banco.ler('tenants/acad').integrations.catraca.avisos).toEqual(avisos);
    expect((await chamar('catraca-config', { avisos: { vencido: { ligado: true, dias: 3 } } })).corpo.field).toBe('avisos');
    expect((await chamar('catraca-config', { usarFotoFacial: false })).status).toBe(200);
  });
});

describe('catraca-ficha', () => {
  it('pergunta ao Coach só com o id do aluno e devolve a ficha', async () => {
    const imp = aparelho('impressao');
    const t = ctx.banco.ler('tenants/acad');
    ctx.banco.semear('tenants/acad', { ...t, integrations: { ...t.integrations, coach: { keyHash: 'h', revokedAt: null, estado: 'ligado' } } });
    vi.stubEnv('COACH_PONTE_URL', 'https://coach.exemplo/functions/v1/ponte-stronilead');
    vi.stubEnv('COACH_PONTE_SEGREDO', 'segredo');
    const pedidos = [];
    vi.stubGlobal('fetch', async (url, opcoes) => {
      pedidos.push({ url, corpo: JSON.parse(opcoes.body), segredo: opcoes.headers['x-ponte-segredo'] });
      return { ok: true, json: async () => ({ ok: true, ficha: { aluno: 'Bruna', treinos: [] } }) };
    });
    const r = await chamar('catraca-ficha', { leadId: 'l1' }, { chave: imp.key });
    expect(r.corpo).toEqual({ ok: true, ficha: { aluno: 'Bruna', treinos: [] } });
    expect(pedidos).toEqual([{ url: 'https://coach.exemplo/functions/v1/ponte-stronilead', corpo: { acao: 'ficha-do-aluno', tenant: ACAD, leadId: 'l1' }, segredo: 'segredo' }]);
  });

  it('sem o Coach ligado, diz isso; com o Coach fora, 502', async () => {
    const imp = aparelho('impressao');
    expect((await chamar('catraca-ficha', { leadId: 'l1' }, { chave: imp.key })).corpo.error).toBe('coach_desligado');
    const t = ctx.banco.ler('tenants/acad');
    ctx.banco.semear('tenants/acad', { ...t, integrations: { ...t.integrations, coach: { keyHash: 'h', revokedAt: null, estado: 'ligado' } } });
    vi.stubEnv('COACH_PONTE_URL', 'https://coach.exemplo/x');
    vi.stubEnv('COACH_PONTE_SEGREDO', 'segredo');
    vi.stubGlobal('fetch', async () => { throw new Error('rede'); });
    expect((await chamar('catraca-ficha', { leadId: 'l1' }, { chave: imp.key })).status).toBe(502);
  });
});

describe('catraca-treinos-impressos', () => {
  const ITEM = { id: '00000000-0000-4000-8000-000000000001', leadId: 'l1', programaId: '3f2c8d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', semana: 3, dia: 2, em: '2026-12-14T15:30:00.000Z' };
  function ligarCoach() {
    const t = ctx.banco.ler('tenants/acad');
    ctx.banco.semear('tenants/acad', { ...t, integrations: { ...t.integrations, coach: { keyHash: 'h', revokedAt: null, estado: 'ligado' } } });
    vi.stubEnv('COACH_PONTE_URL', 'https://coach.exemplo/functions/v1/ponte-stronilead');
    vi.stubEnv('COACH_PONTE_SEGREDO', 'segredo');
  }

  it('passa ao Coach só as chaves do treino impresso e devolve o resultado de cada um', async () => {
    const imp = aparelho('impressao');
    ligarCoach();
    const pedidos = [];
    vi.stubGlobal('fetch', async (url, opcoes) => {
      pedidos.push({ corpo: JSON.parse(opcoes.body), segredo: opcoes.headers['x-ponte-segredo'] });
      return { ok: true, json: async () => ({ ok: true, resultados: [{ id: ITEM.id, resultado: 'gravado' }, { nada: 1 }] }) };
    });
    const r = await chamar('catraca-treinos-impressos', { itens: [{ ...ITEM, nome: 'Bruna', cpf: '123' }] }, { chave: imp.key });
    expect(r.corpo).toEqual({ ok: true, resultados: [{ id: ITEM.id, resultado: 'gravado' }] });
    expect(pedidos).toEqual([{ corpo: { acao: 'treinos-impressos', tenant: ACAD, itens: [ITEM] }, segredo: 'segredo' }]);
  });

  it('recusa lote vazio ou grande demais, e sem o Coach ou com ele fora não grava nada', async () => {
    const imp = aparelho('impressao');
    expect((await chamar('catraca-treinos-impressos', { itens: [] }, { chave: imp.key })).corpo.field).toBe('itens');
    expect((await chamar('catraca-treinos-impressos', { itens: Array.from({ length: 101 }, () => ITEM) }, { chave: imp.key })).corpo.field).toBe('itens');
    expect((await chamar('catraca-treinos-impressos', { itens: ['x'] }, { chave: imp.key })).corpo.field).toBe('itens');
    expect((await chamar('catraca-treinos-impressos', { itens: [ITEM] }, { chave: imp.key })).corpo.error).toBe('coach_desligado');
    ligarCoach();
    vi.stubGlobal('fetch', async () => ({ ok: false, json: async () => ({}) }));
    const fora = await chamar('catraca-treinos-impressos', { itens: [ITEM] }, { chave: imp.key });
    expect(fora.status).toBe(502);
    expect(fora.corpo.error).toBe('coach_fora');
  });
});
