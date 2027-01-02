// As regras da aba Contratos da ficha, divididas entre a aba do Stronilead
// (ContractsTab) e a da STRONIX Gestão (ContratosDaFicha): qual contrato é o
// destaque, o próximo, os anteriores, os fatos de cada um, as ações que cabem e
// o contrato para assinar. As telas só desenham. Mexeu numa regra, ela muda nas
// duas.
import { useState } from 'react';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { CONTRACT_STATUS, isRenewalNotStarted } from '../lib/contracts.js';
import { contractFactsOf, contractHeroOf, heroActionsOf, heroCountdownOf, joinTextOf } from '../lib/contractsTab.js';
import { modalidadesNaFicha, pagamentoDoContrato, trancamentoDoContrato } from '../lib/contratoNaFicha.js';
import { regraDeAssinatura, seloDaAssinatura } from '../lib/contratoModelos/assinatura.js';
import { avisoDoTrancado, regraDoContrato, trancamentoDisponivel } from '../lib/contratosRegras.js';
import { getSafeDateOrNull, toDateInputValue } from '../lib/dates.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { faixaDoEncerramento } from '../lib/pay/recorrencia.js';
import { contractVigencia, missedCheckpointsLabel, vigenciaRefDate } from '../lib/renewal.js';
import { contagemDaVolta, faixaDoMarcado } from '../lib/trancamento.js';
import { activeFreepassesOf } from '../lib/visitante.js';

export function useContratosDaFicha({
  lead, leadContracts, contractThresholdDays, renewalCheckpoints, pode = {}, isReadOnly = false,
  freepasses = [], freepassOn = false, titulos = null,
}) {
  const now = new Date();
  const { planos, modalities } = useGeneralConfig();
  // O id do contrato com a janela Assinatura aberta (o em uso ou o próximo).
  const [assinaturaDe, setAssinaturaDe] = useState(null);
  // Sem o módulo Stronix 2.0 a aba ignora freepass por inteiro.
  const running = freepassOn ? activeFreepassesOf(lead, freepasses, now) : [];
  // A aba lê o CONTRATO, não as marcas de cliente: quando as marcas estavam
  // erradas, a aba dizia "Ainda não é cliente" com o contrato gravado.
  // Com próximo contrato, o destaque é o contrato em uso, e no último dia dele
  // o card continua o em uso, com Trancar e Cancelar; o card fechado, com Nova
  // matrícula, gravaria um segundo contrato. O destaque que não é o último
  // contrato age como se tivesse próximo: só Trancar ou Reativar e Cancelar.
  // Renovar e Corrigir são do último contrato, e aqui reescreveriam o resumo do
  // lead com os dados de outro (revisão final de 01/10/2026). A conta mora em
  // contractHeroOf, que o cabeçalho da ficha também usa.
  const { hero, next, history, join, hasContract, status, likeNext, closed, heroStatus } =
    contractHeroOf({ lead, contracts: leadContracts, now, thresholdDays: contractThresholdDays });
  const heroFacts = hasContract ? contractFactsOf(hero, leadContracts, now, contractThresholdDays) : null;
  // A régua do destaque, congelada no trancamento e no cancelamento
  // (vigenciaRefDate): dá os dias e os marcos que passaram sem contato.
  const vigencia = hasContract
    ? contractVigencia({
      startsAt: heroFacts.start, endsAt: hero.endsAt, checkpoints: renewalCheckpoints,
      handled: lead.renewalHandledCheckpoints, now: vigenciaRefDate(hero, now)
    })
    : null;
  const rows = history.map((c) => contractFactsOf(c, leadContracts, now, contractThresholdDays));
  // "Cancelar renovação" só quando o desfazer existe (isRenewalNotStarted):
  // com o contrato renovado cancelado, é o cancelamento comum.
  const linked = next?.renewedFromId ? leadContracts.find((c) => c.id === next.renewedFromId) || null : null;
  // O aviso dos marcos some com próximo (o cliente já renovou), no agendado e
  // no trancado, como antes.
  // O contrato para assinar (modelos de contrato, etapa 2), só na Gestão: o
  // selo ao lado do #id e a janela "Assinatura" das opções.
  const assinaturaDo = (contrato) => {
    if (!freepassOn || !contrato) return null;
    const modeloId = regraDeAssinatura((planos || []).find((p) => p.id === contrato.planId) || null).modeloId;
    if (!contrato.assinatura && !modeloId) return null;
    return {
      contrato,
      modeloId,
      selo: seloDaAssinatura(contrato.assinatura, (v) => getSafeDateOrNull(v)?.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) || '', contrato),
      onAbrir: () => setAssinaturaDe(contrato.id),
    };
  };
  // O fechado só mostra a assinatura que já houve: não há mais o que enviar.
  const assinatura = hasContract && (!closed || hero.assinatura) ? assinaturaDo(hero) : null;
  // A renovação que ainda não começou também tem contrato para assinar: sem o
  // selo na faixa, o envio só aparecia quando ela começasse.
  const assinaturaDoProximo = next ? assinaturaDo(next) : null;
  const assinaturaAberta = [assinatura, assinaturaDoProximo].find((a) => a && a.contrato.id === assinaturaDe) || null;
  const missed = !next && !closed && status !== CONTRACT_STATUS.AGENDADO && status !== CONTRACT_STATUS.TRANCADO
    ? missedCheckpointsLabel(vigencia?.missedCount)
    : null;

  const trancado = heroStatus === CONTRACT_STATUS.TRANCADO;
  return {
    now, running, hasContract,
    destaque: hasContract ? {
      hero, status: heroStatus, hasNext: likeNext, closed, vigencia, facts: heroFacts, missed, assinatura,
      modalidades: modalidadesNaFicha(hero, { planos, modalities, comAgenda: freepassOn }),
      pagamento: pagamentoDoContrato(titulos, hero.id, hojeEmBrasilia()),
      trancamento: freepassOn ? trancamentoDoContrato(trancamentoDisponivel(hero, now), { fechado: closed }) : null,
      countdown: (trancado && contagemDaVolta(hero, toDateInputValue(now)))
        || heroCountdownOf({ contract: hero, status: heroStatus, hasNext: likeNext, now }),
      actions: heroActionsOf({ status: heroStatus, hasNext: likeNext, podeTrancar: regraDoContrato(hero).permite, marcado: Boolean(faixaDoMarcado(hero)), encerra: Boolean(faixaDoEncerramento(hero)), pode, trancamento: freepassOn }),
      aviso: freepassOn && trancado ? avisoDoTrancado(trancamentoDisponivel(hero, now)) : null,
      marcado: trancado ? null : faixaDoMarcado(hero),
      podeDesmarcar: pode.trancar !== false,
      encerra: faixaDoEncerramento(hero),
      podeDesfazerFim: pode.cancelar !== false,
    } : null,
    proximo: next ? {
      next, assinatura: assinaturaDoProximo, joinText: joinTextOf(join),
      facts: contractFactsOf(next, leadContracts, now, contractThresholdDays),
      canUndo: isRenewalNotStarted(next, linked, now),
    } : null,
    rows,
    // A janela Assinatura do contrato em uso ou do próximo, quando aberta.
    assinaturaAberta: assinaturaAberta && {
      contrato: assinaturaAberta.contrato,
      modeloId: assinaturaAberta.modeloId,
      temModelo: Boolean(assinaturaAberta.modeloId),
      podeMandar: !isReadOnly && !closed && pode.vender !== false,
      onClose: () => setAssinaturaDe(null),
    },
  };
}
