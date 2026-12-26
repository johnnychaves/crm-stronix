// Sem vir e Clientes bloqueados: as contas do retrato de agora.
import { describe, it, expect } from 'vitest';
import { normalizeContracts } from '../operacional/base.js';
import { contatoDepoisDe, semVirReport, vezesPorSemana, vezesTexto } from '../relatorios/clientes/semVir.js';
import { bloqueadosReport, leadIdsDosBloqueados } from '../relatorios/clientes/bloqueados.js';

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
  const marcado = (id, valorCentavos, over = {}) => ({
    id, consultantAuthUid: 'uid-ana', bloqueioNextFit: { ativo: true, em: '2026-12-20', devendoDesde: valorCentavos ? '2026-07-18' : null, valorCentavos }, ...over,
  });
  const linha = (rel, id) => rel.rows.find((x) => x.leadId === id);
  const envio = (id, bloqueiaEm, over = {}) => ({ id: `a-${id}`, leadId: id, contratoId: `c-${id}`, status: 'enviado', bloquear: true, bloqueiaEm, ...over });

  it('com o bloqueio da Gestão desligado, parcela vencida e contrato vencido não bloqueiam', () => {
    const leads = [marcado('nf', 11980)];
    const r = bloqueadosReport(ctxDe([contrato('nf'), contrato('deve'), contrato('venceu', { endsAt: B('2026-12-10') })], leads, {
      nextFit: leads, veDivida: true,
      titulos: [{ leadId: 'deve', vencimento: '2026-11-01', valorCentavos: 10000, status: 'aberto' }],
    }), {});
    expect(quem(r)).toEqual(['nf']);
    expect(r.rows[0]).toMatchObject({ motivos: ['nextfit'], dias: 2, atraso: 119.8 });
    expect(r.exportRows[0].motivo).toBe('Bloqueado na Next Fit');
    expect(r.cells.map((c) => c.name)).toEqual(['Inadimplência', 'Contrato não assinado', 'Bloqueado na Next Fit', 'Entraram mesmo assim', 'Bloqueiam em até 3 dias']);
    expect([r.total, celula(r, 'nextfit'), celula(r, 'vao-bloquear')]).toEqual([1, 1, 0]);
  });

  it('o cartão recusado até a última tentativa bloqueia, e o que ainda vai tentar não', () => {
    const rec = (status, over = {}) => ({ recorrencia: { status, bloqueadaEm: status === 'bloqueada' ? '2026-12-20' : null, tentativa: { motivo: 'Sem limite no cartão' }, ...over } });
    const r = bloqueadosReport(ctxDe([
      contrato('fim', rec('bloqueada')), contrato('tenta', rec('recusada')), contrato('ok', rec('ativa')),
      contrato('saiu', { ...rec('bloqueada'), status: 'cancelado', cancelledAt: B('2026-12-21') }),
    ], [{ id: 'fim', ...presenca('2026-12-20', '06:30') }]), {});
    expect(quem(r)).toEqual(['fim']);
    // Passou cedo no próprio dia, antes de o cartão acabar as tentativas.
    expect(r.rows[0]).toMatchObject({ motivos: ['cartao'], dias: 2, entrou: false });
    expect(celula(r, 'cartao')).toBe(1);
    expect(r.exportRows[0].motivo).toBe('Cartão recusado');
  });

  it('quem a equipe liberou por alguns dias sai também do cartão recusado', () => {
    const lib = { lead: { id: 'a' }, centavos: 100, parcelas: 1, bloqueio: { bloqueado: false, desde: '2026-12-07', atraso: 10, vencimento: '2026-12-01', liberadoAte: '2026-12-24' } };
    const c = contrato('a', { recorrencia: { status: 'bloqueada', bloqueadaEm: '2026-12-20', tentativa: { motivo: 'x' } } });
    expect(quem(bloqueadosReport(ctxDe([c], [], { inadimplentes: [lib] }), {}))).toEqual([]);
  });

  const devendo = (id, desde, centavos, over = {}) => ({
    lead: { id, consultantAuthUid: 'uid-ana', ...over }, centavos, parcelas: 1,
    bloqueio: { bloqueado: true, desde, atraso: 10, vencimento: '2026-12-01', liberadoAte: null },
  });

  it('a Gestão bloqueia por parcela vencida; o liberado por alguns dias fica de fora', () => {
    const solto = devendo('solto', '2026-12-07', 5000);
    solto.bloqueio.bloqueado = false;
    const r = bloqueadosReport(ctxDe([contrato('a'), contrato('solto')], [], {
      inadimplentes: [devendo('a', '2026-12-07', 11980), solto], veDivida: true, regraDoBloqueio: { ligado: true, dias: 5 },
    }), {});
    expect(quem(r)).toEqual(['a']);
    expect(r.rows[0]).toMatchObject({ motivos: ['inadimplencia'], dias: 15, atraso: 119.8 });
    expect([celula(r, 'inadimplencia'), celula(r, 'nextfit'), r.regra.dias]).toEqual([1, 0, 5]);
    expect(r.exportRows[0].motivo).toBe('Inadimplência');
    expect(r.rows[0].detalhes).toEqual(['Parcela vencida em 01/12']);
  });

  it('quem está liberado tem a célula dele, com o motivo e quando volta, e não conta como bloqueado', () => {
    const solto = devendo('solto', '2026-12-07', 5000, { bloqueioLiberado: { ate: '2026-12-24', motivo: 'Paga na sexta' } });
    solto.bloqueio = { ...solto.bloqueio, bloqueado: false, liberadoAte: '2026-12-24' };
    const ctx = ctxDe([contrato('a'), contrato('solto')], [], { inadimplentes: [devendo('a', '2026-12-07', 11980), solto], veDivida: true });
    const r = bloqueadosReport(ctx, { recorte: 'situacao:liberados' });
    expect([r.total, celula(r, 'liberados'), r.soltos, r.cutLabel]).toEqual([1, 1, true, 'Liberados']);
    expect(quem(r)).toEqual(['solto']);
    expect(r.rows[0]).toMatchObject({ solto: true, dias: 2, atraso: 50, detalhes: ['Parcela vencida em 01/12', 'Liberado: Paga na sexta'] });
    expect(r.exportRows[0]).toMatchObject({ motivo: 'Liberado até 24/12/2026', dias: '' });
    // Sem ninguém liberado, a célula some e o recorte antigo mostra a lista toda.
    const sem = bloqueadosReport({ ...ctx, inadimplentes: ctx.inadimplentes.slice(0, 1) }, { recorte: 'situacao:liberados' });
    expect([celula(sem, 'liberados'), quem(sem)]).toEqual([undefined, ['a']]);
  });

  it('quem deve aqui e veio da Next Fit conta uma vez, com a dívida daqui', () => {
    const r = bloqueadosReport(ctxDe([contrato('a')], [], {
      nextFit: [marcado('a', 50000)], inadimplentes: [devendo('a', '2026-12-07', 11980)], veDivida: true,
    }), {});
    expect(r).toMatchObject({ total: 1, atraso: 119.8 });
    expect(r.rows[0].motivos).toEqual(['inadimplencia', 'nextfit']);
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

  it('trancado não bloqueia pela assinatura, mas fica se está bloqueado na Next Fit', () => {
    const trancado = contrato('t', { status: 'trancado', pausedAt: B('2026-12-01') });
    const ctx = ctxDe([trancado], [], { assinaturas: [envio('t', B('2026-12-10'))] });
    expect(bloqueadosReport(ctx, {}).total).toBe(0);
    expect(quem(bloqueadosReport({ ...ctx, nextFit: [marcado('t', 0)] }, {}))).toEqual(['t']);
  });

  it('dois motivos: um cliente só, contado nos dois, desde o primeiro', () => {
    const ctx = ctxDe([contrato('d')], [], { nextFit: [marcado('d', 8000)], assinaturas: [envio('d', B('2026-12-10', '10:00'))] });
    const r = bloqueadosReport(ctx, {});
    expect(r.total).toBe(1);
    expect(r.rows[0]).toMatchObject({ motivos: ['assinatura', 'nextfit'], dias: 12 });
    expect([celula(r, 'nextfit'), celula(r, 'assinatura')]).toEqual([1, 1]);
    expect(leadIdsDosBloqueados(ctx)).toEqual(['d']);
  });

  it('entrou mesmo assim é a passagem de quando já estava bloqueado', () => {
    const leads = [
      // Da Next Fit só se sabe o dia da lista: a passagem daquele dia não conta.
      marcado('no-dia', 0, presenca('2026-12-20')), marcado('depois', 0, presenca('2026-12-21')),
      // Bloqueado hoje às 10h pelo contrato: passou às 7h ainda liberado.
      { id: 'cedo', ...presenca(HOJE, '07:00') }, { id: 'tarde', ...presenca(HOJE, '11:00') },
    ];
    const r = bloqueadosReport(ctxDe(leads.map((l) => contrato(l.id)), leads, {
      nextFit: leads, assinaturas: [envio('cedo', B(HOJE, '10:00')), envio('tarde', B(HOJE, '10:00'))],
    }), { recorte: 'situacao:entrou' });
    expect(quem(r).sort()).toEqual(['depois', 'tarde']);
  });

  it('a dívida só aparece para quem abre o Financeiro, e em "Só os dele" só a dos clientes da pessoa', () => {
    const leads = [marcado('meu', 11980), marcado('outra', 9900, { consultantAuthUid: 'uid-bia' })];
    const ctx = ctxDe(leads.map((l) => contrato(l.id)), leads, { nextFit: leads, veDivida: true });
    expect(bloqueadosReport(ctx, {})).toMatchObject({ total: 2, atraso: 218.8, divida: 'todas' });
    const dela = bloqueadosReport({ ...ctx, dono: 'uid-ana' }, {});
    expect(dela).toMatchObject({ total: 2, atraso: 119.8, divida: 'minhas' });
    expect(linha(dela, 'outra')).toMatchObject({ atraso: 0, deveDesde: null });
    const sem = bloqueadosReport({ ...ctx, veDivida: false }, {});
    expect([sem.total, sem.atraso, sem.divida]).toEqual([2, null, 'fora']);
    expect(linha(sem, 'meu')).toMatchObject({ atraso: null, deveDesde: null });
  });
});
