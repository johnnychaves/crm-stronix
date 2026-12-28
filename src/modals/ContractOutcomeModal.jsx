import { useState } from 'react';
import { Ban, PlayCircle } from 'lucide-react';
import { CONTRACT_CANCEL_REASONS } from '../lib/contracts.js';
import { getSafeDateOrNull } from '../lib/dates.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { cn } from '../lib/utils.js';
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog.jsx';
import { Checkbox } from '../components/ui/checkbox.jsx';
import { fmtBRL } from '../lib/format.js';
import { fmtDate, useDesfecho } from '../hooks/useDesfecho.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { ehContratoRecorrente } from '../lib/pay/recorrencia.js';
import { payLigado } from '../lib/pay/link.js';
import { TrancamentoModal } from './TrancamentoModal.jsx';
import { DesfechoGestao } from './DesfechoGestao.jsx';
import { ValidadeModal, TransferirContratoModal } from './TransferenciaModal.jsx';
import { EncerrarRecorrenteModal } from './EncerrarRecorrenteModal.jsx';
import { FimDaRecorrenciaModal } from './FimDaRecorrenciaModal.jsx';

// Desfechos do contrato VIGENTE, ou do contrato em uso quando há renovação
// marcada: cancelar e reativar, com uma data, às vezes um motivo, e a
// consequência escrita antes de confirmar. O trancamento tem janela própria
// (TrancamentoModal), aberta pelo mesmo nome. O Reativar ajusta as parcelas
// adiadas pelo trancamento aos dias parados (montarReativacao).
//
// As regras moram em hooks/useDesfecho.js, que a janela da Gestão
// (DesfechoGestao) também usa. O desenho daqui é o do Stronilead.

const ACTIONS = {
  cancelar: {
    title: 'Cancelar contrato',
    icon: Ban,
    tone: 'rose',
    reasons: CONTRACT_CANCEL_REASONS,
    dateLabel: 'Data do cancelamento',
    confirm: 'Confirmar cancelamento',
    saving: 'Cancelando...'
  },
  reativar: {
    title: 'Reativar contrato',
    icon: PlayCircle,
    tone: 'emerald',
    reasons: null,
    dateLabel: 'Voltou em',
    confirm: 'Confirmar reativação',
    saving: 'Reativando...'
  }
};

const TONE_CLASS = {
  rose: { chip: 'bg-rose-500/10 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400', btn: 'bg-rose-600 hover:bg-rose-700' },
  emerald: { chip: 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400', btn: 'bg-emerald-600 hover:bg-emerald-500' }
};

// `titulos` são os títulos do Financeiro do lead (Stronix 2.0), ou null sem o
// módulo. No cancelamento, as parcelas em aberto do contrato aparecem com o
// "Cancelar essas parcelas", já marcado, e vão no mesmo lote do contrato.
// `titulosErro`: a leitura das parcelas falhou. O cancelamento fica barrado com
// o aviso, porque a falha não é "sem parcelas": cancelar o contrato deixaria as
// parcelas dele em aberto sem ninguém ver.
// O trancamento (trancar, mudar a volta, desfazer, desmarcar) tem a janela
// própria, com a data de volta e as parcelas (TrancamentoModal).
const ACOES_DO_TRANCAMENTO = new Set(['trancar', 'mudarVolta', 'desfazer', 'desmarcar']);

// O contrato recorrente que já começou se encerra com aviso prévio, no dia
// escolhido (Johnny, 24/12/2026: "no momento que for cancelar o contrato e
// apenas em contratos recorrentes"). O cancelamento na hora continua nessa
// janela, e segue para a de sempre. O que ainda não começou só tem a de sempre.
const encerraComAviso = ({ action, contract, appUser }) => action === 'cancelar' && ehContratoRecorrente(contract)
  && payLigado(appUser) && diaDo(contract.startsAt) <= hojeEmBrasilia();
const diaDo = (valor) => {
  const d = getSafeDateOrNull(valor);
  return d ? hojeEmBrasilia(d) : '';
};

function ContractOutcomeModal(props) {
  const [naHora, setNaHora] = useState(false);
  if (props.action === 'desfazerSaida') return <FimDaRecorrenciaModal tipo="desfazer" lead={props.lead} contrato={props.contract} fimDia={diaDo(props.contract?.endsAt)} onClose={props.onClose} />;
  if (!naHora && encerraComAviso(props)) return <EncerrarRecorrenteModal {...props} fimDia={diaDo(props.contract.endsAt)} onNaHora={() => setNaHora(true)} />;
  if (props.action === 'transferir') return <TransferirContratoModal {...props} />;
  if (props.action === 'darDias') return <ValidadeModal {...props} />;
  return ACOES_DO_TRANCAMENTO.has(props.action) ? <TrancamentoModal {...props} />
    : hasModule(props.appUser?.tenantModules, MODULES.FALTOSOS) ? <DesfechoGestao {...props} /> : <DesfechoModal {...props} />;
}

function DesfechoModal({ lead, appUser, db, contract, action = 'cancelar', titulos = null, titulosErro = false, onClose, onDone }) {
  const cfg = ACTIONS[action] || ACTIONS.cancelar;
  const tone = TONE_CLASS[cfg.tone];
  const Icon = cfg.icon;
  const {
    dateStr, setDateStr, reasons, reason, setReason, note, setNote, submitting,
    cancelarParcelas, setCancelarParcelas, parcelasAbertas, totalAberto, pausedAt, endsAt, undo,
    hojeStr, trancadoStr, parcelasIlegiveis, barrado, previaTexto, handleConfirm,
  } = useDesfecho({ lead, appUser, db, contract, action, titulos, titulosErro, onDone });
  const handleClose = (open) => { if (!open && !submitting) onClose && onClose(); };

  return (
    <Dialog open onOpenChange={handleClose}>
      <DialogContent
        overlayClassName="z-[210]"
        className="z-[210] flex max-h-[calc(100dvh-2rem)] max-w-[520px] flex-col gap-0 overflow-hidden rounded-2xl border-border p-0"
      >
        <div className="flex flex-none items-start gap-3.5 px-6 pt-5 pb-4 border-b border-slate-100 dark:border-white/[0.06]">
          <span className={cn('size-10 flex-none rounded-xl grid place-items-center', tone.chip)}>
            <Icon size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="font-display text-[18px] font-bold tracking-tight">{undo ? 'Cancelar renovação' : cfg.title}</DialogTitle>
            <div className="num text-[12.5px] text-slate-500 dark:text-slate-400 mt-1 truncate">
              {lead?.name || 'Cliente'} · {contract?.planName || lead?.currentPlanName || 'Plano'}
              {endsAt ? ` · até ${fmtDate(endsAt)}` : ''}
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-4">
          {reasons && (
            <div>
              <div className="text-[9.5px] font-bold uppercase tracking-[.08em] text-slate-500 dark:text-slate-400 mb-2">Motivo</div>
              <div className="flex flex-wrap gap-1.5">
                {reasons.map(r => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={cn(
                      'h-[30px] px-3 rounded-lg border-[1.5px] text-[12px] font-semibold whitespace-nowrap transition',
                      r === reason
                        ? 'border-brand-600 bg-brand-50 text-brand-700 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300'
                        : 'border-border bg-card text-slate-600 dark:text-slate-300 hover:border-brand-200 dark:hover:border-brand-500/45'
                    )}
                  >{r}</button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-end gap-3 flex-wrap">
            <div>
              <label htmlFor="contract-outcome-date" className="text-[9.5px] font-bold uppercase tracking-[.08em] text-slate-500 dark:text-slate-400 block mb-2">
                {cfg.dateLabel}
              </label>
              <input
                id="contract-outcome-date"
                type="date"
                value={dateStr}
                {...(action === 'reativar' ? { min: trancadoStr || undefined, max: hojeStr } : {})}
                onChange={e => setDateStr(e.target.value)}
                className="num h-10 w-[190px] rounded-[10px] border border-border bg-card text-[13px] px-3 outline-none focus:border-brand-400 transition"
              />
            </div>
            {action === 'reativar' && pausedAt && (
              <span className="num text-[11.5px] text-slate-500 dark:text-slate-400 pb-3">
                trancado desde {fmtDate(pausedAt)}
              </span>
            )}
          </div>

          {action === 'cancelar' && (
            <div>
              <label htmlFor="contract-cancel-note" className="text-[9.5px] font-bold uppercase tracking-[.08em] text-slate-500 dark:text-slate-400 block mb-2">
                Observação <span className="font-medium normal-case tracking-normal text-slate-400">(opcional)</span>
              </label>
              <textarea
                id="contract-cancel-note"
                rows={2}
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder="O que aconteceu, em uma linha."
                className="w-full rounded-[10px] border border-border bg-card text-[13px] px-3 py-2 outline-none focus:border-brand-400 transition resize-none"
              />
            </div>
          )}

          {parcelasIlegiveis && (
            <p role="status" className="rounded-[10px] bg-amber-50 px-3 py-2.5 text-[12.5px] leading-[1.5] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              Não deu para ler as parcelas deste contrato. Recarregue a página antes de cancelar.
            </p>
          )}

          {parcelasAbertas.length > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-border px-3 py-2.5">
              <Checkbox
                checked={cancelarParcelas}
                onCheckedChange={(v) => setCancelarParcelas(v === true)}
                disabled={submitting}
                className="mt-0.5"
              />
              <span className="text-[12.5px] leading-[1.5]">
                <span className="block font-semibold text-slate-800 dark:text-slate-100">Cancelar essas parcelas</span>
                <span className="text-slate-600 dark:text-slate-300">
                  {parcelasAbertas.length} {parcelasAbertas.length === 1 ? 'parcela em aberto' : 'parcelas em aberto'}, {fmtBRL(totalAberto / 100)}. As parcelas pagas não mudam.
                </span>
              </span>
            </label>
          )}

          <p className="text-[12px] leading-[1.5] text-slate-600 dark:text-slate-300 text-pretty rounded-[10px] bg-slate-50 dark:bg-white/[0.03] px-3 py-2.5">
            {previaTexto}
          </p>
        </div>

        <div className="flex flex-none items-center justify-end gap-2 px-6 py-3.5 border-t border-slate-100 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => onClose && onClose()}
            disabled={submitting}
            className="h-[38px] px-4 rounded-[10px] text-[13px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white transition disabled:opacity-50"
          >Voltar</button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting || barrado}
            className={cn(
              'inline-flex items-center gap-2 h-[38px] px-4 rounded-[10px] text-white text-[13px] font-semibold whitespace-nowrap transition disabled:opacity-50',
              tone.btn
            )}
          >
            <Icon size={14} />
            {submitting ? cfg.saving : undo ? 'Cancelar renovação' : cfg.confirm}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { ContractOutcomeModal };
