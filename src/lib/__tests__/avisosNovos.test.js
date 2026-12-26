// As notificações novas do Início e do sino (spec 2026-11-29-inicio, seção 4):
// a parcela vencida e a meta batida. Quem recebe cada uma, o id estável, a
// parcela que some depois de paga ou cancelada e a meta que só avisa batida.
import { describe, it, expect } from 'vitest';
import { aniversarios, contasParaPagar, idAniversario, idMeta, idParcela, idVendaTrocada, metasBatidas, parcelasAVencer, parcelasVencidas, tituloDaMetaBatida, vendasTrocadas } from '../inicio/avisosNovos.js';
import { medirMetas } from '../metas/medir.js';
import { birthMonthDayOf, planBirthMonthDay } from '../aniversario.js';
import { normalizeContracts } from '../operacional/base.js';
import { buildNotificationFeed } from '../notifications.js';

const HOJE = '2026-11-20';
const gestor = { id: 'g1', role: 'admin' };
const ana = { id: 'ana', role: 'consultant' };
const bruno = { id: 'bruno', role: 'consultant' };
const professor = { id: 'p1', role: 'professor', professorId: 'prof1' };
const contratos = [
  { id: 'k1', leadId: 'l1', leadName: 'Mariana Souza', consultantId: 'ana' },
  { id: 'k2', leadId: 'l2', leadName: 'Rafael Lima', consultantId: 'bruno' },
];
const titulos = [
  { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: '2 de 10', valorCentavos: 27390, vencimento: '2026-11-10', status: 'aberto' },
  { id: 't2', leadId: 'l2', contratoId: 'k2', rotulo: 'Parcela única', valorCentavos: 120000, vencimento: '2026-11-19', status: 'aberto' },
  // Vence hoje: ainda não está vencida.
  { id: 't3', leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', valorCentavos: 27390, vencimento: HOJE, status: 'aberto' },
  // Paga e cancelada: não avisam.
  { id: 't4', leadId: 'l1', contratoId: 'k1', rotulo: '1 de 10', valorCentavos: 27390, vencimento: '2026-10-10', status: 'pago' },
  { id: 't5', leadId: 'l2', contratoId: 'k2', rotulo: 'Entrada', valorCentavos: 5000, vencimento: '2026-10-01', status: 'cancelado' },
];

describe('a parcela vencida', () => {
  it('a cobrança avulsa vencida avisa o gestor e só o consultor que a criou, pela descrição', () => {
    const avulsa = { id: 'a1', leadId: 'l3', contratoId: null, rotulo: 'Avulsa', descricao: 'Reavaliação física', valorCentavos: 6900, vencimento: '2026-11-15', status: 'aberto', criadoPorId: 'ana' };
    const lista = [...titulos, avulsa];
    expect(parcelasVencidas({ titulos: lista, contratos, appUser: gestor, hoje: HOJE }).map((p) => p.tituloId)).toContain('a1');
    expect(parcelasVencidas({ titulos: lista, contratos, appUser: ana, hoje: HOJE }).map((p) => p.tituloId)).toContain('a1');
    expect(parcelasVencidas({ titulos: lista, contratos, appUser: bruno, hoje: HOJE }).map((p) => p.tituloId)).not.toContain('a1');
    const [p] = parcelasVencidas({ titulos: [avulsa], contratos, appUser: gestor, hoje: HOJE });
    // Sem o nome do lead carregado ainda, fica "Cliente".
    expect(p).toMatchObject({ id: 'parcela:a1', leadId: 'l3', rotulo: 'Reavaliação física', nome: 'Cliente' });
    const [comNome] = parcelasVencidas({ titulos: [avulsa], contratos, appUser: gestor, hoje: HOJE, nomesDosLeads: { l3: 'Carla Souza' } });
    expect(comNome.nome).toBe('Carla Souza');
  });

  it('o gestor recebe as de todos, o consultor só as da carteira dele, e o professor nenhuma', () => {
    expect(parcelasVencidas({ titulos, contratos, appUser: gestor, hoje: HOJE }).map((p) => p.tituloId)).toEqual(['t2', 't1']);
    expect(parcelasVencidas({ titulos, contratos, appUser: ana, hoje: HOJE }).map((p) => p.tituloId)).toEqual(['t1']);
    expect(parcelasVencidas({ titulos, contratos, appUser: bruno, hoje: HOJE }).map((p) => p.tituloId)).toEqual(['t2']);
    expect(parcelasVencidas({ titulos, contratos, appUser: professor, hoje: HOJE })).toEqual([]);
  });

  it('tem o id estável, o nome do cliente, o rótulo e o valor', () => {
    const [p] = parcelasVencidas({ titulos, contratos, appUser: ana, hoje: HOJE });
    expect(p).toMatchObject({ id: 'parcela:t1', leadId: 'l1', nome: 'Mariana Souza', rotulo: '2 de 10', valorCentavos: 27390, vencimento: '2026-11-10' });
    expect(idParcela('t1')).toBe('parcela:t1');
    // A data do aviso é o dia seguinte ao vencimento.
    expect(p.at).toEqual(new Date(2026, 10, 11));
  });

  it('some da lista depois de paga ou cancelada', () => {
    const pago = titulos.map((t) => (t.id === 't1' ? { ...t, status: 'pago' } : t));
    expect(parcelasVencidas({ titulos: pago, contratos, appUser: ana, hoje: HOJE })).toEqual([]);
    const cancelado = titulos.map((t) => (t.id === 't1' ? { ...t, status: 'cancelado' } : t));
    expect(parcelasVencidas({ titulos: cancelado, contratos, appUser: ana, hoje: HOJE })).toEqual([]);
  });
});

describe('a parcela a vencer', () => {
  const t = (id, vencimento, extra) => ({ ...titulos[0], id, vencimento, ...extra });

  it('pega de hoje até daqui a 3 dias, a mais próxima primeiro, com id próprio', () => {
    const lista = [t('longe', '2026-11-24'), t('limite', '2026-11-23'), t('hoje', HOJE), t('venceu', '2026-11-19'), t('paga', HOJE, { status: 'pago' })];
    const saida = parcelasAVencer({ titulos: lista, contratos, appUser: gestor, hoje: HOJE });
    expect(saida.map((p) => p.id)).toEqual(['a-vencer:hoje', 'a-vencer:limite']);
    expect(saida[0].id).not.toBe(idParcela('hoje'));
  });

  it('o consultor recebe só a dos contratos dele, e o professor nenhuma', () => {
    const lista = [t('daAna', HOJE)];
    const de = (appUser) => parcelasAVencer({ titulos: lista, contratos, appUser, hoje: HOJE }).length;
    expect([de(ana), de(bruno), de(professor)]).toEqual([1, 0, 0]);
  });
});

describe('a meta batida', () => {
  const planos = [{ id: 'p1', name: 'Clube+ Start' }];
  const medidas = [
    { id: 'mf', tipo: 'faturamento', alvo: 100, feito: 120, batida: true, porDia: [0, 40, 80, 100, 120], pessoas: [{ userId: 'ana', alvo: 50, feito: 60 }, { userId: 'bruno', alvo: 50, feito: 60 }] },
    { id: 'mv', tipo: 'vendas_contrato', planoId: 'p1', alvo: 10, feito: 6, batida: false, porDia: null, pessoas: [{ userId: 'ana', alvo: 3, feito: 4 }, { userId: 'bruno', alvo: 7, feito: 2 }] },
  ];

  it('o gestor recebe as metas da academia que passaram do alvo', () => {
    const m = metasBatidas({ medidas, mes: '2026-11', appUser: gestor, planos });
    expect(m.map((x) => x.id)).toEqual(['meta:2026-11:mf']);
    expect(m[0]).toMatchObject({ metaId: 'mf', nome: 'Faturamento', parte: false });
    // O dia em que o acumulado passou do alvo.
    expect(m[0].at).toEqual(new Date(2026, 10, 4));
  });

  it('o consultor recebe a parte dele batida e as metas da academia batidas', () => {
    const daAna = metasBatidas({ medidas, mes: '2026-11', appUser: ana, planos });
    expect(daAna.map((x) => x.id)).toEqual(['meta:2026-11:mf', 'meta:2026-11:mf:parte', 'meta:2026-11:mv:parte']);
    expect(daAna[2]).toMatchObject({ nome: 'Vendas Clube+ Start', parte: true });
    const doBruno = metasBatidas({ medidas, mes: '2026-11', appUser: bruno, planos });
    expect(doBruno.map((x) => x.id)).toEqual(['meta:2026-11:mf', 'meta:2026-11:mf:parte']);
    expect(metasBatidas({ medidas, mes: '2026-11', appUser: professor, planos })).toEqual([]);
  });

  it('com níveis: um aviso por nível alcançado, com o id da Meta igual ao de hoje', () => {
    const NIVEIS = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }, { id: 'hiper', nome: 'Hipermeta' }];
    const D = (d) => new Date(2026, 10, d, 10);
    const contratosMes = [
      { id: 'k1', leadId: 'l1', personKey: 'l1', consultantId: 'ana', value: 600, status: 'ativo', createdAt: D(2), startsAt: D(2), endsAt: D(30) },
      { id: 'k2', leadId: 'l2', personKey: 'l2', consultantId: 'bruno', value: 500, status: 'ativo', createdAt: D(5), startsAt: D(5), endsAt: D(30) },
    ];
    const medidasN = medirMetas({
      metas: [{ id: 'mf', tipo: 'faturamento', alvo: 100000, divisao: [{ userId: 'ana', alvo: 50000 }], niveis: { super: { alvo: 110000, divisao: [{ userId: 'ana', alvo: 55000 }] }, hiper: { alvo: 200000, divisao: [] } } }],
      mes: '2026-11', agora: D(20), contratos: contratosMes, titulos: [], niveis: NIVEIS,
    });
    const doGestor = metasBatidas({ medidas: medidasN, mes: '2026-11', appUser: gestor, planos });
    expect(doGestor.map((x) => x.id)).toEqual(['meta:2026-11:mf', 'meta:2026-11:mf:super']);
    expect(doGestor.map(tituloDaMetaBatida)).toEqual(['Meta batida: Faturamento', 'Supermeta batida: Faturamento']);
    // A Meta e a Supermeta batem no dia 5, quando o acumulado chega a R$ 1.100.
    expect(doGestor[0].at).toEqual(new Date(2026, 10, 5));
    const daAna = metasBatidas({ medidas: medidasN, mes: '2026-11', appUser: ana, planos });
    expect(daAna.map((x) => x.id)).toEqual(['meta:2026-11:mf', 'meta:2026-11:mf:super', 'meta:2026-11:mf:parte', 'meta:2026-11:mf:super:parte']);
    expect(tituloDaMetaBatida(daAna[3])).toBe('Sua parte da Supermeta foi batida: Faturamento');
  });

  it('o id é uma vez por meta e por mês', () => {
    expect(idMeta('2026-11', 'mf')).toBe('meta:2026-11:mf');
    expect(idMeta('2026-12', 'mf')).toBe('meta:2026-12:mf');
    expect(idMeta('2026-11', 'mf', true)).toBe('meta:2026-11:mf:parte');
    expect(idMeta('2026-11', 'mf', false, 'meta')).toBe('meta:2026-11:mf');
    expect(idMeta('2026-11', 'mf', true, 'super')).toBe('meta:2026-11:mf:super:parte');
  });
});

describe('no feed do sino', () => {
  it('as notificações novas entram com o "já li" pelo id e contam como não lidas', () => {
    const parcelas = parcelasVencidas({ titulos, contratos, appUser: gestor, hoje: HOJE });
    const feed = buildNotificationFeed({ appUser: gestor, parcelas, metasBatidas: [], seenIds: ['parcela:t2'] });
    expect(feed.parcelas.map((p) => [p.id, p.unread])).toEqual([['parcela:t2', false], ['parcela:t1', true]]);
    expect(feed.unreadCount).toBe(1);
    expect(feed.idsNovos).toEqual(['parcela:t2', 'parcela:t1']);
  });
});

describe('o aniversário hoje', () => {
  const D = (y, m, d) => new Date(y, m - 1, d, 10);
  const vigente = (id, leadId, consultantId, planId = 'p1') => ({ id, leadId, consultantId, planId, status: 'ativo', createdAt: D(2026, 1, 5), startsAt: D(2026, 1, 5), endsAt: D(2027, 1, 5) });
  const cs = normalizeContracts([
    vigente('a1', 'l1', 'ana'),
    vigente('a2', 'l2', 'bruno', 'p2'),
    // Venceu: não é cliente ativo.
    { id: 'a3', leadId: 'l3', consultantId: 'ana', planId: 'p1', status: 'ativo', createdAt: D(2025, 1, 5), startsAt: D(2025, 1, 5), endsAt: D(2026, 1, 5) },
  ]);
  const leads = [
    { id: 'l1', name: 'Camila Rocha', birthDate: new Date(1998, 10, 20), birthMonthDay: '11-20', professorId: 'prof1' },
    { id: 'l2', name: 'Paulo Lima', birthDate: '1990-11-20', birthMonthDay: '11-20', professorId: 'prof2' },
    { id: 'l3', name: 'Rita Alves', birthDate: new Date(1985, 10, 20), birthMonthDay: '11-20', professorId: 'prof1' },
    // Faz aniversário amanhã: não avisa hoje.
    { id: 'l4', name: 'Bia Souza', birthDate: new Date(2000, 10, 21), birthMonthDay: '11-21', professorId: 'prof1' },
  ];
  const planos = [{ id: 'p1', name: 'Pilates', modalityIds: ['pil'] }, { id: 'p2', name: 'Funcional', modalityIds: ['fun'] }];
  const conta = (appUser, extra = {}) => aniversarios({ leads, contratos: cs, appUser, hoje: HOJE, planos, ...extra }).map((a) => a.leadId);

  it('o campo birthMonthDay sai do dia do calendário, sem passar pelo fuso', () => {
    expect(birthMonthDayOf(new Date(1998, 10, 20))).toBe('11-20');
    expect(birthMonthDayOf('1990-02-03')).toBe('02-03');
    // O Timestamp gravado à meia-noite local (aqui, a do processo).
    expect(birthMonthDayOf({ seconds: new Date(1990, 1, 3).getTime() / 1000 })).toBe('02-03');
    expect(birthMonthDayOf(null)).toBe(null);
    expect(birthMonthDayOf('')).toBe(null);
  });

  it('o gestor recebe os clientes ativos de todos, o consultor os da carteira, e só no dia', () => {
    expect(conta(gestor)).toEqual(['l1', 'l2']);
    expect(conta(ana)).toEqual(['l1']);
    expect(conta(bruno)).toEqual(['l2']);
  });

  it('o professor recebe os da turma dele, com contrato da modalidade vigente', () => {
    const prof = { id: 'prof1', modalidadeIds: ['pil'] };
    expect(conta(professor, { professor: prof })).toEqual(['l1']);
    expect(conta(professor)).toEqual([]);
  });

  it('o id é por lead e por ano, com a idade que a pessoa faz', () => {
    const [a] = aniversarios({ leads, contratos: cs, appUser: ana, hoje: HOJE, planos });
    expect(a).toMatchObject({ id: 'aniver:l1:2026', leadId: 'l1', nome: 'Camila Rocha', idade: 28 });
    expect(idAniversario('l1', '2027')).toBe('aniver:l1:2027');
  });
});

describe('o acerto dos leads antigos', () => {
  it('lista só quem precisa do campo, e rodar de novo não acha nada', () => {
    const leads = [
      { id: 'a', birthDate: new Date(1990, 4, 10) },
      { id: 'b', birthDate: new Date(1990, 4, 10), birthMonthDay: '05-10' },
      { id: 'c' },
      { id: 'd', birthMonthDay: '01-01' },
      { id: 'e', birthDate: new Date(1990, 4, 10), birthMonthDay: '05-11' },
    ];
    expect(planBirthMonthDay(leads)).toEqual([
      { id: 'a', de: null, para: '05-10' },
      { id: 'd', de: '01-01', para: null },
      { id: 'e', de: '05-11', para: '05-10' },
    ]);
    const depois = leads.map((l) => ({ ...l, birthMonthDay: birthMonthDayOf(l.birthDate) }));
    expect(planBirthMonthDay(depois)).toEqual([]);
  });
});

describe('a venda registrada para outra pessoa', () => {
  const AGORA = new Date(2026, 10, 20, 15);
  const troca = (deId, motivo = 'Fechou na recepção') => ({ deId, deNome: 'Ana Souza', motivo, porId: 'g1', porNome: 'Johnny' });
  const cs = [
    { id: 'k1', leadId: 'l1', leadName: 'Mariana Souza', consultantId: 'bruno', consultantName: 'Bruno Lima', responsavelTrocado: troca('ana'), createdAt: new Date(2026, 10, 18) },
    // Sem troca: ninguém recebe.
    { id: 'k2', leadId: 'l2', leadName: 'Rafael Lima', consultantId: 'ana', consultantName: 'Ana Souza', createdAt: new Date(2026, 10, 19) },
    // Fora da janela de 30 dias.
    { id: 'k3', leadId: 'l3', leadName: 'Rita Alves', consultantId: 'bruno', consultantName: 'Bruno Lima', responsavelTrocado: troca('ana'), createdAt: new Date(2026, 9, 1) },
  ];

  it('o antigo responsável recebe, com o motivo, e os outros não', () => {
    const daAna = vendasTrocadas({ contratos: cs, appUser: ana, agora: AGORA });
    expect(daAna).toEqual([{ id: 'venda-trocada:k1', contratoId: 'k1', leadId: 'l1', nome: 'Mariana Souza', para: 'Bruno Lima', motivo: 'Fechou na recepção', at: new Date(2026, 10, 18) }]);
    expect(vendasTrocadas({ contratos: cs, appUser: bruno, agora: AGORA })).toEqual([]);
    expect(vendasTrocadas({ contratos: cs, appUser: gestor, agora: AGORA })).toEqual([]);
    expect(idVendaTrocada('k1')).toBe('venda-trocada:k1');
  });

  it('entra no feed do sino com o "já li" pelo id', () => {
    const lista = vendasTrocadas({ contratos: cs, appUser: ana, agora: AGORA });
    const feed = buildNotificationFeed({ appUser: ana, vendasTrocadas: lista, seenIds: [] });
    expect(feed.vendasTrocadas.map((v) => [v.id, v.unread])).toEqual([['venda-trocada:k1', true]]);
    expect(feed.idsNovos).toEqual(['venda-trocada:k1']);
    expect(feed.unreadCount).toBe(1);
  });
});

describe('contasParaPagar', () => {
  const conta = (id, vencimento, extra) => ({ id, descricao: `Conta ${id}`, vencimento, valorCentavos: 100, status: 'aberto', ...extra });
  it('separa as atrasadas das de hoje, e a paga, a cancelada e a de amanhã ficam fora', () => {
    const { contasAtrasadas, contasDeHoje } = contasParaPagar({
      contas: [
        conta('hoje', '2026-11-30'), conta('velha', '2026-11-10', { parcela: { n: 2, de: 3 } }), conta('velhinha', '2026-10-01'),
        conta('amanha', '2026-12-01'), conta('paga', '2026-11-10', { status: 'pago' }), conta('fora', '2026-11-30', { status: 'cancelado' }),
      ],
      hoje: '2026-11-30',
    });
    expect(contasAtrasadas.map((c) => c.id)).toEqual(['pagar-atrasada:velhinha', 'pagar-atrasada:velha']);
    expect(contasDeHoje.map((c) => [c.id, c.contaId, c.nome])).toEqual([['pagar-hoje:hoje', 'hoje', 'Conta hoje']]);
    expect(contasParaPagar({ contas: null, hoje: '2026-11-30' })).toEqual({ contasAtrasadas: [], contasDeHoje: [] });
  });
});
