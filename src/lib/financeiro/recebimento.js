// src/lib/financeiro/recebimento.js
// As contas da tela de recebimento: a distribuição do dinheiro pelos títulos,
// o CPF e a máscara de reais. Puro e sem import, valores em centavos inteiros.

export const BANDEIRAS = Object.freeze(['Visa', 'Mastercard', 'Elo', 'Hipercard', 'American Express', 'Outra']);

export const PASSA_DO_TOTAL = 'O valor recebido passa do total dos títulos marcados.';

// O dinheiro paga os títulos na ordem; só o último que recebe algo pode ficar em parte.
export function distribuirRecebimento(titulos, recebidoCentavos) {
  const falha = (problema) => ({ linhas: [], restanteCentavos: 0, problema });
  if (!Array.isArray(titulos) || titulos.length === 0) return falha('Marque ao menos um título.');
  if (!Number.isInteger(recebidoCentavos) || recebidoCentavos <= 0) return falha('Informe o valor recebido.');
  if (recebidoCentavos > titulos.reduce((s, t) => s + t.valorCentavos, 0)) {
    return falha(PASSA_DO_TOTAL);
  }
  let sobra = recebidoCentavos;
  let restanteCentavos = 0;
  const linhas = titulos.map(({ id, valorCentavos }) => {
    const pagoCentavos = Math.min(sobra, valorCentavos);
    sobra -= pagoCentavos;
    const ficaCentavos = valorCentavos - pagoCentavos;
    if (pagoCentavos > 0 && ficaCentavos > 0) restanteCentavos = ficaCentavos;
    return { id, valorCentavos, pagoCentavos, ficaCentavos };
  });
  return { linhas, restanteCentavos };
}

const soDigitos = (t) => String(t ?? '').replace(/\D/g, '');

export function cpfValido(texto) {
  const d = soDigitos(texto);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const digito = (n) => {
    let soma = 0;
    for (let i = 0; i < n; i += 1) soma += Number(d[i]) * (n + 1 - i);
    return ((soma * 10) % 11) % 10;
  };
  return digito(9) === Number(d[9]) && digito(10) === Number(d[10]);
}

export function maskCpf(texto) {
  const d = soDigitos(texto).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4');
}

export function cpfFinal(cpf) {
  const d = soDigitos(cpf);
  return d.length !== 11 ? '' : `***.***.***-${d.slice(-2)}`;
}

export function maskReais(texto) {
  const d = soDigitos(texto);
  if (!d) return '';
  const centavos = d.replace(/^0+/, '').padStart(3, '0');
  const inteiro = centavos.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, '.');
  return `${inteiro},${centavos.slice(-2)}`;
}

// Só lê o texto que o maskReais produziu: os dois últimos dígitos são os centavos.
export function lerReais(texto) {
  const d = soDigitos(texto);
  if (!d) return null;
  const n = Number(d);
  return Number.isSafeInteger(n) ? n : null;
}

// O código de autorização e o NSU do cartão, que vêm no comprovante da
// maquininha e servem para conferir o recebimento com o extrato. Cada
// adquirente usa um tamanho, então a conta é leve: só letras e números, em
// maiúscula, até CODIGO_CARTAO_MAX (o teto da regra de stronix_titulos).
export const FORMAS_CARTAO = Object.freeze(['Cartão de crédito', 'Cartão de débito']);
export const CODIGO_CARTAO_MAX = 40;
export const ehCartao = (forma) => FORMAS_CARTAO.includes(forma);
export const limparCodigoCartao = (texto) => String(texto ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODIGO_CARTAO_MAX);
// O que se grava: o código limpo, ou null quando vazio.
export const codigoCartao = (texto) => limparCodigoCartao(texto) || null;
