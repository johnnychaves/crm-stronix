// O STRONIX Fit nas contas da Gestão (Johnny, 25/12/2026): a mensalidade paga pelo
// app soma no faturamento, na meta e no caixa da academia e em nenhum consultor,
// nunca vira dívida, e fora da STRONIX Academia o cartão recusado não é dito.
import { describe, it, expect } from 'vitest';
import {
  assinaturaDoAluno, cancelaramNoMes, cobrancaDoFit, contarSituacoes, entradasDoFit, fitDoMes, idDoTituloFit,
  lerAssinantes, lerPagamentoFit, mensagemDoFit, montarTituloFit, naOrdemDoFit, pagoPorAluno, proximaDoFit,
} from '../financeiro/fit.js';
import { medirMetas } from '../metas/medir.js';
import { faturamento } from '../inicio/numeros.js';
import { vendasDoPeriodo } from '../financeiro/vendas.js';
import { calcularComissoes } from '../comissoes/calcular.js';
import { configDeComissoes } from '../comissoes/regras.js';
import { recebidosSemNota, semNotaDoMes } from '../notaFiscalMes.js';
import { configNotaFiscal } from '../notaFiscal/config.js';

const PAGAMENTO = { pagamento: 'ch_abc123', leadId: 'l1', em: '2026-12-10T01:30:00.000Z', brutoCentavos: 3990, devolvidoCentavos: 0, taxaCentavos: 226 };
const titulo = (over = {}, atual = null) => ({
  id: idDoTituloFit(over.pagamento || PAGAMENTO.pagamento),
  ...montarTituloFit({ tenantId: 'acad', pago: lerPagamentoFit({ ...PAGAMENTO, ...over }), atual, lead: { consultantAuthUid: 'uid-ana' }, carimbo: 'SERVIDOR', agora: new Date('2026-12-20T12:00:00Z') }),
});

describe('o pagamento do Fit vira um título já pago', () => {
  it('o dia é o de Brasília, sem contrato e com a taxa à parte', () => {
    expect(titulo()).toMatchObject({
      origem: 'fit', status: 'pago', contratoId: null, valorCentavos: 3990, vencimento: '2026-12-09', fitData: '2026-12-09',
      recebimento: { valorCentavos: 3990, data: '2026-12-09', taxaCentavos: 226, porNome: 'STRONIX Fit' },
    });
  });

  it('sem a taxa ainda, a chave não vai: o Caixa diz líquido parcial, e não zero de taxa', () => {
    expect(titulo({ taxaCentavos: null }).recebimento).not.toHaveProperty('taxaCentavos');
  });

  it('devolvido em parte fica com o resto; devolvido inteiro sai das contas e nunca vira dívida', () => {
    expect(titulo({ devolvidoCentavos: 1000 })).toMatchObject({ status: 'pago', valorCentavos: 2990, recebimento: { valorCentavos: 2990 } });
    const tudo = titulo({ devolvidoCentavos: 3990 });
    expect(tudo).toMatchObject({ status: 'cancelado', cancelamento: { motivo: 'Pagamento devolvido pela Stripe' } });
    expect(tudo).not.toHaveProperty('recebimento');
    expect(tudo.estornos[0].recebimento.valorCentavos).toBe(3990);
    expect(entradasDoFit([tudo])).toEqual([]);
  });

  it('o aluno que perdeu o cadastro no Coach continua no título de antes', () => {
    expect(titulo({ leadId: null }, { leadId: 'l1' }).leadId).toBe('l1');
  });

  it('recusa o pagamento torto', () => {
    for (const ruim of [{ pagamento: '../x' }, { leadId: 'a/b' }, { em: 'ontem' }, { brutoCentavos: 0 }, { brutoCentavos: 39.9 }, { devolvidoCentavos: 4000 }, { taxaCentavos: -1 }]) {
      expect(lerPagamentoFit({ ...PAGAMENTO, ...ruim })).toBeNull();
    }
  });
});

describe('nas contas da academia', () => {
  const AGORA = new Date(2026, 11, 20, 15);
  const contratos = [];
  const fit = [titulo(), titulo({ pagamento: 'ch_def456', em: '2026-11-15T15:00:00Z' }), titulo({ pagamento: 'ch_dev789', devolvidoCentavos: 3990 })];
  const comum = { id: 'p1', contratoId: null, status: 'pago', origem: 'cobranca', recebimento: { valorCentavos: 5000, forma: 'Pix', data: '2026-12-05' } };

  it('a meta de Faturamento soma na academia e em nenhuma pessoa', () => {
    const [m] = medirMetas({ metas: [{ id: 'f', tipo: 'faturamento', alvo: 100000, divisao: [{ userId: 'ana', alvo: 100000 }] }], mes: '2026-12', agora: AGORA, contratos, titulos: [], fit });
    expect(m).toMatchObject({ feito: 3990, fit: 3990, feitoPorPessoa: {} });
    expect(m.pessoas.every((p) => !p.feito)).toBe(true);
  });

  it('a meta de Receita já recebe o Fit pelas parcelas, uma vez só', () => {
    const [m] = medirMetas({ metas: [{ id: 'r', tipo: 'receita', alvo: 100000, divisao: [] }], mes: '2026-12', agora: AGORA, contratos, titulos: [comum, ...fit], fit });
    expect(m).toMatchObject({ feito: 8990, fit: 3990 });
  });

  it('o faturamento do Início soma o mês e a série, e compara com o mês passado até o mesmo dia', () => {
    const f = faturamento(contratos, AGORA, fit);
    expect(f.valor).toBeCloseTo(39.9);
    expect(f.variacao).toBeCloseTo(0);
    expect(f.serie.find((x) => x.key === '2026-11').valor).toBeCloseTo(39.9);
  });

  const janela = { de: '2026-12-01', ate: '2026-12-31' };
  it('na aba Vendas é uma linha à parte, que some com um consultor escolhido', () => {
    const v = (over) => vendasDoPeriodo({ contratos, titulos: fit, janela, agora: AGORA, resp: [], usersList: [], ...over });
    expect(v().fit).toEqual({ centavos: 3990, qtd: 1 });
    expect(v().dias.flatMap((d) => d.vendas).find((x) => x.tipo === 'fit')).toMatchObject({ detalhe: 'Mensalidade de dezembro', vendeu: 'Academia', pagamento: 'Paga' });
    expect(v({ resp: ['ana'] }).fit).toEqual({ centavos: 0, qtd: 0 });
  });

  it('não gera comissão de ninguém, nem na conta pelo recebimento', () => {
    const regra = { id: 'r1', tipo: 'venda', nome: 'Toda', fixoCentavos: null, percentual: 10, tiposVenda: [], contratos: [], pessoas: [] };
    const contrato = [{ id: 'k1', consultantId: 'ana', leadId: 'l1', status: 'ativo', value: 100 }];
    const r = calcularComissoes({ mes: '2026-12', agora: AGORA, regras: [regra], config: configDeComissoes({ quando: 'recebimento' }), contratos: contrato, titulos: [{ ...fit[0], contratoId: 'k1' }], medidas: [], usersList: [{ id: 'ana', name: 'Ana', role: 'consultant' }] });
    expect(r.pessoas.flatMap((p) => p.vendas)).toEqual([]);
  });

  it('nas notas fiscais aparece como o que entrou sem nota, com o nome dele', () => {
    const config = configNotaFiscal({ notaFiscal: { ligada: true, desde: '2026-12-01' } });
    expect(semNotaDoMes(recebidosSemNota([fit[0]], { config, notas: [] })).partes).toEqual([{ rotulo: 'STRONIX Fit', centavos: 3990 }]);
  });

  it('o mês da aba: quantas mensalidades, o cheio e o líquido', () => {
    expect(fitDoMes([...fit, comum], '2026-12')).toEqual({ qtd: 1, centavos: 3990, taxaCentavos: 226, semTaxa: 0, liquidoCentavos: 3764 });
    expect(fitDoMes([titulo({ taxaCentavos: null })], '2026-12')).toMatchObject({ semTaxa: 1 });
    expect(pagoPorAluno(fit).get('l1')).toBe(7980);
  });
});

describe('quem assina', () => {
  const a = (over) => ({ leadId: 'l1', nome: 'Camila Ribeiro', situacao: 'pagando', desde: '2026-12-01', saiuEm: null, ate: '2027-01-08', ...over });

  it('fora da STRONIX Academia o cartão recusado vira assinando, e campo a mais não passa', () => {
    const corpo = { ligada: true, casa: false, assinantes: [a({ situacao: 'recusado', peso: 70 }), a({ situacao: 'inventada' })] };
    const lido = lerAssinantes(corpo);
    expect(lido.assinantes).toHaveLength(1);
    expect(lido.assinantes[0].situacao).toBe('pagando');
    expect(lido.assinantes[0]).not.toHaveProperty('peso');
    expect(lerAssinantes({ ...corpo, casa: true }).assinantes[0].situacao).toBe('recusado');
  });

  it('a ordem: quem teve o cartão recusado primeiro, quem saiu por último', () => {
    const lista = [a({ situacao: 'cancelou' }), a({ situacao: 'teste' }), a({ situacao: 'pagando', desde: '2026-12-02' }), a(), a({ situacao: 'recusado' })];
    expect(naOrdemDoFit(lista).map((x) => `${x.situacao} ${x.desde.slice(8)}`)).toEqual(['recusado 01', 'pagando 02', 'pagando 01', 'teste 01', 'cancelou 01']);
    expect(contarSituacoes(lista)).toMatchObject({ pagando: 2, teste: 1, recusado: 1, cancelou: 1 });
  });

  it('a próxima cobrança de cada situação', () => {
    const ver = (over, ctx = {}) => cobrancaDoFit(a(over), { hoje: '2026-12-20', ...ctx });
    expect(ver()).toBe('08/01');
    expect(ver({ situacao: 'teste', ate: '2026-12-23' })).toBe('1ª cobrança em 23/12');
    expect(ver({ situacao: 'recusado' })).toBe('O app tenta de novo');
    expect(ver({ situacao: 'cancelou', ate: '2026-12-28' })).toBe('Usa até 28/12');
    expect(ver({ situacao: 'cancelou', ate: '2026-12-10' }, { pago: 0 })).toBe('Usou só o teste');
    // Sem os pagamentos lidos, não afirma que ninguém pagou.
    expect(ver({ situacao: 'cancelou', ate: '2026-12-10' })).toBe('—');
    expect(proximaDoFit(a({ situacao: 'cancelou' }))).toBe('');
  });

  it('acha a assinatura do aluno e quem saiu no mês', () => {
    const lista = [a({ situacao: 'cancelou', saiuEm: '2026-12-05' }), a({ leadId: null })];
    expect(assinaturaDoAluno(lista, 'l1')).toBe(lista[0]);
    expect(assinaturaDoAluno(lista, undefined)).toBeNull();
    expect(cancelaramNoMes(lista, '2026-12')).toHaveLength(1);
    expect(cancelaramNoMes(lista, '2026-11')).toHaveLength(0);
  });

  it('a mensagem do cartão recusado não cobra dívida', () => {
    expect(mensagemDoFit('Camila')).toMatch(/^Oi, Camila!/);
    expect(mensagemDoFit()).not.toMatch(/deve|dívida|atraso/i);
  });
});
