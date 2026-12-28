// O trancamento com data de volta (spec 2026-12-04-trancamento-design): o
// Trancar (agora ou marcado para uma data futura), o Mudar a volta, o Desfazer
// (só o gestor) e o Desmarcar. A conta mora em lib/trancamento.js; a gravação,
// no commitContractPatch, com as parcelas adiadas no mesmo lote.
// Mockup: https://claude.ai/artifact/UZvidpbLQCh4tUwW9xfLpj
import { useState } from 'react';
import { CalendarX2, PauseCircle, RotateCcw } from 'lucide-react';
import { CONTRACT_PAUSE_REASONS } from '../lib/contracts.js';
import { commitContractPatch } from '../lib/contractsWrites.js';
import {
  VOLTA, contatoDaVolta, diaDoInstante, ehContatoDaVolta, faixaDoMarcado, montarDesfazer, montarDesmarcar, montarTrancamento,
  montarVoltaMudada, parcelasParaAdiar, planoDaVolta, planoDoTrancamento,
} from '../lib/trancamento.js';
import { avisoDoProximo, moverProximo, proximoDoContrato } from '../lib/proximoDoTrancado.js';
import { ACTIONS, can } from '../lib/acesso.js';
import { fromDateInputValue, toDateInputValue } from '../lib/dates.js';
import { ddmm, ddmmaaaa, somarDias } from '../lib/faltosos/dias.js';
import { comNomeNaTela } from '../lib/financeiro/cobranca.js';
import { fmtBRL } from '../lib/format.js';
import { cn } from '../lib/utils.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog.jsx';
import { Checkbox } from '../components/ui/checkbox.jsx';
import { ReceberTitulosModal } from './ReceberTitulosModal.jsx';

const LABEL = 'text-[9.5px] font-bold uppercase tracking-[.08em] text-slate-500 dark:text-slate-400 block mb-2';
const INPUT = 'num h-10 w-[160px] rounded-[10px] border border-border bg-card text-[13px] px-3 outline-none focus:border-brand-400 transition';
const CHIP = 'h-[30px] px-3 rounded-lg border-[1.5px] text-[12px] font-semibold whitespace-nowrap transition';
const CHIP_ON = 'border-brand-600 bg-brand-50 text-brand-700 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300';
const CHIP_OFF = 'border-border bg-card text-slate-600 dark:text-slate-300 hover:border-brand-200 dark:hover:border-brand-500/45';
const TEXTO_CAMPO = 'h-10 w-full rounded-[10px] border border-border bg-card text-[13px] px-3 outline-none focus:border-brand-400 transition';
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const brl = (c) => fmtBRL((Number(c) || 0) / 100);

const CONFIG = {
  trancar: { title: 'Trancar contrato', icon: PauseCircle, chip: 'bg-yellow-500/15 text-yellow-800 dark:text-yellow-300', saving: 'Trancando...' },
  mudarVolta: { title: 'Mudar a volta', icon: PauseCircle, chip: 'bg-yellow-500/15 text-yellow-800 dark:text-yellow-300', saving: 'Salvando...' },
  desfazer: { title: 'Desfazer trancamento', icon: RotateCcw, chip: 'bg-slate-500/10 text-slate-600 dark:bg-slate-400/15 dark:text-slate-300', saving: 'Desfazendo...' },
  desmarcar: { title: 'Desmarcar trancamento', icon: CalendarX2, chip: 'bg-slate-500/10 text-slate-600 dark:bg-slate-400/15 dark:text-slate-300', saving: 'Desmarcando...' },
};

// A régua do limite: o que já usou, o que este trancamento usa e o que sobra.
function Regua({ usados, agora, max }) {
  const passou = usados + agora > max;
  const pct = (n) => `${Math.max(0, Math.min(100, (n / max) * 100))}%`;
  return (
    <div>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.06]" aria-hidden="true">
        <span className="h-full bg-slate-400 dark:bg-slate-500" style={{ width: pct(usados) }} />
        <span className={cn('h-full', passou ? 'bg-rose-500' : 'bg-yellow-500')} style={{ width: pct(Math.min(agora, max - usados)) }} />
      </div>
      <div className="num mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-slate-400 dark:bg-slate-500" />Já usou {plural(usados, 'dia', 'dias')}</span>
        <span className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-full', passou ? 'bg-rose-500' : 'bg-yellow-500')} />Este trancamento, {plural(agora, 'dia', 'dias')}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-slate-100 ring-1 ring-slate-300 dark:bg-white/[0.06] dark:ring-white/20" />Limite, {plural(max, 'dia', 'dias')}</span>
      </div>
    </div>
  );
}

const limiteTexto = (regra) => {
  const partes = [regra.maxDias ? plural(regra.maxDias, 'dia', 'dias') : null, regra.maxVezes ? `em até ${plural(regra.maxVezes, 'vez', 'vezes')}` : null].filter(Boolean);
  return partes.length ? `Limite do contrato: ${partes.join(', ')}` : null;
};

// `titulos`: as parcelas do cliente (Stronix 2.0), ou null sem o módulo.
// `titulosCarregando`: ainda não chegaram; o Trancar espera, porque a regra da
// parcela vencida precisa delas.
function TrancamentoModal({
  lead, appUser, db, contract, action = 'trancar', titulos = null, titulosErro = false, titulosCarregando = false, onClose, onDone, agora = null,
}) {
  const toast = useToast();
  const { contratos } = useGeneralConfig();
  const cfg = CONFIG[action] || CONFIG.trancar;
  const Icon = cfg.icon;
  const now = agora || new Date();
  const hojeDia = toDateInputValue(now);
  const primeiro = (lead?.name || '').trim().split(/\s+/)[0] || 'O cliente';
  const isCurrent = !contract?.id || contract.id === lead?.currentContractId;
  const role = isCurrent ? 'current' : 'inUse';
  const podePassar = can(appUser, ACTIONS.CONTRATO_TRANCAR_ACIMA);
  const podeAdiar = Boolean(titulos) && can(appUser, ACTIONS.FIN_VENCIMENTO);
  const podeReceber = can(appUser, ACTIONS.FIN_RECEBER);
  const planName = contract?.planName || lead?.currentPlanName || 'Plano';
  const fimDia = diaDoInstante(contract?.endsAt);
  // O próximo contrato acompanha o trancamento: a data de início dele anda, as
  // parcelas não (decisão do Johnny, 28/12/2026; lib/proximoDoTrancado.js).
  const proximo = proximoDoContrato({ contratos, contrato: contract, agora: now });

  const [reason, setReason] = useState(null);
  const [trancaDia, setTrancaDia] = useState(action === 'trancar' ? hojeDia : diaDoInstante(contract?.pausedAt));
  const [voltaTipo, setVoltaTipo] = useState(action === 'mudarVolta' ? (contract?.voltaTipo || VOLTA.DATA) : VOLTA.LIMITE);
  const [voltaDia, setVoltaDia] = useState(action === 'mudarVolta' ? (contract?.voltaDia || '') : '');
  const [obs, setObs] = useState('');
  const [motivoAcima, setMotivoAcima] = useState('');
  const [motivoDesfazer, setMotivoDesfazer] = useState('');
  const [adiar, setAdiar] = useState(true);
  const [receber, setReceber] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const trancar = action === 'trancar';
  const mudar = action === 'mudarVolta';
  const plano = trancar
    ? planoDoTrancamento({
      contrato: contract, trancaDia, voltaTipo, voltaDia, hojeDia, agora: now,
      titulos, titulosErro, podePassar, motivoAcima, nome: primeiro,
    })
    : mudar ? planoDaVolta({ contrato: contract, voltaTipo, voltaDia, hojeDia, podePassar, motivoAcima }) : null;
  const lendo = trancar && titulosCarregando && !titulosErro;
  const regra = plano?.regra || null;
  const comLimiteDeDias = regra?.maxDias != null;
  const restante = plano?.diasRestantes ?? null;
  const acima = Boolean(plano && (plano.acimaDias > 0 || plano.acimaVezes));
  const pedeMotivoAcima = podePassar && (acima || plano?.liberavel);
  const parcelas = trancar && podeAdiar && plano && !plano.vencidas?.length
    ? parcelasParaAdiar(titulos, contract?.id, trancaDia) : [];
  const adiadas = mudar ? (contract?.adiamento?.ids || []).length : 0;

  const barrado = (() => {
    if (action === 'desfazer') return !motivoDesfazer.trim();
    if (action === 'desmarcar') return false;
    if (lendo) return true;
    return Boolean(plano?.problema);
  })();

  // A frase de baixo: o que acontece, com as datas, e o que muda no próximo.
  const comPlano = trancar || mudar;
  const preview = (() => {
    const base = fraseDoPlano();
    if (!base || !proximo || (comPlano && (lendo || !plano || plano.problema))) return base;
    const mov = moverProximo({
      contrato: contract, proximo, lead, fimPrevistoDia: comPlano ? plano.fimNovoDia : fimDia, desfazer: !comPlano, agora: now,
    });
    return `${base}${avisoDoProximo(mov, { proximo, semData: comPlano && !plano.fimNovoDia })}`;
  })();

  function fraseDoPlano() {
    if (action === 'desfazer') {
      const n = (contract?.adiamento?.ids || []).length;
      return `O contrato volta como se não tivesse trancado: o término fica em ${ddmmaaaa(fimDia)}, os dias e a vez não contam no limite${n ? ', e as parcelas adiadas voltam para as datas de antes' : ''}. Fica no Registro geral da ficha, com o seu nome.`;
    }
    if (action === 'desmarcar') {
      const n = (contract?.adiamento?.ids || []).length;
      return `O contrato segue ativo e não tranca em ${ddmmaaaa(contract?.trancaMarcadaDia)}.${n ? ' As parcelas adiadas voltam para as datas de antes.' : ''}`;
    }
    if (lendo) return 'Lendo as parcelas do cliente…';
    if (!plano || plano.problema) {
      if (plano?.vencidas?.length) return 'Recebida a parcela, o trancamento libera.';
      if (plano?.liberavel) return 'Só o gestor passa do limite, explicando o motivo.';
      return null;
    }
    const termino = plano.fimNovoDia ? ` O término vai de ${ddmmaaaa(fimDia)} para ${ddmmaaaa(plano.fimNovoDia)}.` : ' O término anda pelos dias parados.';
    const contato = trancar && plano.voltaDia && contatoDaVolta(lead, plano.voltaDia).nextFollowUp
      ? ` No dia da volta, ${lead?.consultantName || 'o responsável'} recebe a tarefa de falar com ${primeiro} na Meta.` : '';
    if (mudar) {
      return plano.voltaDia
        ? `Volta sozinho em ${ddmmaaaa(plano.voltaDia)}.${termino}${adiadas && podeAdiar ? ' As parcelas adiadas acompanham a data nova.' : ''}${ehContatoDaVolta(lead) ? ' O contato da volta na Meta também muda.' : ''}`
        : 'Sem data, o contrato fica trancado até alguém reativar. O término anda pelos dias parados.';
    }
    if (plano.marcado) {
      return `O contrato segue ativo até ${ddmmaaaa(somarDias(trancaDia, -1))}. Tranca sozinho em ${ddmmaaaa(trancaDia)}${plano.voltaDia ? ` e volta sozinho em ${ddmmaaaa(plano.voltaDia)}` : ''}.${plano.fimNovoDia ? termino : ''}${contato}`;
    }
    if (!plano.voltaDia) return 'Sem data, o contrato fica trancado até alguém reativar. O término anda pelos dias parados.';
    return `${plano.voltaTipo === VOLTA.LIMITE ? `Sem data, o contrato fica trancado até alguém reativar ou até ${ddmmaaaa(plano.voltaDia)}, quando volta sozinho.` : `Volta sozinho em ${ddmmaaaa(plano.voltaDia)}.`}${termino}${contato}`;
  }

  const handleClose = (open) => { if (!open && !submitting && !receber) onClose && onClose(); };

  const gravar = async () => {
    if (barrado || submitting) return;
    if (trancar && !reason) { toast.warning('Escolha o motivo.'); return; }
    setSubmitting(true);
    try {
      let built;
      let acao;
      let motivo;
      if (trancar) {
        built = montarTrancamento({
          contrato: contract, lead, plano, trancaDia, quando: fromDateInputValue(trancaDia), motivo: reason, obs,
          adiar: adiar && parcelas.length > 0, parcelas, role, motivoAcima, por: appUser, proximo, agora: now,
        });
        acao = built.marcado ? 'marcarTrancamento' : 'trancar';
        motivo = [reason, obs.trim() || null, acima ? `Acima do limite de trancamento: ${motivoAcima.trim()}` : null].filter(Boolean).join(' · ') || null;
      } else if (mudar) {
        built = montarVoltaMudada({ contrato: contract, lead, plano, titulos: titulos || [], ajustarParcelas: podeAdiar, motivoAcima, proximo, agora: now });
        acao = 'mudarVolta';
        motivo = acima ? `Acima do limite de trancamento: ${motivoAcima.trim()}` : null;
      } else if (action === 'desfazer') {
        built = montarDesfazer({ contrato: contract, lead, motivo: motivoDesfazer, role, titulos: titulos || [], agora: now, proximo });
        acao = 'desfazerTrancamento';
        motivo = motivoDesfazer.trim();
      } else {
        built = montarDesmarcar({ contrato: contract, lead, titulos: titulos || [], agora: now, proximo });
        acao = 'desmarcarTrancamento';
        motivo = null;
      }
      await commitContractPatch({
        db, lead, appUser,
        contractId: contract ? contract.id : lead?.currentContractId,
        contractPatch: built.contractPatch,
        leadPatch: built.leadPatch,
        interactionText: built.interactionText,
        linkedContractId: built.nextId,
        linkedContractPatch: built.nextPatch,
        titulosAdiados: built.titulosAdiados,
        registro: { acao, contract: contract || null, motivo, parcelas: titulos || [], linkedContract: built.nextPatch ? proximo : null },
      });
      toast.success(
        trancar ? (built.marcado ? 'Trancamento marcado.' : 'Contrato trancado.')
          : mudar ? 'Volta mudada.' : action === 'desfazer' ? 'Trancamento desfeito.' : 'Trancamento desmarcado.'
      );
      onDone && onDone();
    } catch (e) {
      console.error('Erro no trancamento:', e?.code || e?.message || 'erro');
      toast.error('Não foi possível salvar. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const atalhos = comLimiteDeDias && restante > 0
    ? [15, 30, 60].filter((n) => n < restante).concat([restante])
    : [15, 30, 60];
  const diasAgora = plano?.dias ?? null;
  const confirmar = trancar ? (plano?.marcado ? 'Marcar trancamento' : 'Confirmar trancamento')
    : mudar ? 'Mudar a volta' : action === 'desfazer' ? 'Desfazer trancamento' : 'Desmarcar trancamento';
  const vencida = plano?.vencidas?.[0] || null;
  const voltaPrimeiroDia = somarDias(trancaDia && trancaDia > hojeDia ? trancaDia : hojeDia, 1);

  const sub = action === 'desfazer'
    ? `${lead?.name || 'Cliente'} · ${planName} · trancado desde ${ddmmaaaa(diaDoInstante(contract?.pausedAt))}`
    : `${lead?.name || 'Cliente'} · ${planName}${fimDia ? ` · até ${ddmmaaaa(fimDia)}` : ''}`;
  const faixa = action === 'desmarcar' ? faixaDoMarcado(contract) : null;

  return (
    <>
      <Dialog open onOpenChange={handleClose}>
        <DialogContent overlayClassName="z-[210]" className="z-[210] max-w-[560px] gap-0 p-0 block overflow-hidden rounded-2xl border-border">
          <div className="flex items-start gap-3.5 px-6 pt-5 pb-4 border-b border-slate-100 dark:border-white/[0.06]">
            <span className={cn('size-10 flex-none rounded-xl grid place-items-center', cfg.chip)}><Icon size={19} /></span>
            <div className="min-w-0 flex-1">
              <DialogTitle className="font-display text-[18px] font-bold tracking-tight">{cfg.title}</DialogTitle>
              <div className="num text-[12.5px] text-slate-500 dark:text-slate-400 mt-1 truncate">{sub}</div>
            </div>
          </div>

          <div className="px-6 py-5 flex flex-col gap-4 max-h-[calc(100dvh-12rem)] overflow-y-auto">
            {vencida && (
              <div role="alert" className="flex items-start gap-3 rounded-[10px] bg-rose-50 px-3.5 py-3 dark:bg-rose-500/10">
                <div className="min-w-0 flex-1 text-[12.5px] leading-[1.5] text-rose-800 dark:text-rose-200">
                  <p className="font-semibold">{plano.problema}</p>
                  <p className="num mt-0.5">{`${comNomeNaTela(vencida).rotulo || 'Parcela'}, ${brl(vencida.valorCentavos)}, venceu em ${ddmmaaaa(vencida.vencimento)}.`}</p>
                </div>
                {podeReceber && (
                  <button
                    type="button"
                    onClick={() => setReceber(vencida)}
                    className="h-8 flex-none rounded-[9px] bg-card px-3 text-[12.5px] font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100 focus-visible:anel-foco dark:text-rose-200 dark:ring-rose-500/40 dark:hover:bg-rose-500/15"
                  >Receber parcela</button>
                )}
              </div>
            )}

            {(trancar || mudar) && (
              <div className={cn('flex flex-col gap-4', vencida && 'opacity-50')} inert={vencida ? true : undefined}>
                {trancar && (
                  <div>
                    <div className={LABEL}>Motivo</div>
                    <div className="flex flex-wrap gap-1.5">
                      {CONTRACT_PAUSE_REASONS.map((r) => (
                        <button key={r} type="button" aria-pressed={r === reason} onClick={() => setReason(r)} className={cn(CHIP, r === reason ? CHIP_ON : CHIP_OFF)}>{r}</button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className={LABEL}>Volta</div>
                  <div className="inline-flex rounded-[10px] bg-slate-100 p-1 dark:bg-white/[0.06]" role="radiogroup" aria-label="Volta">
                    {[[VOLTA.DATA, 'Com data de volta'], [VOLTA.LIMITE, comLimiteDeDias ? 'Sem data, até o limite' : 'Sem data de volta']].map(([v, rotulo]) => (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={voltaTipo === v}
                        onClick={() => setVoltaTipo(v)}
                        className={cn('h-8 rounded-[8px] px-3 text-[12.5px] font-semibold transition focus-visible:anel-foco', voltaTipo === v ? 'bg-card text-slate-900 shadow-sm dark:text-white' : 'text-slate-500 dark:text-slate-400')}
                      >{rotulo}</button>
                    ))}
                  </div>
                </div>

                <div className="flex items-end gap-3 flex-wrap">
                  {trancar && (
                    <div>
                      <label htmlFor="tranca-dia" className={LABEL}>Tranca em</label>
                      <input id="tranca-dia" type="date" value={trancaDia || ''} onChange={(e) => setTrancaDia(e.target.value)} className={INPUT} />
                    </div>
                  )}
                  {voltaTipo === VOLTA.LIMITE ? (
                    plano?.voltaDia ? (
                      <p className="num pb-1 text-[12.5px] leading-[1.45] text-slate-700 dark:text-slate-200">
                        <span className="font-semibold">{`Volta sozinho em ${ddmmaaaa(plano.voltaDia)}`}</span>,<br />
                        {`quando acabam os ${plural(plano.dias, 'dia', 'dias')} que restam.`}
                      </p>
                    ) : !comLimiteDeDias ? (
                      <p className="pb-1 text-[12.5px] leading-[1.45] text-slate-700 dark:text-slate-200">Fica trancado até alguém reativar.</p>
                    ) : null
                  ) : (
                    <>
                      <div>
                        <label htmlFor="volta-dia" className={LABEL}>Volta em</label>
                        <input
                          id="volta-dia"
                          type="date"
                          value={voltaDia || ''}
                          min={voltaPrimeiroDia || undefined}
                          onChange={(e) => setVoltaDia(e.target.value)}
                          aria-invalid={plano?.acimaDias > 0 || undefined}
                          className={cn(INPUT, plano?.acimaDias > 0 && 'border-rose-400 dark:border-rose-500/70')}
                        />
                      </div>
                      {diasAgora != null && (
                        <div className="num whitespace-nowrap pb-2.5 text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">{plural(diasAgora, 'dia', 'dias')} trancado</div>
                      )}
                    </>
                  )}
                </div>
                {voltaTipo === VOLTA.DATA && trancaDia && (
                  <div className="-mt-2 flex flex-wrap gap-1.5">
                    {atalhos.map((n, i) => {
                      const dia = somarDias(trancaDia, n);
                      const ultimo = comLimiteDeDias && restante > 0 && i === atalhos.length - 1;
                      return (
                        <button key={n} type="button" aria-pressed={voltaDia === dia} onClick={() => setVoltaDia(dia)} className={cn(CHIP, 'h-7 text-[11.5px]', voltaDia === dia ? CHIP_ON : CHIP_OFF)}>
                          {ultimo ? `Até o limite (${plural(n, 'dia', 'dias')})` : plural(n, 'dia', 'dias')}
                        </button>
                      );
                    })}
                  </div>
                )}

                {regra && limiteTexto(regra) && (
                  <div className="rounded-[10px] border border-border px-3.5 py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[12.5px] font-semibold text-slate-800 dark:text-slate-100">{limiteTexto(regra)}</span>
                      {trancar && regra.maxVezes != null && (plano.vezesUsadas || 0) < regra.maxVezes && (
                        <span className="num text-[12px] text-muted-foreground whitespace-nowrap">{`${(plano.vezesUsadas || 0) + 1}ª vez de ${regra.maxVezes}`}</span>
                      )}
                    </div>
                    {comLimiteDeDias && (
                      <div className="mt-2.5">
                        <Regua usados={regra.maxDias - (restante ?? 0)} agora={diasAgora ?? 0} max={regra.maxDias} />
                      </div>
                    )}
                    {!plano.problema && trancar && (restante != null || plano.vezesRestantes != null) && (
                      <p className="mt-2.5 text-[12.5px] text-slate-600 dark:text-slate-300">{depoisTexto(plano)}</p>
                    )}
                  </div>
                )}

                {plano?.problema && !vencida && (
                  <p role="alert" className="rounded-[10px] bg-amber-50 px-3 py-2.5 text-[12.5px] font-semibold leading-[1.5] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">{plano.problema}</p>
                )}
                {pedeMotivoAcima && (
                  <div>
                    <label htmlFor="tranca-motivo-acima" className={LABEL}>Motivo para passar do limite</label>
                    <input
                      id="tranca-motivo-acima"
                      value={motivoAcima}
                      onChange={(e) => setMotivoAcima(e.target.value)}
                      placeholder="Vai para a linha do tempo da ficha."
                      autoComplete="off"
                      maxLength={200}
                      className={TEXTO_CAMPO}
                    />
                  </div>
                )}

                {parcelas.length > 0 && !plano?.problema && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-border px-3 py-2.5">
                    <Checkbox checked={adiar} onCheckedChange={(v) => setAdiar(v === true)} disabled={submitting} className="mt-0.5" />
                    <span className="text-[12.5px] leading-[1.5]">
                      <span className="block font-semibold text-slate-800 dark:text-slate-100">
                        {diasAgora ? `Adiar as parcelas em aberto em ${plural(diasAgora, 'dia', 'dias')}` : 'Adiar as parcelas em aberto até a volta'}
                      </span>
                      <span className="num text-slate-600 dark:text-slate-300">
                        {`Em dia: ${plural(parcelas.length, 'parcela em aberto', 'parcelas em aberto')}, nenhuma vencida. `}
                        {diasAgora
                          ? `A de ${ddmm(parcelas[0].vencimento)} passa para ${ddmm(somarDias(parcelas[0].vencimento, diasAgora))}.`
                          : 'Andam pelos dias que ficar trancado, quando reativar.'}
                      </span>
                    </span>
                  </label>
                )}

                {trancar && (
                  <div>
                    <label htmlFor="tranca-obs" className={LABEL}>Observação <span className="font-medium normal-case tracking-normal text-slate-400">(opcional)</span></label>
                    <textarea
                      id="tranca-obs"
                      rows={1}
                      maxLength={200}
                      value={obs}
                      onChange={(e) => setObs(e.target.value)}
                      placeholder="O que aconteceu, em uma linha."
                      className="w-full rounded-[10px] border border-border bg-card text-[13px] px-3 py-2 outline-none focus:border-brand-400 transition resize-none"
                    />
                  </div>
                )}
              </div>
            )}

            {action === 'desfazer' && (
              <>
                <p className="text-[13px] leading-[1.55] text-slate-700 dark:text-slate-200 text-pretty">
                  Use quando o trancamento foi lançado por engano. Para o cliente que voltou, use o Reativar.
                </p>
                <div>
                  <label htmlFor="tranca-desfazer-motivo" className={LABEL}>Por que desfazer</label>
                  <input
                    id="tranca-desfazer-motivo"
                    value={motivoDesfazer}
                    onChange={(e) => setMotivoDesfazer(e.target.value)}
                    placeholder="Lançado no contrato errado, por exemplo."
                    autoComplete="off"
                    maxLength={200}
                    className={TEXTO_CAMPO}
                  />
                </div>
              </>
            )}
            {faixa && <p className="num text-[13px] leading-[1.55] text-slate-700 dark:text-slate-200">{faixa.texto}</p>}

            {preview && (
              <p className="num text-[12px] leading-[1.5] text-slate-600 dark:text-slate-300 text-pretty rounded-[10px] bg-slate-50 dark:bg-white/[0.03] px-3 py-2.5">{preview}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 px-6 py-3.5 border-t border-slate-100 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => onClose && onClose()}
              disabled={submitting}
              className="h-[38px] px-4 rounded-[10px] text-[13px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white transition disabled:opacity-50"
            >Voltar</button>
            <button
              type="button"
              onClick={gravar}
              disabled={submitting || barrado}
              className="inline-flex items-center gap-2 h-[38px] px-4 rounded-[10px] text-white text-[13px] font-semibold whitespace-nowrap transition bg-brand-600 hover:bg-brand-700 disabled:opacity-50"
            >
              <Icon size={14} />
              {submitting ? cfg.saving : confirmar}
            </button>
          </div>
        </DialogContent>
      </Dialog>
      {receber && (
        <ReceberTitulosModal
          db={db}
          lead={lead}
          appUser={appUser}
          titulo={comNomeNaTela(receber)}
          titulos={(titulos || []).filter((t) => t.status === 'aberto' && t.contratoId === receber.contratoId).map(comNomeNaTela)}
          contrato={(contratos || []).find((c) => c.id === receber.contratoId) || null}
          marcados={plano.vencidas.filter((t) => t.contratoId === receber.contratoId).map((t) => t.id)}
          onClose={() => setReceber(null)}
          onDone={() => setReceber(null)}
        />
      )}
    </>
  );
}

// "Depois deste, restam 40 dias e 1 vez de trancamento."
function depoisTexto(plano) {
  const dias = plano.diasRestantes == null || plano.dias == null ? null : Math.max(0, plano.diasRestantes - plano.dias);
  const vezes = plano.vezesRestantes == null ? null : Math.max(0, plano.vezesRestantes - 1);
  if (plano.voltaTipo === VOLTA.LIMITE && plano.diasRestantes != null) {
    return `Este trancamento pode usar os ${plural(plano.diasRestantes, 'dia', 'dias')} que restam.${vezes === 0 ? ' É a última vez.' : ''}`;
  }
  const partes = [];
  if (dias != null) partes.push(plural(dias, 'dia', 'dias'));
  if (vezes != null) partes.push(vezes === 0 ? 'nenhuma vez' : plural(vezes, 'vez', 'vezes'));
  if (!partes.length) return '';
  return `Depois deste, ${(dias ?? vezes) === 1 ? 'resta' : 'restam'} ${partes.join(' e ')} de trancamento.`;
}

export { TrancamentoModal };
