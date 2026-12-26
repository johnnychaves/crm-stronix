// O menu Financeiro (Johnny, 25/12/2026): o item da lateral virou um grupo que
// desliza, com um submenu por assunto, e cada submenu é uma tela com as suas
// abas. Os endereços continuam os de antes (FINANCEIRO_SUBS, em routes.js):
// aqui só se diz a que submenu cada aba pertence. Puro, testado em node.

import { chaveDoItem } from './cobranca.js';
import { ACTIONS, can, isGestor } from '../acesso.js';
import { veQuemAssinaOFit } from './permissoes.js';
import { temNotaFiscal } from '../notaFiscalMes.js';
import { payLigado } from '../pay/link.js';

const secao = (def) => Object.freeze({ ...def, abas: Object.freeze(def.abas) });

// `sub` é a aba que o clique no menu abre (null é o endereço curto). `texto` é
// a frase embaixo do título, e `textoMeu`, a de quem tem "Só os dele". `daConta`
// são as abas que mostram o dinheiro da conta da Stripe, só do gestor (Johnny,
// 25/12/2026); para ele, o clique abre a `subDaConta`. `dentroDe` é o submenu
// que recebe esta seção como uma aba quando ele existe: o STRONIX Fit mora no
// STRONIX Pay (Johnny, 25/12/2026) e só tem submenu próprio na academia sem o Pay.
export const SECOES_DO_FINANCEIRO = Object.freeze([
  secao({
    id: 'receber', label: 'Contas a receber', sub: null, abas: ['cobrar', 'a-receber'],
    texto: 'Quem está devendo e o que ainda vai vencer.', textoMeu: 'Suas parcelas: quem está devendo e o que ainda vai vencer.',
  }),
  secao({
    id: 'pagar', label: 'Contas a pagar', sub: 'pagar', abas: ['pagar'], quando: 'pagar',
    texto: 'O que a academia tem para pagar e o que já pagou.', textoMeu: 'O que a academia tem para pagar e o que já pagou.',
  }),
  secao({
    id: 'caixa', label: 'Caixa do dia', sub: 'caixa', abas: ['caixa'],
    texto: 'O que entrou em cada dia, por forma de pagamento e por pessoa.', textoMeu: 'O que entrou em cada dia, só dos seus clientes.',
    textoComPagar: 'O que entrou e o que saiu em cada dia, por forma de pagamento.',
  }),
  secao({
    id: 'vendas', label: 'Vendas', sub: 'vendas', abas: ['vendas'],
    texto: 'Os contratos e as cobranças vendidos no período.', textoMeu: 'Os contratos e as cobranças vendidos no período, só dos seus clientes.',
  }),
  secao({
    id: 'pay', label: 'STRONIX Pay', sub: 'links', abas: ['pay', 'pagamentos', 'links', 'recorrentes', 'repasses'], quando: 'pay',
    daConta: ['pay', 'pagamentos', 'repasses'], subDaConta: 'pay', textoDaConta: 'O que os alunos pagaram pelo link e pelo cartão, e quando cai no banco.',
    texto: 'Os links de pagamento e quem paga no cartão todo mês.', textoMeu: 'Os links de pagamento e quem paga no cartão todo mês, só dos seus clientes.',
  }),
  secao({
    id: 'fit', label: 'STRONIX Fit', sub: 'fit', abas: ['fit'], quando: 'fit', dentroDe: 'pay',
    texto: 'Os alunos que assinam o STRONIX Fit pelo aplicativo.', textoMeu: 'Os alunos que assinam o STRONIX Fit pelo aplicativo.',
  }),
  secao({
    id: 'notas', label: 'Notas fiscais', sub: 'notas', abas: ['notas'], quando: 'notas',
    texto: 'As notas do mês e as que precisam de você.', textoMeu: 'As notas do mês, só dos seus clientes.',
  }),
]);

// O que esta sessão tem ligado: { pagar, pay, conta, fit, notas }.
export const ligadosDoFinanceiro = (appUser, notaFiscal) => {
  const pay = payLigado(appUser);
  return { pagar: can(appUser, ACTIONS.PAGAR_VER), pay, conta: pay && isGestor(appUser), fit: veQuemAssinaOFit(appUser), notas: temNotaFiscal(notaFiscal) };
};

const ligada = (s, ligados) => !s.quando || ligados[s.quando] === true;
const casaDa = (s, ligados) => SECOES_DO_FINANCEIRO.find((x) => x.id === s.dentroDe && ligada(x, ligados)) || s;

// Os submenus: o do que a academia não usa não existe, e o que mora dentro de
// outro é uma aba dele.
export const secoesDoFinanceiro = (ligados = {}) => SECOES_DO_FINANCEIRO.filter((s) => ligada(s, ligados) && casaDa(s, ligados) === s);

// A aba que a tela desenha para o `sub` do endereço: a que não existe, ou a do
// que está desligado, cai na Cobrar, sem trocar o endereço. A da conta, para
// quem não é gestor, cai na primeira aba do mesmo submenu.
export function abaDoFinanceiro(sub, ligados = {}) {
  if (!ligados.conta) {
    const s = secoesDoFinanceiro(ligados).find((x) => x.daConta?.includes(sub));
    if (s) return s.sub;
  }
  return SECOES_DO_FINANCEIRO.some((s) => ligada(s, ligados) && s.abas.includes(sub)) ? sub : 'cobrar';
}
export const secaoDaAba = (aba, ligados = {}) => casaDa(SECOES_DO_FINANCEIRO.find((s) => s.abas.includes(aba)) || SECOES_DO_FINANCEIRO[0], ligados);

// Quantos itens a fila da Cobrar tem: um por cliente e contrato, a mesma conta
// do itensDaFila, sobre as parcelas vencidas que o sino já lê.
export const itensEmAtraso = (parcelas) => new Set((parcelas || []).map(chaveDoItem)).size;
