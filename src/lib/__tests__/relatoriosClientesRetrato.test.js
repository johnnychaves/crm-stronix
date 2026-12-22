// Sem vir e Clientes bloqueados: as contas do retrato de agora.
import { describe, it, expect } from 'vitest';
import { normalizeContracts } from '../operacional/base.js';
import { contatoDepoisDe, semVirReport, vezesPorSemana, vezesTexto } from '../relatorios/clientes/semVir.js';
import { bloqueadosReport, leadIdsDosBloqueados, parcelasAntesDe } from '../relatorios/clientes/bloqueados.js';

const NOW = new Date('2026-12-22T18:00:00-03:00');
const HOJE = '2026-12-22';
const B = (dia, h = '00:00') => new Date(`${dia}T${h}:00-03:00`);
const users = [{ id: 'ana', name: 'Ana Souza' }, { id: 'bia', name: 'Bia Lima' }];
const planos = [{ id: 'p1', name: 'Clube' }, { id: 'p2', name: 'Funcional' }];
const professores = [{ id: 'f1', name: 'Rafa' }];
const contrato = (id, over = {}) => ({
  id: `c-${id}`, leadId: id, leadName: `Pessoa ${id}`, consultantId: 'ana', planId: 'p1', planName: 'Clube', status: 'ativo',
  value: 1200, durationMonths: 12, startsAt: B('2026-03-01'), endsAt: B('2027-03-01'), createdAt: B('2026-03-01'), ...over,
});
const ctxDe = (contratos, leads = [], over = {}) => ({
  now: NOW, users, planos, professores, graceDays: 15,
  contracts: normalizeContracts(contratos),
  leadsById: new Map(leads.map((l) => [l.id, { name: `Pessoa ${l.id}`, consultantId: 'ana', professorId: 'f1', ...l }])),
  catraca: { contagens: { '2026-11-01': {} } },
  faltas: new Map(), assinaturas: [], titulos: [],
  ...over,
});
const presenca = (ultimoDia, ultimaHora = '07:00', dias = [ultimoDia]) => ({ presenca: { ultimoDia, ultimaHora, dias } });
const celula = (r, id) => r.cells.find((c) => c.key === `situacao:${id}`)?.value;
const quem = (r) => r.rows.map((x) => x.leadId);

describe('Sem vir', () => {
  const semVir = (leads, over, filtro = {}) => semVirReport(ctxDe(leads.map((l) => contrato(l.id)), leads, over), filtro);

  it('conta quem passou de 7 dias, na faixa certa e do mais antigo para o mais novo', () => {
    const r = semVir([
      { id: 'd7', ...presenca('2026-12-15') }, { id: 'd8', ...presenca('2026-12-14') }, { id: 'd14', ...presenca('2026-12-08') },
      { id: 'd15', ...presenca('2026-12-07') }, { id: 'd30', ...presenca('2026-11-22') }, { id: 'd31', ...presenca('2026-11-21') },
    ]);
    expect(quem(r)).toEqual(['d31', 'd30', 'd15', 'd14', 'd8']);
    expect([celula(r, '8-a-14'), celula(r, '15-a-30'), celula(r, 'mais-30')]).toEqual([2, 2, 1]);
    expect(r.pct).toBe(83);
  });

  it('trancado, vencido e quem não tem registro nenhum ficam fora, e o último é contado à parte', () => {
    const r = semVirReport(ctxDe([
      contrato('trancado', { status: 'trancado', pausedAt: B('2026-12-01') }),
      contrato('vencido', { endsAt: B('2026-12-01') }),
      contrato('semnada'), contrato('ok'),
    ], [{ id: 'trancado', ...presenca('2026-11-01') }, { id: 'vencido', ...presenca('2026-11-01') }, { id: 'semnada' }, { id: 'ok', ...presenca('2026-12-01') }]), {});
    expect(quem(r)).toEqual(['ok']);
    expect([r.ativos, r.semRegistro]).toEqual([2, 1]);
  });

  it('vale a presença mais nova entre a da catraca e a dos faltosos', () => {
    const faltas = new Map([['a', { ultimaPresenca: '2026-12-10' }], ['b', { ultimaPresenca: '2026-11-10' }]]);
    const r = semVir([{ id: 'a', ...presenca('2026-12-01') }, { id: 'b', ...presenca('2026-12-12') }], { faltas });
    expect(r.rows.map((x) => [x.leadId, x.dias])).toEqual([['a', 12], ['b', 10]]);
  });

  it('quem nunca passou é medido do começo do contrato, e não ganha uma "última vez" inventada', () => {
    const faltas = new Map([['novo', { inicioFalta: '2026-12-01', ultimaPresenca: '2026-12-01' }]]);
    const r = semVirReport(ctxDe([contrato('novo', { startsAt: B('2026-12-01'), createdAt: B('2026-12-01') })], [{ id: 'novo' }], { faltas }), {});
    expect(r.rows[0]).toMatchObject({ dias: 21, ultima: null, vinha: null });
    expect(r.exportRows[0].ultimaVez).toBe('Ainda não veio');
  });

  it('o contato só vale depois da última presença, de qualquer canal da equipe', () => {
    const base = '2026-12-10';
    expect(contatoDepoisDe({ lastInteractionAt: B('2026-12-10', '09:00') }, null, base)).toBeNull();
    expect(contatoDepoisDe({ lastInteractionAt: B('2026-12-12') }, null, base)).toEqual(B('2026-12-12'));
    expect(contatoDepoisDe({ zapSignalAt: B('2026-12-15') }, null, base)).toEqual(B('2026-12-15'));
    // O último sinal é do aluno, que ainda espera: ninguém falou com ele.
    expect(contatoDepoisDe({ zapSignalAt: B('2026-12-15'), awaitingReplySince: B('2026-12-15') }, null, base)).toBeNull();
    expect(contatoDepoisDe({}, { tarefa: { canal: 'whatsapp', feitaEm: B('2026-12-18') } }, base)).toEqual(B('2026-12-18'));
    expect(contatoDepoisDe({}, { tarefa: { feitaEm: B('2026-12-18') } }, base)).toBeNull();
  });

  it('"Ninguém falou ainda" abre só esses, e o filtro da barra muda a conta', () => {
    const leads = [{ id: 'x', ...presenca('2026-12-01') }, { id: 'y', ...presenca('2026-12-01'), lastInteractionAt: B('2026-12-05'), consultantId: 'bia' }];
    expect(quem(semVir(leads, {}, { recorte: 'situacao:sem-contato' }))).toEqual(['x']);
    const daBia = semVir(leads, {}, { userIds: ['bia'] });
    expect([daBia.total, daBia.ativos, celula(daBia, 'sem-contato')]).toEqual([1, 1, 0]);
  });

  it('quantas vezes vinha: 4 semanas até a última visita, ou só o tempo medido', () => {
    const dias = ['2026-11-12', '2026-11-16', '2026-11-19', '2026-11-23', '2026-11-26', '2026-12-01', '2026-12-03', '2026-12-08'];
    const lead = { presenca: { ultimoDia: '2026-12-08', dias: ['2026-10-20', ...dias] } };
    expect(vezesTexto(vezesPorSemana(lead, '2026-12-08', '2026-11-01'))).toBe('2 vezes');
    expect(vezesPorSemana(lead, '2026-12-08', '2026-12-01')).toBeCloseTo(3 / (8 / 7));
    expect(vezesTexto(vezesPorSemana({ presenca: { ultimoDia: '2026-12-08', dias: ['2026-12-08'] } }, '2026-12-08', null))).toBe('menos de 1 vez');
    expect(vezesPorSemana(lead, '2026-12-10', null)).toBeNull();
  });
});

describe('Clientes bloqueados', () => {
  const titulo = (leadId, vencimento, reais = 100) => ({ leadId, vencimento, valorCentavos: reais * 100, status: 'aberto' });
  const envio = (id, bloqueiaEm, over = {}) => ({ id: `a-${id}`, leadId: id, contratoId: `c-${id}`, status: 'enviado', bloquear: true, bloqueiaEm, ...over });

  it('a parcela bloqueia depois da folga de 5 dias e avisa 3 dias antes', () => {
    const ids = ['p6', 'p5', 'p3', 'p2'];
    const dia = { p6: '2026-12-16', p5: '2026-12-17', p3: '2026-12-19', p2: '2026-12-20' };
    const r = bloqueadosReport(ctxDe(ids.map((i) => contrato(i)), ids.map((id) => ({ id })), { titulos: ids.map((i) => titulo(i, dia[i])) }), {});
    expect(quem(r)).toEqual(['p6']);
    expect(r.rows[0]).toMatchObject({ dias: 0, atraso: 100, motivos: ['parcela'] });
    const vao = bloqueadosReport(ctxDe(ids.map((i) => contrato(i)), [], { titulos: ids.map((i) => titulo(i, dia[i])) }), { recorte: 'situacao:vao-bloquear' });
    expect(vao.rows.map((x) => [x.leadId, x.dias])).toEqual([['p5', 1], ['p3', 3]]);
    expect(vao.grupo).toBe(true);
    expect(vao.total).toBe(1);
  });

  it('a folga e a chave vêm dos avisos da catraca', () => {
    const t = { titulos: [titulo('x', '2026-12-10')] };
    const com = (parcela) => bloqueadosReport(ctxDe([contrato('x')], [], { ...t, catraca: { avisos: { parcela } } }), {});
    expect(com({ ligado: true, dias: 11 }).total).toBe(1);
    expect(com({ ligado: true, dias: 12 }).total).toBe(0);
    const off = com({ ligado: false, dias: 0 });
    expect(off.total).toBe(0);
    expect(off.cells.find((c) => c.key === 'situacao:parcela').note).toBe('aviso desligado');
    expect(parcelasAntesDe({}, HOJE)).toBe(HOJE);
    expect(parcelasAntesDe({ avisos: { parcela: { ligado: true, dias: 0 } } }, HOJE)).toBe('2026-12-25');
  });

  it('vencido entra no dia seguinte ao fim, até 90 dias, e quem renovou ou cancelou fica fora', () => {
    const r = bloqueadosReport(ctxDe([
      contrato('ontem', { endsAt: B('2026-12-21') }),
      contrato('hoje', { endsAt: B('2026-12-22') }),
      contrato('d90', { endsAt: B('2026-09-23') }),
      contrato('d91', { endsAt: B('2026-09-22') }),
      contrato('renovou', { endsAt: B('2026-12-10') }),
      contrato('renovou2', { leadId: 'renovou', renewedFromId: 'c-renovou', startsAt: B('2026-12-11'), endsAt: B('2027-12-11') }),
      contrato('cancelou', { status: 'cancelado', cancelledAt: B('2026-12-10') }),
      contrato('emendado', { endsAt: B('2026-12-23') }),
      contrato('emendado2', { leadId: 'emendado', renewedFromId: 'c-emendado', startsAt: B('2026-12-24'), endsAt: B('2027-12-24') }),
    ]), {});
    expect(r.rows.map((x) => [x.leadId, x.dias])).toEqual([['ontem', 0], ['d90', 89]]);
    expect(celula(r, 'vao-bloquear')).toBe(1);
  });

  it('o contrato não assinado conta depois do prazo, e só enquanto o contrato vale', () => {
    const r = bloqueadosReport(ctxDe([contrato('n'), contrato('logo'), contrato('mais-tarde'), contrato('longe'), contrato('morto', { status: 'cancelado', cancelledAt: B('2026-12-01') })], [], {
      assinaturas: [
        envio('n', B('2026-12-20', '10:00')), envio('logo', B('2026-12-25', '10:00')), envio('mais-tarde', B(HOJE, '20:00')),
        envio('longe', B('2026-12-27')), envio('morto', B('2026-12-02')), envio('apagado', B('2026-12-02')),
      ],
    }), {});
    expect(quem(r)).toEqual(['n']);
    expect(celula(r, 'assinatura')).toBe(1);
    expect(celula(r, 'vao-bloquear')).toBe(2);
  });

  it('trancado nunca é bloqueado, nem com parcela vencida', () => {
    const r = bloqueadosReport(ctxDe([contrato('t', { status: 'trancado', pausedAt: B('2026-12-01') })], [], { titulos: [titulo('t', '2026-11-01')] }), {});
    expect(r.total).toBe(0);
    expect(celula(r, 'vao-bloquear')).toBe(0);
  });

  it('dois motivos: um cliente só, contado nos dois, desde o primeiro', () => {
    const ctx = ctxDe([contrato('d', { endsAt: B('2026-12-15') })], [], { titulos: [titulo('d', '2026-12-01', 80), titulo('d', '2026-12-20', 20)] });
    const r = bloqueadosReport(ctx, {});
    expect(r.total).toBe(1);
    expect(r.rows[0]).toMatchObject({ motivos: ['parcela', 'vencido'], dias: 15, atraso: 100 });
    expect([celula(r, 'parcela'), celula(r, 'vencido')]).toEqual([1, 1]);
    expect(leadIdsDosBloqueados(ctx)).toEqual(['d']);
  });

  it('entrou mesmo assim é a passagem de quando já estava bloqueado', () => {
    const ids = ['antes', 'depois', 'cedo', 'tarde'];
    const leads = [
      { id: 'antes', ...presenca('2026-12-15') }, { id: 'depois', ...presenca('2026-12-16') },
      // Bloqueado hoje às 10h pelo contrato: passou às 7h ainda liberado.
      { id: 'cedo', ...presenca(HOJE, '07:00') }, { id: 'tarde', ...presenca(HOJE, '11:00') },
    ];
    const r = bloqueadosReport(ctxDe(ids.map((i) => contrato(i)), leads, {
      titulos: [titulo('antes', '2026-12-10'), titulo('depois', '2026-12-10')],
      assinaturas: [envio('cedo', B(HOJE, '10:00')), envio('tarde', B(HOJE, '10:00'))],
    }), { recorte: 'situacao:entrou' });
    expect(quem(r).sort()).toEqual(['depois', 'tarde']);
  });

  it('sem acesso ao Financeiro não diz zero: a célula e o valor somem', () => {
    const r = bloqueadosReport(ctxDe([contrato('x', { endsAt: B('2026-12-10') })], [], { titulos: null }), {});
    expect(r.cells.some((c) => c.key === 'situacao:parcela')).toBe(false);
    expect([r.atraso, r.parcelas, r.total]).toEqual([null, 'fora', 1]);
  });

  it('bloqueado na Next Fit: entra até liberar, com a maior das duas dívidas', () => {
    const marcado = (id, valorCentavos, over = {}) => ({
      id, consultantAuthUid: 'uid-ana', bloqueioNextFit: { ativo: true, em: '2026-12-20', devendoDesde: valorCentavos ? '2026-07-18' : null, valorCentavos }, ...over,
    });
    const leads = [
      marcado('so', 11980, presenca('2026-12-20')), marcado('dois', 5000, presenca('2026-12-21')),
      marcado('trancado', 0), marcado('outra', 9900, { consultantAuthUid: 'uid-bia' }),
    ];
    const contratos = [contrato('so'), contrato('dois'), contrato('trancado', { status: 'trancado', pausedAt: B('2026-12-01') }), contrato('outra')];
    const ctx = ctxDe(contratos, leads, { nextFit: leads, titulos: [titulo('dois', '2026-12-10', 80)] });
    const r = bloqueadosReport(ctx, {});
    const linha = (rel, id) => rel.rows.find((x) => x.leadId === id);
    expect(quem(r).sort()).toEqual(['dois', 'outra', 'so', 'trancado']);
    expect(celula(r, 'nextfit')).toBe(4);
    expect(linha(r, 'so')).toMatchObject({ motivos: ['nextfit'], dias: 2, atraso: 119.8, entrou: false });
    expect(linha(r, 'dois')).toMatchObject({ motivos: ['parcela', 'nextfit'], atraso: 80, entrou: true });
    expect(leadIdsDosBloqueados(ctx).sort()).toEqual(['dois', 'outra', 'so', 'trancado']);
    // "Só os dele" não mostra a dívida do cliente de outra pessoa, e sem o Financeiro não há dívida nenhuma.
    expect(linha(bloqueadosReport({ ...ctx, dono: 'uid-ana' }, {}), 'outra')).toMatchObject({ atraso: 0, deveDesde: null });
    expect(linha(bloqueadosReport({ ...ctx, titulos: null }, {}), 'so')).toMatchObject({ atraso: null, deveDesde: null });
    // Sem ninguém marcado, a academia não vê o motivo.
    expect(bloqueadosReport({ ...ctx, nextFit: [] }, {}).cells.some((c) => c.key === 'situacao:nextfit')).toBe(false);
  });
});
