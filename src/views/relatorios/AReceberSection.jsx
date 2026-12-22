// A receber (só na STRONIX Gestão): as parcelas que ainda vão vencer, mês a mês.
// Retrato de agora; as vencidas ficam na Inadimplência.
import { plural } from '../../lib/crm/format.js';
import { fmtDate } from '../../lib/relatorios/leads/base.js';
import { emReaisInteiros } from '../../lib/relatorios/financeiro/comum.js';
import { ReportHeader, ReportBand, CutTabs, ReportList, ReportNotice } from './ReportParts.jsx';
import { celulasDaLista, colNome, colTexto } from './clientesColunas.jsx';
import { abaEmDinheiro, colValor, AVISO_SO_MINHAS, FORTE, NUM } from './financeiroColunas.jsx';
import { useCutTab } from './useCutTab.js';

const HEADING = Object.freeze({
  title: 'A receber',
  question: 'As parcelas que ainda vão vencer, mês a mês.',
});
const NADA = 'Nenhuma parcela a vencer.';

const COLUMNS = Object.freeze([
  { key: 'vence', label: 'Vence em', className: NUM, render: (r) => fmtDate(r.vence) },
  colNome,
  colTexto('parcela', 'Parcela', 'parcela'),
  colTexto('plano', 'Plano', 'plan'),
  colValor('valor', 'Valor', 'valor', FORTE),
  colTexto('consultor', 'Consultor', 'owner'),
]);

export function AReceberSection({ report, listId, onCut, exportAction }) {
  const tabs = [
    abaEmDinheiro('mes', 'Por mês', report.byMes, NADA),
    abaEmDinheiro('plano', 'Por plano', report.byPlan, NADA),
    abaEmDinheiro('consultor', 'Por consultor', report.byOwner, NADA),
  ];
  const [tab, onTab] = useCutTab(tabs, report.cut);
  const total = report.rows.length;
  return (
    <div className="flex flex-col gap-4">
      <ReportHeader {...HEADING} action={exportAction} />
      <div className="flex flex-col gap-2.5">
        <ReportBand
          label="A vencer"
          value={emReaisInteiros(report.aVencer)}
          sub={`${plural(report.total, 'parcela', 'parcelas')}${report.ultimoMes ? ` até ${report.ultimoMes}` : ''}`}
          cells={celulasDaLista(report, onCut)}
        />
        {report.soMinhas && <ReportNotice>{AVISO_SO_MINHAS}</ReportNotice>}
      </div>
      <CutTabs tabs={tabs} value={tab} onValueChange={onTab} activeRow={report.cut} onRow={onCut} />
      <ReportList
        listId={listId}
        total={total}
        noun={total === 1 ? 'parcela' : 'parcelas'}
        cutLabel={report.cutLabel}
        onClearCut={() => onCut(null)}
        columns={COLUMNS}
        rows={report.rows}
        heading={HEADING}
        emptyTitle={report.cut ? undefined : 'Nada a vencer.'}
        emptyText={report.cut ? undefined : 'Nenhuma parcela em aberto com vencimento de hoje em diante.'}
      />
    </div>
  );
}
