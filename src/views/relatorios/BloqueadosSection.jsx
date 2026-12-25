// Clientes bloqueados (só na STRONIX Gestão): quem não deveria passar na
// catraca hoje, o motivo e há quanto tempo. Retrato de agora. Quem tem dois
// motivos conta nos dois números e aparece uma vez na lista. Quem ainda vai ser
// bloqueado e quem está liberado por alguns dias ficam à parte, nas células
// deles. É também onde a equipe libera e volta a bloquear (o Liberar é de quem
// recebe e atende leads, a mesma trava da ficha).
import { useState } from 'react';
import { ACTIONS, can, isSeller } from '../../lib/acesso.js';
import { bloquearDeNovo } from '../../lib/bloqueioInadimplenciaWrites.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { FOCUS_RING } from '../../components/focusRing.js';
import { LiberarBloqueioModal } from '../../modals/LiberarBloqueioModal.jsx';
import { LiberarNextFitModal } from '../../modals/LiberarNextFitModal.jsx';
import { BOTAO_PEQUENO } from '../financeiro/estilos.js';
import { MOTIVOS } from '../../lib/relatorios/clientes/bloqueados.js';
import { reais, reaisInteiros } from '../../lib/relatorios/clientes/comum.js';
import { fmtScreenDate } from '../../lib/relatorios/leads/base.js';
import { plural } from '../../lib/crm/format.js';
import { cn } from '../../lib/utils.js';
import { ReportHeader, ReportBand, CutTabs, ReportList, ReportNotice, StatusPill } from './ReportParts.jsx';
import { celulasDaLista, colNome, colTexto } from './clientesColunas.jsx';
import { useCutTab } from './useCutTab.js';

const HEADING = Object.freeze({
  title: 'Clientes bloqueados',
  question: 'Quem não deveria passar na catraca hoje, o motivo e há quanto tempo.',
});
const TOM = Object.freeze({ inadimplencia: 'rose', cartao: 'rose', assinatura: 'amber', nextfit: 'slate' });
const LISTA = 'lista-de-bloqueados';
const NUM = 'num whitespace-nowrap';
const VAZIO = <span className="text-muted-foreground">—</span>;

const tempo = (r) => {
  if (r.solto) return `em ${plural(r.dias + 1, 'dia', 'dias')}`;
  if (!r.bloqueado) return r.dias === 0 ? 'ainda hoje' : `em ${plural(r.dias, 'dia', 'dias')}`;
  return r.dias === 0 ? 'desde hoje' : plural(r.dias, 'dia', 'dias');
};

const columnsOf = (report, year, acoes) => [
  colNome,
  {
    key: 'motivo',
    label: 'Motivo',
    printWeight: 1.9,
    render: (r) => (
      <>
        <span className="flex flex-wrap gap-1.5">
          {r.motivos.map((m) => <StatusPill key={m} tone={TOM[m]}>{MOTIVOS[m]}</StatusPill>)}
        </span>
        {r.detalhes.map((t) => <span key={t} className="mt-1 block text-[11.5px] text-muted-foreground">{t}</span>)}
      </>
    ),
  },
  { key: 'desde', label: report.soltos ? 'Volta a bloquear' : report.grupo ? 'Bloqueia' : 'Bloqueado há', className: NUM, render: tempo },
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
  ...(acoes ? [{ key: 'acoes', label: <span className="sr-only">Ações</span>, semImprimir: true, className: 'whitespace-nowrap text-right', render: acoes }] : []),
];

export function BloqueadosSection({ report, listId, year, onCut, exportAction, db, appUser, now, configurarHref = null }) {
  const toast = useToast();
  const hoje = hojeEmBrasilia(now);
  const [aberto, setAberto] = useState(null);
  // A linha de quem foi liberado sai da lista com o botão: o foco vai à lista.
  const focarLista = () => setTimeout(() => document.getElementById(LISTA)?.focus(), 0);
  const fechar = (gravou) => { setAberto(null); if (gravou) focarLista(); };
  const voltarABloquear = async (lead) => {
    try {
      await bloquearDeNovo({ db, lead, appUser });
      toast.success('O bloqueio voltou a valer.');
      focarLista();
    } catch (e) {
      if (e?.code !== 'ja-bloqueado') console.error('Erro ao bloquear de novo:', e?.code);
      toast.error(e?.code === 'ja-bloqueado' ? e.message : 'Não foi possível bloquear. Tente de novo.');
    }
  };
  const botao = (r, texto, nome, fazer) => <button type="button" aria-label={`${nome} ${r.name || 'cliente'}`} onClick={fazer} className={BOTAO_PEQUENO}>{texto}</button>;
  const podeLiberar = can(appUser, ACTIONS.FIN_RECEBER) && isSeller(appUser);
  const acoes = podeLiberar ? (r) => {
    if (r.solto) return botao(r, 'Bloquear de novo', 'Bloquear de novo', () => voltarABloquear(r.devendo.lead));
    const deve = r.motivos.includes('inadimplencia');
    return (
      <span className="inline-flex flex-col items-end gap-1.5">
        {deve && botao(r, 'Liberar', 'Liberar por alguns dias', () => setAberto({ tipo: 'dias', r }))}
        {r.naNextFit && botao(r, deve ? 'Liberar da Next Fit' : 'Liberar', 'Liberar da Next Fit', () => setAberto({ tipo: 'nextfit', r }))}
      </span>
    );
  } : null;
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
          {configurarHref && <>{' '}<AppLink to={configurarHref} className={cn('rounded font-semibold text-brand-700 underline-offset-2 hover:underline dark:text-brand-300', FOCUS_RING)}>{report.regra?.ligado ? 'Configurar o bloqueio' : 'Ligar o bloqueio'}</AppLink></>}
        </ReportNotice>
      </div>
      <CutTabs tabs={tabs} value={tab} onValueChange={onTab} activeRow={report.cut} onRow={onCut} />
      <div id={LISTA} role="group" aria-label="Lista de clientes" tabIndex={-1} className={cn('rounded-2xl', FOCUS_RING)}>
        <ReportList
          listId={listId}
          total={total}
          noun={total === 1 ? 'cliente' : 'clientes'}
          cutLabel={report.cutLabel}
          onClearCut={() => onCut(null)}
          columns={columnsOf(report, year, acoes)}
          rows={report.rows}
          heading={HEADING}
          emptyTitle={report.cut ? undefined : 'Ninguém bloqueado.'}
          emptyText={report.cut ? undefined : 'Nenhum cliente bloqueado por inadimplência, com o cartão recusado ou com contrato por assinar depois do prazo.'}
        />
      </div>
      {aberto?.tipo === 'dias' && <LiberarBloqueioModal db={db} lead={aberto.r.devendo.lead} appUser={appUser} bloqueio={aberto.r.devendo.bloqueio} hoje={hoje} onClose={fechar} />}
      {aberto?.tipo === 'nextfit' && <LiberarNextFitModal db={db} lead={aberto.r.naNextFit} appUser={appUser} context="Veio bloqueado da Next Fit" onClose={fechar} />}
    </div>
  );
}
