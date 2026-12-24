// A receber: as parcelas em aberto que ainda não venceram, mês a mês. Retrato de
// agora. A que vence hoje ainda está no prazo; as vencidas são a Inadimplência,
// então os dois relatórios somados dão o "A receber" da tela Financeiro. Só na
// Gestão. Puro.
import { STATUS_TITULO, hojeEmBrasilia } from '../../financeiro/titulos.js';
import { plural } from '../../crm/format.js';
import { addMonthsToKey, monthLabel, monthText } from '../../operacional/month.js';
import { applyCut, contactCells, countRows, cutCode, cutLabelOf, fmtDate, CONTACT_COLUMNS } from '../leads/base.js';
import { dataDoDia, passaNosFiltros, porNome } from '../clientes/comum.js';
import {
  cortesDaParcela, emReaisInteiros, linhaDaParcela, naPlanilha, nomesDoFinanceiro, somaDe, somaPorConsultor, somaPorPlano, soMinhas,
} from './comum.js';

// O fim da leitura: não há parcela sem data, e a renegociada pode ir longe.
export const SEM_FIM = '9999-12-31';
const DEPOIS = cutCode('situacao', 'depois');
// Os meses com célula própria depois do atual; o resto vai em "Depois".
const MESES_A_FRENTE = 3;

export const A_RECEBER_COLUMNS = Object.freeze([
  Object.freeze({ key: 'vence', label: 'Vence em' }),
  Object.freeze({ key: 'nome', label: 'Nome' }),
  ...CONTACT_COLUMNS,
  Object.freeze({ key: 'parcela', label: 'Parcela' }),
  Object.freeze({ key: 'plano', label: 'Plano' }),
  Object.freeze({ key: 'valor', label: 'Valor' }),
  Object.freeze({ key: 'consultor', label: 'Consultor' }),
]);

export function aReceberReport(ctx, { userIds = [], planoIds = [], profIds = [], recorte = null }) {
  const names = nomesDoFinanceiro(ctx);
  const hoje = hojeEmBrasilia(ctx.now);
  const mesDeHoje = hoje.slice(0, 7);
  const ultimoComCelula = addMonthsToKey(mesDeHoje, MESES_A_FRENTE);
  const todas = (ctx.titulos || [])
    .filter((t) => t.status === STATUS_TITULO.ABERTO && t.vencimento >= hoje)
    .map((t) => {
      const linha = linhaDaParcela(t, { ctx, names });
      const mes = t.vencimento.slice(0, 7);
      return {
        ...linha,
        vencimento: t.vencimento,
        vence: dataDoDia(t.vencimento),
        mes,
        valor: Number(t.valorCentavos) || 0,
        cuts: [...cortesDaParcela(linha), cutCode('mes', mes), ...(mes > ultimoComCelula ? [DEPOIS] : [])],
      };
    })
    .filter(passaNosFiltros({ userIds, planoIds, profIds }))
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento) || porNome(a, b));

  const celula = (key, name, extra) => {
    const lista = todas.filter((r) => r.cuts.includes(key));
    return { key, name, value: emReaisInteiros(somaDe(lista, 'valor')), note: plural(lista.length, 'parcela', 'parcelas'), ...extra };
  };
  const [ano, mes] = mesDeHoje.split('-').map(Number);
  const fimDoMes = `${new Date(ano, mes, 0).getDate()}/${String(mes).padStart(2, '0')}`;
  const cells = [
    celula(cutCode('mes', mesDeHoje), `Até ${fimDoMes}`),
    ...Array.from({ length: MESES_A_FRENTE }, (_, i) => addMonthsToKey(mesDeHoje, i + 1))
      .map((k) => celula(cutCode('mes', k), monthLabel(k, { withYear: false }))),
    celula(DEPOIS, 'Depois', { rule: true }),
  ];
  // Os meses ficam na ordem do calendário, e não do maior para o menor.
  const byMes = countRows(todas, (r) => r.mes, (k) => monthText(k), 'mes', undefined, (r) => r.valor).sort((a, b) => a.id.localeCompare(b.id));
  const byPlan = somaPorPlano(todas, 'valor');
  const byOwner = somaPorConsultor(todas, names, 'valor');
  // O mês vem antes da célula dele: o filtro diz "Vence em: Dezembro de 2026".
  const items = [...byMes, ...cells, ...byPlan, ...byOwner];
  const { cut, rows } = applyCut(todas, recorte, new Set(items.map((i) => i.key)));
  const ultima = todas.at(-1);
  return {
    at: ctx.now,
    total: todas.length,
    aVencer: somaDe(todas, 'valor'),
    ultimoMes: ultima ? monthText(ultima.mes, { capitalized: false }) : null,
    soMinhas: soMinhas(ctx),
    cells,
    byMes,
    byPlan,
    byOwner,
    cut,
    cutLabel: cut ? cutLabelOf(cut, items) : null,
    rows,
    exportColumns: A_RECEBER_COLUMNS,
    exportRows: rows.map((r) => ({
      vence: fmtDate(r.vence),
      nome: r.name,
      ...contactCells(r.lead, ctx.now),
      parcela: r.parcela,
      plano: r.plan,
      valor: naPlanilha(r.valor),
      consultor: r.owner,
    })),
  };
}
