// Os três relatórios de Clientes contra as contas dos painéis: o número da tela
// tem de ser o do Operacional, e cada número tem de ter a lista dele.
import { describe, it, expect } from 'vitest';
import { computeBaseMovement, normalizeContracts } from '../operacional/base.js';
import { renewalCohort, summarizeCohort } from '../operacional/renewal.js';
import { monthPeriod, previousPeriod } from '../period.js';
import { baseReport, saiuEm, situacaoTexto } from '../relatorios/clientes/base.js';
import { saidasReport, SEM_MOTIVO } from '../relatorios/clientes/saidas.js';
import { renovacoesReport, ultimoContatoTexto } from '../relatorios/clientes/renovacoes.js';
import { faixaDoTempo, tempoTexto, nomeDoArquivo } from '../relatorios/clientes/comum.js';

const NOW = new Date(2026, 11, 22, 18, 0);
const D = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const users = [{ id: 'ana', name: 'Ana Souza' }, { id: 'bia', name: 'Bia Lima' }];
const planos = [{ id: 'p1', name: 'Clube + Flow' }, { id: 'p2', name: 'Funcional' }];
const professores = [{ id: 'f1', name: 'Rafa' }, { id: 'f2', name: 'Duda' }];

const ctxDe = (raw, leads = []) => ({
  now: NOW, users, planos, professores, graceDays: 15,
  contracts: normalizeContracts(raw),
  leadsById: new Map(leads.map((l) => [l.id, l])),
});
const contrato = (id, over = {}) => ({
  id, leadId: id, leadName: `Pessoa ${id}`, consultantId: 'ana', planId: 'p1', planName: 'Clube + Flow', status: 'ativo',
  value: 1200, durationMonths: 12, startsAt: D(2026, 3, 1), endsAt: D(2027, 3, 1), createdAt: D(2026, 3, 1), ...over,
});
const DEZ = monthPeriod('2026-12', NOW);
const contra = (p) => previousPeriod(p, NOW);

// Uma academia inventada, sempre a mesma, com um pouco de cada caso.
function academia() {
  let s = 7;
  const rnd = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
  const um = (l) => l[Math.floor(rnd() * l.length)];
  const raw = [];
  const leads = [];
  for (let i = 0; i < 260; i += 1) {
    const id = `l${i}`;
    leads.push({
      id, name: `Pessoa ${i}`, consultantId: um(['ana', 'bia', 'saiu', null]), professorId: um(['f1', 'f2', null]),
      ...(rnd() < 0.08 ? { renewalDeclined: true, renewalDeclineReason: 'Preço' } : {}),
    });
    let inicio = D(2026, 1 + Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 27));
    let antes = null;
    const quantos = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < quantos; k += 1) {
      const meses = um([1, 3, 6, 12]);
      const fim = new Date(inicio.getFullYear(), inicio.getMonth() + meses, inicio.getDate(), 12);
      const c = contrato(`${id}-${k}`, {
        leadId: id, leadName: `Pessoa ${i}`, consultantId: um(['ana', 'bia']), planId: um(['p1', 'p2', 'velho']), planName: 'Plano antigo',
        startsAt: inicio, endsAt: fim, createdAt: inicio, durationMonths: meses, value: 150 * meses,
        renewedFromId: antes && rnd() < 0.7 ? antes : null,
      });
      const sorte = rnd();
      if (sorte < 0.12) {
        c.status = 'cancelado';
        c.cancelledAt = new Date(inicio.getTime() + (fim - inicio) * 0.5);
        c.cancelReason = um(['Preço', 'Mudou de cidade', '']);
      } else if (sorte < 0.2 && k === quantos - 1) {
        c.status = 'trancado';
        c.pausedAt = new Date(inicio.getTime() + (fim - inicio) * 0.4);
        c.voltaDia = '2027-01-10';
      } else if (sorte < 0.24) {
        c.importBatchId = 'lote';
      }
      raw.push(c);
      antes = c.id;
      inicio = new Date(fim.getTime() + Math.floor(rnd() * 50) * 86400000);
      if (inicio > D(2027, 2, 1)) break;
    }
  }
  return ctxDe(raw, leads);
}

describe('os números batem com o Operacional', () => {
  const ctx = academia();
  const meses = ['2026-06', '2026-09', '2026-10', '2026-11', '2026-12'];

  it('a academia do teste tem um pouco de cada caso', () => {
    const { steps, locked } = computeBaseMovement(ctx.contracts, { start: DEZ.start, end: DEZ.end });
    ['entraram', 'voltaram', 'cancelaram', 'venceram'].forEach((k) => expect(steps[k], k).toBeGreaterThan(0));
    expect(locked).toBeGreaterThan(0);
  });

  it.each(meses)('Base de clientes de %s é a ponte do Operacional, com a lista de cada número', (key) => {
    const period = monthPeriod(key, NOW);
    const m = computeBaseMovement(ctx.contracts, { start: period.start, end: period.end });
    const r = baseReport(ctx, { period, cmp: contra(period) });
    expect(r.total).toBe(m.endCount);
    expect(r.inicio).toBe(m.startCount);
    expect(r.rows).toHaveLength(m.endCount);
    expect(r.cells.map((c) => c.value)).toEqual([m.steps.entraram, m.steps.voltaram, m.steps.cancelaram, m.steps.venceram, m.locked]);
    r.cells.filter((c) => c.value > 0).forEach((c) => {
      const lista = baseReport(ctx, { period, recorte: c.key });
      expect(lista.cut).toBe(c.key);
      expect(lista.rows).toHaveLength(c.value);
      expect(new Set(lista.rows.map((x) => x.contract.personKey)).size).toBe(c.value);
    });
    [r.byPlan, r.byOwner, r.byProf, r.byTempo].forEach((aba) => {
      expect(aba.reduce((s, x) => s + x.count, 0)).toBe(m.endCount);
      aba.forEach((x) => expect(baseReport(ctx, { period, recorte: x.key }).rows).toHaveLength(x.count));
    });
  });

  it.each(meses)('Saídas de %s é quem cancelou e quem venceu na Base', (key) => {
    const period = monthPeriod(key, NOW);
    const { steps, startCount } = computeBaseMovement(ctx.contracts, { start: period.start, end: period.end });
    const r = saidasReport(ctx, { period, cmp: contra(period) });
    expect(r.total).toBe(steps.cancelaram + steps.venceram);
    expect(r.cells.slice(0, 2).map((c) => c.value)).toEqual([steps.cancelaram, steps.venceram]);
    expect(r.inicio).toBe(startCount);
    r.rows.forEach((x) => {
      expect(x.quando >= period.start && x.quando < period.end).toBe(true);
    });
    expect(r.byReason.reduce((s, x) => s + x.count, 0)).toBe(r.total);
  });

  it.each([...meses, '2027-01'])('Renovações de %s é a coorte do Operacional, com e sem consultor', (key) => {
    const period = monthPeriod(key, NOW);
    const cohort = renewalCohort(ctx.contracts, {
      start: period.start, end: period.fullEnd, asOf: NOW, graceDays: 15, leadsById: ctx.leadsById,
    });
    const s = summarizeCohort(cohort);
    const r = renovacoesReport(ctx, { period, cmp: contra(period) });
    expect([r.total, r.rate, r.decided]).toEqual([s.cohort, s.rate, s.decided]);
    expect(r.cells.map((c) => c.value)).toEqual([s.cohort, s.counts.renew, s.counts.pending, s.counts.wont, s.counts.lapsed]);
    const ana = renovacoesReport(ctx, { period, userIds: ['ana'] });
    const sAna = summarizeCohort(cohort, { owner: 'ana' });
    expect([ana.total, ana.rate]).toEqual([sAna.cohort, sAna.rate]);
    const linha = r.byOwner.find((x) => x.id === 'ana');
    expect([linha?.leads ?? 0, linha?.conv ?? null]).toEqual([sAna.cohort, sAna.rate]);
  });
});

describe('Base de clientes', () => {
  const ctx = ctxDe([
    contrato('novo', { startsAt: D(2026, 12, 5), createdAt: D(2026, 12, 5), endsAt: D(2027, 12, 5) }),
    contrato('firme'),
    contrato('cancelou', { status: 'cancelado', cancelledAt: D(2026, 12, 10), cancelReason: 'Preço' }),
    contrato('parado', { status: 'trancado', pausedAt: D(2026, 11, 20), voltaDia: '2027-01-08' }),
    contrato('sem-volta', { status: 'trancado', pausedAt: D(2026, 11, 20) }),
    contrato('teste', { teste: true }),
  ], [{ id: 'novo', name: 'Nina', professorId: 'f1', consultantId: 'bia' }]);

  it('diz a situação de cada um e deixa o cliente de teste fora', () => {
    const r = baseReport(ctx, { period: DEZ });
    expect(r.rows.map((x) => [x.name, situacaoTexto(x)])).toEqual([['Nina', 'Novo em 05/12'], ['Pessoa firme', 'Ativo']]);
    const de = (g) => baseReport(ctx, { period: DEZ, recorte: `situacao:${g}` }).rows.map(situacaoTexto);
    expect(de('cancelaram')).toEqual(['Cancelou em 10/12']);
    expect(de('trancados')).toEqual(['Volta em 08/01', 'Trancado']);
  });

  it('o cliente segue o consultor e o professor de hoje, e os filtros valem para todos os números', () => {
    const r = baseReport(ctx, { period: DEZ, userIds: ['bia'], profIds: ['f1'] });
    expect([r.total, r.inicio, ...r.cells.map((c) => c.value)]).toEqual([1, 0, 1, 0, 0, 0, 0]);
    expect(r.rows[0]).toMatchObject({ owner: 'Bia Lima', prof: 'Rafa', plan: 'Clube + Flow' });
    expect(baseReport(ctx, { period: DEZ, planoIds: ['p2'] }).total).toBe(0);
  });

  it('recorte que não existe no período não esconde a lista', () => {
    const r = baseReport(ctx, { period: DEZ, recorte: 'situacao:venceram' });
    expect([r.cut, r.rows.length]).toEqual([null, 2]);
  });

  it('avisa o que mudou a base fora das células', () => {
    const nov = monthPeriod('2026-11', NOW);
    expect(baseReport(ctx, { period: nov }).fora).toBe('Também mudaram a base no período: 2 trancaram.');
    expect(baseReport(ctx, { period: DEZ }).fora).toBeNull();
  });

  it('a planilha leva o contato, e o contrato até de quem cancelou é o dia do cancelamento', () => {
    const r = baseReport(ctx, { period: DEZ, recorte: 'situacao:cancelaram' });
    expect(r.exportRows[0]).toMatchObject({ nome: 'Pessoa cancelou', contratoAte: '10/12/2026', situacao: 'Cancelou em 10/12' });
    expect(r.exportColumns.map((c) => c.key)).toEqual(expect.arrayContaining(['whatsapp', 'cpf', 'clienteDesde']));
  });
});

describe('Saídas', () => {
  const ctx = ctxDe([
    contrato('a', { status: 'cancelado', cancelledAt: D(2026, 12, 10), cancelReason: 'Preço' }),
    contrato('b', { status: 'cancelado', cancelledAt: D(2026, 12, 3) }),
    contrato('c', { startsAt: D(2026, 10, 15), createdAt: D(2026, 10, 15), endsAt: D(2026, 12, 15), durationMonths: 2, value: 300 }),
    contrato('d', { endsAt: D(2026, 12, 12) }),
    contrato('e', {}),
  ], [{ id: 'd', name: 'Dora', renewalDeclined: true, renewalDeclineReason: 'Sem tempo' }]);

  it('conta quem saiu, o motivo, quem tinha menos de 3 meses e quanto pagavam por mês', () => {
    const r = saidasReport(ctx, { period: DEZ });
    expect([r.total, r.inicio, r.pct]).toEqual([4, 5, 80]);
    expect(r.cells.map((c) => c.value)).toEqual([2, 2, 1]);
    expect(r.porMes).toBe(100 + 100 + 150 + 100);
    expect(r.rows.map((x) => [x.name, x.motivo, x.como])).toEqual([
      ['Pessoa c', SEM_MOTIVO, 'Venceu'], ['Dora', 'Sem tempo', 'Venceu'], ['Pessoa a', 'Preço', 'Cancelou'], ['Pessoa b', 'Outro', 'Cancelou'],
    ]);
    expect(saidasReport(ctx, { period: DEZ, recorte: 'motivo:Preço' }).rows).toHaveLength(1);
    expect(saidasReport(ctx, { period: DEZ, recorte: 'situacao:novatos' }).cutLabel).toBe('Tinham menos de 3 meses');
    expect(r.exportRows[0]).toMatchObject({ porMes: '150,00', saiuEm: '15/12/2026', comoSaiu: 'Venceu' });
  });

  it('o dia da saída é o do cancelamento só quando ele veio antes do fim', () => {
    const [antes, depois] = normalizeContracts([
      contrato('x', { status: 'cancelado', cancelledAt: D(2026, 12, 1) }),
      contrato('y', { status: 'cancelado', endsAt: D(2026, 11, 1), cancelledAt: D(2026, 12, 1) }),
    ]).map(saiuEm);
    expect([antes, depois]).toEqual([D(2026, 12, 1), D(2026, 11, 1)]);
  });
});

describe('Renovações', () => {
  it('num mês que ainda não chegou, não há taxa nem comparação, e a lista vai na ordem do vencimento', () => {
    const ctx = ctxDe([
      contrato('tarde', { endsAt: D(2027, 1, 20) }), contrato('cedo', { endsAt: D(2027, 1, 4) }),
    ], [{ id: 'cedo', name: 'Cida', lastInteractionAt: D(2026, 12, 20) }]);
    const jan = monthPeriod('2027-01', NOW);
    const r = renovacoesReport(ctx, { period: jan, cmp: contra(jan) });
    expect([r.futuro, r.rate, r.delta]).toEqual([true, null, null]);
    expect(r.rows.map((x) => [x.name, x.outcome])).toEqual([['Cida', 'pending'], ['Pessoa tarde', 'pending']]);
    expect(r.cells[2].note).toBe('vencem até 31/01');
    expect(r.exportRows[0]).toMatchObject({ venceEm: '04/01/2027', porMes: '100,00', ultimoContato: '20/12/2026', situacao: 'A decidir' });
    expect(nomeDoArquivo('renovacoes', r.window)).toBe('clientes-renovacoes-2027-01-01-a-2027-01-31.csv');
  });

  it('diz há quanto tempo foi o último contato', () => {
    expect([null, D(2026, 12, 22, 9), D(2026, 12, 21, 23), D(2026, 12, 2)].map((d) => ultimoContatoTexto(d, NOW)))
      .toEqual(['Sem registro', 'hoje', 'há 1 dia', 'há 20 dias']);
  });
});

describe('tempo de casa', () => {
  it('conta meses completos e troca de faixa no dia certo', () => {
    expect([0, 2, 3, 5, 6, 11, 12, 23, 24].map((m) => faixaDoTempo(m).id))
      .toEqual(['ate-3', 'ate-3', '3-a-6', '3-a-6', '6-a-12', '6-a-12', '12-a-24', '12-a-24', 'mais-24']);
    expect(tempoTexto(D(2026, 12, 21), NOW)).toBe('1 dia');
    expect(tempoTexto(D(2026, 11, 22), NOW)).toBe('1 mês');
    expect(tempoTexto(D(2025, 11, 23), NOW)).toBe('1 ano');
    expect(tempoTexto(D(2024, 10, 22), NOW)).toBe('2 anos e 2 meses');
  });
});
