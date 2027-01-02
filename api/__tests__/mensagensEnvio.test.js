// api/__tests__/mensagensEnvio.test.js
// O envio das mensagens automáticas (parte 2): a rodada de uma academia com um
// banco de memória (o mesmo formato do bancoReal), a tarefa agendada que só
// aceita o CRON_SECRET, e o "Não quero mais receber" do e-mail, com o token
// assinado que ninguém troca de aluno.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../_firebaseAdmin.js', () => ({ adminDb: {}, verifyRequest: vi.fn() }));
vi.mock('../_sentry.js', () => ({ captureError: vi.fn() }));
vi.mock('../_loja.js', () => ({ chamarStronizap: vi.fn() }));
vi.mock('../_mail.js', () => ({ sendMail: vi.fn(), mailStatus: () => 'on' }));

process.env.FIREBASE_ADMIN_PRIVATE_KEY = 'segredo-de-teste';

const { rodarAcademia, handleMensagensHora, htmlDoEmail, linkDeSaida } = await import('../_mensagens.js');
const { motivoTexto } = await import('../../src/lib/mensagens/fila.js');
const { assinarSaida, lerSaida, handleMensagensSair } = await import('../_mensagensSair.js');

const fim = (dia) => new Date(`${dia}T00:00:00-03:00`);
const ana = { id: 'ana', name: 'Ana Souza', whatsapp: '51999990000', email: 'ana@x.com', currentContractEndsAt: fim('2026-12-31'), currentContractStatus: 'ativo', currentContractStartsAt: fim('2026-01-01'), birthMonthDay: '12-16', zapMatchKey: '5199990000' };
const bia = { id: 'bia', name: 'Bia Lima', whatsapp: '', email: 'bia@x.com', currentContractEndsAt: fim('2027-06-01'), currentContractStatus: 'ativo', currentContractStartsAt: fim('2026-06-01'), birthMonthDay: '12-16' };
const aniver = {
  id: 'a2', ligada: true, nome: 'Aniversário', gatilho: 'aniversario', tipo: 'relacionamento',
  quando: { referencia: 'no_dia', dias: [0], hora: '08:30' }, publico: {}, canais: ['zap', 'email'],
  textos: { zap: 'Parabéns, [primeiro_nome]!', email: 'Parabéns, [primeiro_nome]!', assunto: 'Feliz aniversário' },
};
const AJUSTES = { horaInicio: '08:00', horaFim: '20:00', dias: [1, 2, 3, 4, 5, 6], maxPorAluno: 2 };
const agora = new Date('2026-12-16T10:00:00-03:00');

function bancoDeMemoria({ automacoes = [aniver], ponte, ajustes = AJUSTES } = {}) {
  const fila = new Map();
  const linhas = new Map();
  const saidas = {};
  const emails = [];
  const pedidos = [];
  let enviadosHoje = 0;
  return {
    fila, linhas, saidasGravadas: saidas, emails, pedidos,
    gravarLinha: async (_t, id, doc) => { linhas.set(id, doc); },
    leadsPorIds: async (_t, ids) => [ana, bia].filter((l) => ids.includes(l.id)),
    agora: () => agora,
    academias: async () => [{ id: 'acad', modules: ['faltosos'], displayName: 'STRONIX' }, { id: 'lead', modules: [] }],
    automacoesLigadas: async () => automacoes.filter((a) => a.ligada),
    ajustes: async () => ajustes,
    estado: async () => ({}),
    gravarEstado: async () => {},
    filaDosDias: async (_t, dias) => [...fila.values()].filter((i) => dias.includes(i.dia)),
    filaPorStatus: async (_t, status) => [...fila.values()].filter((i) => i.status === status),
    criarItem: async (_t, item) => { if (fila.has(item.id)) return false; fila.set(item.id, { ...item }); return true; },
    atualizarItem: async (_t, id, patch) => { fila.set(id, { ...fila.get(id), ...patch }); },
    saidas: async () => saidas,
    gravarSaida: async (_t, leadId, canal, em) => { saidas[leadId] = { ...saidas[leadId], [canal]: em }; },
    leadsPorChave: async (_t, chaves) => [ana, bia].filter((l) => chaves.includes(l.zapMatchKey)),
    dados: async () => ({ leads: [ana, bia], titulos: [], contratos: [], academia: 'STRONIX' }),
    reservarEmail: async () => { enviadosHoje += 1; return enviadosHoje <= 80; },
    mandarEmail: async (msg, from) => { emails.push({ msg, from }); },
    mailStatus: () => 'on',
    // Sem régua ligada (as réguas têm o teste delas: mensagensReguasEnvio.test.js).
    reguasLigadas: async () => [],
    estadosAtivos: async () => [],
    ponte: async (acao, corpo) => {
      pedidos.push({ acao, corpo });
      if (ponte) return ponte(acao, corpo);
      if (acao === 'agendar-textos') return { ok: true, status: 200, dados: { itens: corpo.itens.map((i) => ({ refId: i.refId, aceito: true })) } };
      if (acao === 'situacao-textos') return { ok: true, status: 200, dados: { itens: [] } };
      if (acao === 'saidas-textos') return { ok: true, status: 200, dados: { saidas: [] } };
      return { ok: false, status: 404, dados: {} };
    },
  };
}

describe('rodada de uma academia', () => {
  it('e-mail sai daqui com o link de saída; WhatsApp vai para a fila do Stronizap', async () => {
    const db = bancoDeMemoria();
    const r = await rodarAcademia(db, { tenantId: 'acad', tenant: { modules: ['faltosos'] }, agora });
    expect(r.criados).toBe(4);
    const itens = [...db.fila.values()];
    expect(itens.map((i) => [i.leadId, i.canal, i.status])).toEqual([
      ['ana', 'zap', 'no_whatsapp'], ['ana', 'email', 'enviada'], ['bia', 'zap', 'pulada'], ['bia', 'email', 'enviada'],
    ]);
    const agendar = db.pedidos.find((p) => p.acao === 'agendar-textos');
    expect(agendar.corpo.itens).toEqual([expect.objectContaining({ telefone: '51999990000', relacionamento: true, ate: '2026-12-16T20:00:00-03:00' })]);
    expect(db.emails).toHaveLength(2);
    expect(db.emails[0].msg.headers['List-Unsubscribe']).toMatch(/\/sair\/acad\//);
    expect(db.emails[0].msg.html).toContain('Não quero mais receber');
  });

  it('com o WhatsApp escolhido nos ajustes, a fila do Stronizap leva o canal; sem ele, não', async () => {
    const zapCanalId = '0f8e2c1a-1b2c-4d5e-8f90-123456789abc';
    const com = bancoDeMemoria({ ajustes: { ...AJUSTES, zapCanalId, zapCanalNome: 'Automações' } });
    await rodarAcademia(com, { tenantId: 'acad', tenant: {}, agora });
    expect(com.pedidos.find((p) => p.acao === 'agendar-textos').corpo.canalId).toBe(zapCanalId);
    const sem = bancoDeMemoria();
    await rodarAcademia(sem, { tenantId: 'acad', tenant: {}, agora });
    expect('canalId' in sem.pedidos.find((p) => p.acao === 'agendar-textos').corpo).toBe(false);
  });

  it('rodar de novo na mesma hora não manda outra vez', async () => {
    const db = bancoDeMemoria();
    await rodarAcademia(db, { tenantId: 'acad', tenant: {}, agora });
    await rodarAcademia(db, { tenantId: 'acad', tenant: {}, agora });
    expect(db.emails).toHaveLength(2);
    expect(db.pedidos.filter((p) => p.acao === 'agendar-textos')).toHaveLength(1);
  });

  it('Stronizap fora: o WhatsApp fica na fila para a próxima hora; sem conta: não vai sair', async () => {
    const fora = bancoDeMemoria({ ponte: async () => ({ ok: false, status: 0, dados: {} }) });
    await rodarAcademia(fora, { tenantId: 'acad', tenant: {}, agora });
    expect(fora.fila.get([...fora.fila.keys()][0])).toMatchObject({ canal: 'zap', status: 'agendada', motivo: 'stronizap_fora' });
    const sem = bancoDeMemoria({ ponte: async (acao) => (acao === 'agendar-textos' ? { ok: false, status: 404, dados: { code: 'sem_conta' } } : { ok: true, status: 200, dados: {} }) });
    await rodarAcademia(sem, { tenantId: 'acad', tenant: {}, agora });
    expect([...sem.fila.values()].find((i) => i.leadId === 'ana' && i.canal === 'zap')).toMatchObject({ status: 'pulada', motivo: 'sem_stronizap' });
  });

  it('quem respondeu SAIR deixa de receber relacionamento no WhatsApp e ganha a confirmação', async () => {
    const db = bancoDeMemoria({
      ponte: async (acao, corpo) => {
        if (acao === 'saidas-textos') return { ok: true, status: 200, dados: { saidas: [{ telefone: '5551999990000', em: '2026-12-16T09:00:00.000Z' }] } };
        if (acao === 'agendar-textos') return { ok: true, status: 200, dados: { itens: corpo.itens.map((i) => ({ refId: i.refId, aceito: true })) } };
        return { ok: true, status: 200, dados: { itens: [] } };
      },
    });
    await rodarAcademia(db, { tenantId: 'acad', tenant: {}, agora });
    expect(db.saidasGravadas.ana.zap).toBe('2026-12-16T09:00:00.000Z');
    const confirmacao = db.pedidos.find((p) => p.acao === 'agendar-textos' && p.corpo.itens[0].refId.startsWith('sair:'));
    expect(confirmacao.corpo.itens[0].texto).toMatch(/não vai mais receber/);
    expect([...db.fila.values()].find((i) => i.leadId === 'ana' && i.canal === 'zap')).toMatchObject({ status: 'pulada', motivo: 'saiu' });
  });

  it('o que o Stronizap mandou vira Enviada; o que ficou de ontem vence', async () => {
    const db = bancoDeMemoria({
      automacoes: [],
      ponte: async (acao) => (acao === 'situacao-textos'
        ? { ok: true, status: 200, dados: { itens: [{ refId: 'z1', status: 'SAIU', saiuEm: '2026-12-16T12:00:00Z' }] } }
        : { ok: true, status: 200, dados: { saidas: [] } }),
    });
    db.fila.set('z1', { id: 'z1', leadId: 'ana', canal: 'zap', status: 'no_whatsapp', dia: '2026-12-16' });
    db.fila.set('v1', { id: 'v1', status: 'agendada', dia: '2026-12-15' });
    await rodarAcademia(db, { tenantId: 'acad', tenant: {}, agora });
    expect(db.fila.get('z1')).toMatchObject({ status: 'enviada', enviadaEm: '2026-12-16T12:00:00Z' });
    expect(db.fila.get('v1')).toMatchObject({ status: 'pulada', motivo: 'passou_o_dia' });
  });

  it('cada mensagem que sai aparece na Linha do tempo do aluno, com o canal; a pulada, não', async () => {
    const db = bancoDeMemoria();
    await rodarAcademia(db, { tenantId: 'acad', tenant: {}, agora });
    const linhas = [...db.linhas.values()].map((l) => [l.leadId, l.canal, l.entrega]);
    expect(linhas).toEqual([['ana', 'zap', 'saindo'], ['ana', 'email', 'enviada'], ['bia', 'email', 'enviada']]);
    const zap = [...db.linhas.values()].find((l) => l.canal === 'zap');
    expect(zap).toMatchObject({ type: 'zap_signal', signal: 'automacao_enviou', automacaoNome: aniver.nome, dia: '2026-12-16', actorId: null, consultantName: null });
    expect('lastInteractionAt' in zap || 'volumeKind' in zap).toBe(false);
    // O servidor recusa campo undefined.
    expect(Object.values(zap)).not.toContain(undefined);
  });

  it('a que o WhatsApp não mandou fica na ficha com o motivo, na mesma linha', async () => {
    let status = null;
    const db = bancoDeMemoria({
      ponte: async (acao, corpo) => {
        if (acao === 'agendar-textos') return { ok: true, status: 200, dados: { itens: corpo.itens.map((i) => ({ refId: i.refId, erro: 'repetido' })) } };
        if (acao === 'situacao-textos') return { ok: true, status: 200, dados: { itens: corpo.refIds.map((refId) => ({ refId, ...status })) } };
        return { ok: true, status: 200, dados: { saidas: [] } };
      },
    });
    await rodarAcademia(db, { tenantId: 'acad', tenant: {}, agora });
    expect([...db.linhas.values()].filter((l) => l.canal === 'zap').map((l) => l.entrega)).toEqual(['saindo']);
    status = { status: 'FALHOU', erro: 'sem_whatsapp' };
    await rodarAcademia(db, { tenantId: 'acad', tenant: {}, agora });
    const doZap = [...db.linhas.values()].filter((l) => l.canal === 'zap');
    expect(doZap).toHaveLength(1);
    expect(doZap[0]).toMatchObject({ entrega: 'falhou', motivo: motivoTexto('sem_whatsapp') });
  });

  it('falha ao gravar na ficha não para o envio', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const db = { ...bancoDeMemoria(), gravarLinha: async () => { throw new Error('fora'); } };
    await rodarAcademia(db, { tenantId: 'acad', tenant: {}, agora });
    expect(db.emails).toHaveLength(2);
    expect([...db.fila.values()].find((i) => i.leadId === 'ana' && i.canal === 'zap').status).toBe('no_whatsapp');
    erro.mockRestore();
  });

  it('o HTML do e-mail escapa o texto e põe o link clicável', () => {
    const html = htmlDoEmail({ texto: 'Oi <b>Ana</b>\nPague em https://x.y/1', academia: 'A&B', linkSair: null });
    expect(html).toContain('Oi &lt;b&gt;Ana&lt;/b&gt;');
    expect(html).toContain('<a href="https://x.y/1">');
    expect(html).toContain('A&amp;B');
  });
});

describe('tarefa agendada', () => {
  const resposta = () => { const r = { code: 0, body: null }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; return r; };
  beforeEach(() => { process.env.CRON_SECRET = 'cron-de-teste'; });

  it('sem o segredo certo, recusa; com ele, roda só as academias da Gestão', async () => {
    const db = bancoDeMemoria();
    const r1 = resposta();
    await handleMensagensHora({ headers: { authorization: 'Bearer errado' } }, r1, db);
    expect(r1.code).toBe(401);
    const r2 = resposta();
    await handleMensagensHora({ headers: { authorization: 'Bearer cron-de-teste' } }, r2, db);
    expect(r2.code).toBe(200);
    expect(r2.body).toMatchObject({ ok: true, academias: 1, falharam: 0, criados: 4 });
    delete process.env.CRON_SECRET;
    const r3 = resposta();
    await handleMensagensHora({ headers: {} }, r3, db);
    expect(r3.code).toBe(503);
  });
});

describe('Não quero mais receber', () => {
  const resposta = () => { const r = { code: 0, body: null }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; return r; };
  const req = (body) => ({ headers: { 'content-type': 'application/json' }, body });
  const deps = (gravados) => ({
    checkRateLimit: async () => ({ ok: true }),
    lerAcademia: async (id) => (id === 'acad' ? { modules: ['faltosos'], displayName: 'STRONIX' } : null),
    gravar: async (t, leadId) => { gravados.push([t, leadId]); return true; },
  });

  it('o token leva o aluno e não vale em outra academia nem trocado', () => {
    const t = assinarSaida('acad', 'ana');
    expect(lerSaida('acad', t)).toBe('ana');
    expect(lerSaida('outra', t)).toBeNull();
    const [, assin] = t.split('.');
    expect(lerSaida('acad', `${Buffer.from('bia').toString('base64url')}.${assin}`)).toBeNull();
    expect(lerSaida('acad', 'lixo')).toBeNull();
    expect(linkDeSaida('acad', { modules: ['faltosos'] }, 'ana')).toMatch(/\/sair\/acad\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
  });

  it('a info não grava; confirmar grava só a saída do e-mail', async () => {
    const gravados = [];
    const token = assinarSaida('acad', 'ana');
    const r1 = resposta();
    await handleMensagensSair(req({ action: 'mensagens-sair-info', slug: 'acad', token }), r1, deps(gravados));
    expect(r1.body).toEqual({ found: true, academia: 'STRONIX', logoUrl: null, logoEscuroUrl: null, cor: null });
    expect(gravados).toEqual([]);
    const r2 = resposta();
    await handleMensagensSair(req({ action: 'mensagens-sair', slug: 'acad', token }), r2, deps(gravados));
    expect(r2.body).toMatchObject({ found: true, saiu: true });
    expect(gravados).toEqual([['acad', 'ana']]);
  });

  it('link ruim tem uma resposta só, e corpo que não é JSON é 415', async () => {
    const gravados = [];
    const r1 = resposta();
    await handleMensagensSair(req({ action: 'mensagens-sair', slug: 'acad', token: 'x.y' }), r1, deps(gravados));
    expect([r1.code, r1.body]).toEqual([404, { found: false }]);
    const r2 = resposta();
    await handleMensagensSair(req({ action: 'mensagens-sair', slug: 'outra', token: assinarSaida('outra', 'ana') }), r2, deps(gravados));
    expect([r2.code, r2.body]).toEqual([404, { found: false }]);
    const r3 = resposta();
    await handleMensagensSair({ headers: { 'content-type': 'text/plain' }, body: {} }, r3, deps(gravados));
    expect(r3.code).toBe(415);
    expect(gravados).toEqual([]);
  });
});
