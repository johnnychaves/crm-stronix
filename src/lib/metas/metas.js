// A conta das Metas da academia (spec 2026-11-29-comissao-no-contrato-e-metas,
// Parte 2): os tipos de meta, o nome e o alvo de cada uma, a divisão entre os
// consultores, a validação de cada passo do editor, o que se grava no documento
// do mês (stronix_metas) e a cópia do mês anterior. O alvo em dinheiro é em
// centavos inteiros; o de alunos e o de vendas, em unidades. Puro.
import { fmtBRL, parseValorBRL, valorToInput } from '../format.js';
import { monthLabel } from '../operacional/month.js';
import { isSeller } from '../acesso.js';

export const TIPOS_META = Object.freeze([
  { id: 'faturamento', label: 'Faturamento', descricao: 'O valor vendido no mês' },
  { id: 'receita', label: 'Receita', descricao: 'O que foi recebido no mês' },
  { id: 'alunos', label: 'Alunos ativos', descricao: 'Quantos clientes ativos' },
  { id: 'vendas_contrato', label: 'Vendas de um contrato', descricao: 'Quantas vendas de um plano' },
]);
const TIPO_IDS = TIPOS_META.map((t) => t.id);
const VENDAS = 'vendas_contrato';

export const ehDinheiro = (tipo) => tipo === 'faturamento' || tipo === 'receita';

export function nomeDaMeta(meta, planos) {
  if (meta?.tipo === VENDAS) {
    const plano = (planos || []).find((p) => p.id === meta.planoId);
    return plano ? `Vendas ${plano.name}` : 'Vendas de um contrato excluído';
  }
  return TIPOS_META.find((t) => t.id === meta?.tipo)?.label || 'Meta';
}

// Um valor no jeito da meta: "R$ 60.000,00", "600 alunos" ou "20 vendas".
export function valorTexto(tipo, n) {
  const v = Number(n) || 0;
  if (ehDinheiro(tipo)) return fmtBRL(v / 100);
  if (tipo === 'alunos') return `${v} ${v === 1 ? 'aluno' : 'alunos'}`;
  return `${v} ${v === 1 ? 'venda' : 'vendas'}`;
}
export const alvoTexto = (meta) => valorTexto(meta?.tipo, meta?.alvo);

// O que a pessoa digitou num campo de valor: null vazio, NaN inválido, e o
// número em centavos (dinheiro, "60.000" vale 6000000) ou em unidades.
export function lerValor(tipo, texto) {
  const t = String(texto ?? '').trim();
  if (!t) return null;
  if (ehDinheiro(tipo)) {
    const v = parseValorBRL(t);
    return v == null || v < 0 ? NaN : Math.round(v * 100);
  }
  return /^\d+$/.test(t) ? Number(t) : NaN;
}
// O caminho de volta, para abrir o editor preenchido.
export const valorParaCampo = (tipo, n) => (n == null ? '' : ehDinheiro(tipo) ? valorToInput(n / 100) : String(n));

// Quem entra na divisão: quem vende, está ativo e tem nome, em ordem de nome.
export const vendedoresDaDivisao = (usersList) => (usersList || [])
  .filter((u) => isSeller(u) && u.active !== false && u.name)
  .sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'));

// O alvo em partes iguais, com o resto na primeira pessoa.
export function dividirIgual(alvo, userIds) {
  const n = (userIds || []).length;
  if (!n) return [];
  const base = Math.floor(alvo / n);
  const resto = alvo - base * n;
  return userIds.map((userId, i) => ({ userId, alvo: base + (i === 0 ? resto : 0) }));
}
export const somaDaDivisao = (divisao) => (divisao || []).reduce((s, d) => s + (Number(d.alvo) || 0), 0);

// O problema de um passo do editor (0: o que medir, 1: a meta, 2: a divisão),
// ou null. `metas` são as do mês; a meta editada (mesmo id) não conta como
// repetida.
export function problemaDoPasso(r, { metas = [], planos = [], mes } = {}, passo) {
  if (passo === 0) {
    if (!TIPO_IDS.includes(r?.tipo)) return 'Escolha o que medir.';
    if (r.tipo === VENDAS && !r.planoId) return 'Escolha o contrato.';
    const repetida = (metas || []).some((m) => m.id !== r.id && m.tipo === r.tipo && (r.tipo !== VENDAS || m.planoId === r.planoId));
    if (repetida) return `Já existe uma meta de ${nomeDaMeta(r, planos)} em ${monthLabel(mes, { capitalized: false, withYear: false })}.`;
    return null;
  }
  if (passo === 1) return Number.isInteger(r?.alvo) && r.alvo > 0 ? null : 'Informe a meta.';
  const divisao = r?.divisao || [];
  if (divisao.some((d) => d.alvo != null && !(Number.isInteger(d.alvo) && d.alvo >= 0))) return 'Confira os valores da divisão.';
  if (somaDaDivisao(divisao) > r.alvo) return 'A divisão passa da meta.';
  return null;
}
export const problemaDaMeta = (r, ctx) => [0, 1, 2].map((p) => problemaDoPasso(r, ctx, p)).find(Boolean) || null;

const LETRAS = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const novoIdDeMeta = () => `meta-${Array.from({ length: 6 }, () => LETRAS[Math.floor(Math.random() * LETRAS.length)]).join('')}`;

// A meta como vai para o documento: o contrato só em Vendas de um contrato e a
// divisão só com quem tem alvo maior que zero (vazia é a meta não dividida).
export function metaParaGravar(r) {
  return {
    id: r.id || novoIdDeMeta(),
    tipo: r.tipo,
    ...(r.tipo === VENDAS ? { planoId: r.planoId } : {}),
    alvo: r.alvo,
    divisao: (r.divisao || []).filter((d) => Number(d.alvo) > 0).map(({ userId, alvo }) => ({ userId, alvo })),
  };
}

// A lista do mês com a meta trocada (pelo id) ou acrescentada no fim.
export function aplicarMeta(metas, meta) {
  const lista = [...(metas || [])];
  const i = lista.findIndex((m) => m.id === meta.id);
  if (i >= 0) lista[i] = meta; else lista.push(meta);
  return lista;
}

// As metas do mês anterior para o mês aberto: as mesmas, sem quem não vende
// mais na divisão.
export const copiarMetas = (metas, idsQueVendem) => (metas || []).map((m) => ({
  ...m,
  divisao: (m.divisao || []).filter((d) => (idsQueVendem || []).includes(d.userId)),
}));
