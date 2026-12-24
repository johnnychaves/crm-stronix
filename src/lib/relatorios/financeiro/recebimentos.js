// Recebimentos: o que entrou no período, pelo dia em que o dinheiro foi
// recebido. A soma é a do Caixa do dia (caixaDoDia, em financeiro/cobranca.js):
// o recebido leva a multa e os juros, e o líquido tira a taxa da maquininha. Só
// na Gestão. Puro.
import { STATUS_TITULO, totalRecebidoCentavos } from '../../financeiro/titulos.js';
import { taxaRegistrada } from '../../financeiro/taxa.js';
import { crmDelta } from '../../crm/metrics.js';
import { dayKeyOf } from '../../operacional/month.js';
import { applyCut, contactCells, cutCode, cutLabelOf, fmtDate, CONTACT_COLUMNS } from '../leads/base.js';
import { dataDoDia, passaNosFiltros, porNome } from '../clientes/comum.js';
import {
  cortesDaParcela, linhaDaParcela, naPlanilha, nomesDoFinanceiro, somaDe, somaPorConsultor, somaPorForma, somaPorPlano, somaPorQuem,
  soMinhas, PARCELAS_DESDE,
} from './comum.js';

// O primeiro e o último dia de uma janela [start, end), como a parcela guarda.
const diasDe = (start, end) => ({ de: dayKeyOf(start), ate: dayKeyOf(new Date(Math.max(start.getTime(), end.getTime() - 1))) });

/** Os dias que a tela lê: do começo do comparado até o fim do período. */
export const diasDosRecebimentos = (period, cmp) => ({ de: diasDe(cmp.start, cmp.end).de, ate: diasDe(period.start, period.fullEnd).ate });

/** De quem são as parcelas do período: a tela só busca esses leads. */
export function leadIdsDosTitulos(titulos) {
  return [...new Set((titulos || []).map((t) => t?.leadId).filter(Boolean))];
}

export const RECEBIMENTOS_COLUMNS = Object.freeze([
  Object.freeze({ key: 'dia', label: 'Dia' }),
  Object.freeze({ key: 'nome', label: 'Nome' }),
  ...CONTACT_COLUMNS,
  Object.freeze({ key: 'parcela', label: 'O que pagou' }),
  Object.freeze({ key: 'plano', label: 'Plano' }),
  Object.freeze({ key: 'forma', label: 'Forma' }),
  Object.freeze({ key: 'vezes', label: 'Vezes no cartão' }),
  Object.freeze({ key: 'recebido', label: 'Recebido' }),
  Object.freeze({ key: 'acrescimo', label: 'Multa e juros' }),
  Object.freeze({ key: 'taxa', label: 'Taxa' }),
  Object.freeze({ key: 'liquido', label: 'Líquido' }),
  Object.freeze({ key: 'quem', label: 'Recebido por' }),
  Object.freeze({ key: 'consultor', label: 'Consultor' }),
]);

export function recebimentosReport(ctx, { period, cmp, userIds = [], planoIds = [], profIds = [], recorte = null }) {
  const names = nomesDoFinanceiro(ctx);
  const passa = passaNosFiltros({ userIds, planoIds, profIds });
  const entre = ({ de, ate }) => (ctx.titulos || [])
    .filter((t) => t.status === STATUS_TITULO.PAGO && t.recebimento?.data >= de && t.recebimento.data <= ate)
    .map((t) => {
      const r = t.recebimento;
      const recebido = totalRecebidoCentavos(r);
      const taxa = taxaRegistrada(r) ? r.taxaCentavos : null;
      return {
        ...linhaDaParcela(t, { ctx, names }),
        data: r.data,
        dia: dataDoDia(r.data),
        forma: r.forma || 'Sem forma',
        vezes: r.vezesCartao || null,
        recebido,
        acrescimo: recebido - (Number(r.valorCentavos) || 0),
        taxa,
        liquido: recebido - (taxa || 0),
        quemId: r.porId || 'sem-nome',
        quem: r.porNome || 'Sem nome',
      };
    })
    .filter(passa);

  const todos = entre(diasDe(period.start, period.fullEnd))
    .map((r) => ({ ...r, cuts: [...cortesDaParcela(r), cutCode('forma', r.forma), cutCode('quem', r.quemId)] }))
    .sort((a, b) => b.data.localeCompare(a.data) || porNome(a, b));
  const total = somaDe(todos, 'recebido');
  const janela = diasDe(cmp.start, cmp.end);
  // O comparado que começa antes da primeira parcela do sistema não é um período inteiro.
  const antes = janela.de < PARCELAS_DESDE ? null : somaDe(entre(janela), 'recebido');

  const byForma = somaPorForma(todos, 'recebido');
  const byPlan = somaPorPlano(todos, 'recebido');
  const byOwner = somaPorConsultor(todos, names, 'recebido');
  const byQuem = somaPorQuem(todos, 'recebido');
  const items = [...byForma, ...byPlan, ...byOwner, ...byQuem];
  const { cut, rows } = applyCut(todos, recorte, new Set(items.map((i) => i.key)));
  return {
    total: todos.length,
    recebido: total,
    liquido: somaDe(todos, 'liquido'),
    semTaxa: todos.filter((r) => r.taxa == null).length,
    delta: crmDelta(total, antes),
    soMinhas: soMinhas(ctx),
    byForma,
    byPlan,
    byOwner,
    byQuem,
    cut,
    cutLabel: cut ? cutLabelOf(cut, items) : null,
    rows,
    exportColumns: RECEBIMENTOS_COLUMNS,
    exportRows: rows.map((r) => ({
      dia: fmtDate(r.dia),
      nome: r.name,
      ...contactCells(r.lead, ctx.now),
      parcela: r.parcela,
      plano: r.plan,
      forma: r.forma,
      vezes: r.vezes || '',
      recebido: naPlanilha(r.recebido),
      acrescimo: r.acrescimo ? naPlanilha(r.acrescimo) : '',
      taxa: naPlanilha(r.taxa),
      liquido: naPlanilha(r.liquido),
      quem: r.quem,
      consultor: r.owner,
    })),
  };
}
