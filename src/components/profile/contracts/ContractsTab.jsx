// A aba Contratos da ficha: o card do contrato em destaque, a faixa do próximo
// contrato e os contratos anteriores. As regras moram no useContratosDaFicha,
// as mesmas da aba da STRONIX Gestão; aqui só há tela.
// As ações recebem o CONTRATO em que agem, porque com renovação marcada o
// card é o contrato em uso, e não o último.
// Mockup: https://claude.ai/artifact/EzfAKu1K39Brn5NbpNb5Sa (opção B, 24/12/2026)
import { FileText, Ticket, UserPlus } from 'lucide-react';
import { useContratosDaFicha } from '../../../hooks/useContratosDaFicha.js';
import { Btn } from '../../ui/Btn.jsx';
import { FreepassCard } from './FreepassCard.jsx';
import { ContractHeroCard } from './ContractHeroCard.jsx';
import { AssinaturaDialog } from './AssinaturaDialog.jsx';
import { NextContractStrip } from './NextContractStrip.jsx';
import { ContratosAnteriores } from './ContratosAnteriores.jsx';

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

export function ContractsTab({
  lead, leadContracts, firstName, isReadOnly, loading, contractThresholdDays, renewalCheckpoints,
  onEnroll, onRenew, onEditContract, onContractAction, onActivate, pode = {},
  isClient, freepasses = [], freepassesLoading = false, freepassOn = false, canFreepass = false, onLaunchFreepass, onEndFreepass,
  leadAulas = [], canSchedule = false, onRemarcarAula, onAgendarAula, db = null, appUser = null, titulos = null
}) {
  const { now, running, hasContract, destaque, proximo, rows, assinaturaAberta } = useContratosDaFicha({
    lead, leadContracts, contractThresholdDays, renewalCheckpoints, pode, isReadOnly, freepasses, freepassOn, titulos,
  });

  return (
    <div className="flex flex-col gap-4">
      {running.map(fp => (
        <FreepassCard
          key={fp.id} freepass={fp} now={now} canFreepass={canFreepass && !isReadOnly} loading={loading} onEnd={onEndFreepass}
          aulas={leadAulas.filter((r) => r.freepassId === fp.id)} canSchedule={canSchedule} onRemarcar={onRemarcarAula} onAgendar={onAgendarAula}
        />
      ))}
      {!hasContract ? (
        <EmptyState freepassOn={freepassOn} firstName={firstName} isReadOnly={isReadOnly} loading={loading || freepassesLoading} lost={lead.status === 'Perda'} experimenting={running.length > 0} onEnroll={pode.vender === false ? null : onEnroll} isClient={isClient} canFreepass={canFreepass} onLaunchFreepass={onLaunchFreepass} />
      ) : (
        <ContractHeroCard
          lead={lead}
          {...destaque}
          isReadOnly={isReadOnly}
          loading={loading}
          onRenew={onRenew}
          onEditContract={onEditContract}
          onContractAction={onContractAction}
          onActivate={onActivate}
          onEnroll={pode.vender === false ? null : onEnroll}
          onLaunchFreepass={freepassOn && canFreepass ? onLaunchFreepass : null}
          freepassesLoading={freepassesLoading}
        />
      )}
      {assinaturaAberta && <AssinaturaDialog key={assinaturaAberta.contrato.id} db={db} appUser={appUser} {...assinaturaAberta} />}
      {proximo && (
        <NextContractStrip
          {...proximo}
          now={now}
          pode={pode}
          isReadOnly={isReadOnly}
          loading={loading}
          onActivate={onActivate}
          onEditContract={onEditContract}
          onContractAction={onContractAction}
        />
      )}
      <ContratosAnteriores rows={rows} firstName={firstName} hasContract={hasContract} trancamento={freepassOn} />
    </div>
  );
}
