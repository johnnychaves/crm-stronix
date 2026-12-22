// Recebimentos (só na STRONIX Gestão): o que entrou no período, por dia, por
// forma de pagamento e por quem recebeu. O gráfico sai das linhas sem o recorte
// da lista (allRows): filtrar a lista não muda o total do dia.
import { plural } from '../../lib/crm/format.js';
import { fmtScreenDate } from '../../lib/relatorios/leads/base.js';
import { porDia } from '../../lib/relatorios/leads/porDia.js';
import { emReaisInteiros } from '../../lib/relatorios/financeiro/comum.js';
import { ReportHeader, ReportBand, CutTabs, ReportList, ReportNotice, GREEN_TEXT } from './ReportParts.jsx';
import { colNome, colTexto } from './clientesColunas.jsx';
import { abaEmDinheiro, colValor, AVISO_SO_MINHAS, FORTE, NUM } from './financeiroColunas.jsx';
import { useCutTab } from './useCutTab.js';

const HEADING = Object.freeze({
  title: 'Recebimentos',
  question: 'O que entrou no período, por dia, por forma de pagamento e por quem recebeu.',
});
const NADA = 'Nada recebido no período.';

const columnsOf = (year) => [
  { key: 'dia', label: 'Dia', printWeight: 0.8, className: NUM, render: (r) => fmtScreenDate(r.dia, year) },
  colNome,
  colTexto('parcela', 'O que pagou', 'parcela'),
  { ...colTexto('forma', 'Forma', 'forma'), printWeight: 1.6 },
  colValor('recebido', 'Recebido', 'recebido', FORTE),
  colValor('taxa', 'Taxa', 'taxa'),
  colValor('liquido', 'Líquido', 'liquido', GREEN_TEXT),
  { ...colTexto('quem', 'Recebido por', 'quem'), printWeight: 1.4 },
];

export function RecebimentosSection({ report, compareText, listId, year, onCut, exportAction, allRows, period, now }) {
  const tabs = [
    abaEmDinheiro('forma', 'Por forma', report.byForma, NADA),
    abaEmDinheiro('plano', 'Por plano', report.byPlan, NADA),
    abaEmDinheiro('consultor', 'Por consultor', report.byOwner, NADA),
    abaEmDinheiro('quem', 'Por quem recebeu', report.byQuem, NADA),
  ];
  const [tab, onTab] = useCutTab(tabs, report.cut);
  const total = report.rows.length;
  const days = porDia(allRows, period, (r) => r.dia, now, (r) => r.recebido);
  return (
    <div className="flex flex-col gap-4">
      <ReportHeader {...HEADING} action={exportAction} />
      <div className="flex flex-col gap-2.5">
        <ReportBand
          label="Recebido"
          value={emReaisInteiros(report.recebido)}
          delta={report.delta}
          sub={(
            <>
              {compareText && <span className="block">{compareText}</span>}
              <span className="block">{`${plural(report.total, 'pagamento', 'pagamentos')}. Líquido de taxas: ${emReaisInteiros(report.liquido)}`}</span>
            </>
          )}
          chart={{ days, label: 'Por dia do recebimento', format: emReaisInteiros }}
        />
        <ReportNotice>
          Entram só as parcelas lançadas no sistema, que começaram em 30/11/2026. O que foi pago pela Next Fit não aparece aqui.
          {report.semTaxa > 0 && ` ${report.semTaxa === 1 ? 'Um pagamento está' : `${report.semTaxa} pagamentos estão`} sem a taxa registrada, e o líquido deles é o valor cheio.`}
          {report.soMinhas && ` ${AVISO_SO_MINHAS}`}
        </ReportNotice>
      </div>
      <CutTabs tabs={tabs} value={tab} onValueChange={onTab} activeRow={report.cut} onRow={onCut} />
      <ReportList
        listId={listId}
        total={total}
        noun={total === 1 ? 'pagamento' : 'pagamentos'}
        cutLabel={report.cutLabel}
        onClearCut={() => onCut(null)}
        columns={columnsOf(year)}
        rows={report.rows}
        heading={HEADING}
        emptyTitle={report.cut ? undefined : 'Nada recebido no período.'}
        emptyText={report.cut ? undefined : 'Quando uma parcela for recebida no sistema, ela aparece aqui.'}
      />
    </div>
  );
}
