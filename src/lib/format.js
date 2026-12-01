// Formatação de moeda BRL — sempre 2 casas (padrão de moeda, aceita centavos).
const fmtBRL = (n) => `R$ ${Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtNum = (n) => Number(n || 0).toLocaleString('pt-BR');

// Lê o valor digitado no campo de preço (plano/matrícula) e devolve número ou
// null. Aceita vírgula ou ponto decimal, ponto de milhar e prefixo R$. Regra:
// com vírgula, ela é o decimal e os pontos são milhar. Sem vírgula, pontos que
// separam grupos de exatamente três dígitos são milhar ("2.988" vale 2988, não
// 2,99). Com uma ou duas casas ("249.9") ou grupo que começa em zero ("0.500"),
// o ponto é o decimal.
const THOUSANDS_ONLY = /^-?[1-9]\d{0,2}(\.\d{3})+$/;

const parseValorBRL = (input) => {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  if (input == null) return null;
  let s = String(input).trim().replace(/R\$/gi, '').replace(/\s/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (THOUSANDS_ONLY.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

// O valor por mês digitado numa venda ou correção de adicional: reais com no
// máximo duas casas, sem notação científica. Vazio, negativo e lixo dão null.
const lerValorMensal = (texto) => {
  const s = String(texto ?? '');
  if (/e/i.test(s)) return null;
  const v = parseValorBRL(s);
  if (v == null || v < 0) return null;
  const c = Math.round(v * 100);
  return Math.abs(v * 100 - c) > 1e-6 ? null : c / 100;
};

// Formata um número para pré-preencher o campo de valor na edição: "197,90".
// Faz round-trip com parseValorBRL. Vazio/nulo/ inválido vira ''.
const valorToInput = (n) => {
  if (n == null || n === '') return '';
  const num = Number(n);
  return Number.isFinite(num) ? num.toFixed(2).replace('.', ',') : '';
};

// Dinheiro de leitura de gestão, sem centavos: "R$ 78.400". O fmtBRL acima
// continua valendo onde centavo importa (contrato, plano, PDV).
const fmtMoney = (n) => `R$ ${Math.round(Number(n) || 0).toLocaleString('pt-BR')}`;

// Dinheiro curto, para coluna estreita e legenda: "R$ 78,4 mil". Abaixo de mil
// não abrevia, senão "R$ 0,9 mil" fica pior de ler que "R$ 900".
const fmtMoneyShort = (n) => {
  const v = Math.round(Number(n) || 0);
  return v >= 1000
    ? `R$ ${(v / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mil`
    : `R$ ${v.toLocaleString('pt-BR')}`;
};

// Tempo relativo curto para o feed de auditoria.
const timeAgo = (ms) => {
  if (!ms) return '';
  const s = Math.floor((Date.now() - ms) / 1000);
  if (s < 60) return 'agora';
  const m = Math.floor(s / 60); if (m < 60) return `há ${m}min`;
  const h = Math.floor(m / 60); if (h < 24) return `há ${h}h`;
  const d = Math.floor(h / 24); return `há ${d}d`;
};

function formatHourLabel(date) {
  if (!date) return '';
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
export { fmtBRL, fmtMoney, fmtMoneyShort, parseValorBRL, lerValorMensal, valorToInput, fmtNum, timeAgo, formatHourLabel };
