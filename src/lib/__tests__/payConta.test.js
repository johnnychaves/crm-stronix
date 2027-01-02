// As contas da tela do STRONIX Pay (src/lib/pay/conta.js): o que a Stripe manda
// vira linha da Gestão, e os números da tela saem dessas linhas.
import { describe, it, expect } from 'vitest';
import {
  avisosDaDevolucao, devolucaoDaLinha,
  diaDaData, diaDoInstante, dinheiro, filtrosDoMes, janelaDaConta, leadsParaLer, linhasDoMes, mesDaConta, movimentoDoSaldo, numerosDaConta, oQuePagou,
  origensDoMes, pagamentoDaCobranca, planilhaDoMes, previsaoPorDia, quemPagou, repasseDaStripe, saldoDaStripe, situacaoDaLinha, situacaoDoRepasse, somarMes, totaisDasLinhas,
} from '../pay/conta.js';

const seg = (iso) => Date.parse(iso) / 1000;
// A forma é a que a API devolveu na conta de teste em 25/12/2026.
const cobranca = (extra = {}) => ({
  id: 'ch_Um123456', object: 'charge', amount: 14900, amount_captured: 14900, amount_refunded: 0, status: 'succeeded', disputed: false,
  created: seg('2026-12-24T14:20:08Z'), description: 'Plano Clube, parcela 4 de 12', customer: { id: 'cus_1', metadata: {} },
  metadata: { tituloId: 't1', cartaoId: 'c1', tentativa: '1' }, payment_method_details: { type: 'card' },
  billing_details: { name: 'NOME DO CARTAO', email: 'alguem@exemplo.com', tax_id: '52998224725' },
  balance_transaction: { id: 'txn_1', fee: 634, net: 14266, status: 'pending', available_on: seg('2026-12-31T00:00:00Z') },
  ...extra,
});
const linha = (extra) => pagamentoDaCobranca(cobranca(extra));

describe('datas', () => {
  it('o instante é lido em Brasília, e a data de depósito, como data', () => {
    // 1h da manhã de Londres no dia 1º ainda é 31 de dezembro aqui.
    expect(diaDoInstante(seg('2027-01-01T01:00:00Z'))).toBe('2026-12-31');
    // A meia-noite de Londres que a Stripe manda como data não pode virar a véspera.
    expect(diaDaData(seg('2027-01-01T00:00:00Z'))).toBe('2027-01-01');
    expect(diaDaData(null)).toBeNull();
  });
  it('o mês pedido fica entre o começo do Pay e o mês corrente', () => {
    expect(somarMes('2026-12', 1)).toBe('2027-01');
    expect(somarMes('2027-01', -1)).toBe('2026-12');
    expect(mesDaConta('2026-12', '2027-02-10')).toBe('2026-12');
    for (const [pedido, esperado] of [['2027-03', '2027-02'], ['2026-05', '2026-12'], ['x', '2027-02'], [undefined, '2027-02'], ['2026-13', '2027-02']]) expect(mesDaConta(pedido, '2027-02-10'), String(pedido)).toBe(esperado);
  });
  it('o mês corrente volta 40 dias para ver o que está a caminho; o passado é só o mês', () => {
    const agora = janelaDaConta('2027-02', '2027-02-10');
    expect(agora).toMatchObject({ atual: true, de: seg('2027-01-01T03:00:00Z'), ate: seg('2027-03-01T03:00:00Z'), chegaDe: seg('2027-02-01T00:00:00Z'), chegaAte: seg('2027-03-11T00:00:00Z') });
    expect(janelaDaConta('2027-01', '2027-02-10')).toMatchObject({ atual: false, de: seg('2027-01-01T03:00:00Z'), ate: seg('2027-02-01T03:00:00Z'), chegaAte: seg('2027-02-01T00:00:00Z') });
  });
});

describe('da Stripe para a linha', () => {
  it('leva a taxa, o líquido e o dia em que cai, e nada do que a pessoa digitou no cartão', () => {
    const p = linha();
    expect(p).toMatchObject({ dia: '2026-12-24', hora: '11:20', via: 'recorrente', forma: 'Cartão', valorCentavos: 14900, taxaCentavos: 634, liquidoCentavos: 14266, libera: '2026-12-31', aCaminho: true, recusado: false, tituloId: 't1' });
    expect(JSON.stringify(p)).not.toMatch(/NOME DO CARTAO|exemplo\.com|52998224725|cus_/);
  });
  it('sabe de onde veio: link, cartão todo mês, recepção, Fit e Coach', () => {
    const via = (metadata, produto) => linha({ metadata, customer: { id: 'cus_1', metadata: produto ? { produto } : {} } }).via;
    expect(via({ tituloId: 't1' })).toBe('link');
    expect(via({ tituloId: 't1', cartaoId: 'c1' })).toBe('recorrente');
    expect(via({ tituloId: 't1', cartaoId: 'c1', manual: 'a1' })).toBe('recepcao');
    expect(via({}, 'fit')).toBe('fit');
    expect(via({}, 'coach')).toBe('coach');
    expect(via({})).toBe('outro');
    expect(linha({ metadata: null, customer: null }).via).toBe('outro');
  });
  it('a recusa do cartão entra sem dinheiro; o Pix que venceu e a cobrança em andamento não entram', () => {
    expect(linha({ status: 'failed', failure_code: 'insufficient_funds', balance_transaction: null })).toMatchObject({ recusado: true, motivo: 'insufficient_funds', taxaCentavos: 0, liquidoCentavos: 0, libera: null, aCaminho: false });
    expect(linha({ status: 'failed', payment_method_details: { type: 'pix' } })).toBeNull();
    expect(linha({ status: 'pending' })).toBeNull();
  });
  it('a devolução e a contestação viram movimento, e o pagamento e o repasse não', () => {
    const bt = (extra) => ({ id: 'txn_9', amount: -8000, net: -8000, fee: 0, status: 'available', created: seg('2026-12-20T15:00:00Z'), available_on: seg('2026-12-20T00:00:00Z'), ...extra });
    expect(movimentoDoSaldo(bt({ type: 'payment_refund', source: { id: 're_1', charge: 'ch_1' } }))).toMatchObject({ tipo: 'devolucao', cobrancaId: 'ch_1', fonteId: 're_1', liquidoCentavos: -8000 });
    expect(movimentoDoSaldo(bt({ type: 'adjustment', reporting_category: 'dispute', source: 'dp_1' }))).toMatchObject({ tipo: 'contestacao', fonteId: 'dp_1' });
    expect(movimentoDoSaldo(bt({ type: 'stripe_fee' }))).toMatchObject({ tipo: 'ajuste' });
    for (const type of ['charge', 'payment', 'payout', 'payout_failure']) expect(movimentoDoSaldo(bt({ type })), type).toBeNull();
  });
  it('o repasse leva o banco e o final da conta; o saldo soma só o que é em real', () => {
    expect(repasseDaStripe({ id: 'po_1', amount: 94330, arrival_date: seg('2026-12-28T00:00:00Z'), status: 'in_transit', destination: { id: 'ba_1', bank_name: 'Banco X', last4: '4821', account_holder_name: 'Fulano' } }))
      .toEqual({ id: 'po_1', dia: '2026-12-28', valorCentavos: 94330, status: 'in_transit', motivo: null, banco: 'Banco X', final: '4821' });
    expect(repasseDaStripe({ id: 'po_1', amount: 1, arrival_date: 0, status: 'paid', destination: 'ba_1' })).toMatchObject({ banco: null, final: null });
    expect(saldoDaStripe({ available: [{ amount: 100, currency: 'brl' }, { amount: 999, currency: 'usd' }], pending: [{ amount: 57163, currency: 'brl' }] })).toEqual({ livreCentavos: 100, aCaminhoCentavos: 57163 });
  });
});

describe('os números da tela', () => {
  const devolucao = { ...movimentoDoSaldo({ id: 'txn_d', type: 'refund', amount: -8000, net: -8000, fee: 0, status: 'available', created: seg('2026-12-24T12:00:00Z'), available_on: seg('2026-12-24T00:00:00Z'), source: 're_1' }), via: 'link' };
  const pix = linha({ id: 'py_Dois2222', amount: 10000, amount_captured: 10000, metadata: { tituloId: 't2' }, payment_method_details: { type: 'pix' }, created: seg('2026-12-23T15:00:00Z'), balance_transaction: { fee: 119, net: 9881, status: 'available', available_on: seg('2026-12-24T00:00:00Z') } });
  const recusado = linha({ id: 'ch_Tres3333', status: 'failed', balance_transaction: null });
  const doMes = linha();
  const repasse = (id, dia, valorCentavos, status) => ({ id, dia, valorCentavos, status, motivo: null, banco: null, final: null });
  const conta = {
    mes: '2026-12', atual: true, saldo: { livreCentavos: 500, aCaminhoCentavos: 14266 }, pagamentos: [doMes, pix, recusado], movimentos: [devolucao], aCaminho: [doMes],
    repasses: [repasse('po_a', '2026-12-24', 1381, 'paid'), repasse('po_b', '2026-12-28', 700, 'in_transit'), repasse('po_c', '2026-12-22', 300, 'failed'), repasse('po_d', '2027-01-02', 50, 'paid')],
  };

  it('a recusa não soma, o repasse que voltou não conta, e a caminho junta saldo e depósito que saiu', () => {
    expect(numerosDaConta(conta)).toEqual({ pagos: { qtd: 2, centavos: 24900, taxaCentavos: 753 }, noBanco: { qtd: 1, centavos: 1381 }, aCaminho: { centavos: 15466 } });
    expect(numerosDaConta({ ...conta, saldo: null }).aCaminho).toBeNull();
  });
  it('a previsão vai do mais perto ao mais longe, com o depósito que já saiu primeiro', () => {
    expect(previsaoPorDia(conta).map((d) => [d.dia, d.centavos, d.saiu, d.itens?.length ?? null])).toEqual([['2026-12-28', 700, true, null], ['2026-12-31', 14266, false, 1]]);
  });
  it('os filtros só mostram o que o mês tem, e o total tira a devolução', () => {
    const linhas = linhasDoMes(conta);
    expect(linhas.map((l) => l.id)).toEqual(['ch_Um123456', 'ch_Tres3333', 'txn_d', 'py_Dois2222']);
    const filtros = filtrosDoMes(linhas);
    expect(filtros.map((f) => `${f.id} ${f.qtd}`)).toEqual(['todos 4', 'recorrente 1', 'link 1', 'recusados 1', 'devolvidos 1']);
    expect(totaisDasLinhas(linhas)).toEqual({ qtd: 3, valorCentavos: 16900, taxaCentavos: 753, liquidoCentavos: 16147 });
    expect(origensDoMes(conta.pagamentos).map((o) => [o.id, o.centavos])).toEqual([['recorrente', 14900], ['link', 10000]]);
  });
  it('cada situação diz o que aconteceu', () => {
    const s = (l) => situacaoDaLinha(l).texto;
    expect([s(doMes), s(pix), s(recusado), s(devolucao)]).toEqual(['Cai em 31/12', 'Liberado em 24/12', 'Recusado', 'Devolvido ao aluno']);
    expect(s({ ...doMes, devolvidoCentavos: 5000 })).toBe('Devolvido em parte');
    expect(s({ ...doMes, devolvidoCentavos: 14900 })).toBe('Devolvido');
    expect(s({ ...doMes, contestado: true })).toBe('Contestado');
    expect(['paid', 'in_transit', 'failed', 'canceled'].map((status) => situacaoDoRepasse({ status }).texto)).toEqual(['No banco', 'Saiu da Stripe', 'O banco devolveu', 'Cancelado']);
  });
  it('o nome é o do cadastro, e a assinatura do app não finge ser aluno da academia', () => {
    const mapas = { leadsById: new Map([['l2', { name: 'Diego Ramos' }]]), contratosById: new Map([['k1', { leadName: 'Carla Menezes', planName: 'Clube' }]]) };
    const a = { ...doMes, leadId: 'l1', contratoId: 'k1', rotulo: '4 de 12' };
    const b = { ...pix, leadId: 'l2', contratoId: null, rotulo: 'Avaliação física' };
    const fit = { ...doMes, via: 'fit', leadId: null, contratoId: null, rotulo: null, descricao: '' };
    expect([a, b, fit].map((l) => quemPagou(l, mapas))).toEqual(['Carla Menezes', 'Diego Ramos', 'Assinante do STRONIX Fit']);
    expect([a, b, fit].map((l) => oQuePagou(l, mapas))).toEqual(['Clube · 4 de 12', 'Avaliação física', 'Assinatura do STRONIX Fit']);
    expect(leadsParaLer([a, b, fit], mapas.contratosById)).toEqual([b]);
    expect(planilhaDoMes([a], (l) => quemPagou(l, mapas))[0]).toMatchObject({ dia: '24/12/2026', aluno: 'Carla Menezes', via: 'Recorrente', pago: '149,00', taxa: '6,34', liquido: '142,66', situacao: 'Cai em 31/12' });
    expect(dinheiro(-8000)).toBe('− R$ 80,00');
  });
});

describe('devolver ao aluno', () => {
  const l = (extra) => ({ tipo: 'pagamento', via: 'link', forma: 'Pix', tituloId: 't1', leadId: 'l1', valorCentavos: 10000, taxaCentavos: 119, devolvidoCentavos: 0, deixouPaga: true, ...extra });
  it('só o pagamento de uma parcela daqui, inteiro e sem contestação', () => {
    expect(devolucaoDaLinha(l())).toBe('devolver');
    expect(devolucaoDaLinha(l({ deixouPaga: false }))).toBe('devolver');
    for (const extra of [{ tipo: 'devolucao' }, { recusado: true }, { contestado: true }, { leadId: null }, { via: 'fit' }, { via: 'coach' }, { devolvidoCentavos: 3000 }]) expect(devolucaoDaLinha(l(extra)), JSON.stringify(extra)).toBeNull();
  });
  it('a devolvida pelo painel da Stripe só pede para acertar a parcela que ficou paga', () => {
    expect(devolucaoDaLinha(l({ devolvidoCentavos: 10000 }))).toBe('terminar');
    expect(devolucaoDaLinha(l({ devolvidoCentavos: 10000, deixouPaga: false }))).toBeNull();
  });
  it('avisa da parcela, da taxa e do saldo que não cobre', () => {
    const t = (...a) => avisosDaDevolucao(...a).join(' ').replace(/\u00a0/g, ' ');
    expect(t(l(), { livreCentavos: 50000 })).toMatch(/volta a ficar em aberto.*sai do seu saldo livre.*taxa de R\$ 1,19 não volta/);
    expect(t(l(), { livreCentavos: 500 })).toMatch(/Você tem R\$ 5,00 livres.*Pix pode ser recusada/);
    expect(t(l({ forma: 'Cartão' }), { livreCentavos: 500 })).toMatch(/pode ficar esperando.*fatura do cartão/);
    // Sem o saldo lido, nada é afirmado sobre ele.
    expect(t(l())).not.toContain('Você tem');
    expect(t(l({ devolvidoCentavos: 10000 }))).not.toContain('saldo');
  });
});
