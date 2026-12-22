// Inadimplência (só na STRONIX Gestão): as parcelas vencidas e não pagas, por
// tempo de atraso e por cliente. Retrato de agora. O filtro corta parcela: quem
// tem uma de 3 e outra de 40 dias aparece nas duas faixas, com a de cada uma.
import { plural } from '../../lib/crm/format.js';
import { fmtScreenDate } from '../../lib/relatorios/leads/base.js';
import { emReaisInteiros } from '../../lib/relatorios/financeiro/comum.js';
import { ReportHeader, ReportBand, CutTabs, ReportList, ReportNotice, StatusPill } from './ReportParts.jsx';
import { celulasDaLista, colNome, colTexto } from './clientesColunas.jsx';
import { abaEmDinheiro, colValor, AVISO_SO_MINHAS, FORTE, NUM } from './financeiroColunas.jsx';
import { useCutTab } from './useCutTab.js';

const HEADING = Object.freeze({
  title: 'Inadimplência',
  question: 'As parcelas vencidas e não pagas, por tempo de atraso e por cliente.',
});
const NADA = 'Nenhuma parcela vencida.';

const tomDoAtraso = (dias) => (dias > 30 ? 'rose' : dias > 7 ? 'amber' : 'slate');
const contatoTexto = (dias) => (dias == null ? 'nenhum' : dias <= 0 ? 'hoje' : `há ${plural(dias, 'dia', 'dias')}`);

const columnsOf = (year) => [
  colNome,
  { key: 'parcelas', label: 'Parcelas', printWeight: 0.8, className: NUM, render: (r) => r.qtd },
  { key: 'desde', label: 'Mais antiga', className: NUM, render: (r) => fmtScreenDate(r.desde, year) },
  { key: 'atraso', label: 'Atraso', render: (r) => <StatusPill tone={tomDoAtraso(r.dias)}>{plural(r.dias, 'dia', 'dias')}</StatusPill> },
  colValor('vencido', 'Vencido', 'vencido', FORTE),
  { ...colValor('comAcrescimo', 'Com multa e juros', 'comAcrescimo'), printWeight: 1.5 },
  { key: 'contato', label: 'Último contato', className: NUM, render: (r) => contatoTexto(r.semFalar) },
  colTexto('consultor', 'Consultor', 'owner'),
];

export function InadimplenciaSection({ report, listId, year, onCut, exportAction }) {
  const tabs = [
    abaEmDinheiro('consultor', 'Por consultor', report.byOwner, NADA),
    abaEmDinheiro('plano', 'Por plano', report.byPlan, NADA),
    abaEmDinheiro('tempo', 'Por tempo de casa', report.byTempo, NADA),
  ];
  const [tab, onTab] = useCutTab(tabs, report.cut);
  const total = report.rows.length;
  return (
    <div className="flex flex-col gap-4">
      <ReportHeader {...HEADING} action={exportAction} />
      <div className="flex flex-col gap-2.5">
        <ReportBand
          label="Vencido em aberto"
          value={emReaisInteiros(report.vencido)}
          tone="rose"
          sub={`${plural(report.total, 'cliente', 'clientes')}, ${plural(report.parcelas, 'parcela', 'parcelas')}`}
          cells={celulasDaLista(report, onCut)}
        />
        {report.soMinhas && <ReportNotice>{AVISO_SO_MINHAS}</ReportNotice>}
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
        emptyTitle={report.cut ? undefined : 'Ninguém em atraso.'}
        emptyText={report.cut ? undefined : 'Nenhuma parcela venceu sem ser paga.'}
      />
    </div>
  );
}
