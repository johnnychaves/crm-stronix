// A aba Vendas da tela Financeiro (spec 2026-12-02-financeiro-vendas).
import { describe, it, expect } from 'vitest';
import { normalizeContracts } from '../operacional/base.js';
import { salesOf } from '../gerencial/sales.js';
import { avulsasDoPeriodo, instantesDaJanela, janelaVendas, pagamentoDaVenda, PERIODOS_VENDAS, TIPOS_VENDA, vendasDoPeriodo } from '../financeiro/vendas.js';

describe('janelaVendas', () => {
  const HOJE = '2026-12-03'; // quinta-feira

  it('lista os atalhos da aba', () => {
    expect(PERIODOS_VENDAS).toEqual(['hoje', 'semana', 'mes', 'mes-passado']);
  });

  it('sem nada, é o dia de hoje (Johnny, 25/12/2026)', () => {
    expect(janelaVendas({}, HOJE)).toEqual({ tipo: 'hoje', de: HOJE, ate: HOJE, rotulo: 'Hoje' });
  });

  it('esta semana vai de segunda até hoje', () => {
    expect(janelaVendas({ periodo: 'semana' }, HOJE)).toEqual({ tipo: 'semana', de: '2026-11-30', ate: '2026-12-03', rotulo: 'Esta semana' });
  });

  it('na segunda, a semana é só o dia; no domingo, vai de segunda a domingo', () => {
    expect(janelaVendas({ periodo: 'semana' }, '2026-11-30')).toMatchObject({ de: '2026-11-30', ate: '2026-11-30' });
    expect(janelaVendas({ periodo: 'semana' }, '2026-12-06')).toMatchObject({ de: '2026-11-30', ate: '2026-12-06' });
  });

  it('hoje, este mês e mês passado', () => {
    expect(janelaVendas({ periodo: 'hoje' }, HOJE)).toEqual({ tipo: 'hoje', de: HOJE, ate: HOJE, rotulo: 'Hoje' });
    expect(janelaVendas({ periodo: 'mes' }, HOJE)).toEqual({ tipo: 'mes', de: '2026-12-01', ate: HOJE, rotulo: 'Este mês' });
    expect(janelaVendas({ periodo: 'mes-passado' }, HOJE)).toEqual({ tipo: 'mes-passado', de: '2026-11-01', ate: '2026-11-30', rotulo: 'Mês passado' });
    expect(janelaVendas({ periodo: 'mes-passado' }, '2027-01-15')).toMatchObject({ de: '2026-12-01', ate: '2026-12-31' });
    expect(janelaVendas({ periodo: 'mes-passado' }, '2027-03-10')).toMatchObject({ de: '2027-02-01', ate: '2027-02-28' });
  });

  it('o intervalo que vale ganha do atalho e nunca passa de hoje', () => {
    expect(janelaVendas({ periodo: 'hoje', de: '2026-11-01', ate: '2026-11-15' }, HOJE))
      .toEqual({ tipo: 'intervalo', de: '2026-11-01', ate: '2026-11-15', rotulo: '01/11 a 15/11' });
    expect(janelaVendas({ de: '2026-11-20', ate: '2026-12-20' }, HOJE)).toMatchObject({ tipo: 'intervalo', de: '2026-11-20', ate: HOJE, rotulo: '20/11 a 03/12' });
  });

  it('o intervalo que começa depois de hoje, o torto e o atalho desconhecido caem no padrão', () => {
    expect(janelaVendas({ de: '2026-12-10', ate: '2026-12-20' }, HOJE)).toMatchObject({ tipo: 'hoje' });
    expect(janelaVendas({ de: '2026-12-10', ate: '2026-12-01' }, HOJE)).toMatchObject({ tipo: 'hoje' });
    expect(janelaVendas({ periodo: 'ontem' }, HOJE)).toMatchObject({ tipo: 'hoje' });
  });
});

// Instantes em UTC: 13:00 UTC é 10:00 em Brasília.
const em = (dia, h = 13) => new Date(`${dia}T${String(h).padStart(2, '0')}:00:00Z`);
const CRU = [
  { id: 'k1', leadId: 'l1', leadName: 'Mariana Souza', personKey: 'p1', planName: 'Clube+ Start', value: 1307.98, createdAt: em('2026-12-02'), startsAt: em('2026-12-02'), consultantId: 'u1', consultantName: 'Ana Júlia', consultantAuthUid: 'auth-u1' },
  { id: 'k2', leadId: 'l2', leadName: 'Pedro Lima', personKey: 'p2', planName: 'Clube+ Flow', value: 2988, createdAt: em('2026-12-01'), startsAt: em('2026-12-01'), renewedFromId: 'k0', consultantId: 'u2', consultantName: 'Hosiel', consultantAuthUid: 'auth-u2' },
  { id: 'k3', leadId: 'l3', leadName: 'Lucas Melo', personKey: 'p3', planName: 'Clube+ Start', value: 1307.98, createdAt: em('2026-12-01', 12), startsAt: em('2026-12-01'), cancelledAt: em('2026-12-02'), status: 'cancelado', consultantId: 'u1', consultantName: 'Ana Júlia', consultantAuthUid: 'auth-u1' },
  { id: 'k4', leadId: 'l4', leadName: 'Fora', personKey: 'p4', planName: 'Clube+ Start', value: 999, createdAt: em('2026-11-20'), startsAt: em('2026-11-20'), consultantId: 'u1', consultantName: 'Ana Júlia' },
  { id: 'k5', leadId: 'l5', leadName: 'Importado', personKey: 'p5', planName: 'Clube+ Start', value: 999, createdAt: em('2026-12-02'), startsAt: em('2026-12-02'), importBatchId: 'b1', consultantId: 'u1' },
];
const CONTRATOS = normalizeContracts(CRU);
const parcela = (id, contratoId, status = 'aberto', extra = {}) => ({ id, leadId: 'l1', contratoId, status, valorCentavos: 13080, criadoEm: em('2026-12-02'), ...extra });
const TITULOS = [
  ...Array.from({ length: 10 }, (_, i) => parcela(`k1-${i}`, 'k1')),
  parcela('k2-0', 'k2', 'pago', { leadId: 'l2', valorCentavos: 298800 }),
  { id: 'av1', leadId: 'l6', contratoId: null, origem: 'cobranca', descricao: 'Reavaliação física', status: 'pago', valorCentavos: 6900, criadoEm: em('2026-12-02', 15), criadoPorId: 'u2', criadoPorNome: 'Hosiel' },
  { id: 'av2', leadId: 'l7', contratoId: 'k2', origem: 'cobranca', rotulo: 'Diferença', status: 'aberto', valorCentavos: 7900, criadoEm: em('2026-12-01', 18), criadoPorId: 'u1', criadoPorNome: 'Ana Júlia' },
  { id: 'av3', leadId: 'l7', contratoId: null, origem: 'cobranca', descricao: 'Lançada errado', status: 'cancelado', valorCentavos: 5000, criadoEm: em('2026-12-01'), criadoPorId: 'u1' },
  { id: 'av4', leadId: 'l7', contratoId: null, origem: 'cobranca', rotulo: 'Restante', restanteDe: 'av9', status: 'aberto', valorCentavos: 1000, criadoEm: em('2026-12-01'), criadoPorId: 'u1' },
  { id: 'av5', leadId: 'l7', contratoId: 'k2', origem: 'cobranca', renegociadoDe: ['x'], status: 'aberto', valorCentavos: 1000, criadoEm: em('2026-12-01'), criadoPorId: 'u1' },
];
const JANELA = { tipo: 'semana', de: '2026-11-30', ate: '2026-12-03', rotulo: 'Esta semana' };

describe('avulsasDoPeriodo', () => {
  it('só as cobranças lançadas à mão, sem restante, sem renegociação e sem cancelada', () => {
    expect(avulsasDoPeriodo(TITULOS).map((t) => t.id)).toEqual(['av1', 'av2']);
  });
});

describe('pagamentoDaVenda', () => {
  it('conta as parcelas do contrato, fora as de cobrança', () => {
    expect(pagamentoDaVenda('k1', TITULOS)).toBe('10 parcelas');
    expect(pagamentoDaVenda('k2', TITULOS)).toBe('Paga');
    expect(pagamentoDaVenda('k2', [parcela('x', 'k2')])).toBe('À vista');
    expect(pagamentoDaVenda('k3', TITULOS)).toBe('—');
    expect(pagamentoDaVenda('k1', null)).toBe('—');
    expect(pagamentoDaVenda('k2', [parcela('a', 'k2'), parcela('b', 'k2', 'cancelado'), parcela('c', 'k2')])).toBe('2 parcelas');
  });
});

describe('vendasDoPeriodo', () => {
  const v = vendasDoPeriodo({ contratos: CONTRATOS, titulos: TITULOS, janela: JANELA });

  it('soma contratos e avulsas, com a cancelada no total', () => {
    expect(v.contratos).toEqual({ centavos: 130798 + 298800 + 130798, qtd: 3 });
    expect(v.avulsas).toEqual({ centavos: 6900 + 7900, qtd: 2 });
    expect(v.total).toEqual({ centavos: 130798 + 298800 + 130798 + 6900 + 7900, qtd: 5 });
    expect(v.canceladosCentavos).toBe(130798);
  });

  it('separa por tipo, na ordem da barra, só os tipos com venda', () => {
    expect(v.porTipo.map((t) => [t.tipo, t.qtd, t.centavos])).toEqual([
      ['nova', 2, 261596], ['renovacao', 1, 298800], ['avulsa', 2, 14800],
    ]);
    expect(TIPOS_VENDA.map((t) => t.rotulo)).toEqual(['Matrícula nova', 'Renovação', 'Upgrade', 'Retorno', 'Avulsa', 'STRONIX Fit']);
  });

  it('agrupa pelo dia de Brasília, do mais novo para o mais antigo', () => {
    expect(v.dias.map((d) => [d.dia, d.rotulo, d.centavos, d.vendas.map((x) => x.id)])).toEqual([
      ['2026-12-02', 'Quarta, 02/12', 130798 + 6900, ['av1', 'k1']],
      ['2026-12-01', 'Terça, 01/12', 298800 + 130798 + 7900, ['av2', 'k2', 'k3']],
    ]);
    expect(v.dias[0].vendas[1]).toMatchObject({ tipo: 'nova', leadId: 'l1', nome: 'Mariana Souza', detalhe: 'Clube+ Start', vendeu: 'Ana Júlia', pagamento: '10 parcelas', centavos: 130798, cancelada: false });
    expect(v.dias[1].vendas[2]).toMatchObject({ id: 'k3', cancelada: true, pagamento: '—' });
    expect(v.dias[0].vendas[0]).toMatchObject({ tipo: 'avulsa', nome: null, detalhe: 'Reavaliação física', vendeu: 'Hosiel', pagamento: 'Paga', centavos: 6900 });
    expect(v.dias[1].vendas[0]).toMatchObject({ detalhe: 'Diferença', pagamento: 'Em aberto' });
  });

  it('bate com o vendido do Gerencial na mesma janela', () => {
    const { inicio, fim } = instantesDaJanela(JANELA);
    const g = salesOf(CONTRATOS, { start: inicio, end: fim });
    expect(v.contratos.centavos).toBe(Math.round(g.sold * 100));
    expect(v.contratos.qtd).toBe(g.count);
  });

  it('recorta pelo Consultor: contrato por quem vendeu, avulsa por quem lançou', () => {
    const so = vendasDoPeriodo({ contratos: CONTRATOS, titulos: TITULOS, janela: JANELA, resp: ['u2'] });
    expect(so.dias.flatMap((d) => d.vendas.map((x) => x.id)).sort()).toEqual(['av1', 'k2']);
  });

  it('com "Só os dele", só os contratos da pessoa', () => {
    const so = vendasDoPeriodo({ contratos: CONTRATOS, titulos: [], janela: JANELA, dono: 'auth-u2' });
    expect(so.dias.flatMap((d) => d.vendas.map((x) => x.id))).toEqual(['k2']);
  });

  it('sem as parcelas (carregando ou falha), os contratos aparecem com o pagamento em traço', () => {
    const sem = vendasDoPeriodo({ contratos: CONTRATOS, titulos: null, janela: JANELA });
    expect(sem.avulsas).toEqual({ centavos: 0, qtd: 0 });
    expect(sem.dias.flatMap((d) => d.vendas).every((x) => x.pagamento === '—')).toBe(true);
  });

  it('período sem venda', () => {
    const nada = vendasDoPeriodo({ contratos: CONTRATOS, titulos: [], janela: { tipo: 'hoje', de: '2026-12-03', ate: '2026-12-03', rotulo: 'Hoje' } });
    expect(nada.total).toEqual({ centavos: 0, qtd: 0 });
    expect(nada.dias).toEqual([]);
    expect(nada.porTipo).toEqual([]);
  });
});
