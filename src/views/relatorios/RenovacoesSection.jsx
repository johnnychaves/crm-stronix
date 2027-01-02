// Renovações: os contratos que vencem no período e o que aconteceu com cada um.
// É o relatório que olha para a frente: a barra deixa escolher os próximos
// meses, e aí a taxa fica sem base até alguém decidir.
import { DESFECHOS, ultimoContatoTexto } from '../../lib/relatorios/clientes/renovacoes.js';
import { reais } from '../../lib/relatorios/clientes/comum.js';
import { ReportHeader, ReportBand, CutTabs, ReportList, StatusPill } from './ReportParts.jsx';
import { celulasDaLista, colDia, colNome, colTexto } from './clientesColunas.jsx';
import { useCutTab } from './useCutTab.js';

const HEADING = Object.freeze({
  title: 'Renovações',
  question: 'Os contratos que vencem no período e o que aconteceu com cada um.',
});
const TAXA = Object.freeze({
  kind: 'conv',
  countLabel: 'Vencem',
  countNoun: ['contrato', 'contratos'],
  doneLabel: 'Renov.',
  doneNoun: ['renovado', 'renovados'],
  rateLabel: 'Taxa de renovação',
  rateNoun: 'de renovação',
});

const columnsOf = (year, now) => [
  colNome,
  colTexto('plano', 'Plano', 'plan'),
  colDia('vence', 'Vence em', 'vence', year),
  {
    key: 'porMes', label: 'Por mês', className: 'num whitespace-nowrap text-right', render: (r) => (r.mensal == null ? '—' : reais(r.mensal)),
  },
  { key: 'ultimo', label: 'Último contato', className: 'num whitespace-nowrap', render: (r) => ultimoContatoTexto(r.contato, now) },
  colTexto('consultor', 'Consultor', 'owner'),
  {
    key: 'situacao',
    label: 'Situação',
    className: 'whitespace-nowrap',
    render: (r) => <StatusPill tone={DESFECHOS[r.outcome].tone}>{DESFECHOS[r.outcome].pill}</StatusPill>,
  },
];

export function RenovacoesSection({ report, compareText, listId, year, onCut, exportAction, now }) {
  const tabs = [
    { value: 'consultor', label: 'Por consultor', rows: report.byOwner, ...TAXA },
    { value: 'plano', label: 'Por plano', rows: report.byPlan, ...TAXA },
    { value: 'professor', label: 'Por professor', rows: report.byProf, ...TAXA },
  ];
  const [tab, onTab] = useCutTab(tabs, report.cut);
  const total = report.rows.length;
  const decididos = report.decided > 0
    ? `${report.renewed} ${report.renewed === 1 ? 'renovou' : 'renovaram'}, de ${report.decided} já ${report.decided === 1 ? 'decidido' : 'decididos'}`
    : 'ninguém decidiu ainda';
  return (
    <div className="flex flex-col gap-4">
      <ReportHeader {...HEADING} action={exportAction} />
      <ReportBand
        label="Taxa de renovação"
        value={report.rate}
        percent
        delta={report.delta}
        sub={report.delta && compareText ? `${decididos} · ${compareText}` : decididos}
        cells={celulasDaLista(report, onCut, compareText)}
      />
      <CutTabs tabs={tabs} value={tab} onValueChange={onTab} activeRow={report.cut} onRow={onCut} />
      <ReportList
        listId={listId}
        total={total}
        noun={total === 1 ? 'contrato' : 'contratos'}
        cutLabel={report.cutLabel}
        onClearCut={() => onCut(null)}
        columns={columnsOf(year, now)}
        rows={report.rows}
        emptyTitle={report.cutLabel ? undefined : 'Nenhum contrato vence neste período.'}
        heading={HEADING}
      />
    </div>
  );
}
