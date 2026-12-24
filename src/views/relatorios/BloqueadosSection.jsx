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
const TOM = Object.freeze({ inadimplencia: 'rose', cartao: 'rose', assinatura: 'amber', nextfit: 'slate' });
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
          {report.regra?.ligado && report.regra.semParcelas
            ? 'O seu acesso não lê as parcelas, então quem está bloqueado por inadimplência não aparece aqui.'
            : report.regra?.ligado
            ? `A Gestão bloqueia quem tem parcela vencida${report.regra.dias ? ` há mais de ${plural(report.regra.dias, 'dia', 'dias')}` : ''}.`
            : 'O bloqueio por inadimplência está desligado em Configurações, Financeiro.'}
          {' Quem veio bloqueado da Next Fit conta do dia em que a lista chegou, com a dívida de lá.'}
          {report.divida === 'fora' && ' O seu acesso não abre o Financeiro, então o valor em atraso não aparece.'}
          {report.divida === 'minhas' && ' O valor em atraso é só o dos seus clientes.'}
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
        emptyText={report.cut ? undefined : 'Nenhum cliente bloqueado por inadimplência, com o cartão recusado ou com contrato por assinar depois do prazo.'}
      />
    </div>
  );
}
