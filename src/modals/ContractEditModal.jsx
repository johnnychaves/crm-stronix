import { Calendar, DollarSign, Pencil } from 'lucide-react';
import { fmtBRL } from '../lib/format.js';
import { DISCOUNT_REASONS } from '../lib/renewal.js';
import { cn } from '../lib/utils.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { useCorrigirContrato } from '../hooks/useCorrigirContrato.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { Field, StyledInput, StyledSelect } from '../components/ui/Field.jsx';
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog.jsx';
import { AdicionalBloco } from './AdicionalBloco.jsx';
import { CorrigirGestao } from './CorrigirGestao.jsx';

// Corrigir o contrato. As regras moram em hooks/useCorrigirContrato.js, que a
// janela da Gestão (CorrigirGestao) também usa. O desenho daqui é o do Stronilead.
export function ContractEditModal(props) {
  return hasModule(props.appUser?.tenantModules, MODULES.FALTOSOS) ? <CorrigirGestao {...props} /> : <CorrigirStronilead {...props} />;
}

function CorrigirStronilead(props) {
  const { lead, contract, onClose } = props;
  const toast = useToast();
  const {
    anteriorFim, anteriorVolta, confirmar, correcao, fimAtual, fimMudou, hasDiscount, hoje, incluirAdicional, itensAdicional, linhasAdicional, listValue, meses,
    mostraParcelas, mudarAdicional, novoFim, numericValue, onChangePlan, options, pausedDaysTotal, pedeMotivo, plan, planId, preview, previous, problema, reason,
    rodape, setReason, setStartStr, setValue, setVencNova, startProblem, startStr, submitting, tirarAdicional, value, vencNova,
  } = useCorrigirContrato({ ...props, onErro: (texto) => toast.error(texto) });

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !submitting) onClose?.(); }}>
      <DialogContent
        overlayClassName="z-[210]"
        className="z-[210] max-w-[520px] gap-0 p-0 block overflow-hidden rounded-2xl border-border"
      >
        <div className="flex items-start gap-3.5 px-6 pt-5 pb-4 border-b border-slate-100 dark:border-white/[0.06]">
          <span className="size-10 flex-none rounded-xl grid place-items-center bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
            <Pencil size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="font-display text-[18px] font-bold tracking-tight">Corrigir contrato</DialogTitle>
            <div className="num text-[12.5px] text-slate-500 dark:text-slate-400 mt-1 truncate">
              {lead?.name || 'Cliente'} · #{String(contract?.id || lead?.currentContractId || '').slice(0, 8).toUpperCase()}
            </div>
          </div>
        </div>

        <div className="px-6 py-5 flex flex-col gap-3.5">
          <Field label="Plano">
            <StyledSelect value={planId} onChange={e => onChangePlan(e.target.value)}>
              {options.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} · {fmtBRL(p.value)} · {Number(p.durationMonths) || 0}m
                </option>
              ))}
            </StyledSelect>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label={linhasAdicional.length ? 'Valor do plano (R$)' : 'Valor (R$)'} hint={plan && listValue !== numericValue ? `${plan.id === contract?.planId && listValue !== Number(plan.value) ? 'Tabela na venda' : 'Tabela'}: ${fmtBRL(listValue)}` : undefined}>
              <StyledInput
                type="text"
                inputMode="decimal"
                icon={<DollarSign size={14} />}
                value={value}
                onChange={e => setValue(e.target.value)}
              />
            </Field>
            <Field label="Início">
              <StyledInput
                type="date"
                icon={<Calendar size={14} />}
                value={startStr}
                onChange={e => setStartStr(e.target.value)}
              />
            </Field>
          </div>

          <AdicionalBloco
            itens={itensAdicional}
            meses={meses}
            fallbackSelector='[role="dialog"] select'
            onIncluir={incluirAdicional}
            onValor={mudarAdicional}
            onTirar={tirarAdicional}
          />

          {linhasAdicional.length > 0 && Number.isFinite(preview?.contractPatch?.value) && (
            <p data-slot="adicional-total" className="num text-[12.5px] text-muted-foreground">
              Plano {fmtBRL(numericValue)} + adicional {fmtBRL(preview.contractPatch.value - numericValue)} = total do contrato {fmtBRL(preview.contractPatch.value)}.
            </p>
          )}

          {pedeMotivo && (
            <Field label={hasDiscount ? 'Motivo do desconto' : 'Motivo do preço do adicional'}>
              <div className="flex flex-wrap gap-1.5">
                {DISCOUNT_REASONS.map(r => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={cn(
                      'h-[29px] px-[11px] rounded-lg border-[1.5px] text-[12px] font-semibold whitespace-nowrap transition',
                      r === reason
                        ? 'border-brand-600 bg-brand-50 text-brand-700 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300'
                        : 'border-border bg-card text-slate-600 dark:text-slate-300 hover:border-brand-200 dark:hover:border-brand-500/45'
                    )}
                  >{r}</button>
                ))}
              </div>
            </Field>
          )}

          {mostraParcelas && (
            <div data-slot="parcelas-correcao" className="rounded-[10px] border border-border px-3 py-2.5 flex flex-col gap-1.5">
              <p className="text-[12px] font-semibold text-foreground">Parcelas em aberto</p>
              {correcao.atualizar.map((t) => (
                <div key={t.id} className="num flex items-baseline justify-between gap-3 text-[12px]">
                  <span className="text-muted-foreground">{t.rotulo} · {t.vencimento.split('-').reverse().join('/')}</span>
                  <span><s className="text-muted-foreground">{fmtBRL(t.de / 100)}</s> <b className="text-foreground">{fmtBRL(t.para / 100)}</b></span>
                </div>
              ))}
              {correcao.cancelar.map((t) => (
                <div key={t.id} className="num flex items-baseline justify-between gap-3 text-[12px]">
                  <span className="text-muted-foreground">{t.rotulo} · {t.vencimento.split('-').reverse().join('/')}</span>
                  <span><s className="text-muted-foreground">{fmtBRL(t.de / 100)}</s> <b className="text-rose-700 dark:text-rose-300">Cancelada</b></span>
                </div>
              ))}
              {correcao.criar && (
                <div className="num flex items-center justify-between gap-3 text-[12px]">
                  <label className="flex items-center gap-2 text-muted-foreground">
                    Nova, vence em
                    <input
                      type="date"
                      aria-label="Vencimento da parcela nova"
                      value={vencNova}
                      min={hoje}
                      onChange={(e) => setVencNova(e.target.value)}
                      className="h-8 rounded-md border border-border bg-card px-2 text-foreground"
                    />
                  </label>
                  <b className="text-foreground">{fmtBRL(correcao.criar.valorCentavos / 100)}</b>
                </div>
              )}
              {correcao.pagoAMaisCentavos > 0 && (
                <p className="text-[12px] font-semibold text-amber-800 dark:text-amber-300 text-pretty">
                  O cliente já pagou {fmtBRL(correcao.pagoAMaisCentavos / 100)} a mais que o novo total. A devolução é feita por fora.
                </p>
              )}
            </div>
          )}

          {startProblem && (
            <p className="rounded-[10px] border border-rose-300/60 bg-rose-500/[0.07] dark:border-rose-500/40 dark:bg-rose-500/10 px-3 py-2.5 text-[12px] font-semibold text-rose-700 dark:text-rose-300 text-pretty">
              {startProblem}
            </p>
          )}

          <div className="rounded-[10px] bg-slate-50 dark:bg-white/[0.03] px-3 py-2.5 text-[12px] leading-[1.5] text-slate-600 dark:text-slate-300 text-pretty">
            {novoFim ? (
              <>
                A vigência passa a terminar em <span className="num font-semibold text-slate-900 dark:text-white">{novoFim.toLocaleDateString('pt-BR')}</span>
                {fimMudou && (
                  <span className="num"> (era {fimAtual.toLocaleDateString('pt-BR')})</span>
                )}.
                {pausedDaysTotal > 0 && <> Os {pausedDaysTotal} dias já trancados seguem contados.</>}
                {anteriorFim && (
                  <>
                    {' '}O contrato anterior{previous?.planName ? ` (${previous.planName})` : ''} {anteriorVolta ? 'volta' : 'passa'} a terminar em <span className="num font-semibold text-slate-900 dark:text-white">{anteriorFim.toLocaleDateString('pt-BR')}</span>.
                  </>
                )}
                {' '}Isto corrige o registro. Não cria contrato novo nem mexe nos marcos de renovação.
              </>
            ) : 'Escolha plano e data de início para ver a nova vigência.'}
          </div>
        </div>

        <div data-slot="edit-footer" className="flex items-center justify-end gap-2 px-6 py-3.5 border-t border-slate-100 dark:border-white/[0.06]">
          {rodape && (
            <span role="status" className="mr-auto text-[12.5px] font-medium text-amber-700 dark:text-amber-300">{rodape}</span>
          )}
          <button
            type="button"
            onClick={() => onClose && onClose()}
            disabled={submitting}
            className="h-[38px] px-4 rounded-[10px] text-[13px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white transition disabled:opacity-50"
          >Voltar</button>
          <button
            type="button"
            onClick={() => (problema ? toast.warning(problema) : confirmar())}
            disabled={submitting || Boolean(rodape)}
            className="inline-flex items-center gap-2 h-[38px] px-4 rounded-[10px] bg-brand-600 hover:bg-brand-700 text-white text-[13px] font-semibold whitespace-nowrap transition disabled:opacity-50"
          >
            <Pencil size={14} />
            {submitting ? 'Salvando...' : 'Salvar correção'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
