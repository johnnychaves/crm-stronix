// api/__tests__/coachMensagens.test.js
// As mensagens automáticas pelo app do Coach (parte 4): o Coach leva os itens
// do app de hoje, cada um uma vez só, e devolve o resultado; fora da janela
// nada sai; o resultado só fecha item do app que ainda está saindo; a rodada
// de hora em hora monta os itens do app e vence o que o Coach não confirmou.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../_firebaseAdmin.js', () => ({ adminDb: {}, verifyRequest: vi.fn() }));
vi.mock('../_sentry.js', () => ({ captureError: vi.fn() }));
vi.mock('../_loja.js', () => ({ chamarStronizap: vi.fn() }));
vi.mock('../_mail.js', () => ({ sendMail: vi.fn(), mailStatus: () => 'on' }));
const limite = vi.hoisted(() => ({ ok: true }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => (limite.ok ? { ok: true } : { ok: false }) }));

process.env.FIREBASE_ADMIN_PRIVATE_KEY = 'segredo-de-teste';

const { handleMensagensApp, MENSAGENS_APP_MAX } = await import('../_coachMensagens.js');
const { rodarAcademia } = await import('../_mensagens.js');
const { resultadoDoApp, motivoTexto } = await import('../../src/lib/mensagens/fila.js');

const AJUSTES = { horaInicio: '08:00', horaFim: '20:00', dias: [1, 2, 3, 4, 5, 6], maxPorAluno: 2 };
const AGORA = new Date('2026-12-16T10:00:00-03:00'); // quarta, 10h

const item = (id, extra = {}) => ({
  id, canal: 'app', status: 'agendada', dia: '2026-12-16', leadId: `lead-${id}`, texto: `Oi ${id}`,
  automacaoId: 'a1', nome: 'Aluno', tipo: 'servico', ...extra,
});

function banco({ itens = [], agora = AGORA, ajustes = AJUSTES } = {}) {
  const fila = new Map(itens.map((i) => [i.id, { ...i }]));
  const linhas = new Map();
  return {
    fila, linhas,
    leadsPorIds: async (_t, ids) => ids.map((id) => ({ id, name: 'Aluno' })),
    gravarLinha: async (_t, id, doc) => { linhas.set(id, doc); },
    agora: () => agora,
    ajustes: async () => ajustes,
    filaDoApp: async (_t, dia, max) => [...fila.values()].filter((i) => i.status === 'agendada' && i.canal === 'app' && i.dia === dia).slice(0, max),
    trocarSeAinda: async (_t, id, de, patch) => {
      const x = fila.get(id);
      if (!x || !de(x)) return null;
      fila.set(id, { ...x, ...patch });
      return x;
    },
  };
}

const abrir = async () => ({ tenantId: 'acad', tenant: { displayName: 'STRONIX' } });
const recusa = async () => ({ refusal: { status: 401, body: { error: 'credencial_invalida' } } });

async function chamar(db, corpo = {}, abrirPeloCoach = abrir) {
  const req = { body: { action: 'coach-mensagens-app', tenant: 'acad', ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleMensagensApp(req, res, abrirPeloCoach, db);
  return saida;
}

describe('coach-mensagens-app', () => {
  it('entrega os itens do app de hoje uma vez só, só com id, aluno e texto', async () => {
    const db = banco({ itens: [item('1'), item('2'), item('z', { canal: 'zap' }), item('velho', { dia: '2026-12-15' }), item('feito', { status: 'enviada' })] });
    const r = await chamar(db);
    expect(r.status).toBe(200);
    expect(r.corpo.academia).toBe('STRONIX');
    expect(r.corpo.itens).toEqual([{ id: '1', leadId: 'lead-1', texto: 'Oi 1' }, { id: '2', leadId: 'lead-2', texto: 'Oi 2' }]);
    expect(db.fila.get('1').status).toBe('no_app');
    expect(db.fila.get('z').status).toBe('agendada');
    // de novo: nada sai outra vez
    expect((await chamar(db)).corpo.itens).toEqual([]);
  });

  it('o resultado fecha só o item do app que ainda está saindo', async () => {
    const db = banco({ itens: [item('1', { status: 'no_app' }), item('2', { status: 'no_app' }), item('3', { status: 'no_app' }), item('4', { status: 'no_app' }), item('z', { canal: 'zap', status: 'no_whatsapp' }), item('ok', { status: 'enviada' })] });
    const r = await chamar(db, {
      quer: 0,
      resultados: [
        { id: '1', resultado: 'enviada' }, { id: '2', resultado: 'sem_app' }, { id: '3', resultado: 'limite' },
        { id: '4', resultado: 'falhou' }, { id: 'z', resultado: 'enviada' }, { id: 'ok', resultado: 'sem_app' },
        { id: 'nao-existe', resultado: 'enviada' }, { id: '1', resultado: 'qualquer' }, null,
      ],
    });
    expect(r.corpo).toEqual({ academia: 'STRONIX', itens: [], fechados: 4 });
    expect(db.fila.get('1')).toMatchObject({ status: 'enviada', motivo: null, enviadaEm: AGORA.toISOString() });
    expect(db.fila.get('2')).toMatchObject({ status: 'pulada', motivo: 'sem_app' });
    expect(db.fila.get('3')).toMatchObject({ status: 'falhou', motivo: 'app_limite' });
    expect(db.fila.get('4')).toMatchObject({ status: 'falhou', motivo: 'app_falhou' });
    expect(db.fila.get('z').status).toBe('no_whatsapp');
    expect(db.fila.get('ok').status).toBe('enviada');
    // Na Linha do tempo do aluno: o que saiu e o que falhou. Quem não tem o app, não.
    expect([...db.linhas.values()].map((l) => [l.leadId, l.canal, l.entrega])).toEqual([
      ['lead-1', 'app', 'enviada'], ['lead-3', 'app', 'falhou'], ['lead-4', 'app', 'falhou'],
    ]);
  });

  it('fora da janela dos Ajustes nada é entregue, mas o resultado fecha', async () => {
    const noite = new Date('2026-12-16T21:00:00-03:00');
    const db = banco({ itens: [item('1'), item('2', { status: 'no_app' })], agora: noite });
    const r = await chamar(db, { resultados: [{ id: '2', resultado: 'enviada' }] });
    expect(r.corpo.itens).toEqual([]);
    expect(r.corpo.fechados).toBe(1);
    expect(db.fila.get('1').status).toBe('agendada');
  });

  it('respeita o quanto o Coach pede, e recusa pedido fora do formato', async () => {
    const db = banco({ itens: [item('1'), item('2'), item('3')] });
    expect((await chamar(db, { quer: 2 })).corpo.itens).toHaveLength(2);
    expect((await chamar(db, { quer: MENSAGENS_APP_MAX + 1 })).status).toBe(400);
    expect((await chamar(db, { quer: 1.5 })).status).toBe(400);
    expect((await chamar(db, { resultados: 'x' })).status).toBe(400);
    expect((await chamar(db, { resultados: Array.from({ length: 101 }, () => ({ id: '1', resultado: 'enviada' })) })).status).toBe(400);
  });

  it('credencial ruim e limite da hora são recusados antes de tocar a fila', async () => {
    const db = banco({ itens: [item('1')] });
    expect((await chamar(db, {}, recusa)).status).toBe(401);
    limite.ok = false;
    try {
      expect((await chamar(db)).status).toBe(429);
    } finally {
      limite.ok = true;
    }
    expect(db.fila.get('1').status).toBe('agendada');
  });

  it('cada resultado tem uma frase na aba Enviadas', () => {
    for (const r of ['sem_app', 'limite', 'falhou']) {
      const p = resultadoDoApp(r, 'x');
      expect(motivoTexto(p.motivo)).not.toBe('Não saiu.');
    }
    expect(resultadoDoApp('outro', 'x')).toBeNull();
  });
});

// A rodada de hora em hora com o app marcado: o item do app entra na fila e
// fica lá para o Coach; o que foi entregue ontem sem resposta vence.
describe('rodada com o canal app', () => {
  const ana = { id: 'ana', name: 'Ana Souza', whatsapp: '51999990000', email: '', currentContractEndsAt: new Date('2026-12-31T00:00:00-03:00'), currentContractStatus: 'ativo', currentContractStartsAt: new Date('2026-01-01T00:00:00-03:00'), birthMonthDay: '12-16' };
  const aniver = {
    id: 'a2', ligada: true, nome: 'Aniversário', gatilho: 'aniversario', tipo: 'relacionamento',
    quando: { referencia: 'no_dia', dias: [0], hora: '08:30' }, publico: {}, canais: ['app'],
    textos: { app: 'Feliz aniversário, [primeiro_nome]!' },
  };
  function bancoDaHora(fila = new Map()) {
    const pedidos = [];
    return {
      fila, pedidos,
      agora: () => AGORA,
      automacoesLigadas: async () => [aniver],
      reguasLigadas: async () => [],
      estadosAtivos: async () => [],
      ajustes: async () => AJUSTES,
      estado: async () => ({}),
      gravarEstado: async () => {},
      filaDosDias: async (_t, dias) => [...fila.values()].filter((i) => dias.includes(i.dia)),
      filaPorStatus: async (_t, status) => [...fila.values()].filter((i) => i.status === status),
      criarItem: async (_t, i) => { if (fila.has(i.id)) return false; fila.set(i.id, { ...i }); return true; },
      atualizarItem: async (_t, id, patch) => { fila.set(id, { ...fila.get(id), ...patch }); },
      saidas: async () => ({}),
      gravarSaida: async () => {},
      leadsPorChave: async () => [],
      dados: async () => ({ leads: [ana], titulos: [], contratos: [], academia: 'STRONIX' }),
      reservarEmail: async () => true,
      mandarEmail: async () => {},
      mailStatus: () => 'on',
      ponte: async (acao) => {
        pedidos.push(acao);
        if (acao === 'situacao-textos') return { ok: true, status: 200, dados: { itens: [] } };
        if (acao === 'saidas-textos') return { ok: true, status: 200, dados: { saidas: [] } };
        return { ok: true, status: 200, dados: { itens: [] } };
      },
    };
  }

  it('o item do app entra na fila com o texto e não vai ao Stronizap', async () => {
    const db = bancoDaHora();
    const r = await rodarAcademia(db, { tenantId: 'acad', tenant: {}, agora: AGORA });
    expect(r).toMatchObject({ criados: 1, mandados: 0 });
    const [i] = [...db.fila.values()];
    expect(i).toMatchObject({ canal: 'app', status: 'agendada', leadId: 'ana', texto: 'Feliz aniversário, Ana!' });
    expect(db.pedidos).not.toContain('agendar-textos');
  });

  it('o entregue ao app ontem sem resposta vira "não saiu"; o de hoje continua saindo', async () => {
    const fila = new Map([
      ['ontem', { id: 'ontem', canal: 'app', status: 'no_app', dia: '2026-12-15', leadId: 'x', automacaoId: 'a1' }],
      ['hoje', { id: 'hoje', canal: 'app', status: 'no_app', dia: '2026-12-16', leadId: 'y', automacaoId: 'a1' }],
    ]);
    const db = bancoDaHora(fila);
    await rodarAcademia(db, { tenantId: 'acad', tenant: {}, agora: AGORA });
    expect(fila.get('ontem')).toMatchObject({ status: 'falhou', motivo: 'app_sem_resposta' });
    expect(fila.get('hoje').status).toBe('no_app');
  });
});
