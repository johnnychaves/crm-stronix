// Base de clientes: quem é cliente no fim do período e o que mudou nele. O
// painel traz os números da "A base no mês" do Operacional, e cada um abre a
// lista de quem está nele.
import { diaCurto } from '../../lib/relatorios/clientes/comum.js';
import { situacaoTexto } from '../../lib/relatorios/clientes/base.js';
import { fmtNum } from '../../lib/format.js';
import { ReportHeader, ReportBand, CutTabs, ReportList, ReportNotice, StatusPill } from './ReportParts.jsx';
import { celulasDaLista, colDia, colNome, colTexto } from './clientesColunas.jsx';
import { useCutTab } from './useCutTab.js';

const HEADING = Object.freeze({
  title: 'Base de clientes',
  question: 'Quem é cliente hoje e o que mudou no período.',
});
const TOM = Object.freeze({ entraram: 'emerald', voltaram: 'emerald', cancelaram: 'rose', venceram: 'rose', trancados: 'amber' });

const columnsOf = (year) => [
  colNome,
  colTexto('plano', 'Plano', 'plan'),
  colDia('contratoAte', 'Contrato até', 'fim', year),
  colTexto('clienteHa', 'Cliente há', 'tempo'),
  colTexto('consultor', 'Consultor', 'owner'),
  colTexto('professor', 'Professor', 'prof'),
  {
    key: 'situacao',
    label: 'Situação',
    // "Cancelou em 22/12" não cabe no peso das outras situações.
    printWeight: 1.55,
    className: 'whitespace-nowrap',
    render: (r) => <StatusPill tone={TOM[r.grupo] ?? 'slate'}>{situacaoTexto(r)}</StatusPill>,
  },
];

export function BaseSection({ report, compareText, listId, year, onCut, exportAction, period }) {
  const tabs = [
    { value: 'plano', label: 'Por plano', rows: report.byPlan },
    { value: 'consultor', label: 'Por consultor', rows: report.byOwner },
    { value: 'professor', label: 'Por professor', rows: report.byProf },
    { value: 'tempo', label: 'Por tempo de casa', rows: report.byTempo },
  ];
  const [tab, onTab] = useCutTab(tabs, report.cut);
  const cells = celulasDaLista(report, onCut, compareText).map((c) => (c.key === 'situacao:trancados'
    ? { ...c, note: period.end < period.fullEnd ? 'retrato de hoje' : `em ${diaCurto(new Date(period.end.getTime() - 1))}` }
    : c));
  const total = report.rows.length;
  return (
    <div className="flex flex-col gap-4">
      <ReportHeader {...HEADING} action={exportAction} />
      <div className="flex flex-col gap-2.5">
        <ReportBand
          label="Clientes ativos"
          value={report.total}
          delta={report.delta}
          sub={`eram ${fmtNum(report.inicio)} em ${diaCurto(period.start)}`}
          cells={cells}
        />
        {report.fora && <ReportNotice>{report.fora}</ReportNotice>}
      </div>
      <CutTabs tabs={tabs} value={tab} onValueChange={onTab} activeRow={report.cut} onRow={onCut} />
      <ReportList
        listId={listId}
        total={total}
        noun={report.grupo ? (total === 1 ? 'cliente' : 'clientes') : total === 1 ? 'cliente ativo' : 'clientes ativos'}
        cutLabel={report.cutLabel}
        onClearCut={() => onCut(null)}
        columns={columnsOf(year)}
        rows={report.rows}
        heading={HEADING}
      />
    </div>
  );
}
