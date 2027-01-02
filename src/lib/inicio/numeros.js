// Os números do card do Início (spec 2026-11-29-inicio, "O card principal").
// Puro e sem regra nova: só junta as contas que já existem.
//   - Alunos ativos: o endCount do computeBaseMovement, o mesmo do Operacional.
//     Por pessoa, o vendedor do contrato vigente mais recente, a regra das metas
//     (vigentesMaisRecentesAt, do medir.js).
//   - Novos clientes e faturamento: as vendas do Gerencial (soldContracts e
//     saleTypeOf), pela data da venda, sem o importado.
//   - A turma do professor: a carteira do professor (carteiraAt), só a vigente.
// Cada número devolve o valor do mês em andamento, a variação e a série dos 6
// meses, o mais antigo primeiro. Os contratos chegam pelo normalizeContracts.
import { addMonthsToKey, monthKeyOf, monthRange } from '../operacional/month.js';
import { computeBaseMovement, indexContracts } from '../operacional/base.js';
import { soldContracts } from '../gerencial/sales.js';
import { SALE_TYPES, saleTypeOf } from '../gerencial/scope.js';
import { vigentesMaisRecentesAt } from '../metas/medir.js';
import { carteiraAt } from '../professor/carteira.js';
import { hojeEmBrasilia } from '../financeiro/titulos.js';
import { entradasDoFit } from '../financeiro/fit.js';

export const MESES_DA_SERIE = 6;

// As janelas dos últimos meses, a mais antiga primeiro. O mês em andamento vai
// até agora.
export function janelasDosMeses(agora, n = MESES_DA_SERIE) {
  const atual = monthKeyOf(agora);
  return Array.from({ length: n }, (_, i) => {
    const key = addMonthsToKey(atual, i - (n - 1));
    const { start, end } = monthRange(key);
    return { key, start, end: key === atual ? agora : end };
  });
}

// O mês anterior cortado no mesmo ponto do mês em andamento, para comparar o
// começo de um com o começo do outro.
function anteriorNoMesmoPonto(w) {
  const key = addMonthsToKey(w.key, -1);
  const { start, end } = monthRange(key);
  return { key, start, end: new Date(Math.min(end.getTime(), start.getTime() + (w.end.getTime() - w.start.getTime()))) };
}

const fimDa = (w) => new Date(w.end.getTime() - 1);
const resumo = (serie, variacao, extra = {}) => ({
  valor: serie[serie.length - 1].valor,
  variacao,
  serie: serie.map(({ key, valor }) => ({ key, valor })),
  ...extra,
});

// Na série por estado, a variação é contra o início do mês em andamento.
function porEstado(agora, contar) {
  const serie = janelasDosMeses(agora).map((w) => ({ key: w.key, ...contar(w) }));
  const atual = serie[serie.length - 1];
  return resumo(serie, atual.valor - atual.inicio);
}

export function alunosAtivos(contratos, agora, { userId = null } = {}) {
  if (!userId) {
    return porEstado(agora, (w) => {
      const m = computeBaseMovement(contratos, w);
      return { valor: m.endCount, inicio: m.startCount };
    });
  }
  const contar = (t) => vigentesMaisRecentesAt(contratos, t).filter((c) => c.consultantId === userId).length;
  return porEstado(agora, (w) => ({ valor: contar(fimDa(w)), inicio: contar(w.start) }));
}

export function turmaDoProfessor({ leads, contratos, planos, professor, agora }) {
  const contar = (data) => carteiraAt({ leads, contratos, planos, professor, data }).filter((x) => x.estado === 'vigente').length;
  return porEstado(agora, (w) => ({ valor: contar(fimDa(w)), inicio: contar(w.start) }));
}

function vendas(contratos, janela, userId, byPerson) {
  const out = { novos: 0, retornos: 0, valor: 0 };
  soldContracts(contratos, janela).forEach((c) => {
    if (userId && c.consultantId !== userId) return;
    const tipo = saleTypeOf(c, byPerson);
    if (tipo === SALE_TYPES.NOVA) out.novos += 1;
    else if (tipo === SALE_TYPES.RETORNO) out.retornos += 1;
    out.valor += Number(c.value) || 0;
  });
  return out;
}

// Na série de vendas, a variação é contra o mês anterior até o mesmo ponto.
function porVendas(contratos, agora, userId, campo, extra) {
  const { byPerson } = indexContracts(contratos || []);
  const janelas = janelasDosMeses(agora);
  const serie = janelas.map((w) => ({ key: w.key, ...vendas(contratos, w, userId, byPerson) }));
  const anterior = anteriorNoMesmoPonto(janelas[janelas.length - 1]);
  const antes = vendas(contratos, anterior, userId, byPerson);
  const atual = serie[serie.length - 1];
  return resumo(serie.map((s) => ({ key: s.key, valor: s[campo] })), atual[campo] - antes[campo], { mesAnterior: anterior.key, ...extra(atual) });
}

export const novosClientes = (contratos, agora, { userId = null } = {}) => porVendas(contratos, agora, userId, 'novos', (atual) => ({ retornos: atual.retornos }));
// O faturamento da academia é o vendido mais as mensalidades pagas do STRONIX Fit
// (`fit`, do useTitulosDoFit), que não são de nenhum consultor.
export function faturamento(contratos, agora, fit = []) {
  const vendido = porVendas(contratos, agora, null, 'valor', () => ({}));
  const entradas = entradasDoFit(fit);
  if (!entradas.length) return vendido;
  const somaDe = (key, ate = '') => entradas.reduce((s, e) => (e.data.startsWith(key) && (!ate || e.data <= ate) ? s + e.centavos : s), 0) / 100;
  const hoje = hojeEmBrasilia(agora);
  const serie = vendido.serie.map(({ key, valor }) => ({ key, valor: valor + somaDe(key) }));
  const doMes = somaDe(hoje.slice(0, 7));
  return {
    ...vendido,
    valor: vendido.valor + doMes,
    serie,
    variacao: vendido.variacao + doMes - somaDe(vendido.mesAnterior, `${vendido.mesAnterior}-${hoje.slice(8)}`),
  };
}
