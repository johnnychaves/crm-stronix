import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

// A volta automática do trancamento (api/_trancamentoDiario.js), com o
// Firestore trocado pelo banco em memória (ver _catracaBanco.js): o marcado que
// começa, a volta que reativa e ajusta as parcelas, o contato que fica, e o que
// vai para a linha do tempo e o Registro geral no nome "Sistema".
const ctx = vi.hoisted(() => ({ banco: null }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, verifyRequest: async () => null };
});

const { trancamentosDaAcademia, comTrancamento, papelNoLead, COLECOES } = await import('../_trancamentoDiario.js');

const { planoDoTrancamento } = await import('../../src/lib/trancamento.js');

const ACAD = 'acad1';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const brt = (s) => new Date(`${s}T00:00:00-03:00`);
const AGORA = new Date('2026-12-10T08:10:00Z'); // 05:10 em Brasília

const contrato = (extra = {}) => ({
  leadId: 'l1', planName: 'Clube+ Start', status: 'ativo', value: 1308, durationMonths: 12,
  trancamentoRegra: { permite: true, maxDias: 90, maxVezes: 2 },
  startsAt: brt('2026-01-10'), endsAt: brt('2027-01-10'), ...extra,
});
const lead = (extra = {}) => ({
  name: 'Ana Lima', consultantId: 'c1', consultantAuthUid: 'u1',
  currentContractId: 'k1', currentPlanName: 'Clube+ Start', currentContractStatus: 'ativo', ...extra,
});
const linhas = (nome) => ctx.banco.listar(`artifacts/${ACAD}/public/data/${nome}`).map((c) => ctx.banco.ler(c));

beforeEach(() => { ctx.banco.limpar(); });
afterEach(() => { vi.useRealTimers(); });

describe('trancamentosDaAcademia', () => {
  it('o trancamento marcado para hoje começa, com a volta e o adiamento guardados', async () => {
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), contrato({
      trancaMarcadaDia: '2026-12-10',
      trancaMarcada: { voltaDia: '2027-01-09', voltaTipo: 'data', motivo: 'Viagem', obs: null },
      adiamento: { dias: 30, ids: ['t1'] },
    }));
    ctx.banco.semear(A('stronix_leads', 'l1'), lead());

    const conta = await trancamentosDaAcademia(ACAD, AGORA);
    expect(conta).toEqual({ trancados: 1, reativados: 0, desmarcados: 0 });

    const c = ctx.banco.ler(A(COLECOES.contratos, 'k1'));
    expect(c).toMatchObject({ status: 'trancado', pauseReason: 'Viagem', voltaDia: '2027-01-09', voltaTipo: 'data', trancaMarcadaDia: null, trancaMarcada: null, adiamento: { dias: 30, ids: ['t1'] } });
    expect(c.pausedAt.toISOString()).toBe('2026-12-10T03:00:00.000Z');
    expect(ctx.banco.ler(A('stronix_leads', 'l1')).currentContractStatus).toBe('trancado');

    const [inter] = linhas('stronix_interactions');
    expect(inter).toMatchObject({ consultantName: 'Sistema', via: 'sistema', actorAuthUid: null, type: 'status_change' });
    expect(inter.text).toMatch(/^Contrato trancado a partir de 10\/12\/2026 — Plano Clube\+ Start/);
    expect(inter.text).toContain('Trancamento marcado antes, começou na data.');
    const [reg] = linhas(COLECOES.registro);
    expect(reg).toMatchObject({ origem: 'sistema', porNome: 'Sistema', porAuthUid: null, porId: null, tenantId: ACAD });
  });

  it('o marcado de contrato que deixou de estar ativo só perde a marca', async () => {
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), contrato({ status: 'cancelado', trancaMarcadaDia: '2026-12-09', trancaMarcada: {} }));
    ctx.banco.semear(A('stronix_leads', 'l1'), lead());
    expect(await trancamentosDaAcademia(ACAD, AGORA)).toEqual({ trancados: 0, reativados: 0, desmarcados: 1 });
    expect(ctx.banco.ler(A(COLECOES.contratos, 'k1'))).toMatchObject({ status: 'cancelado', trancaMarcadaDia: null });
    expect(linhas('stronix_interactions')).toEqual([]);
  });

  it('o marcado para depois de hoje fica', async () => {
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), contrato({ trancaMarcadaDia: '2026-12-11', trancaMarcada: {} }));
    expect(await trancamentosDaAcademia(ACAD, AGORA)).toEqual({ trancados: 0, reativados: 0, desmarcados: 0 });
    expect(ctx.banco.ler(A(COLECOES.contratos, 'k1')).status).toBe('ativo');
  });

  it('a volta de hoje reativa, anda o fim e acerta as parcelas adiadas pelos dias reais', async () => {
    // Trancou em 20/11 com 30 dias adiados; a volta foi antecipada para hoje (20 dias).
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), contrato({
      status: 'trancado', pausedAt: brt('2026-11-20'), pauseReason: 'Viagem',
      voltaDia: '2026-12-10', voltaTipo: 'data', adiamento: { dias: 30, ids: ['t1', 't2'] },
    }));
    ctx.banco.semear(A('stronix_leads', 'l1'), lead({
      currentContractStatus: 'trancado', nextFollowUp: new Date('2026-12-10T12:00:00Z'),
      nextFollowUpType: 'Mensagem', nextFollowUpNote: 'Volta do trancamento',
    }));
    ctx.banco.semear(A(COLECOES.titulos, 't1'), { contratoId: 'k1', leadId: 'l1', status: 'aberto', vencimento: '2026-12-20', valorCentavos: 10900 });
    ctx.banco.semear(A(COLECOES.titulos, 't2'), { contratoId: 'k1', leadId: 'l1', status: 'pago', vencimento: '2027-01-20', valorCentavos: 10900 });

    expect(await trancamentosDaAcademia(ACAD, AGORA)).toEqual({ trancados: 0, reativados: 1, desmarcados: 0 });

    const c = ctx.banco.ler(A(COLECOES.contratos, 'k1'));
    expect(c).toMatchObject({ status: 'ativo', pausedAt: null, pausedDaysTotal: 20, voltaDia: null, voltaTipo: null, adiamento: null });
    expect(c.endsAt.toISOString()).toBe(brt('2027-01-30').toISOString());
    expect(c.pauseHistory).toHaveLength(1);

    const l = ctx.banco.ler(A('stronix_leads', 'l1'));
    expect(l.currentContractStatus).toBe('ativo');
    // O contato da volta fica: é a tarefa da Meta de hoje.
    expect(l.nextFollowUpNote).toBe('Volta do trancamento');

    const t1 = ctx.banco.ler(A(COLECOES.titulos, 't1'));
    expect(t1.vencimento).toBe('2026-12-10');
    expect(t1.trocasVencimento).toEqual([{ de: '2026-12-20', para: '2026-12-10', motivo: 'Trancamento do contrato', porId: null, porNome: 'Sistema', em: AGORA.toISOString() }]);
    expect(ctx.banco.ler(A(COLECOES.titulos, 't2')).vencimento).toBe('2027-01-20');

    const [inter] = linhas('stronix_interactions');
    expect(inter.text).toMatch(/^Contrato reativado após 20 dias trancado\./);
    expect(inter.text).toContain('Voltou sozinho na data marcada. 1 parcela adiada ajustada aos dias trancados.');
    const regs = linhas(COLECOES.registro);
    expect(regs.map((r) => r.tipo).sort()).toEqual(['contrato_reativado', 'parcelas_adiadas'].sort());
    expect(regs.every((r) => r.origem === 'sistema' && r.porNome === 'Sistema')).toBe(true);
  });

  it('a volta que passa do limite diz quanto passou', async () => {
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), contrato({
      status: 'trancado', pausedAt: brt('2026-11-10'), pausedDaysTotal: 70, pauseHistory: [{ pausedAt: brt('2026-03-01'), resumedAt: brt('2026-05-10') }],
      voltaDia: '2026-12-10', voltaTipo: 'data',
    }));
    ctx.banco.semear(A('stronix_leads', 'l1'), lead({ currentContractStatus: 'trancado' }));
    await trancamentosDaAcademia(ACAD, AGORA);
    const [inter] = linhas('stronix_interactions');
    expect(inter.text).toContain('Passou 10 dias do limite de trancamento.');
  });

  it('a volta do contrato que já não está trancado não faz nada', async () => {
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), contrato({ status: 'ativo', voltaDia: '2026-12-01', voltaTipo: 'data' }));
    expect(await trancamentosDaAcademia(ACAD, AGORA)).toEqual({ trancados: 0, reativados: 0, desmarcados: 0 });
    expect(linhas('stronix_interactions')).toEqual([]);
  });

  // Code review de 24/12/2026: um contrato com erro parava a volta de todos os outros.
  it('o contrato que dá erro é avisado e contado, e os outros voltam', async () => {
    const parado = (extra) => contrato({ status: 'trancado', pausedAt: brt('2026-11-20'), voltaDia: '2026-12-10', voltaTipo: 'data', ...extra });
    ctx.banco.semear(A(COLECOES.contratos, 'a-ruim'), parado());
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), parado());
    ctx.banco.semear(A('stronix_leads', 'l1'), lead({ currentContractStatus: 'trancado' }));
    vi.spyOn(ctx.banco.adminDb, 'runTransaction').mockRejectedValueOnce(new Error('sem resposta'));
    const erros = [];
    expect(await trancamentosDaAcademia(ACAD, AGORA, async (e) => { erros.push(e); }))
      .toEqual({ trancados: 0, reativados: 1, desmarcados: 0, falharam: 1 });
    expect(erros).toHaveLength(1);
    expect(ctx.banco.ler(A(COLECOES.contratos, 'k1')).status).toBe('ativo');
    expect(ctx.banco.ler(A(COLECOES.contratos, 'a-ruim')).status).toBe('trancado');
  });

  it('o contrato de lead que não existe, ou sem lead, também volta', async () => {
    const parado = { status: 'trancado', pausedAt: brt('2026-11-20'), voltaDia: '2026-12-10', voltaTipo: 'data' };
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), contrato({ ...parado, leadId: 'sumiu' }));
    ctx.banco.semear(A(COLECOES.contratos, 'k2'), contrato({ ...parado, leadId: null }));
    expect(await trancamentosDaAcademia(ACAD, AGORA)).toEqual({ trancados: 0, reativados: 2, desmarcados: 0 });
  });

  it('o marcado para depois do fim do contrato só perde a marca', async () => {
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), contrato({ endsAt: brt('2026-12-05'), trancaMarcadaDia: '2026-12-10', trancaMarcada: { motivo: 'Viagem' } }));
    ctx.banco.semear(A('stronix_leads', 'l1'), lead());
    expect(await trancamentosDaAcademia(ACAD, AGORA)).toEqual({ trancados: 0, reativados: 0, desmarcados: 1 });
    expect(ctx.banco.ler(A(COLECOES.contratos, 'k1'))).toMatchObject({ status: 'ativo', trancaMarcadaDia: null });
  });

  // O caminho inteiro da pergunta do Johnny: tranca até o limite do plano, ninguém
  // mexe, e no fim do limite volta sozinho com a vigência 90 dias maior.
  it('trancado até o limite de 90 dias: volta no dia certo, nunca antes, e o fim anda 90 dias', async () => {
    const base = contrato({ trancamentoRegra: { permite: true, maxDias: 90, maxVezes: null } });
    const plano = planoDoTrancamento({
      contrato: { id: 'k1', ...base }, titulos: [], trancaDia: '2026-12-10', voltaTipo: 'limite', hojeDia: '2026-12-10',
    });
    expect(plano).toMatchObject({ voltaDia: '2027-03-10' });
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), { ...base, status: 'trancado', pausedAt: brt('2026-12-10'), voltaDia: plano.voltaDia, voltaTipo: 'limite' });
    ctx.banco.semear(A('stronix_leads', 'l1'), lead({ currentContractStatus: 'trancado' }));

    await trancamentosDaAcademia(ACAD, new Date('2027-03-09T08:10:00Z'));
    expect(ctx.banco.ler(A(COLECOES.contratos, 'k1')).status).toBe('trancado');

    // A tarefa perdeu dois dias: a volta vale pelo dia do limite, não pelo da rodada.
    await trancamentosDaAcademia(ACAD, new Date('2027-03-12T08:10:00Z'));
    const c = ctx.banco.ler(A(COLECOES.contratos, 'k1'));
    expect(c).toMatchObject({ status: 'ativo', pausedDaysTotal: 90 });
    expect(c.endsAt.toISOString()).toBe(brt('2027-04-10').toISOString());
    const l = ctx.banco.ler(A('stronix_leads', 'l1'));
    expect(l.currentContractStatus).toBe('ativo');
    expect(l.currentContractEndsAt.toISOString()).toBe(brt('2027-04-10').toISOString());

    // Rodar de novo não conta duas vezes.
    await trancamentosDaAcademia(ACAD, new Date('2027-03-13T08:10:00Z'));
    expect(ctx.banco.ler(A(COLECOES.contratos, 'k1')).pausedDaysTotal).toBe(90);
  });

  it('o contrato em uso mexe só no bloco em uso do lead', async () => {
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), contrato({ status: 'trancado', pausedAt: brt('2026-11-30'), voltaDia: '2026-12-10', voltaTipo: 'data' }));
    ctx.banco.semear(A('stronix_leads', 'l1'), lead({ currentContractId: 'k2', currentContractStatus: 'agendado', inUseContractId: 'k1', inUseContractStatus: 'trancado' }));
    await trancamentosDaAcademia(ACAD, AGORA);
    const l = ctx.banco.ler(A('stronix_leads', 'l1'));
    expect(l).toMatchObject({ currentContractStatus: 'agendado', inUseContractStatus: 'ativo' });
  });
});

// O plano agendado acompanha o trancamento (Johnny, 28/12/2026): muda a data de
// início, nunca as parcelas.
describe('o próximo contrato acompanha o trancado', () => {
  const proximo = (extra = {}) => ({
    leadId: 'l1', planName: 'Flow', status: 'ativo', value: 2400, durationMonths: 12, renewedFromId: 'k1', seamless: true,
    startsAt: brt('2027-01-11'), endsAt: brt('2028-01-11'), ...extra,
  });
  const leadComProximo = () => lead({ currentContractId: 'k2', currentPlanName: 'Flow', inUseContractId: 'k1', inUseContractStatus: 'trancado' });
  const k = (id) => ctx.banco.ler(A(COLECOES.contratos, id));
  const oLead = () => ctx.banco.ler(A('stronix_leads', 'l1'));
  const parcela = { leadId: 'l1', contratoId: 'k2', valorCentavos: 20000, vencimento: '2027-01-11', status: 'aberto' };
  const semear = (c, p) => {
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), contrato(c));
    ctx.banco.semear(A(COLECOES.contratos, 'k2'), proximo(p));
    ctx.banco.semear(A('stronix_leads', 'l1'), leadComProximo());
    ctx.banco.semear(A(COLECOES.titulos, 't9'), parcela);
  };
  const parcelaIntacta = () => expect(ctx.banco.ler(A(COLECOES.titulos, 't9'))).toEqual(parcela);

  it('a volta de hoje põe o próximo no dia seguinte ao fim novo, no mesmo lote', async () => {
    semear({ status: 'trancado', pausedAt: brt('2026-11-30'), voltaDia: '2026-12-10', voltaTipo: 'data' });
    expect(await trancamentosDaAcademia(ACAD, AGORA)).toEqual({ trancados: 0, reativados: 1, desmarcados: 0 });
    expect(k('k1').endsAt).toEqual(brt('2027-01-20'));
    expect(k('k2')).toMatchObject({ startsAt: brt('2027-01-21'), endsAt: brt('2028-01-21'), seamless: true, value: 2400 });
    expect(oLead()).toMatchObject({ currentContractStartsAt: brt('2027-01-21'), currentContractEndsAt: brt('2028-01-21'), inUseContractStatus: 'ativo' });
    expect(linhas('stronix_interactions')[0].text).toContain('passa a começar em 21/01/2027, em vez de 11/01/2027.');
    parcelaIntacta();
  });

  it('já movido ao trancar, a volta no dia certo não mexe de novo', async () => {
    semear({
      status: 'trancado', pausedAt: brt('2026-11-30'), voltaDia: '2026-12-10', voltaTipo: 'data',
      proximoMovido: { id: 'k2', inicioDia: '2027-01-11', paraDia: '2027-01-21' },
    }, { startsAt: brt('2027-01-21'), endsAt: brt('2028-01-21') });
    await trancamentosDaAcademia(ACAD, AGORA);
    expect(k('k2').startsAt).toEqual(brt('2027-01-21'));
    expect(k('k1').proximoMovido).toBeNull();
  });

  // Sem data de volta ninguém sabe a data nova na hora de trancar.
  it.each(['2026-12-10', '2026-12-11'])('sem data de volta, o próximo que começaria em %s espera o trancado', async (inicio) => {
    const fim = new Date(brt(inicio).getTime() - 86400000);
    semear({ status: 'trancado', pausedAt: brt('2026-11-30'), voltaDia: null, voltaTipo: 'limite', endsAt: fim },
      { startsAt: brt(inicio), endsAt: brt(inicio.replace('2026', '2027')) });
    expect(await trancamentosDaAcademia(ACAD, AGORA)).toEqual({ trancados: 0, reativados: 0, desmarcados: 0, empurrados: 1 });
    const novo = new Date(brt(inicio).getTime() + 10 * 86400000);
    expect(k('k2').startsAt).toEqual(novo);
    expect(k('k1')).toMatchObject({ status: 'trancado', endsAt: fim });
    expect(k('k1').proximoMovido).toMatchObject({ id: 'k2', inicioDia: inicio });
    expect(linhas('stronix_interactions')).toHaveLength(1);
    expect(linhas(COLECOES.registro)[0]).toMatchObject({ tipo: 'proximo_movido', origem: 'sistema' });
    parcelaIntacta();
    // A segunda rodada do mesmo dia não acha nada para fazer.
    expect(await trancamentosDaAcademia(ACAD, AGORA)).toEqual({ trancados: 0, reativados: 0, desmarcados: 0 });
    expect(linhas('stronix_interactions')).toHaveLength(1);
  });

  it('ainda trancado quando o próximo chega perto de novo: anda outra vez, sem repetir a linha do tempo', async () => {
    semear({ status: 'trancado', pausedAt: brt('2026-11-30'), voltaDia: null, voltaTipo: 'limite', endsAt: brt('2026-12-10') },
      { startsAt: brt('2026-12-11'), endsAt: brt('2027-12-11') });
    await trancamentosDaAcademia(ACAD, AGORA);
    await trancamentosDaAcademia(ACAD, new Date('2026-12-20T08:10:00Z'));
    expect(k('k2').startsAt).toEqual(brt('2026-12-31'));
    expect(k('k1').proximoMovido).toEqual({ id: 'k2', inicioDia: '2026-12-11', paraDia: '2026-12-31' });
    expect(linhas('stronix_interactions')).toHaveLength(1);
    expect(linhas(COLECOES.registro)).toHaveLength(2);
    // Reativado depois, o próximo fica colado no fim de verdade.
    ctx.banco.semear(A(COLECOES.contratos, 'k1'), { ...k('k1'), voltaDia: '2026-12-25' });
    await trancamentosDaAcademia(ACAD, new Date('2026-12-25T08:10:00Z'));
    expect(k('k1').endsAt).toEqual(brt('2027-01-04'));
    expect(k('k2').startsAt).toEqual(brt('2027-01-05'));
  });

  it('o próximo de quem não está trancado começa na data dele', async () => {
    semear({ status: 'ativo', endsAt: brt('2026-12-10') }, { startsAt: brt('2026-12-11'), endsAt: brt('2027-12-11') });
    expect(await trancamentosDaAcademia(ACAD, AGORA)).toEqual({ trancados: 0, reativados: 0, desmarcados: 0 });
    expect(k('k2').startsAt).toEqual(brt('2026-12-11'));
  });
});

describe('peças', () => {
  it('o papel do contrato no lead', () => {
    expect(papelNoLead({ currentContractId: 'k1' }, 'k1')).toBe('current');
    expect(papelNoLead({ currentContractId: 'k2', inUseContractId: 'k1' }, 'k1')).toBe('inUse');
    expect(papelNoLead({ currentContractId: 'k2' }, 'k1')).toBeNull();
  });
  it('só academia com o Stronix 2.0 e não arquivada', () => {
    expect(comTrancamento({ modules: ['faltosos'], status: 'active' })).toBe(true);
    expect(comTrancamento({ modules: ['faltosos'], status: 'archived' })).toBe(false);
    expect(comTrancamento({ modules: [] })).toBe(false);
  });
  it('os nomes das coleções são os de src/lib/firebase.js', () => {
    const fonte = readFileSync(new URL('../../src/lib/firebase.js', import.meta.url), 'utf8');
    const valor = (nome) => fonte.match(new RegExp(`export const ${nome} = '([^']+)'`))?.[1];
    expect(COLECOES).toEqual({ contratos: valor('CONTRACTS_PATH'), titulos: valor('TITULOS_PATH'), registro: valor('REGISTRO_PATH') });
  });
});
