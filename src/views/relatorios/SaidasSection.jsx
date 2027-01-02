// Saídas: quem deixou de ser cliente no período, por que saiu e quanto pagava.
// Os números são os mesmos Cancelaram e Venceram sem renovar da Base de
// clientes. O "Pagavam por mês" não filtra a lista: é a soma dela.
import { diaCurto, reaisInteiros } from '../../lib/relatorios/clientes/comum.js';
import { ReportHeader, ReportBand, CutTabs, ReportList, ReportNotice, StatusPill, CellText } from './ReportParts.jsx';
import { celulasDaLista, colDia, colNome, colTexto } from './clientesColunas.jsx';
import { useCutTab } from './useCutTab.js';

const HEADING = Object.freeze({
  title: 'Saídas',
  question: 'Quem deixou de ser cliente no período, por que saiu e quanto pagava.',
});

const columnsOf = (year) => [
  colNome,
  { key: 'motivo', label: 'Motivo', printWeight: 1.7, render: (r) => <span className="font-semibold text-foreground"><CellText text={r.motivo} /></span> },
  colTexto('plano', 'Plano', 'plan'),
  colDia('saiu', 'Saiu em', 'quando', year),
  colTexto('eraHa', 'Era cliente há', 'tempo'),
  colTexto('consultor', 'Consultor', 'owner'),
  { key: 'como', label: 'Como saiu', className: 'whitespace-nowrap', render: (r) => <StatusPill tone="rose">{r.como}</StatusPill> },
];

export function SaidasSection({ report, compareText, listId, year, onCut, exportAction, period }) {
  const tabs = [
    { value: 'motivo', label: 'Por motivo', rows: report.byReason },
    { value: 'plano', label: 'Por plano', rows: report.byPlan },
    { value: 'tempo', label: 'Por tempo de casa', rows: report.byTempo },
    { value: 'consultor', label: 'Por consultor', rows: report.byOwner },
    { value: 'professor', label: 'Por professor', rows: report.byProf },
  ];
  const [tab, onTab] = useCutTab(tabs, report.cut);
  const total = report.rows.length;
  return (
    <div className="flex flex-col gap-4">
      <ReportHeader {...HEADING} action={exportAction} />
      <div className="flex flex-col gap-2.5">
        <ReportBand
          label={report.total === 1 ? 'Saiu' : 'Saíram'}
          value={report.total}
          delta={report.delta}
          lowerBetter
          sub={report.pct == null ? compareText : `${String(report.pct).replace('.', ',')}% da base de ${diaCurto(period.start)}`}
          cells={[
            ...celulasDaLista(report, onCut, compareText),
            { key: 'valor', label: report.total === 1 ? 'Pagava por mês' : 'Pagavam por mês', value: reaisInteiros(report.porMes), note: 'soma dos planos' },
          ]}
        />
        <ReportNotice>
          Quem não renovou conta no dia em que o contrato venceu. O churn do Gerencial espera a tolerância da renovação, então os dois números podem ser diferentes no mês.
        </ReportNotice>
      </div>
      <CutTabs tabs={tabs} value={tab} onValueChange={onTab} activeRow={report.cut} onRow={onCut} />
      <ReportList
        listId={listId}
        total={total}
        noun={total === 1 ? 'saída' : 'saídas'}
        cutLabel={report.cutLabel}
        onClearCut={() => onCut(null)}
        columns={columnsOf(year)}
        rows={report.rows}
        heading={HEADING}
      />
    </div>
  );
}
