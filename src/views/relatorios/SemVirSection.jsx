// Sem vir (só na STRONIX Gestão): os clientes com contrato valendo que não
// passam na catraca há mais de 7 dias, há quanto tempo e se alguém já falou com
// eles desde a falta. Retrato de agora, sem período nem comparação.
import { DIAS_SEM_VIR, vezesTexto } from '../../lib/relatorios/clientes/semVir.js';
import { fmtScreenDate } from '../../lib/relatorios/leads/base.js';
import { fmtNum } from '../../lib/format.js';
import { plural } from '../../lib/crm/format.js';
import { ReportHeader, ReportBand, CutTabs, ReportList, ReportNotice, StatusPill } from './ReportParts.jsx';
import { celulasDaLista, colDia, colNome, colTexto } from './clientesColunas.jsx';
import { useCutTab } from './useCutTab.js';

const HEADING = Object.freeze({
  title: 'Sem vir',
  question: `Clientes com contrato valendo que não passam na catraca há mais de ${DIAS_SEM_VIR} dias.`,
});
const NUM = 'num whitespace-nowrap';

const columnsOf = (year) => [
  colNome,
  {
    key: 'ultima', label: 'Última vez', printWeight: 1.1, className: NUM, render: (r) => (r.ultima ? fmtScreenDate(r.ultima, year) : <span className="text-muted-foreground">ainda não veio</span>),
  },
  { key: 'dias', label: 'Sem vir há', className: NUM, render: (r) => <span className="font-semibold text-foreground">{plural(r.dias, 'dia', 'dias')}</span> },
  { key: 'vinha', label: 'Vinha por semana', printWeight: 1.25, className: NUM, render: (r) => vezesTexto(r.vinha) || <span className="text-muted-foreground">sem registro</span> },
  colDia('contratoAte', 'Contrato até', 'fim', year),
  colTexto('professor', 'Professor', 'prof'),
  {
    key: 'contato',
    label: 'Contato',
    printWeight: 1.3,
    className: 'whitespace-nowrap',
    render: (r) => <StatusPill tone={r.contato ? 'emerald' : 'rose'}>{r.contato ? 'Já falaram' : 'Ninguém falou'}</StatusPill>,
  },
];

export function SemVirSection({ report, listId, year, onCut, exportAction }) {
  const tabs = [
    { value: 'professor', label: 'Por professor', rows: report.byProf },
    { value: 'plano', label: 'Por plano', rows: report.byPlan },
    { value: 'consultor', label: 'Por consultor', rows: report.byOwner },
    { value: 'tempo', label: 'Por tempo de casa', rows: report.byTempo },
  ].map((t) => ({ ...t, emptyText: 'Ninguém sem vir agora.' }));
  const [tab, onTab] = useCutTab(tabs, report.cut);
  const total = report.rows.length;
  return (
    <div className="flex flex-col gap-4">
      <ReportHeader {...HEADING} action={exportAction} />
      <div className="flex flex-col gap-2.5">
        <ReportBand
          label="Sem vir"
          value={report.total}
          tone="amber"
          sub={report.pct == null ? null : `${report.pct}% dos clientes ativos`}
          cells={celulasDaLista(report, onCut)}
        />
        {report.semRegistro > 0 && (
          <ReportNotice>
            {report.semRegistro === 1
              ? '1 cliente ativo não tem nenhuma passagem na catraca ligada a ele, então fica fora desta conta.'
              : `${fmtNum(report.semRegistro)} clientes ativos não têm nenhuma passagem na catraca ligada a eles, então ficam fora desta conta.`}
          </ReportNotice>
        )}
      </div>
      <CutTabs tabs={tabs} value={tab} onValueChange={onTab} activeRow={report.cut} onRow={onCut} />
      <ReportList
        listId={listId}
        total={total}
        noun={total === 1 ? 'cliente' : 'clientes'}
        cutLabel={report.cutLabel}
        onClearCut={() => onCut(null)}
        columns={columnsOf(year)}
        rows={report.rows}
        heading={HEADING}
        emptyTitle={report.cut ? undefined : 'Ninguém sem vir.'}
        emptyText={report.cut ? undefined : `Todo cliente com registro na catraca veio nos últimos ${DIAS_SEM_VIR} dias.`}
      />
    </div>
  );
}
