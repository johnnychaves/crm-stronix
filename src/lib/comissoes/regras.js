// As regras de comissão da academia (spec 2026-11-29-comissoes, seção 1). Puro:
// a configuração com o padrão, o rascunho da gaveta, a validação, o que se
// grava em stronix_comissao_regras, os textos da lista, o aviso de regras que
// pegam a mesma venda e as regras que nascem da "Comissão por venda" dos
// contratos. A conta da comissão é do PR 2 (calcular.js). Valores em centavos.
import { parseValorBRL, valorToInput } from '../format.js';
import { SALE_TYPES } from '../gerencial/scope.js';
import { regraDeComissao } from '../contratosRegras.js';
import { ehDinheiro, nomeDaMeta, TIPOS_META } from '../metas/metas.js';

export const TIPOS_REGRA = Object.freeze({ VENDA: 'venda', META: 'meta' });
export const QUANDO = Object.freeze({ VENDA: 'venda', RECEBIMENTO: 'recebimento' });
export const CANCELADA = Object.freeze({ DESCONTAR: 'descontar', MANTER: 'manter' });
export const NOME_MAX = 80;

// Os tipos de venda do Gerencial (saleTypeOf), na ordem da gaveta.
export const TIPOS_VENDA = Object.freeze([
  { id: SALE_TYPES.NOVA, label: 'Matrícula nova', artigo: 'uma matrícula nova' },
  { id: SALE_TYPES.RENOVACAO, label: 'Renovação', artigo: 'uma renovação' },
  { id: SALE_TYPES.RETORNO, label: 'Retorno', artigo: 'um retorno' },
  { id: SALE_TYPES.UPGRADE, label: 'Upgrade', artigo: 'um upgrade' },
]);
const TIPO_VENDA_IDS = TIPOS_VENDA.map((t) => t.id);
export const METAS_DA_REGRA = TIPOS_META;
const META_IDS = TIPOS_META.map((t) => t.id);
const VENDAS_CONTRATO = 'vendas_contrato';

// stronix_config/comissoes. Sem documento, ou com valor estranho, vale o padrão:
// na venda, descontar o cancelamento depois do fechamento e ainda não migrado.
export function configDeComissoes(data) {
  return {
    quando: data?.quando === QUANDO.RECEBIMENTO ? QUANDO.RECEBIMENTO : QUANDO.VENDA,
    canceladaDepois: data?.canceladaDepois === CANCELADA.MANTER ? CANCELADA.MANTER : CANCELADA.DESCONTAR,
    migrado: data?.migrado === true,
  };
}

const lista = (x) => (Array.isArray(x) ? x.filter((v) => typeof v === 'string' && v) : []);
const inteiroPositivo = (x) => (Number.isInteger(x) && x > 0 ? x : null);
const percentualValido = (x) => (typeof x === 'number' && x > 0 && x <= 100 ? x : null);

// Uma regra lida do Firestore, com as listas sempre listas.
export function regraLida(id, data) {
  return {
    id,
    tipo: data?.tipo === TIPOS_REGRA.META ? TIPOS_REGRA.META : TIPOS_REGRA.VENDA,
    nome: String(data?.nome || ''),
    fixoCentavos: inteiroPositivo(data?.fixoCentavos),
    percentual: percentualValido(data?.percentual),
    tiposVenda: lista(data?.tiposVenda),
    contratos: lista(data?.contratos),
    pessoas: lista(data?.pessoas),
    metaTipo: META_IDS.includes(data?.metaTipo) ? data.metaTipo : null,
    metaPlanoId: data?.metaPlanoId || null,
    origemPlanoId: data?.origemPlanoId || null,
  };
}

// As regras por venda primeiro, depois as por meta, pelo nome.
export const ordenarRegras = (regras) => [...(regras || [])].sort((a, b) => (
  (a.tipo === b.tipo ? 0 : a.tipo === TIPOS_REGRA.VENDA ? -1 : 1) || a.nome.localeCompare(b.nome, 'pt-BR')
));

const percentualParaCampo = (p) => (p == null ? '' : String(p).replace('.', ','));

// O que a gaveta mostra. Os números vão como texto, como o campo os guarda.
export function rascunhoDaRegra(regra) {
  const r = regra || {};
  return {
    id: r.id || null,
    tipo: r.tipo === TIPOS_REGRA.META ? TIPOS_REGRA.META : TIPOS_REGRA.VENDA,
    nome: r.nome || '',
    fixo: r.fixoCentavos ? valorToInput(r.fixoCentavos / 100) : '',
    percentual: percentualParaCampo(r.percentual),
    tiposVenda: [...(r.tiposVenda || [])],
    contratosModo: r.contratos?.length ? 'escolher' : 'todos',
    contratos: [...(r.contratos || [])],
    pessoasModo: r.pessoas?.length ? 'escolher' : 'todos',
    pessoas: [...(r.pessoas || [])],
    metaTipo: r.metaTipo || '',
    metaPlanoId: r.metaPlanoId || '',
    metaValor: r.tipo === TIPOS_REGRA.META && r.percentual ? 'percentual' : 'fixo',
    origemPlanoId: r.origemPlanoId || null,
  };
}

const vazio = (s) => String(s ?? '').trim() === '';
// O fixo em centavos: vazio ou zero é null; texto inválido é NaN.
function centavosDoCampo(texto) {
  if (vazio(texto)) return null;
  const v = parseValorBRL(texto);
  if (v == null || v < 0) return NaN;
  const c = Math.round(v * 100);
  return c > 0 ? c : null;
}
// O percentual de 0,01 a 100, com até duas casas: vazio é null, o resto é NaN.
function percentualDoCampo(texto) {
  if (vazio(texto)) return null;
  const t = String(texto).trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return NaN;
  const p = Number(t);
  return p > 0 && p <= 100 ? p : NaN;
}

const SEM_VALOR = 'Informe quanto a regra paga: um valor fixo, um percentual ou os dois.';

// O primeiro problema do rascunho, na ordem dos campos, ou null.
export function problemaDaRegra(d) {
  const nome = String(d?.nome || '').trim();
  if (!nome) return { field: 'nome', message: 'Dê um nome à regra.' };
  if (nome.length > NOME_MAX) return { field: 'nome', message: `O nome vai até ${NOME_MAX} caracteres.` };
  if (d.tipo === TIPOS_REGRA.META) {
    if (!META_IDS.includes(d.metaTipo)) return { field: 'metaTipo', message: 'Escolha a meta.' };
    if (d.metaTipo === VENDAS_CONTRATO && !d.metaPlanoId) return { field: 'metaPlanoId', message: 'Escolha o contrato da meta.' };
    if (d.metaValor === 'percentual') {
      if (!ehDinheiro(d.metaTipo)) return { field: 'metaValor', message: 'O percentual só vale nas metas em dinheiro.' };
      const p = percentualDoCampo(d.percentual);
      if (p == null) return { field: 'percentual', message: 'Informe o percentual do que a pessoa fez.' };
      if (Number.isNaN(p)) return { field: 'percentual', message: 'O percentual vai de 0,01 a 100, com até duas casas.' };
      return null;
    }
    const c = centavosDoCampo(d.fixo);
    if (c == null || Number.isNaN(c)) return { field: 'fixo', message: 'Informe o valor que a regra paga, em reais.' };
    return null;
  }
  const c = centavosDoCampo(d.fixo);
  if (Number.isNaN(c)) return { field: 'fixo', message: 'Informe o valor fixo em reais, ou deixe vazio.' };
  const p = percentualDoCampo(d.percentual);
  if (Number.isNaN(p)) return { field: 'percentual', message: 'O percentual vai de 0,01 a 100, com até duas casas.' };
  if (c == null && p == null) return { field: 'fixo', message: SEM_VALOR };
  if (d.contratosModo === 'escolher' && !(d.contratos || []).length) return { field: 'contratos', message: 'Escolha pelo menos um contrato.' };
  if (d.pessoasModo === 'escolher' && !(d.pessoas || []).length) return { field: 'pessoas', message: 'Escolha pelo menos uma pessoa.' };
  return null;
}

// O que vai para stronix_comissao_regras, sem o id e sem quem gravou (a
// gravação junta). Sempre as mesmas chaves. Só chamar depois do problemaDaRegra.
export function regraParaGravar(d) {
  const venda = d.tipo !== TIPOS_REGRA.META;
  const fixo = centavosDoCampo(d.fixo);
  const pct = percentualDoCampo(d.percentual);
  const tipos = TIPO_VENDA_IDS.filter((t) => (d.tiposVenda || []).includes(t));
  return {
    tipo: venda ? TIPOS_REGRA.VENDA : TIPOS_REGRA.META,
    nome: d.nome.trim(),
    fixoCentavos: venda || d.metaValor !== 'percentual' ? fixo : null,
    percentual: venda || d.metaValor === 'percentual' ? pct : null,
    // Os quatro tipos marcados são o mesmo que todos.
    tiposVenda: venda && tipos.length < TIPO_VENDA_IDS.length ? tipos : [],
    contratos: venda && d.contratosModo === 'escolher' ? [...d.contratos] : [],
    pessoas: venda && d.pessoasModo === 'escolher' ? [...d.pessoas] : [],
    metaTipo: venda ? null : d.metaTipo,
    metaPlanoId: !venda && d.metaTipo === VENDAS_CONTRATO ? d.metaPlanoId : null,
    origemPlanoId: d.origemPlanoId || null,
  };
}

// "R$ 30" ou "R$ 30,50".
export const reais = (centavos) => (centavos % 100 === 0
  ? `R$ ${(centavos / 100).toLocaleString('pt-BR')}`
  : `R$ ${(centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const pctTexto = (p) => `${String(Math.round(p * 100) / 100).replace('.', ',')}%`;

// O valor à direita da lista: "R$ 30 + 2%", "5%", "R$ 350" ou "2% do que fez".
export function valorDaRegraTexto(r) {
  if (r.tipo === TIPOS_REGRA.META) return r.percentual ? `${pctTexto(r.percentual)} do que fez` : reais(r.fixoCentavos || 0);
  return [r.fixoCentavos ? reais(r.fixoCentavos) : null, r.percentual ? pctTexto(r.percentual) : null].filter(Boolean).join(' + ');
}

export const subtituloDaRegra = (r) => (r.tipo === TIPOS_REGRA.META
  ? 'Por meta batida'
  : r.origemPlanoId ? 'Por venda · veio do contrato' : 'Por venda');

// Até três nomes e o resto contado.
function nomes(lista, total) {
  if (lista.length <= 3) return lista.join(', ');
  return `${lista.slice(0, 3).join(', ')} e mais ${total - 3}`;
}
const nomeDoPlano = (planos, id) => (planos || []).find((p) => p.id === id)?.name || 'contrato excluído';
const nomeDaPessoa = (users, id) => (users || []).find((u) => u.id === id)?.name || 'pessoa excluída';

// As etiquetas da linha. A pessoa só aparece quando a regra escolhe pessoas.
export function filtrosDaRegraTexto(r, { planos = [], usersList = [] } = {}) {
  if (r.tipo === TIPOS_REGRA.META) {
    return [nomeDaMeta({ tipo: r.metaTipo, planoId: r.metaPlanoId }, planos), 'parte de cada um'];
  }
  const tipos = r.tiposVenda.length ? TIPOS_VENDA.filter((t) => r.tiposVenda.includes(t.id)).map((t) => t.label).join(', ') : 'Todos os tipos';
  const contratos = r.contratos.length ? nomes(r.contratos.map((id) => nomeDoPlano(planos, id)), r.contratos.length) : 'Todos os contratos';
  const pessoas = r.pessoas.length ? [nomes(r.pessoas.map((id) => nomeDaPessoa(usersList, id)), r.pessoas.length)] : [];
  return [tipos, contratos, ...pessoas];
}

// O que duas listas têm em comum, com a vazia valendo tudo: null é "tudo".
function emComum(a, b) {
  if (!a.length) return b.length ? b : null;
  if (!b.length) return a;
  return a.filter((x) => b.includes(x));
}

// Os pares de regras por venda que pegam a mesma venda, com um exemplo. O
// contrato que não gera comissão não conta, porque ele não entra em regra
// nenhuma. Sem nenhum contrato que gera comissão em comum, não há aviso.
export function sobreposicoes(regras, planos) {
  const geram = (planos || []).filter((p) => regraDeComissao(p).geraComissao).map((p) => p.id);
  const vendas = (regras || []).filter((r) => r.tipo === TIPOS_REGRA.VENDA);
  const pares = [];
  for (let i = 0; i < vendas.length; i += 1) {
    for (let j = i + 1; j < vendas.length; j += 1) {
      const a = vendas[i];
      const b = vendas[j];
      const tipos = emComum(a.tiposVenda, b.tiposVenda);
      if (tipos && tipos.length === 0) continue;
      const pessoas = emComum(a.pessoas, b.pessoas);
      if (pessoas && pessoas.length === 0) continue;
      const contratos = (emComum(a.contratos, b.contratos) || geram).filter((id) => geram.includes(id));
      if (contratos.length === 0) continue;
      const tipo = tipos ? TIPOS_VENDA.find((t) => tipos.includes(t.id)) : null;
      const sujeito = tipo ? tipo.artigo : 'uma venda';
      const de = a.contratos.length || b.contratos.length ? ` de ${nomeDoPlano(planos, contratos[0])}` : '';
      const fixo = (a.fixoCentavos || 0) + (b.fixoCentavos || 0);
      const pct = Math.round(((a.percentual || 0) + (b.percentual || 0)) * 100) / 100;
      const valor = valorDaRegraTexto({ tipo: TIPOS_REGRA.VENDA, fixoCentavos: fixo || null, percentual: pct || null });
      pares.push({
        ids: [a.id, b.id],
        texto: `"${a.nome}" e "${b.nome}" pegam a mesma venda: ${sujeito}${de} paga ${valor}.`,
      });
    }
  }
  return pares;
}

const minuscula = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);

// O aviso da regra por meta, pelas metas do mês aberto: sem a meta no mês, ou
// com a meta sem divisão, a regra não paga ninguém. Null quando está tudo certo.
export function avisoDaRegraDeMeta(r, metasDoMes, mesTexto, planos) {
  if (r.tipo !== TIPOS_REGRA.META || metasDoMes == null) return null;
  const nome = minuscula(nomeDaMeta({ tipo: r.metaTipo, planoId: r.metaPlanoId }, planos));
  const meta = metasDoMes.find((m) => m.tipo === r.metaTipo && (r.metaTipo !== VENDAS_CONTRATO || m.planoId === r.metaPlanoId));
  if (!meta) return `Ainda não há meta de ${nome} em ${mesTexto}.`;
  if (!(meta.divisao || []).length) return `A meta de ${nome} de ${mesTexto} não está dividida entre os consultores, então ninguém recebe.`;
  return null;
}

// A migração da "Comissão por venda" dos contratos (feita uma vez, com a marca
// migrado): cada contrato com valor vira a regra "Venda de <contrato>", com o
// id fixo, para duas abas caírem no mesmo documento.
export function regrasDaMigracao(planos) {
  return (planos || [])
    .filter((p) => p?.id && regraDeComissao(p).comissaoPorVendaCentavos > 0)
    .map((p) => ({
      id: `contrato-${p.id}`,
      tipo: TIPOS_REGRA.VENDA,
      nome: `Venda de ${p.name || 'contrato'}`.slice(0, NOME_MAX),
      fixoCentavos: regraDeComissao(p).comissaoPorVendaCentavos,
      percentual: null,
      tiposVenda: [],
      contratos: [p.id],
      pessoas: [],
      metaTipo: null,
      metaPlanoId: null,
      origemPlanoId: p.id,
    }));
}

const LETRAS = 'abcdefghijkmnpqrstuvwxyz23456789';
export const novoIdDeRegra = () => `regra-${Array.from({ length: 8 }, () => LETRAS[Math.floor(Math.random() * LETRAS.length)]).join('')}`;
