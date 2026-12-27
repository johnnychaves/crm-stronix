// A comissão do mês fechado que vira conta a pagar: o que lançar, o que já foi
// lançado em outro fechamento do mesmo mês e o vencimento.
import { describe, expect, it } from 'vitest';
import { contaDaComissao, motivoDoReabrir, planoDasContas, problemaDoVencimento, resumoDasContas, vencimentoSugerido } from '../contasPagar/comissao.js';
import { CATEGORIAS, LIMITES_DA_CONTA } from '../contasPagar/contas.js';

const mes = '2026-11';
const ana = (total) => ({ userId: 'ana', nome: 'Ana', total });
const conta = (volta, o) => ({ id: `com-2026-11-ana-${volta}`, status: 'aberto', valorCentavos: 6000, vencimento: '2026-12-05', ...o });
const plano = (total, volta, contas) => planoDasContas({ mes, pessoas: [ana(total)], volta, contas });

describe('o que falta lançar', () => {
  it('uma conta por pessoa com comissão; zero e negativo não viram conta', () => {
    const p = planoDasContas({ mes, pessoas: [ana(6000), { userId: 'bia', nome: 'Bia', total: 0 }, { userId: 'caio', nome: 'Caio', total: -500 }] });
    expect(p).toEqual({ criar: [{ id: 'com-2026-11-ana-0', userId: 'ana', nome: 'Ana', valorCentavos: 6000 }], aMais: [], totalCentavos: 6000 });
  });

  it('a que já existe neste fechamento não nasce de novo, nem a cancelada à mão', () => {
    expect(plano(6000, 0, [conta(0)]).criar).toEqual([]);
    expect(plano(6000, 0, [conta(0, { status: 'cancelado' })]).criar).toEqual([]);
  });

  it('no fechamento seguinte entra só a diferença do que foi pago; a cancelada não conta', () => {
    expect(plano(8000, 1, [conta(0, { status: 'pago' })]).criar).toMatchObject([{ id: 'com-2026-11-ana-1', valorCentavos: 2000 }]);
    expect(plano(8000, 1, [conta(0, { status: 'cancelado' })]).criar).toMatchObject([{ valorCentavos: 8000 }]);
    expect(plano(9000, 2, [conta(0, { status: 'pago' }), conta(1, { status: 'pago', valorCentavos: 2000 })]).criar).toMatchObject([{ id: 'com-2026-11-ana-2', valorCentavos: 1000 }]);
  });

  it('quem já recebeu mais do que o total de agora só é avisado', () => {
    expect(plano(5000, 1, [conta(0, { status: 'pago' })])).toMatchObject({ criar: [], aMais: [{ nome: 'Ana', centavos: 1000 }] });
    expect(plano(-300, 1, [conta(0, { status: 'pago' })]).aMais).toMatchObject([{ centavos: 6000 }]);
  });
});

describe('a conta', () => {
  it('cabe nos limites, na categoria Pessoal, com o mês da comissão na competência', () => {
    const c = contaDaComissao({ nome: 'A'.repeat(120), valorCentavos: 100 }, { mes, vencimento: '2026-12-05', tenantId: 'acad' });
    expect(c.descricao.length).toBeLessThanOrEqual(LIMITES_DA_CONTA.descricao);
    expect(c.fornecedorNome.length).toBeLessThanOrEqual(LIMITES_DA_CONTA.fornecedor);
    expect(c.competencia).toBe(mes);
    expect(CATEGORIAS.map((x) => x.id)).toContain(c.categoriaId);
    expect(motivoDoReabrir('x'.repeat(300)).length).toBe(LIMITES_DA_CONTA.motivo);
  });

  it('vence no dia 5 do mês seguinte ou, se já passou, hoje', () => {
    expect(vencimentoSugerido('2026-12', '2027-01-02')).toBe('2027-01-05');
    expect(vencimentoSugerido('2026-11', '2026-12-20')).toBe('2026-12-20');
    expect(problemaDoVencimento('', mes)).toBeTruthy();
    expect(problemaDoVencimento('2026-10-31', mes)).toBeTruthy();
    expect(problemaDoVencimento('2026-12-05', mes)).toBe('');
  });

  it('o resumo do mês deixa a cancelada de fora', () => {
    expect(resumoDasContas([conta(0, { status: 'cancelado', vencimento: '2026-11-30' }), conta(1), { ...conta(2), status: 'pago', pagamento: { valorCentavos: 6100 } }]))
      .toEqual({ quantas: 2, totalCentavos: 12100, abertas: 1, abertasCentavos: 6000, pagas: 1, primeiroMes: '2026-12' });
  });
});
