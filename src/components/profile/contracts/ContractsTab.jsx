// A aba Contratos da ficha: a linha do tempo, o card do contrato em destaque,
// a faixa do próximo contrato e o Histórico em tabela. Quem é o destaque e o
// próximo, os fatos e a geometria vêm de lib/contractsTab.js; aqui só há tela.
// As ações recebem o CONTRATO em que agem, porque com renovação marcada o
// card é o contrato em uso, e não o último.
// Mockup: docs/superpowers/specs/mockups/2026-09-30-aba-contratos-em-uso.html
import { Ban, FileText, Ticket, UserPlus } from 'lucide-react';
import { CONTRACT_STATUS, CONTRACT_STATUS_LABEL, isRenewalNotStarted } from '../../../lib/contracts.js';
import { contractFactsOf, contractHeroOf, contractTimelineOf, heroActionsOf, heroCountdownOf, joinTextOf } from '../../../lib/contractsTab.js';
import { HISTORY_STATUS } from '../../../lib/contractHistory.js';
import { contractVigencia, missedCheckpointsLabel, vigenciaRefDate } from '../../../lib/renewal.js';
import { getSafeDateOrNull, toDateInputValue } from '../../../lib/dates.js';
import { activeFreepassesOf } from '../../../lib/visitante.js';
import { fmtBRL } from '../../../lib/format.js';
import { cn } from '../../../lib/utils.js';
import { Btn } from '../../ui/Btn.jsx';
import { CONTRACT_TONE } from './tone.js';
import { FreepassCard } from './FreepassCard.jsx';
import { ContractTimeline } from './ContractTimeline.jsx';
import { ContractHeroCard } from './ContractHeroCard.jsx';
import { AssinaturaDialog } from './AssinaturaDialog.jsx';
import { useState } from 'react';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { regraDeAssinatura, seloDaAssinatura } from '../../../lib/contratoModelos/assinatura.js';
import { NextContractStrip } from './NextContractStrip.jsx';
import { ContractHistoryTable } from './ContractHistoryTable.jsx';
import { avisoDoTrancado, regraDoContrato, trancamentoDisponivel } from '../../../lib/contratosRegras.js';
import { contagemDaVolta, faixaDoMarcado } from '../../../lib/trancamento.js';

const fmtDia = (d) => (d ? d.toLocaleDateString('pt-BR') : '—');

// Lead ou cliente sem contrato vigente. O lead lança o freepass aqui e se
// matricula pelo Marcar venda do cabeçalho (spec 2026-11-26). O cliente sem
// contrato não tem Marcar venda, então continua com Matricular agora.
function EmptyState({ firstName, isReadOnly, loading, onEnroll, isClient, freepassOn, canFreepass, onLaunchFreepass, lost, experimenting }) {
  const freepass = freepassOn && !isClient;
  return (
    <section className="rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.1] bg-card p-8 text-center">
      <div className="size-[46px] rounded-[14px] grid place-items-center mx-auto mb-3 bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300"><FileText size={20} /></div>
      <h3 className="font-display text-[16px] font-bold tracking-tight">Ainda não é cliente</h3>
      <p className="text-[12.5px] leading-[1.5] text-muted-foreground mt-1.5 max-w-[320px] mx-auto text-pretty">
        {freepass && lost
          ? `${firstName} está em Perda. Reative o lead no alto da ficha para lançar o freepass.`
          : freepass && experimenting
          ? `${firstName} está experimentando a academia. A matrícula é pelo Marcar venda, no alto da ficha.`
          : freepass
          ? `Quando ${firstName} aceitar experimentar a academia, lance o freepass aqui. A matrícula é pelo Marcar venda, no alto da ficha.`
          : `Quando ${firstName} fechar, registre plano, valor e vigência. A renovação passa a ser acompanhada por aqui.`}
      </p>
      {!isReadOnly && (
        <div className="mt-4 flex items-center justify-center">
          {freepass
            ? canFreepass && !lost && (experimenting
              ? <Btn kind="secondary" icon={<Ticket size={15} />} onClick={onLaunchFreepass} disabled={loading}>Lançar outro freepass</Btn>
              : <Btn kind="visit" icon={<Ticket size={15} />} onClick={onLaunchFreepass} disabled={loading}>Lançar freepass</Btn>)
            : onEnroll && <Btn kind="enroll" icon={<UserPlus size={15} />} onClick={onEnroll} disabled={loading}>Matricular agora</Btn>}
        </div>
      )}
    </section>
  );
}

// Vencido ou cancelado, sem próximo: o card encolhe e a ação vira nova matrícula.
function ClosedCard({ hero, facts, status, vigencia, isReadOnly, loading, freepassesLoading, onEnroll, canFreepass, onLaunchFreepass }) {
  const cancelled = status === CONTRACT_STATUS.CANCELADO;
  const transferido = cancelled && Boolean(hero?.transferidoPara);
  const tone = CONTRACT_TONE[transferido ? HISTORY_STATUS.TRANSFERIDO : status];
  const pct = vigencia ? vigencia.elapsedPct : 100;
  return (
    <section className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
      <div className="flex items-start gap-3.5 px-5 pt-[18px] pb-4">
        <span className={cn('size-[38px] flex-none rounded-xl grid place-items-center', tone.block, tone.fg)}>
          {cancelled ? <Ban size={17} /> : <FileText size={17} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-display text-[17px] font-bold tracking-tight">{facts.planName || 'Plano'}</h3>
            <span className={cn('inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap', tone.block, tone.fg)}>
              {transferido ? 'Transferido' : CONTRACT_STATUS_LABEL[status]}
            </span>
          </div>
          <div className="num text-[12.5px] text-muted-foreground mt-1">
            {transferido
              ? `Transferido${hero.transferidoPara.leadNome ? ` para ${hero.transferidoPara.leadNome}` : ''}${facts.cancelledAt ? ` em ${fmtDia(facts.cancelledAt)}` : ''}${Number.isInteger(hero.transferidoPara.dias) ? ` · ${hero.transferidoPara.dias} ${hero.transferidoPara.dias === 1 ? 'dia' : 'dias'}` : ''}`
              : cancelled
              ? `Cancelado${facts.cancelledAt ? ` em ${fmtDia(facts.cancelledAt)}` : ''}${facts.cancelReason ? ` · ${facts.cancelReason}` : ''}`
              : `Venceu há ${Math.abs(vigencia?.daysLeft ?? 0)} dias · ${fmtDia(getSafeDateOrNull(hero.endsAt))}`}
          </div>
        </div>
        <span className={cn('num flex-none font-display text-[19px] font-bold text-muted-foreground', cancelled && !transferido && 'line-through')}>
          {facts.value != null ? fmtBRL(facts.value) : '—'}
        </span>
      </div>
      <div className="flex h-1 bg-slate-100 dark:bg-white/[0.06]">
        <span className={cn('h-full', cancelled && !transferido ? 'bg-rose-500' : 'bg-slate-300 dark:bg-slate-600')} style={{ width: `${pct}%` }}></span>
      </div>
      <div className="flex items-center gap-2 flex-wrap px-5 py-3 bg-slate-50 dark:bg-white/[0.03]">
        {!isReadOnly && onEnroll && <Btn kind="enroll" icon={<UserPlus size={14} />} onClick={onEnroll} disabled={loading}>Nova matrícula</Btn>}
        {!isReadOnly && canFreepass && <Btn kind="visit" icon={<Ticket size={14} />} onClick={onLaunchFreepass} disabled={loading || freepassesLoading}>Lançar freepass</Btn>}
        <span className="text-[12.5px] text-muted-foreground">
          {transferido ? 'Os dias que restavam foram para outra pessoa.' : cancelled ? `Interrompido a ${pct}% da vigência.` : 'O cliente conta como inativo até renovar.'}
        </span>
      </div>
    </section>
  );
}

export function ContractsTab({
  lead, leadContracts, firstName, isReadOnly, loading, contractThresholdDays, renewalCheckpoints,
  onEnroll, onRenew, onEditContract, onContractAction, onActivate, pode = {},
  isClient, freepasses = [], freepassesLoading = false, freepassOn = false, canFreepass = false, onLaunchFreepass, onEndFreepass,
  leadAulas = [], canSchedule = false, onRemarcarAula, onAgendarAula, db = null, appUser = null
}) {
  const now = new Date();
  const { planos } = useGeneralConfig();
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
  const timeline = contractTimelineOf({
    contracts: leadContracts,
    heroId: hasContract && !closed ? hero.id : null,
    nextId: next?.id || null,
    now,
    checkpoints: renewalCheckpoints,
    handled: lead.renewalHandledCheckpoints
  });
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
  const assinatura = hasContract && !closed ? assinaturaDo(hero) : null;
  // A renovação que ainda não começou também tem contrato para assinar: sem o
  // selo na faixa, o envio só aparecia quando ela começasse.
  const assinaturaDoProximo = next ? assinaturaDo(next) : null;
  const assinaturaAberta = [assinatura, assinaturaDoProximo].find((a) => a && a.contrato.id === assinaturaDe) || null;
  const missed = !next && status !== CONTRACT_STATUS.AGENDADO && status !== CONTRACT_STATUS.TRANCADO
    ? missedCheckpointsLabel(vigencia?.missedCount)
    : null;

  return (
    <div className="flex flex-col gap-4">
      <ContractTimeline timeline={timeline} />
      {running.map(fp => (
        <FreepassCard
          key={fp.id} freepass={fp} now={now} canFreepass={canFreepass && !isReadOnly} loading={loading} onEnd={onEndFreepass}
          aulas={leadAulas.filter((r) => r.freepassId === fp.id)} canSchedule={canSchedule} onRemarcar={onRemarcarAula} onAgendar={onAgendarAula}
        />
      ))}
      {!hasContract ? (
        <EmptyState freepassOn={freepassOn} firstName={firstName} isReadOnly={isReadOnly} loading={loading || freepassesLoading} lost={lead.status === 'Perda'} experimenting={running.length > 0} onEnroll={pode.vender === false ? null : onEnroll} isClient={isClient} canFreepass={canFreepass} onLaunchFreepass={onLaunchFreepass} />
      ) : closed ? (
        <ClosedCard hero={hero} facts={heroFacts} status={status} vigencia={vigencia} isReadOnly={isReadOnly} loading={loading} freepassesLoading={freepassesLoading} onEnroll={pode.vender === false ? null : onEnroll} canFreepass={freepassOn && canFreepass} onLaunchFreepass={onLaunchFreepass} />
      ) : (
        <ContractHeroCard
          lead={lead}
          hero={hero}
          status={heroStatus}
          hasNext={likeNext}
          countdown={(heroStatus === CONTRACT_STATUS.TRANCADO && contagemDaVolta(hero, toDateInputValue(now)))
            || heroCountdownOf({ contract: hero, status: heroStatus, hasNext: likeNext, now })}
          facts={heroFacts}
          missed={missed}
          actions={heroActionsOf({ status: heroStatus, hasNext: likeNext, podeTrancar: regraDoContrato(hero).permite, marcado: Boolean(faixaDoMarcado(hero)), pode, trancamento: freepassOn })}
          aviso={freepassOn && heroStatus === CONTRACT_STATUS.TRANCADO ? avisoDoTrancado(trancamentoDisponivel(hero, now)) : null}
          marcado={heroStatus !== CONTRACT_STATUS.TRANCADO ? faixaDoMarcado(hero) : null}
          podeDesmarcar={pode.trancar !== false}
          isReadOnly={isReadOnly}
          loading={loading}
          onRenew={onRenew}
          onEditContract={onEditContract}
          onContractAction={onContractAction}
          onActivate={onActivate}
          assinatura={assinatura}
        />
      )}
      {assinaturaAberta && (
        <AssinaturaDialog
          key={assinaturaAberta.contrato.id}
          db={db}
          appUser={appUser}
          contrato={assinaturaAberta.contrato}
          modeloId={assinaturaAberta.modeloId}
          temModelo={Boolean(assinaturaAberta.modeloId)}
          podeMandar={!isReadOnly && pode.vender !== false}
          onClose={() => setAssinaturaDe(null)}
        />
      )}
      {next && (
        <NextContractStrip
          next={next}
          facts={contractFactsOf(next, leadContracts, now, contractThresholdDays)}
          joinText={joinTextOf(join)}
          now={now}
          canUndo={isRenewalNotStarted(next, linked, now)}
          pode={pode}
          isReadOnly={isReadOnly}
          loading={loading}
          onActivate={onActivate}
          onEditContract={onEditContract}
          onContractAction={onContractAction}
          assinatura={assinaturaDoProximo}
        />
      )}
      <ContractHistoryTable rows={rows} firstName={firstName} hasContract={hasContract} trancamento={freepassOn} />
    </div>
  );
}
