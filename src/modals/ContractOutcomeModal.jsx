import { useState } from 'react';
import { Ban, PlayCircle } from 'lucide-react';
import {
  CONTRACT_CANCEL_REASONS,
  CONTRACT_STATUS,
  buildContractCancel,
  buildContractResume,
  buildRenewalCancel,
  isRenewalNotStarted
} from '../lib/contracts.js';
import { commitContractPatch } from '../lib/contractsWrites.js';
import { inUseReplacementOf } from '../lib/contractsTab.js';
import { passouDoLimiteNaReativacao, passouDoLimiteTexto } from '../lib/contratosRegras.js';
// Este arquivo tem um ACTIONS próprio (as ações do contrato): o do perfil de
// acesso vem pelo nome do módulo.
import * as acesso from '../lib/acesso.js';
import { calendarDaysBetween, daysBetween, fromDateInputValue, getSafeDateOrNull, toDateInputValue } from '../lib/dates.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { MOMENTOS, OUTRO_PEDE_FRASE, faltaFrase, motivoTexto, opcoesDe } from '../lib/motivos.js';
import { motivoJaDito } from '../lib/coordenacao.js';
import { aulasDoAluno } from '../lib/agenda/aulasGravadas.js';
import { cancelarAulasDoContrato } from '../lib/agenda/agendaWrites.js';
import { somarDias } from '../lib/faltosos/dias.js';
import { cn } from '../lib/utils.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog.jsx';
import { Checkbox } from '../components/ui/checkbox.jsx';
import { fmtBRL } from '../lib/format.js';
import { montarReativacao } from '../lib/trancamento.js';
import { TrancamentoModal } from './TrancamentoModal.jsx';
import { DevolucaoNoCartao } from '../components/financeiro/DevolucaoNoCartao.jsx';
import { useNotasDoLead } from '../hooks/useNotas.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { notasFuturasDoContrato } from '../lib/notaFiscal/notas.js';
import { pedirNota } from '../lib/notaFiscalApi.js';
import { temNotaFiscal } from '../lib/notaFiscalMes.js';
import { DarDiasModal, TransferirContratoModal } from './TransferenciaModal.jsx';
import { ehContratoRecorrente } from '../lib/pay/recorrencia.js';
import { payLigado } from '../lib/pay/link.js';
import { EncerrarRecorrenteModal } from './EncerrarRecorrenteModal.jsx';
import { FimDaRecorrenciaModal } from './FimDaRecorrenciaModal.jsx';

// Desfechos do contrato VIGENTE, ou do contrato em uso quando há renovação
// marcada: cancelar e reativar, com uma data, às vezes um motivo, e a
// consequência escrita antes de confirmar. O trancamento tem janela própria
// (TrancamentoModal), aberta pelo mesmo nome. O Reativar ajusta as parcelas
// adiadas pelo trancamento aos dias parados (montarReativacao).
//
// O que gravar vive em lib/contracts.js; o como, em lib/contractsWrites.js.

const fmtDate = (d) => (d ? d.toLocaleDateString('pt-BR') : '—');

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
  if (props.action === 'darDias') return <DarDiasModal {...props} />;
  return ACOES_DO_TRANCAMENTO.has(props.action) ? <TrancamentoModal {...props} /> : <DesfechoModal {...props} />;
}

function DesfechoModal({ lead, appUser, db, contract, action = 'cancelar', titulos = null, titulosErro = false, onClose, onDone }) {
  const toast = useToast();
  const cfg = ACTIONS[action] || ACTIONS.cancelar;
  const tone = TONE_CLASS[cfg.tone];
  const Icon = cfg.icon;

  const [dateStr, setDateStr] = useState(toDateInputValue(new Date()));
  // Na Gestão o motivo sai da lista única (lib/motivos.js) e já vem o que o
  // aluno disse no Quer cancelar. O Stronilead segue com a lista dele.
  const gestao = hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  const reasons = cfg.reasons && gestao ? opcoesDe('contrato').map((o) => o.label) : cfg.reasons;
  const [dito] = useState(() => (gestao && action === 'cancelar' ? motivoJaDito(lead) : null));
  const [reason, setReason] = useState(dito ? motivoTexto(dito.motivo) : null);
  const [note, setNote] = useState(dito?.frase || '');
  const [submitting, setSubmitting] = useState(false);
  // A renovação desfeita que foi confirmada. Enquanto grava, a escrita local já
  // chega à ficha, que passa ao modal o contrato de volta: sem isto, o título e
  // a prévia virariam os do cancelamento comum até a janela fechar.
  const [sentUndo, setSentUndo] = useState(null);
  // As parcelas em aberto do contrato, congeladas ao confirmar: a escrita
  // local cancela as parcelas na lista antes de a janela fechar.
  const [cancelarParcelas, setCancelarParcelas] = useState(true);
  const [parcelasEnviadas, setParcelasEnviadas] = useState(null);
  const contratoAlvoId = contract ? contract.id : lead?.currentContractId;
  const parcelasAbertas = parcelasEnviadas || (action === 'cancelar' && titulos
    ? titulos.filter((t) => t.contratoId === contratoAlvoId && t.status === 'aberto')
    : []);
  const totalAberto = parcelasAbertas.reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0);

  const when = fromDateInputValue(dateStr);
  const pausedAt = getSafeDateOrNull(contract?.pausedAt);
  const endsAt = getSafeDateOrNull(contract?.endsAt);

  // Cancelar uma renovação que ainda não começou desfaz a renovação: o cliente
  // volta ao contrato que ela renovava (buildRenewalCancel). A data decide: até
  // o dia do início, desfaz; depois dele, é o cancelamento comum.
  const { contratos, planos, financeiro } = useGeneralConfig();
  const previous = contract?.renewedFromId
    ? (contratos || []).find(c => c.id === contract.renewedFromId) || null
    : null;
  // Em que contrato o desfecho age. O último (currentContractId) grava o resumo
  // do lead como sempre; o contrato em uso, com renovação marcada, grava só o
  // bloco "em uso" (role 'inUse' dos construtores de contracts.js), e `next` é
  // a renovação marcada: o cancelamento tira dela a marca de emendada, e o
  // trancamento avisa que ela começa do mesmo jeito. O papel sai do contrato
  // recebido, nunca do resumo do lead.
  const isCurrent = !contract?.id || contract.id === lead?.currentContractId;
  const role = isCurrent ? 'current' : 'inUse';
  // O último contrato cancelado não é renovação marcada: o em uso é desfeito
  // sem aviso de renovação e sem patch ligado (revisão final de 01/10/2026).
  const latest = isCurrent ? null : (contratos || []).find(c => c.id === lead?.currentContractId) || null;
  const next = latest && latest.status !== CONTRACT_STATUS.CANCELADO ? latest : null;
  const nextStart = getSafeDateOrNull(next?.startsAt);
  const renovacao = next?.planName ? `A renovação (Plano ${next.planName})` : 'A renovação';
  // Só o último contrato desfaz renovação: o contrato em uso que é ele mesmo
  // uma renovação, com a data no início dele, é cancelamento comum.
  const undo = sentUndo || (isCurrent && action === 'cancelar' && when && isRenewalNotStarted(contract, previous, when)
    ? buildRenewalCancel({ contract, previous, cancelledAt: when, reason, note: note.trim() || null })
    : null);
  // O plano pago no cartão tem uma nota fiscal marcada para cada repasse, e
  // cancelar o contrato não mexe nelas: o dinheiro continua chegando. Só quem
  // cancela sabe se vai devolver o que falta, e por isso a janela pergunta
  // (Johnny, 22/12/2026). As notas são congeladas ao confirmar, como as parcelas.
  const comNotas = action === 'cancelar' && acesso.isSeller(appUser)
    && hasModule(appUser?.tenantModules, MODULES.FALTOSOS) && temNotaFiscal(financeiro?.notaFiscal);
  const { notas, erro: notasErro } = useNotasDoLead({
    db, leadId: lead?.id ?? null, dono: acesso.donoFiltro(appUser, 'financeiro'), active: comNotas,
  });
  const [devolve, setDevolve] = useState(null);
  const [notasEnviadas, setNotasEnviadas] = useState(null);
  const notasFuturas = notasEnviadas || (comNotas
    ? notasFuturasDoContrato(notas, { contratoId: contratoAlvoId, hoje: hojeEmBrasilia(), ultimoDia: dateStr })
    : []);
  const podeParar = acesso.can(appUser, acesso.ACTIONS.FIN_DESFAZER);
  const lendoNotas = comNotas && notas === null && !notasErro && !notasEnviadas;
  const primeiro = (lead?.name || '').trim().split(/\s+/)[0] || 'o cliente';
  // Decisão do Johnny (01/10/2026): com dois contratos ativos, cancelar um
  // deixa o cliente ativo pelo outro. Cancelando o último contrato (fora o
  // desfazer da renovação), o contrato que continua é o em uso de início
  // mais recente entre os da pessoa (inUseReplacementOf), e o resumo do lead
  // passa para ele (buildContractCancel com `replacement`). Trancar não
  // passa: o Reativar mora no card do contrato trancado.
  const replacement = isCurrent && action === 'cancelar' && !undo
    ? inUseReplacementOf({
      contracts: (contratos || []).filter((c) => c?.leadId === lead?.id),
      excludeId: contract?.id || lead?.currentContractId || null,
      now: new Date()
    })
    : null;

  // Prévia da reativação: quantos dias pararam e para onde o término anda.
  const pausedDays = action === 'reativar' && pausedAt && when
    ? Math.max(0, daysBetween(pausedAt, when) || 0)
    : 0;

  // A data da reativação vai do trancamento até hoje: cada dia vira vigência,
  // e um ano errado no campo daria um ano de contrato (code review de
  // 24/12/2026). A volta futura é o Mudar a volta.
  const hojeStr = toDateInputValue(new Date());
  const trancadoStr = toDateInputValue(pausedAt);
  const dataRecusada = action !== 'reativar' || !when ? null
    : dateStr > hojeStr ? 'A reativação é até hoje. Para marcar uma volta futura, use Mudar a volta.'
      : trancadoStr && dateStr < trancadoStr ? `O contrato está trancado desde ${fmtDate(pausedAt)}. Escolha uma data a partir desse dia.`
        : null;

  // O Reativar nunca bloqueia: quando a pausa passou do limite do contrato,
  // o texto diz quanto.
  const parcelasIlegiveis = action === 'cancelar' && titulosErro && !parcelasEnviadas;
  const barrado = parcelasIlegiveis || lendoNotas;
  const passouNaReativacao = action === 'reativar' ? passouDoLimiteNaReativacao(contract, pausedDays) : 0;

  // Cancelar para um dia que ainda não chegou muda a situação hoje: a tela diz.
  const adiantado = action === 'cancelar' && !undo && when && dateStr > hojeStr
    ? ' A data ainda não chegou, mas o contrato já fica como cancelado a partir de hoje.' : '';

  const preview = (() => {
    if (undo) {
      // O contrato renovado pode já ter vencido, quando a renovação começaria
      // depois de um intervalo. O último dia ainda é dele.
      // Contrato importado pode vir sem nome de plano: a frase sai sem ele.
      const plano = String(undo.leadPatch.currentPlanName || '').trim();
      const fim = undo.leadPatch.currentContractEndsAt;
      if (fim && calendarDaysBetween(undo.contractPatch.cancelledAt, fim) < 0) {
        return `A renovação é desfeita e ${primeiro} volta ao contrato anterior${plano ? ` (${plano})` : ''}, que venceu em ${fmtDate(fim)}.`;
      }
      const detalhe = [plano, fim ? `até ${fmtDate(fim)}` : ''].filter(Boolean).join(', ');
      return `A renovação é desfeita e ${primeiro} volta ao contrato em uso${detalhe ? ` (${detalhe})` : ''}.`;
    }
    if (dataRecusada) return dataRecusada;
    if (action === 'reativar') {
      const novo = buildContractResume({ contract, resumedAt: when || new Date(), role });
      const base = pausedDays > 0
        ? `${pausedDays} ${pausedDays === 1 ? 'dia parado' : 'dias parados'}: o término vai de ${fmtDate(endsAt)} para ${fmtDate(novo.newEndsAt)}.`
        : 'Nenhum dia parado: a vigência segue igual.';
      const limite = passouNaReativacao > 0 ? ` ${passouDoLimiteTexto(passouNaReativacao)}` : '';
      // O fim novo passa do início da renovação: os dois valem juntos nesse trecho.
      const cruza = nextStart && novo.newEndsAt && novo.newEndsAt.getTime() >= nextStart.getTime();
      return cruza ? `${base} ${renovacao} começa em ${fmtDate(nextStart)} do mesmo jeito, e os dois contratos valem juntos até ${fmtDate(novo.newEndsAt)}.${limite}` : `${base}${limite}`;
    }
    if (nextStart) {
      return `O contrato é encerrado${when ? ` em ${fmtDate(when)}` : ''}. ${renovacao} continua marcada para ${fmtDate(nextStart)}, e até lá ${primeiro} fica sem contrato.`;
    }
    if (replacement) {
      // O cliente continua pelo contrato em uso: ativo até o fim dele, ou
      // trancado, sem data, porque o fim do trancado ainda anda.
      const plano = replacement.planName ? `o contrato Plano ${replacement.planName}` : 'o outro contrato';
      const fim = getSafeDateOrNull(replacement.endsAt);
      const continua = replacement.status === CONTRACT_STATUS.TRANCADO
        ? `O cliente continua com ${plano}, que está trancado.`
        : `O cliente continua ativo ${replacement.planName ? `pelo contrato Plano ${replacement.planName}` : 'pelo outro contrato'}${fim ? `, que vale até ${fmtDate(fim)}` : ''}.`;
      return `O contrato é encerrado${when ? ` em ${fmtDate(when)}` : ''}. ${continua}`;
    }
    return `O contrato é encerrado${when ? ` em ${fmtDate(when)}` : ''} e ${primeiro} passa a contar como inativo. O histórico fica registrado.`;
  })();

  // O texto da prévia, com o aviso da data adiantada no fim.
  const previaTexto = `${preview}${adiantado}`;

  const handleClose = (open) => { if (!open && !submitting) onClose && onClose(); };

  const handleConfirm = async () => {
    if (!when) { toast.warning('Informe a data.'); return; }
    if (dataRecusada) { toast.warning(dataRecusada); return; }
    if (reasons && !reason) { toast.warning('Escolha o motivo.'); return; }
    if (gestao && action === 'cancelar' && faltaFrase(reason, note)) { toast.warning(OUTRO_PEDE_FRASE); return; }
    if (barrado) return;
    if (notasFuturas.length && podeParar && devolve === null) { toast.warning('Responda se vai devolver o que falta no cartão.'); return; }

    setSubmitting(true);
    if (undo) setSentUndo(undo);
    setParcelasEnviadas(parcelasAbertas);
    setNotasEnviadas(notasFuturas);
    try {
      const planName = contract?.planName || lead?.currentPlanName;
      const built = undo || (action === 'cancelar'
        ? buildContractCancel({ planName, cancelledAt: when, reason, note: note.trim() || null, role, contract, next, replacement })
        : montarReativacao({
            contrato: contract, lead, quando: when, role, titulos: titulos || [],
            ajustarParcelas: Boolean(titulos) && acesso.can(appUser, acesso.ACTIONS.FIN_VENCIMENTO),
          }));

      // O contrato gravado é o recebido; só sem ele vale o último do resumo. O
      // contrato ligado do batch: desfeita a renovação que encurtou o contrato
      // renovado, o fim de antes volta a ele; cancelado o contrato em uso, a
      // renovação marcada perde a marca de emendada (nextPatch).
      // O quanto a pausa passou do limite vai depois do texto de sempre: o contractEventOf lê o plano até o " — " e não muda.
      const passouAoReativar = action === 'reativar' && !undo ? passouDoLimiteNaReativacao(contract, built.pausedDays) : 0;
      const limiteTexto = passouAoReativar > 0 ? ` ${passouDoLimiteTexto(passouAoReativar)}` : '';
      await commitContractPatch({
        db,
        lead,
        appUser,
        contractId: contract ? contract.id : lead?.currentContractId,
        contractPatch: built.contractPatch,
        leadPatch: built.leadPatch,
        interactionText: `${built.interactionText}${limiteTexto}`,
        linkedContractId: undo?.previousPatch ? previous.id : (built.nextPatch ? next.id : null),
        linkedContractPatch: undo?.previousPatch || built.nextPatch || null,
        titulosCancelados: action === 'cancelar' && cancelarParcelas ? parcelasAbertas.map((t) => t.id) : [],
        titulosAdiados: built.titulosAdiados || [],
        registro: {
          acao: undo ? 'cancelarRenovacao' : action,
          contract: contract || null,
          linkedContract: undo?.previousPatch ? previous : (built.nextPatch ? next : null),
          motivo: action === 'reativar' && !undo ? (passouAoReativar > 0 ? passouDoLimiteTexto(passouAoReativar) : null)
            : [reason, note.trim() || null, limiteTexto.trim() || null].filter(Boolean).join(' · ') || null,
          parcelas: action === 'reativar' ? (titulos || []) : parcelasAbertas
        }
      });

      toast.success(
        undo ? 'Renovação cancelada.'
          : action === 'cancelar' ? 'Contrato cancelado.'
              : 'Contrato reativado.'
      );
      // O contrato já está cancelado: a falha das notas só avisa.
      if (notasFuturas.length && podeParar && devolve) {
        try {
          const { paradas } = await pedirNota('nota-parar-contrato', { contratoId: contratoAlvoId });
          if (paradas) toast.success(paradas === 1 ? '1 nota fiscal futura não vai mais sair.' : `${paradas} notas fiscais futuras não vão mais sair.`);
        } catch (e) {
          console.error('Notas depois do cancelamento do contrato:', e?.codigo || 'erro');
          toast.warning('O contrato foi cancelado, mas as notas fiscais futuras continuam marcadas. Pare cada uma em Financeiro, Notas fiscais.');
        }
      }
      // A cascata da Agenda (PR 3 das Agendas, decisão 24): as aulas marcadas
      // depois do fim liberam a vaga, sem crédito. Desfazer a renovação não
      // entra, porque o contrato anterior volta e a leitura acerta sozinha.
      if (action === 'cancelar' && !undo && hasModule(appUser?.tenantModules, MODULES.FALTOSOS)) {
        // O contrato já está cancelado: a falha da Agenda só avisa, nunca desfaz.
        try {
          const contratoId = contract ? contract.id : lead?.currentContractId;
          const doAluno = (contratos || []).filter((c) => c?.leadId === lead?.id);
          const base = contract || doAluno.find((c) => c.id === contratoId);
          if (base) {
            const aPartirDe = somarDias(dateStr, 1);
            const aulas = await aulasDoAluno({ db, leadId: lead.id });
            const chaves = aulas.filter((a) => a.dia >= aPartirDe && (a.status ?? 'aberta') === 'aberta').map((a) => a.id);
            if (chaves.length) {
              await cancelarAulasDoContrato({
                db, appUser, leadId: lead.id, chaves, aPartirDe, agora: new Date(), planos,
                contratoCancelado: { ...base, ...built.contractPatch },
                contratosQueFicam: doAluno.filter((c) => c.id !== contratoId),
              });
            }
          }
        } catch (e) {
          // Sem nome de aluno: só o código do erro.
          console.error('Agenda depois do cancelamento do contrato:', e?.code || e?.message || 'erro');
          toast.warning('O contrato foi cancelado, mas as aulas marcadas depois do fim continuam na Agenda. Cancele pela aba Frequência da ficha.');
        }
      }
      onDone && onDone();
    } catch (e) {
      console.error('Erro no desfecho do contrato:', e);
      toast.error('Não foi possível salvar. Tente novamente.');
      setSentUndo(null);
      setParcelasEnviadas(null);
      setNotasEnviadas(null);
    } finally {
      setSubmitting(false);
    }
  };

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
              <div className={gestao ? 'mb-2 text-[13px] font-semibold text-ink-950 dark:text-white' : 'text-[9.5px] font-bold uppercase tracking-[.08em] text-slate-500 dark:text-slate-400 mb-2'}>
                {gestao ? MOMENTOS.contrato.pergunta : 'Motivo'}
              </div>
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
                Observação {gestao && reason === 'Outro'
                  ? <span className="font-medium normal-case tracking-normal text-slate-500">(obrigatória no Outro)</span>
                  : <span className="font-medium normal-case tracking-normal text-slate-400">(opcional)</span>}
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

          {lendoNotas && <p role="status" className="text-[12.5px] text-muted-foreground">Conferindo as notas fiscais deste contrato…</p>}
          {comNotas && notasErro && (
            <p role="status" className="rounded-[10px] bg-amber-50 px-3 py-2.5 text-[12.5px] leading-[1.5] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              Não deu para ler as notas fiscais. Se você devolver dinheiro no cartão, pare as notas futuras em Financeiro, Notas fiscais.
            </p>
          )}
          {notasFuturas.length > 0 && (
            <DevolucaoNoCartao notas={notasFuturas} valor={devolve} onChange={setDevolve} podeParar={podeParar} disabled={submitting} />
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
