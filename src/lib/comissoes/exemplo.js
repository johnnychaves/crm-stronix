// O bloco "Como fica" da gaveta de regra (spec 2026-11-29-premio-da-equipe,
// "Exemplo na gaveta"): a frase de exemplo e o que a regra sozinha pagaria no
// mês aberto, com o rascunho de agora, antes de salvar. Só lê.
import { fmtBRL } from '../format.js';
import { regraDeComissao } from '../contratosRegras.js';
import { ehDinheiro, nomeDaMeta } from '../metas/metas.js';
import { NIVEL_META, trilhaDe } from '../metas/niveis.js';
import { baseDoPremio, calcularComissoes, premioDaRegra } from './calcular.js';
import { PERCENTUAL_BASE, QUANDO, TIPOS_REGRA, TIPOS_VENDA, nivelDaBaseDoPremio, regraLida, regraParaGravar, textoDaBase } from './regras.js';

const brl = (centavos) => fmtBRL(centavos / 100);
const pct = (p) => `${String(p).replace('.', ',')}%`;
const minuscula = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const maiuscula = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const metaEscolhida = (r) => Boolean(r.metaTipo) && (r.metaTipo !== 'vendas_contrato' || Boolean(r.metaPlanoId));

// O rascunho da gaveta lido como regra, com um id só para a conta.
export const regraDoRascunho = (d) => regraLida('rascunho', regraParaGravar(d));

// O que falta para o exemplo, ou null quando já dá para mostrar.
export function faltaParaExemplo(r) {
  if (r.tipo === TIPOS_REGRA.VENDA) {
    return r.fixoCentavos || r.percentual ? null : 'Informe o valor fixo ou o percentual para ver o exemplo.';
  }
  if (!metaEscolhida(r)) return 'Escolha a meta para ver o exemplo.';
  if (r.tipo === TIPOS_REGRA.EQUIPE) return r.fixoCentavos || (r.percentual && ehDinheiro(r.metaTipo)) ? null : 'Informe o valor do prêmio para ver o exemplo.';
  return r.fixoCentavos || (r.percentual && ehDinheiro(r.metaTipo)) ? null : 'Informe quanto a regra paga para ver o exemplo.';
}

function fraseDaVenda(r, { planos, config }) {
  const plano = (planos || []).find((p) => p.active !== false && Number(p.value) > 0 && regraDeComissao(p).geraComissao
    && (!r.contratos.length || r.contratos.includes(p.id)));
  if (!plano) return { texto: 'Nenhum contrato à venda passa nesses filtros.' };
  const tipo = TIPOS_VENDA.find((t) => !r.tiposVenda.length || r.tiposVenda.includes(t.id));
  const base = Math.round(Number(plano.value) * 100);
  // A mesma conta do valorDaRegra do calcular.js, com a venda inteira.
  const valor = Math.round((r.fixoCentavos || 0) + (base * (r.percentual || 0)) / 100);
  const conta = r.percentual ? ` (${[pct(r.percentual), r.fixoCentavos ? brl(r.fixoCentavos) : null].filter(Boolean).join(' + ')})` : '';
  const quando = config?.quando === QUANDO.RECEBIMENTO ? ', conforme as parcelas forem pagas' : '';
  return { texto: `${maiuscula(tipo.artigo)} do ${plano.name}, de ${brl(base)}, paga ${brl(valor)}${conta}${quando}.` };
}

function fraseDaMeta(r, { planos, medidas, niveis, nomes }) {
  const nivelId = r.metaNivelId || NIVEL_META;
  const nivel = (niveis || []).find((n) => n.id === nivelId)?.nome || 'Meta';
  const onde = `na ${nivel} de ${minuscula(nomeDaMeta({ tipo: r.metaTipo, planoId: r.metaPlanoId }, planos))}`;
  if (!(r.percentual && ehDinheiro(r.metaTipo))) return { texto: `Quem bater a parte dele ${onde} recebe ${brl(r.fixoCentavos)}.` };
  const base = r.percentualBase || PERCENTUAL_BASE.FEITO;
  const texto = `Quem bater a parte dele ${onde} recebe ${pct(r.percentual)} ${textoDaBase(base)}.`;
  // O exemplo é de quem fez mais entre as pessoas da lista com parte no nível da regra.
  const m = (medidas || []).find((x) => x.tipo === r.metaTipo && (r.metaTipo !== 'vendas_contrato' || x.planoId === r.metaPlanoId));
  const parteDe = (x) => trilhaDe(x).find((n) => n.id === nivelId)?.alvo || 0;
  const p = (m?.pessoas || [])
    .filter((x) => (!r.pessoas.length || r.pessoas.includes(x.userId)) && parteDe(x) > 0 && (base !== PERCENTUAL_BASE.FEITO || x.feito > 0))
    .sort((a, b) => b.feito - a.feito)[0];
  if (!p) return { texto };
  // Sem artigo antes do nome: o sistema não sabe o gênero de ninguém.
  const nome = nomes?.[p.userId] || 'Uma pessoa da divisão';
  const parte = parteDe(p);
  const receberia = (v) => `receberia ${brl(Math.round((v * r.percentual) / 100))}`;
  if (base === PERCENTUAL_BASE.ALVO) return { texto, detalhe: `${nome}, com parte de ${brl(parte)}, ${receberia(parte)}.` };
  if (base === PERCENTUAL_BASE.EXCEDENTE) {
    const fim = p.feito > parte ? receberia(p.feito - parte) : 'ainda não passou da meta';
    return { texto, detalhe: `${nome}, com ${brl(p.feito)} e parte de ${brl(parte)}, ${fim}.` };
  }
  return { texto, detalhe: `${nome}, com ${brl(p.feito)}, ${receberia(p.feito)}.` };
}

// O prêmio em percentual no mês aberto (spec 2026-11-30-premio-em-percentual-da-
// meta): { premio, texto }, com premio null quando o mês ainda não tem a base.
// `medidas` null é a leitura chegando.
export function premioDoMes(r, { medidas, niveis, mesTexto }) {
  if (medidas == null) return { premio: null, texto: 'Calculando o prêmio do mês…' };
  const m = medidas.find((x) => x.tipo === r.metaTipo && (r.metaTipo !== 'vendas_contrato' || x.planoId === r.metaPlanoId));
  if (!m) return { premio: null, texto: `O prêmio sai quando a meta de ${mesTexto} for montada.` };
  const base = baseDoPremio(r, m);
  if (!base) return { premio: null, texto: `A meta de ${mesTexto} não usa a ${nivelDaBaseDoPremio(r, niveis)}: o prêmio sai quando ela tiver esse nível.` };
  const premio = premioDaRegra(r, m);
  return { premio, texto: `${pct(r.percentual)} da ${base.nome} de ${mesTexto} (${brl(base.alvo)}): prêmio de ${brl(premio)}.` };
}

// A frase de exemplo da regra por venda e da regra por meta. O prêmio da equipe
// usa a simulação da própria gaveta.
export function fraseDoExemplo(r, contexto) {
  return r.tipo === TIPOS_REGRA.VENDA ? fraseDaVenda(r, contexto) : fraseDaMeta(r, contexto);
}

// Quanto a regra sozinha pagaria no mês aberto, pela conta do calcularComissoes,
// a cada consultor que recebe algo, do maior para o menor. Sem descontos: eles
// não são de uma regra.
export function regraNoMes({ regra, config, contratos, titulos, medidas, mes, agora, planos, nomes }) {
  const { pessoas } = calcularComissoes({ regras: [regra], config, contratos, titulos, medidas, anteriores: [], mes, agora, planos, nomes });
  const lista = pessoas
    .map((p) => ({ userId: p.userId, valor: p.porVenda + p.porMeta + p.porPremio }))
    .filter((p) => p.valor > 0)
    .sort((a, b) => b.valor - a.valor || String(nomes?.[a.userId] || a.userId).localeCompare(String(nomes?.[b.userId] || b.userId), 'pt-BR'));
  return { pessoas: lista, total: lista.reduce((s, p) => s + p.valor, 0) };
}
