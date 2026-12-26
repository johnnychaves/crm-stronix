// O que saiu no Caixa do dia e o saldo do que está lançado. Puro. O saldo é o
// que entrou, já sem a taxa do cartão, menos as contas pagas. Não é o saldo do
// banco: a despesa que ninguém lançou não aparece aqui.
import { getSafeDateOrNull } from '../dates.js';
import { estaPaga, FORMAS_DE_PAGAR, saiuDaConta } from './contas.js';

// O dinheiro que sai do caixa é o mesmo que entrou nele, então os dois se
// encontram na mesma linha do saldo. As outras formas só batem pelo nome.
export const formaNoSaldo = (forma) => (forma === 'Dinheiro do caixa' ? 'Dinheiro' : forma);
const msDe = (v) => getSafeDateOrNull(v)?.getTime() || 0;

export function saidasDoDia(contasPagas) {
  const contas = (contasPagas || [])
    .filter((c) => estaPaga(c) && c.pagamento)
    .sort((a, b) => msDe(b.pagamento.registradoEm) - msDe(a.pagamento.registradoEm));
  const porForma = new Map();
  let totalCentavos = 0;
  for (const c of contas) {
    const v = saiuDaConta(c);
    totalCentavos += v;
    porForma.set(c.pagamento.forma, (porForma.get(c.pagamento.forma) || 0) + v);
  }
  return {
    totalCentavos,
    porForma: [...porForma.entries()]
      .map(([forma, total]) => ({ forma, totalCentavos: total }))
      .sort((a, b) => b.totalCentavos - a.totalCentavos || FORMAS_DE_PAGAR.indexOf(a.forma) - FORMAS_DE_PAGAR.indexOf(b.forma)),
    contas,
  };
}

// `caixa` é o do caixaDoDia. `parcial` diz que alguma taxa não foi registrada,
// e então o saldo pode estar um pouco acima do verdadeiro.
export function saldoDoDia(caixa, saidas) {
  const porForma = new Map();
  const soma = (forma, v) => porForma.set(formaNoSaldo(forma), (porForma.get(formaNoSaldo(forma)) || 0) + v);
  for (const f of caixa.porForma) soma(f.forma, f.liquidoCentavos);
  for (const f of saidas.porForma) soma(f.forma, -f.totalCentavos);
  return {
    totalCentavos: caixa.liquidoCentavos - saidas.totalCentavos,
    porForma: [...porForma.entries()].map(([forma, totalCentavos]) => ({ forma, totalCentavos })),
    parcial: caixa.semTaxa > 0,
  };
}

// As duas pontas numa lista só, do mais novo para o mais velho.
export function movimentosDoDia(caixa, saidas) {
  return [
    ...caixa.recebimentos.map((titulo) => ({ id: `e-${titulo.id}`, titulo, ms: msDe(titulo.recebimento.registradoEm) })),
    ...saidas.contas.map((conta) => ({ id: `s-${conta.id}`, conta, ms: msDe(conta.pagamento.registradoEm) })),
  ].sort((a, b) => b.ms - a.ms);
}
