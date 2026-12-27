// As regras de comissão da academia (spec 2026-11-29-comissoes, seção 1). Puro:
// a configuração com o padrão, o rascunho da gaveta, a validação, o que se
// grava em stronix_comissao_regras, os textos da lista, o aviso de regras que
// pegam a mesma venda e as regras que nascem da "Comissão por venda" dos
// contratos. A conta da comissão mora em calcular.js. Valores em centavos.
// Com os níveis de meta (spec 2026-11-29-niveis-de-meta, seção 4), a regra por
// meta batida escolhe também o nível (`metaNivelId`, null na Meta), e a
// configuração diz se quem bate mais de um nível da mesma meta recebe só o mais
// alto ou a soma (`niveisMeta`). O prêmio da equipe (spec
// 2026-11-29-premio-da-equipe) é o terceiro tipo, `equipe`: a meta e o nível da
// academia, o valor do prêmio em `fixoCentavos`, o jeito de dividir em `rateio`
// e "Para quem vale" em `pessoas`. Com a meta individual (spec
// 2026-11-30-meta-individual-na-comissao), a regra por meta batida também tem
// "Para quem vale" e, no percentual, a base (`percentualBase`). O prêmio da
// equipe em percentual da meta (spec 2026-11-30-premio-em-percentual-da-meta)
// paga o fixo de antes ou um percentual da meta do mês, com a base 'alvoBase'
// (o primeiro nível) ou 'alvo' (o próprio nível).
import { parseValorBRL, valorToInput } from '../format.js';
import { SALE_TYPES } from '../gerencial/scope.js';
import { regraDeComissao } from '../contratosRegras.js';
import { ehDinheiro, nomeDaMeta, TIPOS_META } from '../metas/metas.js';
import { NIVEL_META } from '../metas/niveis.js';
import { diaValido, somarDias } from '../faltosos/dias.js';

export const TIPOS_REGRA = Object.freeze({ VENDA: 'venda', META: 'meta', EQUIPE: 'equipe' });
const TIPO_IDS = Object.values(TIPOS_REGRA);
export const RATEIO = Object.freeze({ PROPORCIONAL: 'proporcional', IGUAL: 'igual' });
export const QUANDO = Object.freeze({ VENDA: 'venda', RECEBIMENTO: 'recebimento' });
export const CANCELADA = Object.freeze({ DESCONTAR: 'descontar', MANTER: 'manter' });
export const NIVEIS_META = Object.freeze({ ALTO: 'alto', SOMA: 'soma' });
export const NOME_MAX = 80;
// Sobre o quê o percentual da regra por meta batida incide. Ausente é 'feito'.
export const PERCENTUAL_BASE = Object.freeze({ FEITO: 'feito', EXCEDENTE: 'excedente', ALVO: 'alvo', ALVO_BASE: 'alvoBase' });
export const BASES_PERCENTUAL = Object.freeze([
  { id: PERCENTUAL_BASE.FEITO, label: 'Tudo o que a pessoa fez', texto: 'do que fez' },
  { id: PERCENTUAL_BASE.EXCEDENTE, label: 'Só o que passou da meta', texto: 'do que passou da meta' },
  { id: PERCENTUAL_BASE.ALVO, label: 'O valor da meta', texto: 'do valor da meta' },
]);
const BASE_IDS = BASES_PERCENTUAL.map((b) => b.id);
const baseLida = (x) => (BASE_IDS.includes(x) ? x : PERCENTUAL_BASE.FEITO);
// "do que passou da meta", pela base (ausente é "do que fez").
export const textoDaBase = (base) => BASES_PERCENTUAL.find((b) => b.id === baseLida(base)).texto;
// A base do prêmio em percentual: o primeiro nível (o padrão) ou o próprio nível.
export const BASES_PREMIO = Object.freeze([PERCENTUAL_BASE.ALVO_BASE, PERCENTUAL_BASE.ALVO]);
const basePremioLida = (x) => (BASES_PREMIO.includes(x) ? x : PERCENTUAL_BASE.ALVO_BASE);
// A base que a regra nova de cada tipo começa tendo.
export const baseInicial = (tipo) => (tipo === TIPOS_REGRA.EQUIPE ? PERCENTUAL_BASE.ALVO_BASE : PERCENTUAL_BASE.FEITO);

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
// na venda, descontar o cancelamento depois do fechamento, só o nível mais alto,
// ainda não migrado e sem troca de "Quando a venda conta".
export function configDeComissoes(data) {
  return {
    quando: data?.quando === QUANDO.RECEBIMENTO ? QUANDO.RECEBIMENTO : QUANDO.VENDA,
    canceladaDepois: data?.canceladaDepois === CANCELADA.MANTER ? CANCELADA.MANTER : CANCELADA.DESCONTAR,
    niveisMeta: data?.niveisMeta === NIVEIS_META.SOMA ? NIVEIS_META.SOMA : NIVEIS_META.ALTO,
    migrado: data?.migrado === true,
    quandoAntes: quandoAntesLido(data?.quandoAntes),
  };
}

// Cada venda segue a regra de "Quando a venda conta" do dia em que foi feita
// (Johnny, 26/12/2026): sem isso, a troca pagava de novo a venda antiga ou
// deixava de pagar as parcelas que faltavam. `quandoAntes` guarda as escolhas de
// antes, [{ quando, ate }], da mais antiga para a mais nova: cada uma vale para as
// vendas de antes do dia `ate`, e o `quando` vale de lá em diante.
function quandoAntesLido(x) {
  return (Array.isArray(x) ? x : [])
    .filter((p) => Object.values(QUANDO).includes(p?.quando) && diaValido(p.ate))
    .map((p) => ({ quando: p.quando, ate: p.ate }))
    .sort((a, b) => a.ate.localeCompare(b.ate));
}

// A regra da venda feita no `dia` (AAAA-MM-DD, em Brasília). A venda sem data
// segue a escolha mais antiga.
export function quandoDaVenda(config, dia) {
  const antes = config?.quandoAntes || [];
  const p = dia ? antes.find((x) => dia < x.ate) : antes[0];
  return (p || config)?.quando === QUANDO.RECEBIMENTO ? QUANDO.RECEBIMENTO : QUANDO.VENDA;
}

// A troca da escolha a partir de `hoje`. Voltar atrás no mesmo dia desfaz a troca
// por inteiro. Null quando a escolha já é essa.
export function trocarQuando(data, valor, hoje) {
  const { quando, quandoAntes } = configDeComissoes(data);
  if (valor === quando) return null;
  if (quandoAntes.length && quandoAntes.at(-1).ate >= hoje) return { quando: valor, quandoAntes: quandoAntes.slice(0, -1) };
  return { quando: valor, quandoAntes: [...quandoAntes, { quando, ate: hoje }] };
}

// Se alguma venda feita até o fim do mês segue essa regra: é o que diz se a conta
// do mês precisa ler as parcelas e se tem desconto de cancelamento.
function usaQuando(config, mes, quando) {
  const antes = config?.quandoAntes || [];
  return [...antes, { quando: config?.quando ?? QUANDO.VENDA }]
    .some((p, i) => p.quando === quando && (i === 0 || antes[i - 1].ate.slice(0, 7) <= mes));
}
export const usaRecebimento = (config, mes) => usaQuando(config, mes, QUANDO.RECEBIMENTO);
export const usaVenda = (config, mes) => usaQuando(config, mes, QUANDO.VENDA);

const diaBR = (iso) => iso.split('-').reverse().join('/');
// Desde que dia vale a escolha de agora. Null sem troca nenhuma.
export const quandoDesde = (config) => (config?.quandoAntes?.length ? diaBR(config.quandoAntes.at(-1).ate) : null);
// As escolhas de antes, uma linha cada, da mais nova para a mais antiga.
export const quandoAntesTexto = (config) => (config?.quandoAntes || []).map((p, i, todas) => {
  const ate = diaBR(somarDias(p.ate, -1));
  const vendas = i ? `Vendas de ${diaBR(todas[i - 1].ate)} a ${ate}` : `Vendas até ${ate}`;
  return `${vendas}: ${p.quando === QUANDO.RECEBIMENTO ? 'no recebimento' : 'na venda'}`;
}).reverse();

// O nível da regra: o `null`, o ausente e o 'meta' são todos a Meta.
const nivelLido = (id) => (typeof id === 'string' && id && id !== NIVEL_META ? id : null);

const lista = (x) => (Array.isArray(x) ? x.filter((v) => typeof v === 'string' && v) : []);
const inteiroPositivo = (x) => (Number.isInteger(x) && x > 0 ? x : null);
const percentualValido = (x) => (typeof x === 'number' && x > 0 && x <= 100 ? x : null);

// Uma regra lida do Firestore, com as listas sempre listas.
export function regraLida(id, data) {
  const tipo = TIPO_IDS.includes(data?.tipo) ? data.tipo : TIPOS_REGRA.VENDA;
  return {
    id,
    tipo,
    nome: String(data?.nome || ''),
    fixoCentavos: inteiroPositivo(data?.fixoCentavos),
    percentual: percentualValido(data?.percentual),
    tiposVenda: lista(data?.tiposVenda),
    contratos: lista(data?.contratos),
    pessoas: lista(data?.pessoas),
    metaTipo: META_IDS.includes(data?.metaTipo) ? data.metaTipo : null,
    metaPlanoId: data?.metaPlanoId || null,
    metaNivelId: tipo !== TIPOS_REGRA.VENDA ? nivelLido(data?.metaNivelId) : null,
    rateio: tipo === TIPOS_REGRA.EQUIPE ? (data?.rateio === RATEIO.IGUAL ? RATEIO.IGUAL : RATEIO.PROPORCIONAL) : null,
    // Só a regra por meta batida com percentual tem base; a de antes vale 'feito'.
    percentualBase: !percentualValido(data?.percentual) ? null
      : tipo === TIPOS_REGRA.META ? baseLida(data?.percentualBase)
        : tipo === TIPOS_REGRA.EQUIPE ? basePremioLida(data?.percentualBase) : null,
    origemPlanoId: data?.origemPlanoId || null,
  };
}

// As regras por venda primeiro, depois as por meta e as de prêmio, pelo nome.
const ORDEM = [TIPOS_REGRA.VENDA, TIPOS_REGRA.META, TIPOS_REGRA.EQUIPE];
export const ordenarRegras = (regras) => [...(regras || [])].sort((a, b) => (
  ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo) || a.nome.localeCompare(b.nome, 'pt-BR')
));

const percentualParaCampo = (p) => (p == null ? '' : String(p).replace('.', ','));

// O que a gaveta mostra. Os números vão como texto, como o campo os guarda.
export function rascunhoDaRegra(regra) {
  const r = regra || {};
  return {
    id: r.id || null,
    tipo: TIPO_IDS.includes(r.tipo) ? r.tipo : TIPOS_REGRA.VENDA,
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
    metaNivelId: r.metaNivelId || NIVEL_META,
    metaValor: (r.tipo === TIPOS_REGRA.META || r.tipo === TIPOS_REGRA.EQUIPE) && r.percentual ? 'percentual' : 'fixo',
    rateio: r.rateio === RATEIO.IGUAL ? RATEIO.IGUAL : RATEIO.PROPORCIONAL,
    percentualBase: r.tipo === TIPOS_REGRA.EQUIPE ? basePremioLida(r.percentualBase) : baseLida(r.percentualBase),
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

// A meta e o nível da regra por meta batida e do prêmio da equipe.
function problemaDaMetaDaRegra(d, niveis) {
  if (!META_IDS.includes(d.metaTipo)) return { field: 'metaTipo', message: 'Escolha a meta.' };
  if (d.metaTipo === VENDAS_CONTRATO && !d.metaPlanoId) return { field: 'metaPlanoId', message: 'Escolha o contrato da meta.' };
  if (niveis && !niveis.some((n) => n.id === (d.metaNivelId || NIVEL_META))) return { field: 'metaNivelId', message: 'Escolha o nível da meta.' };
  return null;
}
const SEM_PESSOA = { field: 'pessoas', message: 'Escolha pelo menos uma pessoa.' };

// O primeiro problema do rascunho, na ordem dos campos, ou null. `niveis` é a
// lista de níveis da academia; sem ela, o nível não é conferido.
export function problemaDaRegra(d, { niveis } = {}) {
  const nome = String(d?.nome || '').trim();
  if (!nome) return { field: 'nome', message: 'Dê um nome à regra.' };
  if (nome.length > NOME_MAX) return { field: 'nome', message: `O nome vai até ${NOME_MAX} caracteres.` };
  if (d.tipo === TIPOS_REGRA.EQUIPE) {
    const daMeta = problemaDaMetaDaRegra(d, niveis);
    if (daMeta) return daMeta;
    if (d.metaValor === 'percentual') {
      if (!ehDinheiro(d.metaTipo)) return { field: 'metaValor', message: 'O percentual só vale nas metas em dinheiro.' };
      const p = percentualDoCampo(d.percentual);
      if (p == null) return { field: 'percentual', message: 'Informe o percentual da meta.' };
      if (Number.isNaN(p)) return { field: 'percentual', message: 'O percentual vai de 0,01 a 100, com até duas casas.' };
      if (!BASES_PREMIO.includes(d.percentualBase)) return { field: 'percentualBase', message: 'Escolha sobre qual nível o percentual incide.' };
    } else {
      const c = centavosDoCampo(d.fixo);
      if (c == null || Number.isNaN(c)) return { field: 'fixo', message: 'Informe o valor do prêmio, em reais.' };
    }
    if (!Object.values(RATEIO).includes(d.rateio)) return { field: 'rateio', message: 'Escolha como dividir o prêmio.' };
    if (d.pessoasModo === 'escolher' && !(d.pessoas || []).length) return SEM_PESSOA;
    return null;
  }
  if (d.tipo === TIPOS_REGRA.META) {
    const daMeta = problemaDaMetaDaRegra(d, niveis);
    if (daMeta) return daMeta;
    if (d.metaValor === 'percentual') {
      if (!ehDinheiro(d.metaTipo)) return { field: 'metaValor', message: 'O percentual só vale nas metas em dinheiro.' };
      const p = percentualDoCampo(d.percentual);
      if (p == null) return { field: 'percentual', message: 'Informe o percentual do que a pessoa fez.' };
      if (Number.isNaN(p)) return { field: 'percentual', message: 'O percentual vai de 0,01 a 100, com até duas casas.' };
      if (!BASE_IDS.includes(d.percentualBase)) return { field: 'percentualBase', message: 'Escolha sobre o quê o percentual incide.' };
    } else {
      const c = centavosDoCampo(d.fixo);
      if (c == null || Number.isNaN(c)) return { field: 'fixo', message: 'Informe o valor que a regra paga, em reais.' };
    }
    if (d.pessoasModo === 'escolher' && !(d.pessoas || []).length) return SEM_PESSOA;
    return null;
  }
  const c = centavosDoCampo(d.fixo);
  if (Number.isNaN(c)) return { field: 'fixo', message: 'Informe o valor fixo em reais, ou deixe vazio.' };
  const p = percentualDoCampo(d.percentual);
  if (Number.isNaN(p)) return { field: 'percentual', message: 'O percentual vai de 0,01 a 100, com até duas casas.' };
  if (c == null && p == null) return { field: 'fixo', message: SEM_VALOR };
  if (d.contratosModo === 'escolher' && !(d.contratos || []).length) return { field: 'contratos', message: 'Escolha pelo menos um contrato.' };
  if (d.pessoasModo === 'escolher' && !(d.pessoas || []).length) return SEM_PESSOA;
  return null;
}

// O que vai para stronix_comissao_regras, sem o id e sem quem gravou (a
// gravação junta). Sempre as mesmas chaves. Só chamar depois do problemaDaRegra.
export function regraParaGravar(d) {
  const tipo = TIPO_IDS.includes(d.tipo) ? d.tipo : TIPOS_REGRA.VENDA;
  const venda = tipo === TIPOS_REGRA.VENDA;
  const equipe = tipo === TIPOS_REGRA.EQUIPE;
  const porPercentual = !venda && d.metaValor === 'percentual';
  const fixo = centavosDoCampo(d.fixo);
  const pct = percentualDoCampo(d.percentual);
  const tipos = TIPO_VENDA_IDS.filter((t) => (d.tiposVenda || []).includes(t));
  return {
    tipo,
    nome: d.nome.trim(),
    // A regra por meta e o prêmio pagam o fixo ou o percentual; a venda, os dois.
    fixoCentavos: venda || !porPercentual ? fixo : null,
    percentual: venda || porPercentual ? pct : null,
    // Os quatro tipos marcados são o mesmo que todos.
    tiposVenda: venda && tipos.length < TIPO_VENDA_IDS.length ? tipos : [],
    contratos: venda && d.contratosModo === 'escolher' ? [...d.contratos] : [],
    pessoas: d.pessoasModo === 'escolher' ? [...d.pessoas] : [],
    metaTipo: venda ? null : d.metaTipo,
    metaPlanoId: !venda && d.metaTipo === VENDAS_CONTRATO ? d.metaPlanoId : null,
    metaNivelId: venda ? null : nivelLido(d.metaNivelId),
    rateio: equipe ? (d.rateio === RATEIO.IGUAL ? RATEIO.IGUAL : RATEIO.PROPORCIONAL) : null,
    percentualBase: !porPercentual ? null : equipe ? basePremioLida(d.percentualBase) : baseLida(d.percentualBase),
    origemPlanoId: d.origemPlanoId || null,
  };
}

// "R$ 30" ou "R$ 30,50".
export const reais = (centavos) => (centavos % 100 === 0
  ? `R$ ${(centavos / 100).toLocaleString('pt-BR')}`
  : `R$ ${(centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const pctTexto = (p) => `${String(Math.round(p * 100) / 100).replace('.', ',')}%`;

// O nível sobre o qual o prêmio em percentual incide: o primeiro nível (a Meta)
// ou o próprio nível da regra, pelo nome da lista da academia.
export const nivelDaBaseDoPremio = (r, niveis) => nomeDoNivel(niveis, r.percentualBase === PERCENTUAL_BASE.ALVO ? r.metaNivelId : NIVEL_META);

// O valor à direita da lista: "R$ 30 + 2%", "5%", "R$ 350", "2% do que fez",
// "1% do que passou da meta", "1% do valor da meta" ou, no prêmio em
// percentual, "1,5% da Meta". `niveis` dá o nome do nível do prêmio.
export function valorDaRegraTexto(r, { niveis = [] } = {}) {
  if (r.tipo === TIPOS_REGRA.EQUIPE) return r.percentual ? `${pctTexto(r.percentual)} da ${nivelDaBaseDoPremio(r, niveis)}` : reais(r.fixoCentavos || 0);
  if (r.tipo === TIPOS_REGRA.META) return r.percentual ? `${pctTexto(r.percentual)} ${textoDaBase(r.percentualBase)}` : reais(r.fixoCentavos || 0);
  return [r.fixoCentavos ? reais(r.fixoCentavos) : null, r.percentual ? pctTexto(r.percentual) : null].filter(Boolean).join(' + ');
}

export const subtituloDaRegra = (r) => {
  if (r.tipo === TIPOS_REGRA.EQUIPE) return 'Prêmio da equipe';
  if (r.tipo === TIPOS_REGRA.META) return 'Por meta batida';
  return r.origemPlanoId ? 'Por venda · veio do contrato' : 'Por venda';
};

// Até três nomes e o resto contado.
function nomes(lista, total) {
  if (lista.length <= 3) return lista.join(', ');
  return `${lista.slice(0, 3).join(', ')} e mais ${total - 3}`;
}
const nomeDoPlano = (planos, id) => (planos || []).find((p) => p.id === id)?.name || 'contrato excluído';
// O nome do nível da regra, pela lista da academia.
export const nomeDoNivel = (niveis, id) => (niveis || []).find((n) => n.id === (id || NIVEL_META))?.nome
  || (id && id !== NIVEL_META ? 'nível excluído' : 'Meta');
const nomeDaPessoa = (users, id) => (users || []).find((u) => u.id === id)?.name || 'pessoa excluída';

// As etiquetas da linha. A pessoa só aparece quando a regra escolhe pessoas, e o
// nível, quando a academia tem mais de um ou a regra não é da Meta.
export function filtrosDaRegraTexto(r, { planos = [], usersList = [], niveis = [] } = {}) {
  if (r.tipo === TIPOS_REGRA.META || r.tipo === TIPOS_REGRA.EQUIPE) {
    const nivel = (niveis || []).length > 1 || r.metaNivelId ? [nomeDoNivel(niveis, r.metaNivelId)] : [];
    const meta = nomeDaMeta({ tipo: r.metaTipo, planoId: r.metaPlanoId }, planos);
    const pessoas = r.pessoas.length ? [nomes(r.pessoas.map((id) => nomeDaPessoa(usersList, id)), r.pessoas.length)] : [];
    if (r.tipo === TIPOS_REGRA.META) return [meta, ...nivel, 'parte de cada um', ...pessoas];
    return [meta, ...nivel, r.rateio === RATEIO.IGUAL ? 'Igual entre todos' : 'Proporcional ao que cada um fez', ...pessoas];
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

// O aviso da regra por meta, pelas metas do mês aberto: sem a meta no mês, sem o
// nível da regra na meta, ou com o nível sem divisão, a regra não paga ninguém.
// Null quando está tudo certo.
// O prêmio da equipe vale pelo total da academia, então não precisa de divisão.
export function avisoDaRegraDeMeta(r, metasDoMes, mesTexto, planos, niveis = []) {
  if ((r.tipo !== TIPOS_REGRA.META && r.tipo !== TIPOS_REGRA.EQUIPE) || metasDoMes == null) return null;
  const nome = minuscula(nomeDaMeta({ tipo: r.metaTipo, planoId: r.metaPlanoId }, planos));
  const meta = metasDoMes.find((m) => m.tipo === r.metaTipo && (r.metaTipo !== VENDAS_CONTRATO || m.planoId === r.metaPlanoId));
  if (!meta) return `Ainda não há meta de ${nome} em ${mesTexto}.`;
  const nivel = r.metaNivelId ? meta.niveis?.[r.metaNivelId] : meta;
  if (r.metaNivelId && !(Number(nivel?.alvo) > 0)) return `A meta de ${nome} de ${mesTexto} não tem a ${nomeDoNivel(niveis, r.metaNivelId)}, então ninguém recebe.`;
  if (r.tipo === TIPOS_REGRA.META && !(nivel.divisao || []).length) {
    return r.metaNivelId
      ? `A ${nomeDoNivel(niveis, r.metaNivelId)} de ${nome} de ${mesTexto} não está dividida entre os consultores, então ninguém recebe.`
      : `A meta de ${nome} de ${mesTexto} não está dividida entre os consultores, então ninguém recebe.`;
  }
  return null;
}

// O exemplo do cartão "Quem bate mais de um nível da mesma meta", nos nomes dos
// níveis da academia: com R$ 200 na Meta e R$ 300 no nível de cima.
export function exemploDosNiveis(modo, niveis) {
  const baixo = (niveis || [])[0]?.nome || 'Meta';
  const alto = (niveis || [])[1]?.nome || 'Supermeta';
  const quem = `Exemplo: a Ana bateu a ${alto} do faturamento. Ela recebe `;
  return modo === NIVEIS_META.SOMA
    ? `${quem}R$ 500: a ${baixo} (R$ 200) mais a ${alto} (R$ 300).`
    : `${quem}R$ 300, a regra da ${alto}. A da ${baixo} não paga, porque a ${alto} é mais alta.`;
}

// Quanto do que a equipe fez veio da pessoa, na linha do prêmio: "40% do que a
// equipe vendeu".
const DA_EQUIPE = {
  faturamento: 'do que a equipe vendeu',
  receita: 'do que a equipe recebeu',
  alunos: 'dos alunos da equipe',
  vendas_contrato: 'das vendas da equipe',
};
export function parteDaEquipeTexto(l) {
  const pct = l?.feitoEquipe > 0 ? Math.round((l.feito / l.feitoEquipe) * 100) : 0;
  return `${pct}% ${DA_EQUIPE[l?.metaTipo] || 'do que a equipe fez'}`;
}

// A meta e o nível de uma linha por meta da conta: "Faturamento · Supermeta". A
// linha congelada antes dos níveis não tem o nível e é lida como Meta.
export function metaDaLinhaTexto(l) {
  const meta = l?.metaNome || TIPOS_META.find((t) => t.id === l?.metaTipo)?.label || 'Meta';
  return `${meta} · ${l?.nivelNome || 'Meta'}`;
}

// O texto da regra numa linha por meta da conta, com a base do percentual:
// "Meta individual · 1% do que passou da meta". A linha de valor fixo, e a
// congelada antes da base sem o percentual, ficam só com o nome.
export function regraDaLinhaDeMetaTexto(l) {
  return l?.percentual ? `${l.nome} · ${pctTexto(l.percentual)} ${textoDaBase(l.percentualBase)}` : l?.nome || '';
}

// A forma do prêmio em percentual numa linha da conta: "1,5% da Meta". O prêmio
// de valor fixo, e a linha de antes, não têm forma (null).
export const formaDoPremioTexto = (l) => (l?.percentual ? `${pctTexto(l.percentual)} da ${l.baseNome || 'Meta'}` : null);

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
      metaNivelId: null,
      rateio: null,
      percentualBase: null,
      origemPlanoId: p.id,
    }));
}

const LETRAS = 'abcdefghijkmnpqrstuvwxyz23456789';
export const novoIdDeRegra = () => `regra-${Array.from({ length: 8 }, () => LETRAS[Math.floor(Math.random() * LETRAS.length)]).join('')}`;
