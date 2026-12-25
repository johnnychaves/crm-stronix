// A medida das Metas da academia (spec 2026-11-29-comissao-no-contrato-e-metas,
// "Os tipos de meta" e "O acompanhamento"). Recebe os contratos já
// normalizados (normalizeContracts, de operacional/base.js), os títulos pagos
// do mês e o instante, e devolve, por meta: o feito, o percentual, se bateu, o
// ritmo, o acumulado por dia (faturamento e receita) e a parte de cada pessoa
// da divisão. Dinheiro em centavos. Puro, sem leitura.
//   - Faturamento: o valor de cada venda do mês vezes o percentualMeta da
//     comissaoRegra (100% sem ela), pela data da venda, como no Gerencial, sem
//     a importada e sem a que nunca valeu. Por pessoa, quem vendeu
//     (consultantId do contrato). As mensalidades do STRONIX Fit pagas no mês
//     (`fit`) somam na academia e em nenhuma pessoa (Johnny, 25/12/2026).
//   - Receita: o total recebido (com multa e juros) dos títulos pagos no mês, pelo vendedor do
//     contrato do título. O título sem contrato (a cobrança avulsa) entra no
//     total da academia e em nenhuma pessoa.
//   - Alunos ativos: quem tem contrato vigente no instante (agora, ou o fim do
//     mês fechado), pela base do Operacional. O trancado não conta. Por pessoa,
//     o consultantId do contrato vigente mais recente.
//   - Vendas de um contrato: as vendas do mês daquele plano.
// Com os níveis da academia (spec 2026-11-29-niveis-de-meta, seção 3), cada
// meta e cada pessoa da divisão ganham o nível mais alto batido, o próximo,
// quanto falta e o caminho até ele. `pct` e `batida` continuam sendo os da Meta,
// que é o que a comissão lê. `feitoPorPessoa` é o que cada pessoa fez na meta,
// também quem não está na divisão: o prêmio da equipe divide por ele (spec
// 2026-11-29-premio-da-equipe, seção 3).
import { isCurrentMonthKey, monthRange } from '../operacional/month.js';
import { contractStateAt } from '../operacional/base.js';
import { neverTookEffect } from '../contracts.js';
import { saleMoment } from '../gerencial/scope.js';
import { comissaoDoContrato } from '../contratosRegras.js';
import { hojeEmBrasilia, totalRecebidoCentavos } from '../financeiro/titulos.js';
import { ehFit, entradasDoFit } from '../financeiro/fit.js';
import { valorTexto } from './metas.js';
import { niveisDaMeta, niveisDaPessoa, pessoasDosNiveis, situacaoDosNiveis } from './niveis.js';

// O mês contra o instante: em andamento, fechado ou futuro, quantos dias tem e
// em que dia está.
export function janelaDoMes(mes, agora = new Date()) {
  const { start, end } = monthRange(mes);
  const diasDoMes = new Date(end.getTime() - 1).getDate();
  const corrente = isCurrentMonthKey(mes, agora);
  const fechado = !corrente && end <= agora;
  const futuro = !corrente && start > agora;
  return {
    mes,
    start,
    end,
    diasDoMes,
    corrente,
    fechado,
    futuro,
    corte: corrente ? agora : fechado ? end : start,
    diaDeHoje: corrente ? agora.getDate() : fechado ? diasDoMes : 0,
    instante: corrente ? agora : fechado ? new Date(end.getTime() - 1) : null,
    // O dia de Brasília: é o da data gravada no recebimento.
    hojeIso: corrente ? hojeEmBrasilia(agora) : null,
  };
}

// As pessoas com contrato vigente no instante, cada uma por um contrato só. O
// trancado não conta. O consultantId desse contrato é o dono do aluno nas metas
// e no Início (regra do Johnny: a venda conta para o consultor responsável pelo
// contrato, que por padrão é o dono do lead). Com dois vigentes, vale o que
// termina depois e, no empate, o mais recente: o plano paralelo curto (o
// Pilates de março a agosto junto com o Start do ano) não tira o aluno de quem
// vendeu o principal, a mesma regra do sucessor da renovação (endsAfter).
const fimDe = (c) => (c.plannedEndsAt || c.endsAt)?.getTime?.() ?? Infinity;
export function vigentesMaisRecentesAt(contratos, instante) {
  const escolhido = new Map();
  (contratos || []).forEach((c) => {
    if (contractStateAt(c, instante) !== 'vigente') return;
    const atual = escolhido.get(c.personKey);
    const vence = !atual || fimDe(c) > fimDe(atual) || (fimDe(c) === fimDe(atual) && c.startsAt > atual.startsAt);
    if (vence) escolhido.set(c.personKey, c);
  });
  return [...escolhido.values()];
}

const vendasDoMes = (contratos, j) => (contratos || []).filter((c) => {
  if (c.imported || c.transferidoEntrada || neverTookEffect(c)) return false;
  const quando = saleMoment(c);
  return Boolean(quando) && quando >= j.start && quando < j.corte;
});
const centavosDe = (c) => Math.round((Number(c.value) || 0) * 100);

// Os pedaços de cada tipo: { dia, valor, userId }.
const noMesAteHoje = (data, j) => String(data || '').startsWith(`${j.mes}-`) && (!j.hojeIso || data <= j.hojeIso);

function itensDaMeta(meta, j, { contratos, titulos, fit }) {
  if (meta.tipo === 'faturamento') {
    const doFit = entradasDoFit(fit).filter((e) => noMesAteHoje(e.data, j))
      .map((e) => ({ dia: Number(e.data.slice(8, 10)), valor: e.centavos, userId: null, fit: true }));
    return vendasDoMes(contratos, j).map((c) => ({
      dia: saleMoment(c).getDate(),
      valor: Math.round((centavosDe(c) * comissaoDoContrato(c).percentualMeta) / 100),
      userId: c.consultantId,
    })).concat(doFit);
  }
  if (meta.tipo === 'vendas_contrato') {
    return vendasDoMes(contratos, j).filter((c) => c.planId === meta.planoId)
      .map((c) => ({ dia: saleMoment(c).getDate(), valor: 1, userId: c.consultantId }));
  }
  if (meta.tipo === 'receita') {
    const porId = new Map((contratos || []).map((c) => [c.id, c]));
    return (titulos || [])
      .filter((t) => t.status === 'pago' && noMesAteHoje(t.recebimento?.data, j))
      .map((t) => ({ dia: Number(t.recebimento.data.slice(8, 10)), valor: totalRecebidoCentavos(t.recebimento), userId: porId.get(t.contratoId)?.consultantId, fit: ehFit(t) }));
  }
  if (meta.tipo === 'alunos') {
    if (!j.instante) return [];
    return vigentesMaisRecentesAt(contratos, j.instante).map((c) => ({ dia: null, valor: 1, userId: c.consultantId }));
  }
  return [];
}

const pctDe = (feito, alvo) => (alvo > 0 ? feito / alvo : 0);
const batidos = (s) => s.trilha.filter((n) => n.batido).length;

function medirMeta(meta, j, dados, niveisAcademia) {
  const itens = itensDaMeta(meta, j, dados);
  const feito = itens.reduce((s, i) => s + i.valor, 0);
  const porPessoa = new Map();
  itens.forEach((i) => { if (i.userId) porPessoa.set(i.userId, (porPessoa.get(i.userId) || 0) + i.valor); });
  let porDia = null;
  if (meta.tipo === 'faturamento' || meta.tipo === 'receita') {
    const dias = Array(j.diaDeHoje).fill(0);
    itens.forEach((i) => { if (i.dia >= 1 && i.dia <= j.diaDeHoje) dias[i.dia - 1] += i.valor; });
    let soma = 0;
    porDia = dias.map((v) => (soma += v));
  }
  const projecao = j.corrente && meta.tipo !== 'alunos' && j.diaDeHoje > 0 ? Math.round((feito / j.diaDeHoje) * j.diasDoMes) : null;
  const niveis = niveisDaMeta(meta, niveisAcademia);
  // A parte de cada pessoa: o alvo é o da Meta (0 para quem só tem parte acima
  // dela), e os níveis são os da própria parte.
  const pessoas = pessoasDosNiveis(niveis)
    .map((userId) => {
      const f = porPessoa.get(userId) || 0;
      const alvo = Number((meta.divisao || []).find((d) => d.userId === userId)?.alvo) || 0;
      return { userId, alvo, feito: f, ...situacaoDosNiveis(niveisDaPessoa(niveis, userId), f) };
    })
    .sort((a, b) => batidos(b) - batidos(a) || b.pctProximo - a.pctProximo);
  return {
    ...meta,
    ...situacaoDosNiveis(niveis, feito),
    feito,
    feitoPorPessoa: Object.fromEntries(porPessoa),
    // Quanto do feito é do STRONIX Fit: o painel mostra à parte, fora dos consultores.
    fit: itens.reduce((s, i) => s + (i.fit ? i.valor : 0), 0),
    pct: pctDe(feito, meta.alvo),
    batida: meta.alvo > 0 && feito >= meta.alvo,
    ritmo: projecao == null ? null : { projecao, chega: projecao >= meta.alvo },
    porDia,
    pessoas,
  };
}

// `niveis` é a lista da academia (niveisDaAcademia); sem ela, só a Meta.
// `fit` são as mensalidades do STRONIX Fit do mês (useTitulosDoFit), que só o
// Faturamento usa; a Receita já as recebe em `titulos`.
export function medirMetas({ metas, mes, agora = new Date(), contratos, titulos, fit, niveis }) {
  const j = janelaDoMes(mes, agora);
  return (metas || []).map((m) => medirMeta(m, j, { contratos, titulos, fit }, niveis));
}

// As metas em que a pessoa está na divisão, com a parte dela (o cartão "Suas
// metas do mês" da Meta diária).
export const metasDaPessoa = (medidas, userId) => (medidas || [])
  .map((m) => ({ ...m, parte: m.pessoas.find((p) => p.userId === userId) || null }))
  .filter((m) => m.parte);

// O texto do nível, para a meta ou para a parte da pessoa (qualquer objeto com
// a situação dos níveis): "Meta batida · faltam R$ 6.700,00 para a Supermeta",
// "Supermeta batida" ou "Faltam 24 alunos para a Meta".
// shortcut: o "a" e o "batida" supõem nome de nível feminino, como na spec; um
// nível com nome masculino ("Desafio") pede o artigo na lista de níveis.
export function nivelTexto(s, tipo) {
  const faltam = s?.proximo ? `${s.falta === 1 ? 'falta' : 'faltam'} ${valorTexto(tipo, s.falta)} para a ${s.proximo.nome}` : '';
  if (s?.nivelBatido) return faltam ? `${s.nivelBatido.nome} batida · ${faltam}` : `${s.nivelBatido.nome} batida`;
  return faltam && faltam[0].toUpperCase() + faltam.slice(1);
}
export const faltaTexto = (m) => nivelTexto(m, m.tipo);

// A pílula do painel. tom: ok (verde), baixo (âmbar) ou neutro.
export function pilulaDaMeta(m, j) {
  if (m.nivelBatido) return { tom: 'ok', texto: faltaTexto(m) };
  if (j.futuro) return { tom: 'neutro', texto: 'O mês ainda não começou' };
  if (j.fechado) return { tom: 'baixo', texto: `Fechou em ${Math.floor(m.pct * 100)}% da meta` };
  if (m.ritmo) {
    const fecha = valorTexto(m.tipo, m.ritmo.projecao);
    return m.ritmo.chega ? { tom: 'ok', texto: `No ritmo de bater: ${fecha}` } : { tom: 'baixo', texto: `No ritmo, fecha em ${fecha}` };
  }
  return { tom: m.pct >= 0.95 ? 'ok' : 'baixo', texto: faltaTexto(m) };
}
