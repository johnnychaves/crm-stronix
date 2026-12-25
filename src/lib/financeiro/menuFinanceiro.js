// O menu Financeiro (Johnny, 25/12/2026): o item da lateral virou um grupo que
// desliza, com um submenu por assunto, e cada submenu é uma tela com as suas
// abas. Os endereços continuam os de antes (FINANCEIRO_SUBS, em routes.js):
// aqui só se diz a que submenu cada aba pertence. Puro, testado em node.

import { chaveDoItem } from './cobranca.js';

const secao = (def) => Object.freeze({ ...def, abas: Object.freeze(def.abas) });

// `sub` é a aba que o clique no menu abre (null é o endereço curto). `texto` é
// a frase embaixo do título, e `textoMeu`, a de quem tem "Só os dele".
export const SECOES_DO_FINANCEIRO = Object.freeze([
  secao({
    id: 'receber', label: 'Contas a receber', sub: null, abas: ['cobrar', 'a-receber'],
    texto: 'Quem está devendo e o que ainda vai vencer.', textoMeu: 'Suas parcelas: quem está devendo e o que ainda vai vencer.',
  }),
  secao({
    id: 'caixa', label: 'Caixa do dia', sub: 'caixa', abas: ['caixa'],
    texto: 'O que entrou em cada dia, por forma de pagamento e por pessoa.', textoMeu: 'O que entrou em cada dia, só dos seus clientes.',
  }),
  secao({
    id: 'vendas', label: 'Vendas', sub: 'vendas', abas: ['vendas'],
    texto: 'Os contratos e as cobranças vendidos no período.', textoMeu: 'Os contratos e as cobranças vendidos no período, só dos seus clientes.',
  }),
  secao({
    id: 'pay', label: 'STRONIX Pay', sub: 'links', abas: ['links', 'recorrentes'], quando: 'pay',
    texto: 'Os links de pagamento e quem paga no cartão todo mês.', textoMeu: 'Os links de pagamento e quem paga no cartão todo mês, só dos seus clientes.',
  }),
  secao({
    id: 'fit', label: 'STRONIX Fit', sub: 'fit', abas: ['fit'], quando: 'fit',
    texto: 'Os alunos que assinam o STRONIX Fit pelo aplicativo.', textoMeu: 'Os alunos que assinam o STRONIX Fit pelo aplicativo.',
  }),
  secao({
    id: 'notas', label: 'Notas fiscais', sub: 'notas', abas: ['notas'], quando: 'notas',
    texto: 'As notas do mês e as que precisam de você.', textoMeu: 'As notas do mês, só dos seus clientes.',
  }),
]);

// `ligados`: { pay, fit, notas }. O submenu do que a academia não usa não existe.
export const secoesDoFinanceiro = (ligados = {}) => SECOES_DO_FINANCEIRO.filter((s) => !s.quando || ligados[s.quando] === true);

// A aba que a tela desenha para o `sub` do endereço: a que não existe, ou a do
// que está desligado, cai na Cobrar, sem trocar o endereço.
export function abaDoFinanceiro(sub, ligados = {}) {
  return secoesDoFinanceiro(ligados).some((s) => s.abas.includes(sub)) ? sub : 'cobrar';
}
export const secaoDaAba = (aba) => SECOES_DO_FINANCEIRO.find((s) => s.abas.includes(aba)) || SECOES_DO_FINANCEIRO[0];

// Quantos itens a fila da Cobrar tem: um por cliente e contrato, a mesma conta
// do itensDaFila, sobre as parcelas vencidas que o sino já lê.
export const itensEmAtraso = (parcelas) => new Set((parcelas || []).map(chaveDoItem)).size;
