import { useState } from 'react';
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
import * as acesso from '../lib/acesso.js';
import { calendarDaysBetween, daysBetween, fromDateInputValue, getSafeDateOrNull, toDateInputValue } from '../lib/dates.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { OUTRO_PEDE_FRASE, faltaFrase, motivoTexto, opcoesDe } from '../lib/motivos.js';
import { motivoJaDito } from '../lib/coordenacao.js';
import { aulasDoAluno } from '../lib/agenda/aulasGravadas.js';
import { cancelarAulasDoContrato } from '../lib/agenda/agendaWrites.js';
import { somarDias } from '../lib/faltosos/dias.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { montarReativacao } from '../lib/trancamento.js';
import { avisoDoProximo, moverProximo, proximoDoContrato } from '../lib/proximoDoTrancado.js';
import { useNotasDoLead } from './useNotas.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { notasFuturasDoContrato } from '../lib/notaFiscal/notas.js';
import { pedirNota } from '../lib/notaFiscalApi.js';
import { temNotaFiscal } from '../lib/notaFiscalMes.js';

// As regras de cancelar, reativar e cancelar a renovação, uma vez só para as
// duas janelas: a do Stronilead (ContractOutcomeModal) e a da Gestão
// (DesfechoGestao). O que gravar vive em lib/contracts.js; o como, em
// lib/contractsWrites.js.

export const fmtDate = (d) => (d ? d.toLocaleDateString('pt-BR') : '—');

export function useDesfecho({ lead, appUser, db, contract, action = 'cancelar', titulos = null, titulosErro = false, onDone }) {
  const toast = useToast();

  const [dateStr, setDateStr] = useState(toDateInputValue(new Date()));
  // Na Gestão o motivo sai da lista única (lib/motivos.js) e já vem o que o
  // aluno disse no Quer cancelar. O Stronilead segue com a lista dele.
  const gestao = hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  const reasons = action !== 'cancelar' ? null : gestao ? opcoesDe('contrato').map((o) => o.label) : CONTRACT_CANCEL_REASONS;
  const [dito] = useState(() => (gestao && action === 'cancelar' ? motivoJaDito(lead) : null));
  const [reason, setReason] = useState(dito ? motivoTexto(dito.motivo) : null);
  const [note, setNote] = useState(dito?.frase || '');
  const [submitting, setSubmitting] = useState(false);
  // A falha ao gravar: a janela da Gestão a mostra nela mesma, e a do Stronilead
  // avisa no alto da tela.
  const [erro, setErro] = useState(null);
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
  // a renovação marcada: o cancelamento tira dela a marca de emendada. O papel
  // sai do contrato recebido, nunca do resumo do lead.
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

  // Reativar acerta o início do próximo contrato pelo fim novo deste
  // (lib/proximoDoTrancado.js). As parcelas do próximo não mudam.
  const proximo = action === 'reativar' ? proximoDoContrato({ contratos, contrato: contract }) : null;
  const ligado = action === 'reativar' ? proximo : next;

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

  // Para onde o término anda, e o que mais a pessoa precisa saber da volta.
  const reativacao = action === 'reativar' ? buildContractResume({ contract, resumedAt: when || new Date(), role }) : null;
  const novoFim = reativacao?.newEndsAt || null;
  const movido = action === 'reativar'
    ? moverProximo({ contrato: contract, proximo, lead, fimPrevistoDia: toDateInputValue(novoFim) }) : null;
  const avisosDaVolta = action !== 'reativar' ? [] : [
    avisoDoProximo(movido).trim() || null,
    passouNaReativacao > 0 ? passouDoLimiteTexto(passouNaReativacao) : null,
  ].filter(Boolean);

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
      const novo = reativacao;
      const base = pausedDays > 0
        ? `${pausedDays} ${pausedDays === 1 ? 'dia parado' : 'dias parados'}: o término vai de ${fmtDate(endsAt)} para ${fmtDate(novo.newEndsAt)}.`
        : 'Nenhum dia parado: a vigência segue igual.';
      return [base, ...avisosDaVolta].join(' ');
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

  const handleConfirm = async () => {
    if (!when) { toast.warning('Informe a data.'); return; }
    if (dataRecusada) { toast.warning(dataRecusada); return; }
    if (reasons && !reason) { toast.warning('Escolha o motivo.'); return; }
    if (gestao && action === 'cancelar' && faltaFrase(reason, note)) { toast.warning(OUTRO_PEDE_FRASE); return; }
    if (barrado) return;
    if (notasFuturas.length && podeParar && devolve === null) { toast.warning('Responda se vai devolver o que falta no cartão.'); return; }

    setErro(null);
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
            proximo,
          }));

      // O contrato gravado é o recebido; só sem ele vale o último do resumo. O
      // contrato ligado do batch: desfeita a renovação que encurtou o contrato
      // renovado, o fim de antes volta a ele; cancelado o contrato em uso, a
      // renovação marcada perde a marca de emendada; reativado o trancado, o
      // próximo muda de data (nextPatch, nos dois).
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
        linkedContractId: undo?.previousPatch ? previous.id : (built.nextPatch ? ligado.id : null),
        linkedContractPatch: undo?.previousPatch || built.nextPatch || null,
        titulosCancelados: action === 'cancelar' && cancelarParcelas ? parcelasAbertas.map((t) => t.id) : [],
        titulosAdiados: built.titulosAdiados || [],
        registro: {
          acao: undo ? 'cancelarRenovacao' : action,
          contract: contract || null,
          linkedContract: undo?.previousPatch ? previous : (built.nextPatch ? ligado : null),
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
      if (gestao) setErro('Não foi possível salvar. Tente novamente.');
      else toast.error('Não foi possível salvar. Tente novamente.');
      setSentUndo(null);
      setParcelasEnviadas(null);
      setNotasEnviadas(null);
    } finally {
      setSubmitting(false);
    }
  };

  return {
    dateStr,
    setDateStr,
    gestao,
    reasons,
    dito,
    reason,
    setReason,
    note,
    setNote,
    submitting,
    erro,
    cancelarParcelas,
    setCancelarParcelas,
    parcelasAbertas,
    totalAberto,
    when,
    pausedAt,
    endsAt,
    inicio: getSafeDateOrNull(contract?.startsAt),
    previous,
    next,
    nextStart,
    renovacao,
    undo,
    replacement,
    comNotas,
    notasErro,
    lendoNotas,
    notasFuturas,
    podeParar,
    devolve,
    setDevolve,
    primeiro,
    pausedDays,
    hojeStr,
    trancadoStr,
    dataRecusada,
    parcelasIlegiveis,
    barrado,
    passouNaReativacao,
    adiantado,
    previaTexto,
    novoFim,
    adiadasVoltam: action === 'reativar' && Boolean(titulos && contract?.adiamento) && acesso.can(appUser, acesso.ACTIONS.FIN_VENCIMENTO),
    avisosDaVolta,
    handleConfirm,
  };
}
