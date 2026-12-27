// A conta da comissão do mês (spec 2026-11-29-comissoes, seção 2). Puro: recebe
// as regras (regraLida), a configuração (configDeComissoes), os contratos já
// normalizados (normalizeContracts), os títulos pagos do mês, as metas medidas
// (medirMetas), os documentos das pessoas dos meses fechados (anteriores) e o
// instante, e devolve por pessoa as linhas por venda, por meta e de desconto e o
// total, em centavos.
//   - Na venda: as vendas do mês pela data da venda, como no Gerencial e nas
//     Metas (sem a importada e sem a que nunca valeu). A cancelada não entra:
//     cancelada antes do fechamento, sai sozinha. A base é o valor do contrato.
//   - No recebimento: cada título pago no mês. A regra paga proporcional ao que
//     entrou: o fixo vezes o recebido sobre o valor do contrato, mais o
//     percentual sobre o recebido. O cancelamento não tira o recebido.
//     O título sem contrato (a cobrança avulsa) não vira linha.
//   - Cada venda segue a escolha que valia no dia em que foi feita
//     (`quandoAntes`, em regras.js): depois de uma troca, o mesmo mês pode ter
//     venda nova por um caminho e venda antiga pelo outro.
//   - O contrato com "Gera comissão" desligado e o sem consultantId não entram.
//     A venda é do consultantId do contrato (o responsável pela venda).
//   - A regra por meta paga quem bateu a parte dele no nível da regra, na
//     divisão da meta do mês (spec 2026-11-29-niveis-de-meta, seção 4). No modo
//     "só o mais alto" (o padrão), de cada meta pagam só as regras do nível mais
//     alto que a pessoa bateu; na "soma", todas. Duas regras do mesmo nível
//     sempre somam. A regra sem nível é a da Meta.
//   - O prêmio da equipe (spec 2026-11-29-premio-da-equipe) paga quando a
//     academia bate o nível da regra, pelo total da meta, e divide o prêmio entre
//     quem está em "Para quem vale" e fez mais que zero naquela meta:
//     proporcional ao que cada um fez ou igual. A conta é em centavos, para
//     baixo, e o que sobra vai para quem fez mais (no empate, pelo nome). O
//     niveisMeta vale entre as regras de prêmio da mesma meta. O prêmio não gera
//     desconto.
//   - O desconto (só na venda, com "Descontar no mês seguinte"): o contrato
//     cancelado com a data do cancelamento no mês, vendido num mês anterior que
//     está fechado, desconta o valor da linha congelada daquele fechamento, de
//     quem a recebeu. O valor nunca é recalculado.
//   - No recebimento, o recebimento desfeito no mês (o `em` do estorno, em
//     Brasília) que era de um mês anterior já fechado desconta a linha congelada
//     da parcela naquele fechamento, de quem a recebeu: sem isso, receber de
//     novo pagaria duas vezes. As parcelas vêm em `estornados` (as que têm o mês
//     em `estornadoMeses`). Um desconto por parcela e mês fechado em cada mês.
import { neverTookEffect } from '../contracts.js';
import { comissaoDoContrato } from '../contratosRegras.js';
import { indexContracts } from '../operacional/base.js';
import { saleMoment, saleTypeOf } from '../gerencial/scope.js';
import { janelaDoMes } from '../metas/medir.js';
import { addMonthsToKey, monthKeyOf, monthText } from '../operacional/month.js';
import { hojeEmBrasilia } from '../financeiro/titulos.js';
import { ehFit } from '../financeiro/fit.js';
import { ehDinheiro, nomeDaMeta } from '../metas/metas.js';
import { NIVEL_META, trilhaDe } from '../metas/niveis.js';
import { CANCELADA, NIVEIS_META, PERCENTUAL_BASE, QUANDO, RATEIO, TIPOS_REGRA, quandoDaVenda, usaRecebimento, usaVenda } from './regras.js';

const centavosDe = (c) => Math.round((Number(c?.value) || 0) * 100);

// A regra por venda vale para esta venda: tipo, contrato e pessoa.
const pegaAVenda = (r, c, tipo) => r.tipo === TIPOS_REGRA.VENDA
  && (!r.tiposVenda.length || r.tiposVenda.includes(tipo))
  && (!r.contratos.length || r.contratos.includes(c.planId))
  && (!r.pessoas.length || r.pessoas.includes(c.consultantId));

// Quanto a regra paga: o fixo proporcional e o percentual sobre a base. O fixo
// da parcela é o fixo do recebido acumulado até ela (`ate`, em centavos, de
// `de`, o valor do contrato) arredondado, menos o do acumulado até a anterior
// (`antes`): arredondando cada parcela sozinha, 3005 em 10 parcelas virava 3010.
const valorDaRegra = (r, base, { ate = 1, antes = 0, de = 1 } = {}) => {
  const fixo = r.fixoCentavos || 0;
  return Math.round((fixo * ate) / de) - Math.round((fixo * antes) / de) + Math.round((base * (r.percentual || 0)) / 100);
};

const vazia = (userId) => ({ userId, vendas: [], metas: [], premios: [], descontos: [], porVenda: 0, porMeta: 0, porPremio: 0, descontoTotal: 0, total: 0 });

function linhaDaVenda({ c, tipo, base, fixo, regras, quando, chave, parcela = null }) {
  const aplicadas = regras.filter((r) => pegaAVenda(r, c, tipo))
    .map((r) => ({ id: r.id, nome: r.nome, valor: valorDaRegra(r, base, fixo) }));
  if (!aplicadas.length) return null;
  return {
    chave,
    contratoId: c.id,
    leadId: c.leadId || null,
    cliente: c.leadName || null,
    plano: c.planName || null,
    tipoVenda: tipo,
    parcela,
    base,
    quando,
    regras: aplicadas,
    valor: aplicadas.reduce((s, a) => s + a.valor, 0),
  };
}

const entra = (c) => Boolean(c?.consultantId) && comissaoDoContrato(c).geraComissao;

// A regra de "Quando a venda conta" do dia em que o contrato foi vendido.
const quandoDoContrato = (config, c) => {
  const q = saleMoment(c);
  return quandoDaVenda(config, q ? hojeEmBrasilia(q) : null);
};

function linhasPorRecebimento({ regras, config, contratos, titulos, byPerson, j }) {
  const porId = new Map((contratos || []).map((c) => [c.id, c]));
  // Importado da Next Fit (Financeiro B, vendido e comissionado lá) e cobrança
  // lançada à mão (uma reavaliação no contrato): não são parcela da venda. A
  // mensalidade do STRONIX Fit não é venda de ninguém.
  const pagas = (titulos || [])
    .filter((t) => t.status === 'pago' && t.recebimento?.data && t.origem !== 'nextfit' && t.origem !== 'cobranca' && !ehFit(t))
    .sort((a, b) => a.recebimento.data.localeCompare(b.recebimento.data) || String(a.id).localeCompare(String(b.id)));
  // O recebido acumulado do contrato até cada parcela, na ordem acima.
  // shortcut: só soma as parcelas que vêm em `titulos`; com só as do mês, a
  // soma fecha no fixo dentro do mês. Para fechar entre meses, quem chama
  // passa também as parcelas pagas antes (o filtro do mês continua abaixo).
  const acumulado = new Map();
  const antesDe = new Map();
  for (const t of pagas) {
    const antes = acumulado.get(t.contratoId) || 0;
    antesDe.set(t.id, antes);
    acumulado.set(t.contratoId, antes + (Number(t.recebimento.valorCentavos) || 0));
  }
  return pagas
    .filter((t) => t.recebimento.data.startsWith(`${j.mes}-`) && (!j.hojeIso || t.recebimento.data <= j.hojeIso))
    .map((t) => {
      const c = porId.get(t.contratoId);
      const valor = centavosDe(c);
      if (!entra(c) || valor <= 0 || quandoDoContrato(config, c) !== QUANDO.RECEBIMENTO) return null;
      const recebido = Number(t.recebimento.valorCentavos) || 0;
      const antes = antesDe.get(t.id);
      return linhaDaVenda({
        c, tipo: saleTypeOf(c, byPerson), base: recebido, fixo: { ate: antes + recebido, antes, de: valor }, regras,
        quando: t.recebimento.data, chave: `titulo:${t.id}`, parcela: t.rotulo || null,
      });
    })
    .filter(Boolean);
}

function linhasNaVenda({ regras, config, contratos, byPerson, j }) {
  return (contratos || [])
    .filter((c) => {
      // O que passou todos os dias por transferência continua vendido: o
      // dinheiro ficou. O que recebeu não é venda.
      if (c.imported || c.transferidoEntrada || neverTookEffect(c) || (c.status === 'cancelado' && !c.transferidoSaida) || !entra(c)) return false;
      const q = saleMoment(c);
      return Boolean(q) && q >= j.start && q < j.corte && quandoDoContrato(config, c) === QUANDO.VENDA;
    })
    .map((c) => linhaDaVenda({
      c, tipo: saleTypeOf(c, byPerson), base: centavosDe(c), regras,
      quando: saleMoment(c).toISOString(), chave: `contrato:${c.id}`,
    }))
    .filter(Boolean);
}

// Uma venda entra por um caminho só, então a troca da escolha não paga ninguém
// duas vezes nem deixa parcela sem pagar.
function linhasPorVenda({ contratos, ...resto }) {
  const ctx = { ...resto, contratos, byPerson: indexContracts(contratos || []).byPerson };
  return [...linhasPorRecebimento(ctx), ...linhasNaVenda(ctx)];
}

// A posição do nível da regra na trilha (da pessoa ou da academia), se foi
// batido; senão -1.
const nivelBatido = (p, r) => trilhaDe(p).findIndex((n) => n.id === (r.metaNivelId || NIVEL_META) && n.batido);
// A meta medida da regra por meta batida ou de prêmio.
const medidaDaRegra = (medidas, r) => (medidas || []).find((x) => x.tipo === r.metaTipo && (r.metaTipo !== 'vendas_contrato' || x.planoId === r.metaPlanoId));

// O percentual da regra por meta batida sobre a base (spec
// 2026-11-30-meta-individual-na-comissao, seção 2): tudo o que a pessoa fez, só o
// que passou da parte dela no nível da regra, ou a própria parte.
function baseDoPercentual(r, p, n) {
  if (r.percentualBase === PERCENTUAL_BASE.EXCEDENTE) return Math.max(0, p.feito - n.alvo);
  if (r.percentualBase === PERCENTUAL_BASE.ALVO) return n.alvo;
  return p.feito;
}
// A regra vale para a pessoa: "Para quem vale" vazio é todos.
const valePara = (r, userId) => !r.pessoas?.length || r.pessoas.includes(userId);

function linhasPorMeta({ regras, medidas, config, planos }) {
  const soma = config?.niveisMeta === NIVEIS_META.SOMA;
  const daMeta = regras.filter((r) => r.tipo === TIPOS_REGRA.META)
    .map((r) => ({ r, m: medidaDaRegra(medidas, r) }))
    .filter((x) => x.m);
  // O nível mais alto que cada pessoa bateu entre as regras de cada meta que
  // valem para ela.
  const topo = new Map();
  daMeta.forEach(({ r, m }) => (m.pessoas || []).forEach((p) => {
    if (!valePara(r, p.userId)) return;
    const i = nivelBatido(p, r);
    const k = `${m.id}|${p.userId}`;
    if (i >= 0 && i > (topo.get(k) ?? -1)) topo.set(k, i);
  }));
  const linhas = [];
  daMeta.forEach(({ r, m }) => (m.pessoas || []).forEach((p) => {
    if (!valePara(r, p.userId)) return;
    const i = nivelBatido(p, r);
    if (i < 0 || (!soma && i !== topo.get(`${m.id}|${p.userId}`))) return;
    const n = trilhaDe(p)[i];
    const porPercentual = Boolean(r.percentual) && ehDinheiro(m.tipo);
    const valor = porPercentual ? Math.round((baseDoPercentual(r, p, n) * r.percentual) / 100) : (r.fixoCentavos || 0);
    if (valor > 0) {
      linhas.push({
        chave: `meta:${r.id}:${p.userId}`, userId: p.userId, regraId: r.id, nome: r.nome, metaId: m.id, metaTipo: m.tipo,
        metaNome: nomeDaMeta(m, planos), nivelId: n.id, nivelNome: n.nome, feito: p.feito, alvo: n.alvo, valor,
        // O fechamento congela a base junto com a linha.
        percentual: porPercentual ? r.percentual : null,
        percentualBase: porPercentual ? (r.percentualBase || PERCENTUAL_BASE.FEITO) : null,
      });
    }
  }));
  return linhas;
}

// Divide o prêmio (em centavos) entre quem fez mais que zero (`feitos`:
// [{ userId, feito, nome }]), proporcional ao que cada um fez ou igual, para
// baixo. O que sobra vai um centavo por vez de quem fez mais para quem fez
// menos, e no empate pela ordem do nome. Devolve na ordem de quem fez mais.
export function dividirPremio(premio, feitos, rateio) {
  const quem = (feitos || []).filter((f) => f.feito > 0).map((f) => ({ ...f, feito: Math.round(f.feito) }));
  if (!(premio > 0) || !quem.length) return [];
  const total = quem.reduce((s, f) => s + f.feito, 0);
  // BigInt: o prêmio vezes o que a pessoa fez passa do inteiro exato do Number.
  const partes = quem.map((f) => ({
    ...f,
    valor: rateio === RATEIO.IGUAL ? Math.floor(premio / quem.length) : Number((BigInt(premio) * BigInt(f.feito)) / BigInt(total)),
  }));
  partes.sort((a, b) => b.feito - a.feito || String(a.nome ?? a.userId).localeCompare(String(b.nome ?? b.userId), 'pt-BR'));
  let sobra = premio - partes.reduce((s, p) => s + p.valor, 0);
  for (let i = 0; sobra > 0; i = (i + 1) % partes.length, sobra -= 1) partes[i].valor += 1;
  return partes;
}

// Quem entra na divisão do prêmio: o que cada pessoa de "Para quem vale" fez na
// meta (a regra sem pessoas vale para todos).
// O prêmio da regra no mês, em centavos (spec 2026-11-30-premio-em-percentual-da-
// meta): o fixo, ou o percentual do alvo da base na meta medida (o primeiro nível,
// ou o próprio nível da regra), arredondado para baixo no centavo. Conta inteira:
// o alvo vezes o percentual em centésimos, dividido por 10.000. Zero quando o mês
// não tem a base.
export function premioDaRegra(r, m) {
  // Como na regra por meta batida, o percentual só vale em meta em dinheiro.
  if (!r.percentual || !ehDinheiro(r.metaTipo)) return r.fixoCentavos || 0;
  const nivelId = r.percentualBase === PERCENTUAL_BASE.ALVO ? (r.metaNivelId || NIVEL_META) : NIVEL_META;
  const alvo = Number(trilhaDe(m || {}).find((n) => n.id === nivelId)?.alvo) || 0;
  return Math.floor((alvo * Math.round(r.percentual * 100)) / 10000);
}
// O nível da base, com o alvo do mês, para o texto da linha e do "Como fica".
export function baseDoPremio(r, m) {
  if (!r.percentual || !ehDinheiro(r.metaTipo)) return null;
  const nivelId = r.percentualBase === PERCENTUAL_BASE.ALVO ? (r.metaNivelId || NIVEL_META) : NIVEL_META;
  const n = trilhaDe(m || {}).find((x) => x.id === nivelId);
  return n ? { id: n.id, nome: n.nome, alvo: n.alvo } : null;
}

const feitosDoPremio = (m, r, nomes) => Object.entries(m.feitoPorPessoa || {})
  .filter(([userId]) => !r.pessoas.length || r.pessoas.includes(userId))
  .map(([userId, feito]) => ({ userId, feito: Number(feito) || 0, nome: nomes?.[userId] }));

function linhasDePremio({ regras, medidas, config, planos, nomes }) {
  const soma = config?.niveisMeta === NIVEIS_META.SOMA;
  const daEquipe = regras.filter((r) => r.tipo === TIPOS_REGRA.EQUIPE && (r.fixoCentavos > 0 || r.percentual > 0))
    .map((r) => ({ r, m: medidaDaRegra(medidas, r) }))
    .filter((x) => x.m);
  // O nível mais alto que a academia bateu entre as regras de prêmio de cada meta.
  const topo = new Map();
  daEquipe.forEach(({ r, m }) => {
    const i = nivelBatido(m, r);
    if (i >= 0 && i > (topo.get(m.id) ?? -1)) topo.set(m.id, i);
  });
  const linhas = [];
  daEquipe.forEach(({ r, m }) => {
    const i = nivelBatido(m, r);
    if (i < 0 || (!soma && i !== topo.get(m.id))) return;
    const n = trilhaDe(m)[i];
    const premio = premioDaRegra(r, m);
    if (premio <= 0) return;
    const base = baseDoPremio(r, m);
    const feitos = feitosDoPremio(m, r, nomes);
    const feitoEquipe = feitos.filter((f) => f.feito > 0).reduce((s, f) => s + Math.round(f.feito), 0);
    dividirPremio(premio, feitos, r.rateio).filter((p) => p.valor > 0).forEach((p) => linhas.push({
      chave: `premio:${r.id}:${p.userId}`, userId: p.userId, regraId: r.id, nome: r.nome, metaId: m.id, metaTipo: m.tipo,
      metaNome: nomeDaMeta(m, planos), nivelId: n.id, nivelNome: n.nome, premio, rateio: r.rateio,
      feito: p.feito, feitoEquipe, valor: p.valor,
      // O fechamento congela a forma do prêmio em percentual com o valor do mês.
      percentual: r.percentual || null, percentualBase: r.percentual ? r.percentualBase : null,
      baseNome: base?.nome || null, baseAlvo: base?.alvo ?? null,
    }));
  });
  return linhas;
}

// Os prêmios de uma meta medida, para o painel de Metas da academia: um item
// por nível que tem prêmio (o valor somado das regras dele, se foi batido e se
// paga agora) e, quando algum paga, como o que paga se divide hoje, pessoa por
// pessoa. Null quando a meta não tem regra de prêmio.
export function premiosDaMeta({ regras, config, medida, nomes, planos }) {
  const daMeta = (regras || []).filter((r) => r.tipo === TIPOS_REGRA.EQUIPE && (r.fixoCentavos > 0 || r.percentual > 0) && medidaDaRegra([medida], r));
  if (!medida || !daMeta.length) return null;
  const linhas = linhasDePremio({ regras: daMeta, medidas: [medida], config, planos, nomes });
  const pagas = new Set(linhas.map((l) => l.regraId));
  const niveis = trilhaDe(medida).flatMap((n) => {
    const doNivel = daMeta.filter((r) => (r.metaNivelId || NIVEL_META) === n.id);
    if (!doNivel.length) return [];
    return [{
      id: n.id, nome: n.nome, alvo: n.alvo, batido: n.batido, paga: doNivel.some((r) => pagas.has(r.id)),
      premio: doNivel.reduce((s, r) => s + premioDaRegra(r, medida), 0), falta: Math.max(0, n.alvo - (Number(medida.feito) || 0)),
    }];
  });
  const porPessoa = new Map();
  linhas.forEach((l) => {
    const p = porPessoa.get(l.userId) || { userId: l.userId, valor: 0, feito: l.feito, feitoEquipe: l.feitoEquipe };
    p.valor += l.valor;
    porPessoa.set(l.userId, p);
  });
  const total = linhas.reduce((s, l) => s + l.valor, 0);
  return {
    niveis,
    divisao: total > 0 ? { total, niveis: niveis.filter((n) => n.paga).map((n) => n.nome), pessoas: [...porPessoa.values()].sort((a, b) => b.valor - a.valor) } : null,
  };
}

// O desconto da venda cancelada depois do fechamento só existe na venda, com
// "Descontar no mês seguinte".
const descontaNoMesSeguinte = (config, mes) => usaVenda(config, mes) && config?.canceladaDepois !== CANCELADA.MANTER;
const canceladoNoMes = (c, j) => c.status === 'cancelado' && c.cancelledAt instanceof Date && !c.imported && !c.cancelFromImport && !c.transferidoSaida
  && c.cancelledAt >= j.start && c.cancelledAt < j.corte;
const mesDaVenda = (c) => {
  const q = saleMoment(c);
  return q ? monthKeyOf(q) : null;
};

// No recebimento: os estornos feitos no mês (até agora no mês corrente) de um
// recebimento com data num mês anterior.
function estornosDoMes(estornados, j) {
  const lista = [];
  for (const t of estornados || []) {
    for (const e of t.estornos || []) {
      const quando = new Date(e?.em);
      const data = e?.recebimento?.data;
      if (Number.isNaN(quando.getTime()) || typeof data !== 'string' || quando >= j.corte) continue;
      if (hojeEmBrasilia(quando).slice(0, 7) !== j.mes) continue;
      const mes = data.slice(0, 7);
      if (mes < j.mes) lista.push({ t, mes, quando });
    }
  }
  return lista;
}

// Os meses fechados que a conta do mês precisa ler para os descontos: pelas
// vendas "na venda", os meses de venda dos contratos cancelados no mês; pelas "no
// recebimento", os meses dos recebimentos desfeitos no mês. Sempre antes dele.
export function mesesDosDescontos({ config, contratos, estornados = [], mes, agora = new Date() }) {
  const j = janelaDoMes(mes, agora);
  if (j.futuro) return [];
  const dosEstornos = usaRecebimento(config, mes) ? estornosDoMes(estornados, j).map((x) => x.mes) : [];
  const dosCancelados = descontaNoMesSeguinte(config, mes)
    ? (contratos || []).filter((c) => canceladoNoMes(c, j)).map(mesDaVenda).filter((m) => m && m < mes)
    : [];
  return [...new Set([...dosEstornos, ...dosCancelados])].sort();
}

const congeladasDe = (anteriores) => {
  const congeladas = new Map();
  (anteriores || []).filter((p) => p.status === 'fechado').forEach((p) => {
    (p.vendas || []).forEach((l) => congeladas.set(`${p.mes}|${l.chave}`, { userId: p.userId, valor: Number(l.valor) || 0, fechadoEm: p.fechadoEm || null }));
  });
  return congeladas;
};

// O desfeito que tira a comissão congelada. Fica de fora o de antes do
// fechamento (a linha congelada já é do recebimento refeito) e o que foi
// corrigido: a parcela está paga de novo com data no mesmo mês, e o dinheiro
// daquele mês continua lá.
const recebidaNoMes = (t, mes) => t.status === 'pago' && String(t.recebimento?.data || '').startsWith(`${mes}-`);
const tiraDoFechado = ({ t, mes, quando }, f) => f.valor > 0 && !recebidaNoMes(t, mes) && !(f.fechadoEm && quando < f.fechadoEm);

// A linha congelada já diz como a venda foi paga (`titulo:` ou `contrato:`), então
// quem trocou "Quando a venda conta" pode ter os dois descontos no mesmo mês.
function descontosDeEstorno({ contratos, estornados, congeladas, j }) {
  const porId = new Map((contratos || []).map((c) => [c.id, c]));
  // Um desconto por parcela e mês do recebimento.
  const vistos = new Set();
  return estornosDoMes(estornados, j).map(({ t, mes, quando }) => {
    const f = congeladas.get(`${mes}|titulo:${t.id}`);
    if (!f || !tiraDoFechado({ t, mes, quando }, f) || vistos.has(`${t.id}|${mes}`)) return null;
    vistos.add(`${t.id}|${mes}`);
    const c = porId.get(t.contratoId) || null;
    return {
      chave: `estorno:${t.id}:${mes}`, tipo: 'estorno', userId: f.userId, contratoId: t.contratoId || null, tituloId: t.id,
      leadId: t.leadId || c?.leadId || null, cliente: c?.leadName || null, plano: c?.planName || null, parcela: t.rotulo || null,
      mesDaVenda: mes, quando: quando.toISOString(), valor: f.valor,
    };
  }).filter(Boolean);
}

const descontosDeCancelamento = ({ contratos, congeladas, j }) => (contratos || []).filter((c) => canceladoNoMes(c, j)).map((c) => {
  const venda = mesDaVenda(c);
  const f = venda && venda < j.mes ? congeladas.get(`${venda}|contrato:${c.id}`) : null;
  if (!f || f.valor <= 0) return null;
  return {
    chave: `desconto:${c.id}`, userId: f.userId, contratoId: c.id, leadId: c.leadId || null, cliente: c.leadName || null,
    plano: c.planName || null, mesDaVenda: venda, quando: c.cancelledAt.toISOString(), valor: f.valor,
  };
}).filter(Boolean);

function linhasDeDesconto({ config, contratos, estornados, anteriores, j }) {
  const congeladas = congeladasDe(anteriores);
  return [
    ...(usaRecebimento(config, j.mes) ? descontosDeEstorno({ contratos, estornados, congeladas, j }) : []),
    ...(descontaNoMesSeguinte(config, j.mes) ? descontosDeCancelamento({ contratos, congeladas, j }) : []),
  ];
}

// O mês reaberto cuja venda já foi descontada num mês seguinte, também fechado:
// a venda sai da conta daqui (está cancelada ou desfeita), e o desconto congelado
// lá continua. Sem devolver a linha, a pessoa perderia o valor duas vezes.
// `posteriores` são os documentos dos meses fechados depois deste.
export function mesesFechadosDepois(mes, agora = new Date()) {
  const meses = [];
  for (let m = addMonthsToKey(mes, 1); m < monthKeyOf(agora); m = addMonthsToKey(m, 1)) meses.push(m);
  return meses;
}
function linhasJaDescontadas({ posteriores, vendas, mes }) {
  const tem = new Set(vendas.map((l) => l.chave));
  return (posteriores || []).filter((p) => p.status === 'fechado' && p.mes > mes).flatMap((p) => (p.descontos || [])
    .filter((d) => d.mesDaVenda === mes && d.valor > 0)
    .map((d) => ({
      chave: d.tipo === 'estorno' ? `titulo:${d.tituloId}` : `contrato:${d.contratoId}`,
      contratoId: d.contratoId || null, leadId: d.leadId || null, cliente: d.cliente || null, plano: d.plano || null,
      tipoVenda: null, parcela: d.parcela || null, base: null, quando: d.quando, valor: d.valor, userId: p.userId,
      regras: [{ nome: `Já descontada em ${monthText(p.mes, { capitalized: false })}`, valor: d.valor }],
    })))
    .filter((l) => !tem.has(l.chave) && tem.add(l.chave));
}

// `planos` dá o nome da meta de Vendas de um contrato na linha por meta, e
// `nomes` ({ userId: nome }) desempata o centavo do prêmio da equipe.
export function calcularComissoes({ regras, config, contratos, titulos = [], estornados = [], medidas = [], anteriores = [], posteriores = [], mes, agora = new Date(), planos = [], nomes = {} }) {
  const j = janelaDoMes(mes, agora);
  const lista = regras || [];
  const porPessoa = new Map();
  const daPessoa = (id) => {
    if (!porPessoa.has(id)) porPessoa.set(id, vazia(id));
    return porPessoa.get(id);
  };
  if (!j.futuro) {
    const porId = new Map((contratos || []).map((c) => [c.id, c]));
    const daVenda = (userId, l) => {
      const p = daPessoa(userId);
      p.vendas.push(l);
      p.porVenda += l.valor;
    };
    const vendas = linhasPorVenda({ regras: lista, config, contratos, titulos, j });
    vendas.forEach((l) => daVenda(porId.get(l.contratoId).consultantId, l));
    linhasJaDescontadas({ posteriores, vendas, mes: j.mes }).forEach(({ userId, ...l }) => daVenda(userId, l));
    linhasPorMeta({ regras: lista, medidas, config, planos }).forEach((l) => {
      const p = daPessoa(l.userId);
      p.metas.push(l);
      p.porMeta += l.valor;
    });
    linhasDePremio({ regras: lista, medidas, config, planos, nomes }).forEach((l) => {
      const p = daPessoa(l.userId);
      p.premios.push(l);
      p.porPremio += l.valor;
    });
    linhasDeDesconto({ config, contratos, estornados, anteriores, j }).forEach((l) => {
      const p = daPessoa(l.userId);
      p.descontos.push(l);
      p.descontoTotal += l.valor;
    });
  }
  const pessoas = [...porPessoa.values()].map((p) => ({
    ...p,
    vendas: p.vendas.sort((a, b) => String(b.quando).localeCompare(String(a.quando))),
    total: p.porVenda + p.porMeta + p.porPremio - p.descontoTotal,
  }));
  return { pessoas: pessoas.sort((a, b) => b.total - a.total) };
}

// A comissão de uma pessoa, ou uma vazia.
export const comissaoDaPessoa = (resultado, userId) => resultado?.pessoas?.find((p) => p.userId === userId) || vazia(userId);
