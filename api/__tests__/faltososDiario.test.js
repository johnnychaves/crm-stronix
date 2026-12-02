import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

// A conta diária dos faltosos pela catraca no servidor (api/_faltososDiario.js),
// com o Firestore trocado pelo banco em memória (ver _catracaBanco.js).
const ctx = vi.hoisted(() => ({ banco: null, erros: [] }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, verifyRequest: async () => null };
});
vi.mock('../_sentry.js', () => ({
  captureError: async (e) => { ctx.erros.push(e); },
  withSentry: (h) => h,
}));

const { handleFaltososDiario, CONFIG_FALTOSOS, CONTRATOS } = await import('../_faltososDiario.js');
const { default: zapHandler } = await import('../zap.js');

const SEGREDO = 'segredo-de-teste-bem-longo';
const A = (acad, nome, id) => `artifacts/${acad}/public/data/${nome}/${id}`;
const CONFIG = (acad) => A(acad, 'stronix_config', 'faltosos');
const brt = (s) => new Date(`${s}T00:00:00-03:00`);

const tenant = (extra = {}) => ({
  status: 'active', modules: ['faltosos'],
  integrations: { catraca: { keyHash: 'h', revokedAt: null, lastSeenAt: new Date('2026-12-02T08:00:00Z'), contagens: { '2026-09-10': { pessoas: 1 }, '2026-08-03': { pessoas: 2 } } } },
  ...extra,
});
const cliente = (extra = {}) => ({
  name: 'Aluno Teste', lifecycleBucket: 'cliente', professorId: 'p1', consultantId: 'c9', consultantAuthUid: 'u9',
  currentContractId: 'k1', currentContractStatus: 'ativo',
  currentContractStartsAt: brt('2026-01-01'), currentContractEndsAt: brt('2027-06-01'),
  ...extra,
});
const presenca = (ultimoDia, dias = [ultimoDia]) => ({ presenca: { ultimoDia, ultimaHora: '07:00', dias } });

function semearAcademia(acad, { lead = cliente(presenca('2026-11-25')), config = null, estado = null } = {}) {
  ctx.banco.semear(`tenants/${acad}`, tenant());
  ctx.banco.semear(A(acad, 'stronix_leads', 'l1'), lead);
  ctx.banco.semear(A(acad, 'stronix_professores', 'p1'), { nome: 'Prof', ativo: true });
  if (config) ctx.banco.semear(CONFIG(acad), config);
  if (estado) ctx.banco.semear(A(acad, 'stronix_faltosos', 'l1'), estado);
}

async function chamar(headers = { authorization: `Bearer ${SEGREDO}` }, viaZap = false) {
  const req = { method: 'GET', headers, query: { acao: 'faltosos-diario' } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await (viaZap ? zapHandler : handleFaltososDiario)(req, res);
  return saida;
}

beforeEach(() => {
  ctx.banco.limpar();
  ctx.erros = [];
  process.env.CRON_SECRET = SEGREDO;
  // Quarta, 02/12/2026, 06:10 em Brasília.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-02T09:10:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  delete process.env.CRON_SECRET;
});

describe('autenticação da tarefa agendada', () => {
  it('sem CRON_SECRET: 503', async () => {
    delete process.env.CRON_SECRET;
    expect((await chamar()).status).toBe(503);
  });

  it('sem o cabeçalho ou com o valor errado: 401, sem tocar no banco', async () => {
    semearAcademia('acad');
    expect((await chamar({})).status).toBe(401);
    expect((await chamar({ authorization: 'Bearer errado' })).status).toBe(401);
    expect((await chamar({ authorization: SEGREDO })).status).toBe(401);
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toBeUndefined();
  });

  it('o GET do api/zap.js entrega acao=faltosos-diario ao módulo', async () => {
    semearAcademia('acad');
    expect((await chamar({}, true)).status).toBe(401);
    const r = await chamar(undefined, true);
    expect(r).toEqual({ status: 200, corpo: { ok: true, academias: 1, falharam: 0, puladas: [] } });
  });
});

describe('academias puladas', () => {
  it('com a catraca parada há mais de 2 dias, ou sem sinal, não grava nada', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const lastSeenAt of [new Date('2026-11-29T08:00:00Z'), null]) {
      ctx.banco.limpar();
      semearAcademia('acad');
      ctx.banco.semear('tenants/acad', tenant({ integrations: { catraca: { ...tenant().integrations.catraca, lastSeenAt } } }));
      const r = await chamar();
      expect(r.corpo).toEqual({ ok: true, academias: 1, falharam: 0, puladas: [{ academia: 'acad', motivo: 'catraca-parada' }] });
      expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toBeUndefined();
      expect(ctx.banco.ler(CONFIG('acad'))).toBeUndefined();
    }
    expect(aviso).toHaveBeenCalledWith('faltosos-diario pulou', 'acad', 'catraca-parada');
    aviso.mockRestore();
  });

  it('sem nenhum cliente lido e com faltosos abertos, não encerra ninguém', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const aberto = { leadId: 'l1', status: 'faltando', inicioFalta: '2026-11-10', ultimaPresenca: '2026-11-10', tarefa: null };
    semearAcademia('acad', { lead: cliente({ lifecycleBucket: 'ativo' }), estado: aberto });
    const r = await chamar();
    expect(r.corpo.puladas).toEqual([{ academia: 'acad', motivo: 'sem-clientes' }]);
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toEqual(aberto);
    expect(ctx.banco.ler(CONFIG('acad'))).toBeUndefined();
    aviso.mockRestore();
  });

  it('passados 20 s, não começa academia nova', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    semearAcademia('a1');
    semearAcademia('a2');
    ctx.banco.depoisDeLer('artifacts/a1/public/data/stronix_faltosos', () => { vi.setSystemTime(new Date(Date.now() + 21000)); });
    const r = await chamar();
    expect(r.corpo).toEqual({ ok: true, academias: 2, falharam: 0, puladas: [{ academia: 'a2', motivo: 'prazo' }] });
    expect(ctx.banco.ler(A('a1', 'stronix_faltosos', 'l1'))).toMatchObject({ status: 'faltando' });
    expect(ctx.banco.ler(A('a2', 'stronix_faltosos', 'l1'))).toBeUndefined();
    aviso.mockRestore();
  });
});

describe('a conta do dia', () => {
  it('grava o estado de quem passou do marco e o ultimaContaCatraca', async () => {
    semearAcademia('acad', { config: { marcos: [7, 14, 30, 60], janelaUrgenteDias: 90 } });
    const r = await chamar();
    expect(r).toEqual({ status: 200, corpo: { ok: true, academias: 1, falharam: 0, puladas: [] } });
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toMatchObject({
      leadId: 'l1', status: 'faltando', inicioFalta: '2026-11-25', professorId: 'p1', fonte: 'catraca', atualizadoNaContaDe: '2026-12-02',
      tarefa: { marco: 7, status: 'pendente' },
    });
    expect(ctx.banco.ler(CONFIG('acad'))).toMatchObject({ marcos: [7, 14, 30, 60], ultimaContaCatraca: '2026-12-02' });
  });

  it('só roda nas academias com a catraca conectada e o módulo', async () => {
    semearAcademia('acad');
    for (const [id, extra] of [
      ['sem-catraca', { integrations: {} }],
      ['revogada', { integrations: { catraca: { keyHash: 'h', revokedAt: new Date() } } }],
      ['sem-modulo', { modules: [] }],
    ]) {
      semearAcademia(id);
      ctx.banco.semear(`tenants/${id}`, tenant(extra));
    }
    const r = await chamar();
    expect(r.corpo).toEqual({ ok: true, academias: 1, falharam: 0, puladas: [] });
    for (const id of ['sem-catraca', 'revogada', 'sem-modulo']) {
      expect(ctx.banco.ler(A(id, 'stronix_faltosos', 'l1'))).toBeUndefined();
      expect(ctx.banco.ler(CONFIG(id))).toBeUndefined();
    }
  });

  it('a falha de uma academia não para as outras', async () => {
    semearAcademia('acad');
    semearAcademia('quebra');
    ctx.banco.depoisDeLer(`artifacts/quebra/public/data/stronix_faltosos`, () => { throw new Error('leitura falhou'); });
    const r = await chamar();
    expect(r).toEqual({ status: 200, corpo: { ok: true, academias: 2, falharam: 1, puladas: [] } });
    expect(ctx.erros).toHaveLength(1);
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toMatchObject({ status: 'faltando' });
    expect(ctx.banco.ler(CONFIG('quebra'))).toBeUndefined();
  });

  it('a volta fechada pela conta grava a linha "Voltou a treinar" no mesmo id da catraca', async () => {
    semearAcademia('acad', {
      lead: cliente(presenca('2026-11-29', ['2026-11-10', '2026-11-28', '2026-11-29'])),
      estado: { leadId: 'l1', status: 'faltando', inicioFalta: '2026-11-10', ultimaPresenca: '2026-11-10',
        tarefa: { marco: 14, status: 'pendente', inicioFalta: '2026-11-10' } },
    });
    await chamar();
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toMatchObject({ status: 'voltou', voltouEm: '2026-11-28' });
    expect(ctx.banco.ler(A('acad', 'stronix_interactions', 'volta_l1_2026-11-10'))).toMatchObject({
      leadId: 'l1', type: 'presence_return', voltouEm: '2026-11-28', inicioFalta: '2026-11-10', via: 'catraca',
      leadConsultantId: 'c9',
    });
  });

  describe('corrida com quem grava no meio da conta', () => {
    const FALTOSOS = 'artifacts/acad/public/data/stronix_faltosos';
    // O plano muda o professor (p2 para o p1 do cadastro), e só isso.
    const aberto = (inicio, tarefa) => ({
      leadId: 'l1', status: 'faltando', inicioFalta: inicio, ultimaPresenca: inicio, professorId: 'p2',
      urgente: false, contratoTerminaEm: null, tarefa: { marco: 7, status: 'pendente', inicioFalta: inicio, ...tarefa },
    });
    const config = { ultimaContaCatraca: '2026-12-01' };

    it('a tarefa que o professor fecha no meio continua feita', async () => {
      semearAcademia('acad', { lead: cliente(presenca('2026-11-20')), config, estado: aberto('2026-11-20') });
      ctx.banco.depoisDeLer(FALTOSOS, () => {
        ctx.banco.semear(A('acad', 'stronix_faltosos', 'l1'), aberto('2026-11-20', { status: 'feita', feitaPor: 'u-prof', resultado: 'respondeu' }));
      });
      await chamar();
      expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toMatchObject({
        professorId: 'p1', tarefa: { status: 'feita', feitaPor: 'u-prof', resultado: 'respondeu' },
      });
    });

    it('a volta que a catraca grava no meio continua volta', async () => {
      semearAcademia('acad', { lead: cliente(presenca('2026-11-10')), config, estado: aberto('2026-11-10', { marco: 14 }) });
      ctx.banco.depoisDeLer(FALTOSOS, () => {
        ctx.banco.semear(A('acad', 'stronix_leads', 'l1'), cliente(presenca('2026-12-02', ['2026-11-10', '2026-12-02'])));
        ctx.banco.semear(A('acad', 'stronix_faltosos', 'l1'), {
          ...aberto('2026-11-10', { marco: 14, status: 'voltou' }), status: 'voltou', voltouEm: '2026-12-02', ultimaPresenca: '2026-12-02',
        });
      });
      await chamar();
      expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toMatchObject({ status: 'voltou', voltouEm: '2026-12-02', tarefa: { status: 'voltou' } });
      expect(ctx.banco.gravacoesEm(A('acad', 'stronix_faltosos', 'l1'))).toBe(0);
    });
  });

  it('sem ultimaContaCatraca, continua do último Faltantes importado', async () => {
    // Sem vir desde 10/11: o marco de 14 caiu em 24/11, depois do Faltantes de
    // 20/11. Com os 7 dias da primeira conta (E0 25/11), ele ficaria de fora.
    const config = { ultimaImportacao: { id: 'f2026-11-20', dataFaltantes: '2026-11-20' } };
    semearAcademia('acad', { lead: cliente(presenca('2026-11-10')), config });
    await chamar();
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1')).tarefa).toMatchObject({ marco: 14 });

    // Com o ultimaContaCatraca de ontem, vale ele: nada atravessado hoje.
    ctx.banco.limpar();
    semearAcademia('acad', { lead: cliente(presenca('2026-11-10')), config: { ...config, ultimaContaCatraca: '2026-12-01' } });
    await chamar();
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1')).tarefa).toBeNull();
  });

  it('o histórico da catraca começa na menor chave das contagens', async () => {
    // Ligado à catraca, sem presença e com o contrato de janeiro: conta de 03/08.
    semearAcademia('acad', { lead: cliente() });
    ctx.banco.semear(A('acad', 'stronix_catraca_vinculos', '7'), { leadId: 'l1' });
    await chamar();
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toMatchObject({ inicioFalta: '2026-08-03' });
  });

  it('sem presença e sem vínculo na catraca, o aluno fica de fora', async () => {
    semearAcademia('acad', { lead: cliente() });
    ctx.banco.semear(A('acad', 'stronix_catraca_vinculos', '7'), { leadId: null });
    ctx.banco.semear(A('acad', 'stronix_catraca_vinculos', '8'), { leadId: 'outro' });
    await chamar();
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toBeUndefined();
    expect(ctx.banco.ler(CONFIG('acad'))).toMatchObject({ ultimaContaCatraca: '2026-12-02' });
  });
});

describe('o risco de abandono', () => {
  // Vinha 6 vezes a cada 2 semanas (3 por semana) e veio 2 nas últimas 2.
  const dias = [
    '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-29', '2026-10-30', '2026-10-31',
    '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-12', '2026-11-13', '2026-11-14',
    '2026-11-30', '2026-12-01',
  ];
  const LEADS = A('acad', 'stronix_leads', 'l1');

  it('grava o risco no lead (só o campo) e abre a tarefa de risco', async () => {
    semearAcademia('acad', { lead: cliente(presenca('2026-12-01', dias)) });
    await chamar();
    const lead = ctx.banco.ler(LEADS);
    expect(lead.risco).toMatchObject({
      nivel: 'alto', tipo: 'queda', antes: 6, agora: 2, queda: 66, desde: '2026-12-02', calculadoEm: '2026-12-02',
      semanas: [3, 3, 3, 3, 0, 2],
    });
    expect(lead.name).toBe('Aluno Teste');
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toMatchObject({
      leadId: 'l1', status: 'risco', professorId: 'p1', tarefa: { tipo: 'risco', status: 'pendente', marco: null, inicioFalta: '2026-12-02' },
    });
  });

  it('o trancamento do contrato dentro das 6 semanas segura a queda (o contrato é lido)', async () => {
    semearAcademia('acad', { lead: cliente(presenca('2026-12-01', dias)) });
    ctx.banco.semear(A('acad', 'stronix_contratos', 'k1'), {
      status: 'ativo', pauseHistory: [{ pausedAt: brt('2026-11-10'), resumedAt: brt('2026-11-24') }],
    });
    await chamar();
    expect(ctx.banco.ler(LEADS).risco).toBeUndefined();
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toBeUndefined();
  });

  it('quem saiu dos clientes perde o risco do lead', async () => {
    const risco = { nivel: 'alto', tipo: 'queda', motivo: 'x', antes: 6, agora: 2, queda: 66, semanas: [3, 3, 3, 3, 0, 2], desde: '2026-11-20', calculadoEm: '2026-12-01' };
    semearAcademia('acad', { lead: cliente(presenca('2026-12-01', ['2026-11-28', '2026-12-01'])) });
    ctx.banco.semear(A('acad', 'stronix_leads', 'l2'), { ...cliente(), lifecycleBucket: 'lead', risco });
    ctx.banco.semear(A('acad', 'stronix_leads', 'l3'), { ...cliente(), lifecycleBucket: 'lead', risco: null });
    await chamar();
    expect(ctx.banco.ler(A('acad', 'stronix_leads', 'l2')).risco).toBeNull();
    expect(ctx.banco.gravacoesEm(A('acad', 'stronix_leads', 'l3'))).toBe(0);
  });

  it('a segunda conta do dia não regrava o lead nem o estado', async () => {
    semearAcademia('acad', { lead: cliente(presenca('2026-12-01', dias)) });
    await chamar();
    const antes = { lead: ctx.banco.gravacoesEm(LEADS), estado: ctx.banco.gravacoesEm(A('acad', 'stronix_faltosos', 'l1')) };
    await chamar();
    expect(ctx.banco.gravacoesEm(LEADS)).toBe(antes.lead);
    expect(ctx.banco.gravacoesEm(A('acad', 'stronix_faltosos', 'l1'))).toBe(antes.estado);
  });

  it('o aluno que só mudou o risco também é gravado, e o risco que some vira null', async () => {
    const antigo = { nivel: 'alto', tipo: 'queda', motivo: 'x', antes: 6, agora: 0, queda: 100, semanas: [3, 3, 3, 3, 0, 0], desde: '2026-11-20', calculadoEm: '2026-12-01' };
    semearAcademia('acad', { lead: cliente({ ...presenca('2026-12-01', ['2026-11-28', '2026-12-01']), risco: antigo }) });
    await chamar();
    expect(ctx.banco.ler(LEADS).risco).toBeNull();
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toBeUndefined();
  });

  it('a tarefa de risco que o professor fecha no meio da conta continua feita', async () => {
    const estado = {
      leadId: 'l1', status: 'risco', professorId: 'p2', urgente: false, contratoTerminaEm: '2027-06-01',
      tarefa: { tipo: 'risco', status: 'pendente', marco: null, urgente: false, inicioFalta: '2026-12-01', criadaEm: '2026-12-01' },
    };
    semearAcademia('acad', { lead: cliente(presenca('2026-12-01', dias)), estado });
    ctx.banco.depoisDeLer('artifacts/acad/public/data/stronix_faltosos', () => {
      ctx.banco.semear(A('acad', 'stronix_faltosos', 'l1'), { ...estado, tarefa: { ...estado.tarefa, status: 'feita', feitaPor: 'u-prof' } });
    });
    await chamar();
    expect(ctx.banco.ler(A('acad', 'stronix_faltosos', 'l1'))).toMatchObject({
      status: 'risco', professorId: 'p1', tarefa: { status: 'feita', feitaPor: 'u-prof' },
    });
  });
});

it('o id da configuração é o mesmo do app', () => {
  const fonte = readFileSync(new URL('../../src/lib/firebase.js', import.meta.url), 'utf8');
  expect(fonte).toContain(`export const CONTRACTS_PATH = '${CONTRATOS}';`);
  expect(fonte).toContain(`export const CONFIG_PATH = '${CONFIG_FALTOSOS.colecao}';`);
  expect(fonte).toContain(`export const CONFIG_FALTOSOS_ID = '${CONFIG_FALTOSOS.id}';`);
  expect(fonte).toContain("export const PROFESSORS_PATH = 'stronix_professores';");
});
