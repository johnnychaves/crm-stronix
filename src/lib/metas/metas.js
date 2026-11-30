// A conta das Metas da academia (spec 2026-11-29-comissao-no-contrato-e-metas,
// Parte 2): os tipos de meta, o nome e o alvo de cada uma, a divisão entre os
// consultores, a validação de cada passo do editor, o que se grava no documento
// do mês (stronix_metas) e a cópia do mês anterior. O alvo em dinheiro é em
// centavos inteiros; o de alunos e o de vendas, em unidades. Os níveis acima da
// Meta (spec 2026-11-29-niveis-de-meta, seção 2) moram em meta.niveis[id], com
// o próprio alvo e a própria divisão; o alvo e a divisão de sempre são a Meta.
// Puro.
import { fmtBRL, parseValorBRL, valorToInput } from '../format.js';
import { monthLabel } from '../operacional/month.js';
import { isSeller } from '../acesso.js';
import { NIVEL_META, niveisDaMeta } from './niveis.js';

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

// "Proporcional à Meta": a parte de cada pessoa na Meta vezes o alvo do nível
// dividido pelo alvo da Meta, arredondada (para o centavo ou a unidade, porque
// os dois já são inteiros). Se o arredondamento passar do nível, a diferença
// sai da última parte.
export function proporcionalAMeta(divisaoMeta, alvoMeta, alvoNivel) {
  if (!(alvoMeta > 0) || !(alvoNivel > 0)) return [];
  const partes = (divisaoMeta || []).filter((d) => Number(d.alvo) > 0)
    .map((d) => ({ userId: d.userId, alvo: Math.round((d.alvo * alvoNivel) / alvoMeta) }));
  const sobra = somaDaDivisao(partes) - alvoNivel;
  if (sobra > 0 && partes.length) partes[partes.length - 1].alvo = Math.max(0, partes[partes.length - 1].alvo - sobra);
  return partes;
}

// O problema de um passo do editor (0: o que medir, 1: a meta, 2: a divisão),
// ou null. `metas` são as do mês; a meta editada (mesmo id) não conta como
// repetida. `niveis` é a lista da academia (sem ela, só a Meta), e `nomes`, o
// nome de cada pessoa da divisão, para o aviso da parte menor.
export function problemaDoPasso(r, { metas = [], planos = [], mes, niveis, nomes } = {}, passo) {
  if (passo === 0) {
    if (!TIPO_IDS.includes(r?.tipo)) return 'Escolha o que medir.';
    if (r.tipo === VENDAS && !r.planoId) return 'Escolha o contrato.';
    const repetida = (metas || []).some((m) => m.id !== r.id && m.tipo === r.tipo && (r.tipo !== VENDAS || m.planoId === r.planoId));
    if (repetida) return `Já existe uma meta de ${nomeDaMeta(r, planos)} em ${monthLabel(mes, { capitalized: false, withYear: false })}.`;
    return null;
  }
  const lista = niveis?.length ? niveis : [{ id: NIVEL_META, nome: 'Meta' }];
  if (passo === 1) {
    if (!(Number.isInteger(r?.alvo) && r.alvo > 0)) return 'Informe a meta.';
    let abaixo = { nome: lista[0].nome, alvo: r.alvo };
    for (const n of lista.slice(1)) {
      const v = r.niveis?.[n.id]?.alvo;
      if (v == null) continue;
      if (!(Number.isInteger(v) && v > 0)) return `Confira o valor da ${n.nome}.`;
      if (v <= abaixo.alvo) return `A ${n.nome} precisa ser maior que a ${abaixo.nome}.`;
      abaixo = { nome: n.nome, alvo: v };
    }
    return null;
  }
  const usados = niveisDaMeta(niveisValidos(r, lista), lista);
  const parteValida = (d) => d.alvo == null || (Number.isInteger(d.alvo) && d.alvo >= 0);
  const anterior = new Map();
  for (const n of usados) {
    if (n.divisao.some((d) => !parteValida(d))) return 'Confira os valores da divisão.';
    if (somaDaDivisao(n.divisao) > n.alvo) return n.id === NIVEL_META ? 'A divisão passa da meta.' : `A divisão passa da ${n.nome}.`;
    for (const d of n.divisao) {
      if (!(d.alvo > 0)) continue;
      const antes = anterior.get(d.userId);
      if (antes && d.alvo < antes.alvo) return `A parte de ${nomes?.[d.userId] || 'uma pessoa'} na ${n.nome} ficou menor que na ${antes.nome}.`;
      anterior.set(d.userId, { nome: n.nome, alvo: d.alvo });
    }
  }
  return null;
}
// A meta só com os níveis acima da Meta que têm valor (o em branco não vale).
function niveisValidos(r, lista) {
  const niveis = {};
  lista.slice(1).forEach((n) => { const v = r?.niveis?.[n.id]; if (v && Number(v.alvo) > 0) niveis[n.id] = v; });
  return { ...r, niveis };
}
export const problemaDaMeta = (r, ctx) => [0, 1, 2].map((p) => problemaDoPasso(r, ctx, p)).find(Boolean) || null;

const LETRAS = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const novoIdDeMeta = () => `meta-${Array.from({ length: 6 }, () => LETRAS[Math.floor(Math.random() * LETRAS.length)]).join('')}`;

// A meta como vai para o documento: o contrato só em Vendas de um contrato, a
// divisão só com quem tem alvo maior que zero (vazia é a meta não dividida) e
// os níveis acima da Meta só os que têm valor (sem nenhum, a chave não vai).
const partesParaGravar = (divisao) => (divisao || []).filter((d) => Number(d.alvo) > 0).map(({ userId, alvo }) => ({ userId, alvo }));
export function metaParaGravar(r) {
  const niveis = {};
  Object.entries(r.niveis || {}).forEach(([id, n]) => {
    if (id !== NIVEL_META && Number(n?.alvo) > 0) niveis[id] = { alvo: n.alvo, divisao: partesParaGravar(n.divisao) };
  });
  return {
    id: r.id || novoIdDeMeta(),
    tipo: r.tipo,
    ...(r.tipo === VENDAS ? { planoId: r.planoId } : {}),
    alvo: r.alvo,
    divisao: partesParaGravar(r.divisao),
    ...(Object.keys(niveis).length ? { niveis } : {}),
  };
}

// A lista do mês com a meta trocada (pelo id) ou acrescentada no fim.
export function aplicarMeta(metas, meta) {
  const lista = [...(metas || [])];
  const i = lista.findIndex((m) => m.id === meta.id);
  if (i >= 0) lista[i] = meta; else lista.push(meta);
  return lista;
}

// As metas do mês anterior para o mês aberto: as mesmas, com os níveis, sem
// quem não vende mais na divisão e sem o nível que saiu da lista da academia
// (`idsDosNiveis`; sem ela, todos ficam).
export function copiarMetas(metas, idsQueVendem, idsDosNiveis) {
  const vende = (d) => (idsQueVendem || []).includes(d.userId);
  return (metas || []).map((m) => {
    const { niveis, ...resto } = m;
    const copia = { ...resto, divisao: (m.divisao || []).filter(vende) };
    const ficam = Object.entries(niveis || {}).filter(([id]) => !idsDosNiveis || idsDosNiveis.includes(id));
    if (ficam.length) copia.niveis = Object.fromEntries(ficam.map(([id, n]) => [id, { ...n, divisao: (n.divisao || []).filter(vende) }]));
    return copia;
  });
}
