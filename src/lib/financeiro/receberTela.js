// O que a tela Receber mostra: nomes das formas, datas em texto e as parcelas
// que aparecem na lista. Puro. As contas do dinheiro são do recebimento.js e do
// acrescimo.js.
export const CREDITO = 'Cartão de crédito';
export const DEBITO = 'Cartão de débito';
// A cobrança no cartão cadastrado (plano com recorrência). Só existe na tela: quem
// grava é o servidor, como Cartão de crédito.
export const PAY = 'STRONIX Pay';

// valor: o que se grava. nome: o que o botão diz (o Pix também cobre depósito).
export const FORMAS_PRINCIPAIS = [
  { valor: CREDITO, nome: 'Crédito' },
  { valor: DEBITO, nome: 'Débito' },
  { valor: 'Pix', nome: 'Pix ou depósito' },
  { valor: 'Dinheiro', nome: 'Dinheiro' },
];
// As menos usadas ficam no menu do botão "Outra".
export const OUTRAS_FORMAS = ['Boleto', 'Transferência'];

// O campo opcional de cada forma sem cartão, que vai em `detalhe`.
export const DETALHE = { Pix: 'ID da transação', Boleto: 'Nº do documento', Transferência: 'Banco de origem' };

export const OUTRO_MOTIVO = 'Outro motivo';

// Quantas parcelas aparecem antes do "Mostrar mais".
export const PARCELAS_MOSTRA = 5;

export const nomeDaForma = (forma) => (forma === 'Pix' ? 'Pix ou depósito' : forma);

export const ddmmaaaa = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
export function somaDias(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// As primeiras parcelas e as que abriram marcadas. Quem desmarca uma dessas
// continua com ela na tela.
export const parcelasVisiveis = (lista, fixas = [], todas = false) =>
  (todas ? lista : lista.filter((t, i) => i < PARCELAS_MOSTRA || fixas.includes(t.id)));

// O destino de uma parcela marcada quando o valor não paga tudo. `linha` é a da
// distribuição; vazio quando ela fica paga por inteiro.
export function destinoDaParcela(linha, brl) {
  if (!linha || !(linha.ficaCentavos > 0)) return '';
  return linha.pagoCentavos > 0 ? `paga ${brl(linha.pagoCentavos)}` : 'fica em aberto';
}
