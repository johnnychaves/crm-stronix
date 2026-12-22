// Clientes bloqueados (só na STRONIX Gestão): quem não deveria passar na
// catraca hoje, o motivo e há quanto tempo. Retrato de agora. Quem tem dois
// motivos conta nos dois números e aparece uma vez na lista. Quem ainda vai ser
// bloqueado fica à parte, na célula dele.
import { MOTIVOS } from '../../lib/relatorios/clientes/bloqueados.js';
import { reais, reaisInteiros } from '../../lib/relatorios/clientes/comum.js';
import { fmtScreenDate } from '../../lib/relatorios/leads/base.js';
import { plural } from '../../lib/crm/format.js';
import { ReportHeader, ReportBand, CutTabs, ReportList, ReportNotice, StatusPill } from './ReportParts.jsx';
import { celulasDaLista, colNome, colTexto } from './clientesColunas.jsx';
import { useCutTab } from './useCutTab.js';

const HEADING = Object.freeze({
  title: 'Clientes bloqueados',
  question: 'Quem não deveria passar na catraca hoje, o motivo e há quanto tempo.',
});
const TOM = Object.freeze({ assinatura: 'amber', parcela: 'rose', vencido: 'slate', nextfit: 'brand' });
const NUM = 'num whitespace-nowrap';
const VAZIO = <span className="text-muted-foreground">—</span>;

const tempo = (r) => {
  if (!r.bloqueado) return r.dias === 0 ? 'ainda hoje' : `em ${plural(r.dias, 'dia', 'dias')}`;
  return r.dias === 0 ? 'desde hoje' : plural(r.dias, 'dia', 'dias');
};

const columnsOf = (report, year) => [
  colNome,
  {
    key: 'motivo',
    label: 'Motivo',
    printWeight: 1.9,
    render: (r) => (
      <span className="flex flex-wrap gap-1.5">
        {r.motivos.map((m) => <StatusPill key={m} tone={TOM[m]}>{MOTIVOS[m]}</StatusPill>)}
      </span>
    ),
  },
  { key: 'desde', label: report.grupo ? 'Bloqueia' : 'Bloqueado há', className: NUM, render: tempo },
  ...(report.atraso == null ? [] : [{ key: 'atraso', label: 'Em atraso', className: NUM, render: (r) => (r.atraso ? reais(r.atraso) : VAZIO) }]),
  {
    key: 'ultima',
    printWeight: 1.35,
    label: 'Última entrada',
    className: NUM,
    render: (r) => {
      if (!r.ultima) return VAZIO;
      const dia = r.hoje ? 'hoje' : fmtScreenDate(r.ultima, year);
      return r.entrou ? <span className="font-semibold text-rose-700 dark:text-rose-300">{`${dia}, bloqueado`}</span> : dia;
    },
  },
  colTexto('consultor', 'Consultor', 'owner'),
];

export function BloqueadosSection({ report, listId, year, onCut, exportAction }) {
  const tabs = [
    { value: 'consultor', label: 'Por consultor', rows: report.byOwner },
    { value: 'plano', label: 'Por plano', rows: report.byPlan },
    { value: 'professor', label: 'Por professor', rows: report.byProf },
  ].map((t) => ({ ...t, emptyText: 'Ninguém bloqueado agora.' }));
  const [tab, onTab] = useCutTab(tabs, report.cut);
  const total = report.rows.length;
  return (
    <div className="flex flex-col gap-4">
      <ReportHeader {...HEADING} action={exportAction} />
      <div className="flex flex-col gap-2.5">
        <ReportBand
          label="Bloqueados hoje"
          value={report.total}
          tone="rose"
          sub={report.atraso == null ? null : `${reaisInteiros(report.atraso)} em atraso`}
          cells={celulasDaLista(report, onCut)}
        />
        <ReportNotice>
          A catraca ainda obedece à Next Fit. Este relatório diz quem a recepção precisa bloquear lá; quem resolve a pendência sai daqui sozinho. Quem tem dois motivos conta nos dois.
          {report.temNextFit && ' Quem já veio bloqueado da Next Fit só sai pelo Liberar, na tela Clientes bloqueados, e o tempo dele conta do dia em que a lista veio para cá.'}
          {report.parcelas === 'fora' && ' O seu acesso não abre o Financeiro, então a parcela em atraso não aparece.'}
          {report.parcelas === 'minhas' && ' A parcela em atraso é só a dos seus clientes.'}
        </ReportNotice>
      </div>
      <CutTabs tabs={tabs} value={tab} onValueChange={onTab} activeRow={report.cut} onRow={onCut} />
      <ReportList
        listId={listId}
        total={total}
        noun={total === 1 ? 'cliente' : 'clientes'}
        cutLabel={report.cutLabel}
        onClearCut={() => onCut(null)}
        columns={columnsOf(report, year)}
        rows={report.rows}
        heading={HEADING}
        emptyTitle={report.cut ? undefined : 'Ninguém bloqueado.'}
        emptyText={report.cut ? undefined : 'Nenhum cliente com contrato por assinar, parcela em atraso ou contrato vencido além da folga.'}
      />
    </div>
  );
}
