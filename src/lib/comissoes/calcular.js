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
//   - O contrato com "Gera comissão" desligado e o sem consultantId não entram.
//     A venda é do consultantId do contrato (o responsável pela venda).
//   - A regra por meta paga quem bateu a parte dele no nível da regra, na
//     divisão da meta do mês (spec 2026-11-29-niveis-de-meta, seção 4). No modo
//     "só o mais alto" (o padrão), de cada meta pagam só as regras do nível mais
//     alto que a pessoa bateu; na "soma", todas. Duas regras do mesmo nível
//     sempre somam. A regra sem nível é a da Meta.
//   - O desconto (só na venda, com "Descontar no mês seguinte"): o contrato
//     cancelado com a data do cancelamento no mês, vendido num mês anterior que
//     está fechado, desconta o valor da linha congelada daquele fechamento, de
//     quem a recebeu. O valor nunca é recalculado.
import { neverTookEffect } from '../contracts.js';
import { comissaoDoContrato } from '../contratosRegras.js';
import { indexContracts } from '../operacional/base.js';
import { saleMoment, saleTypeOf } from '../gerencial/scope.js';
import { janelaDoMes } from '../metas/medir.js';
import { monthKeyOf } from '../operacional/month.js';
import { ehDinheiro, nomeDaMeta } from '../metas/metas.js';
import { NIVEL_META, trilhaDe } from '../metas/niveis.js';
import { CANCELADA, NIVEIS_META, QUANDO, TIPOS_REGRA } from './regras.js';

const centavosDe = (c) => Math.round((Number(c?.value) || 0) * 100);

// A regra por venda vale para esta venda: tipo, contrato e pessoa.
const pegaAVenda = (r, c, tipo) => r.tipo === TIPOS_REGRA.VENDA
  && (!r.tiposVenda.length || r.tiposVenda.includes(tipo))
  && (!r.contratos.length || r.contratos.includes(c.planId))
  && (!r.pessoas.length || r.pessoas.includes(c.consultantId));

// Quanto a regra paga: o fixo proporcional (fracao) e o percentual sobre a base.
const valorDaRegra = (r, base, fracao) => Math.round((r.fixoCentavos || 0) * fracao + (base * (r.percentual || 0)) / 100);

const vazia = (userId) => ({ userId, vendas: [], metas: [], descontos: [], porVenda: 0, porMeta: 0, descontoTotal: 0, total: 0 });

function linhaDaVenda({ c, tipo, base, fracao, regras, quando, chave, parcela = null }) {
  const aplicadas = regras.filter((r) => pegaAVenda(r, c, tipo))
    .map((r) => ({ id: r.id, nome: r.nome, valor: valorDaRegra(r, base, fracao) }));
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

function linhasPorVenda({ regras, config, contratos, titulos, j }) {
  const { byPerson } = indexContracts(contratos || []);
  if (config?.quando === QUANDO.RECEBIMENTO) {
    const porId = new Map((contratos || []).map((c) => [c.id, c]));
    return (titulos || [])
      .filter((t) => t.status === 'pago' && String(t.recebimento?.data || '').startsWith(`${j.mes}-`)
        && (!j.hojeIso || t.recebimento.data <= j.hojeIso))
      .map((t) => {
        const c = porId.get(t.contratoId);
        const valor = centavosDe(c);
        if (!entra(c) || valor <= 0) return null;
        const recebido = Number(t.recebimento.valorCentavos) || 0;
        return linhaDaVenda({
          c, tipo: saleTypeOf(c, byPerson), base: recebido, fracao: recebido / valor, regras,
          quando: t.recebimento.data, chave: `titulo:${t.id}`, parcela: t.rotulo || null,
        });
      })
      .filter(Boolean);
  }
  return (contratos || [])
    .filter((c) => {
      if (c.imported || neverTookEffect(c) || c.status === 'cancelado' || !entra(c)) return false;
      const q = saleMoment(c);
      return Boolean(q) && q >= j.start && q < j.corte;
    })
    .map((c) => linhaDaVenda({
      c, tipo: saleTypeOf(c, byPerson), base: centavosDe(c), fracao: 1, regras,
      quando: saleMoment(c).toISOString(), chave: `contrato:${c.id}`,
    }))
    .filter(Boolean);
}

// A posição do nível da regra na trilha da pessoa, se ela o bateu; senão -1.
const nivelBatido = (p, r) => trilhaDe(p).findIndex((n) => n.id === (r.metaNivelId || NIVEL_META) && n.batido);

function linhasPorMeta({ regras, medidas, config, planos }) {
  const soma = config?.niveisMeta === NIVEIS_META.SOMA;
  const daMeta = regras.filter((r) => r.tipo === TIPOS_REGRA.META)
    .map((r) => ({ r, m: (medidas || []).find((x) => x.tipo === r.metaTipo && (r.metaTipo !== 'vendas_contrato' || x.planoId === r.metaPlanoId)) }))
    .filter((x) => x.m);
  // O nível mais alto que cada pessoa bateu entre as regras de cada meta.
  const topo = new Map();
  daMeta.forEach(({ r, m }) => (m.pessoas || []).forEach((p) => {
    const i = nivelBatido(p, r);
    const k = `${m.id}|${p.userId}`;
    if (i >= 0 && i > (topo.get(k) ?? -1)) topo.set(k, i);
  }));
  const linhas = [];
  daMeta.forEach(({ r, m }) => (m.pessoas || []).forEach((p) => {
    const i = nivelBatido(p, r);
    if (i < 0 || (!soma && i !== topo.get(`${m.id}|${p.userId}`))) return;
    const n = trilhaDe(p)[i];
    const valor = r.percentual && ehDinheiro(m.tipo) ? Math.round((p.feito * r.percentual) / 100) : (r.fixoCentavos || 0);
    if (valor > 0) {
      linhas.push({
        chave: `meta:${r.id}:${p.userId}`, userId: p.userId, regraId: r.id, nome: r.nome, metaId: m.id, metaTipo: m.tipo,
        metaNome: nomeDaMeta(m, planos), nivelId: n.id, nivelNome: n.nome, feito: p.feito, alvo: n.alvo, valor,
      });
    }
  }));
  return linhas;
}

// O desconto da venda cancelada depois do fechamento só existe na venda, com
// "Descontar no mês seguinte".
const descontaNoMesSeguinte = (config) => config?.quando !== QUANDO.RECEBIMENTO && config?.canceladaDepois !== CANCELADA.MANTER;
const canceladoNoMes = (c, j) => c.status === 'cancelado' && c.cancelledAt instanceof Date && !c.imported && !c.cancelFromImport
  && c.cancelledAt >= j.start && c.cancelledAt < j.corte;
const mesDaVenda = (c) => {
  const q = saleMoment(c);
  return q ? monthKeyOf(q) : null;
};

// Os meses fechados que a conta do mês precisa ler para os descontos: os meses
// de venda dos contratos cancelados no mês, antes dele.
export function mesesDosDescontos({ config, contratos, mes, agora = new Date() }) {
  if (!descontaNoMesSeguinte(config)) return [];
  const j = janelaDoMes(mes, agora);
  if (j.futuro) return [];
  const meses = (contratos || []).filter((c) => canceladoNoMes(c, j)).map(mesDaVenda).filter((m) => m && m < mes);
  return [...new Set(meses)].sort();
}

function linhasDeDesconto({ config, contratos, anteriores, j }) {
  if (!descontaNoMesSeguinte(config)) return [];
  const congeladas = new Map();
  (anteriores || []).filter((p) => p.status === 'fechado').forEach((p) => {
    (p.vendas || []).forEach((l) => congeladas.set(`${p.mes}|${l.chave}`, { userId: p.userId, valor: Number(l.valor) || 0 }));
  });
  return (contratos || []).filter((c) => canceladoNoMes(c, j)).map((c) => {
    const venda = mesDaVenda(c);
    const f = venda && venda < j.mes ? congeladas.get(`${venda}|contrato:${c.id}`) : null;
    if (!f || f.valor <= 0) return null;
    return {
      chave: `desconto:${c.id}`, userId: f.userId, contratoId: c.id, leadId: c.leadId || null, cliente: c.leadName || null,
      plano: c.planName || null, mesDaVenda: venda, quando: c.cancelledAt.toISOString(), valor: f.valor,
    };
  }).filter(Boolean);
}

// `planos` dá o nome da meta de Vendas de um contrato na linha por meta.
export function calcularComissoes({ regras, config, contratos, titulos = [], medidas = [], anteriores = [], mes, agora = new Date(), planos = [] }) {
  const j = janelaDoMes(mes, agora);
  const lista = regras || [];
  const porPessoa = new Map();
  const daPessoa = (id) => {
    if (!porPessoa.has(id)) porPessoa.set(id, vazia(id));
    return porPessoa.get(id);
  };
  if (!j.futuro) {
    const porId = new Map((contratos || []).map((c) => [c.id, c]));
    linhasPorVenda({ regras: lista, config, contratos, titulos, j }).forEach((l) => {
      const p = daPessoa(porId.get(l.contratoId).consultantId);
      p.vendas.push(l);
      p.porVenda += l.valor;
    });
    linhasPorMeta({ regras: lista, medidas, config, planos }).forEach((l) => {
      const p = daPessoa(l.userId);
      p.metas.push(l);
      p.porMeta += l.valor;
    });
    linhasDeDesconto({ config, contratos, anteriores, j }).forEach((l) => {
      const p = daPessoa(l.userId);
      p.descontos.push(l);
      p.descontoTotal += l.valor;
    });
  }
  const pessoas = [...porPessoa.values()].map((p) => ({
    ...p,
    vendas: p.vendas.sort((a, b) => String(b.quando).localeCompare(String(a.quando))),
    total: p.porVenda + p.porMeta - p.descontoTotal,
  }));
  return { pessoas: pessoas.sort((a, b) => b.total - a.total) };
}

// A comissão de uma pessoa, ou uma vazia.
export const comissaoDaPessoa = (resultado, userId) => resultado?.pessoas?.find((p) => p.userId === userId) || vazia(userId);
