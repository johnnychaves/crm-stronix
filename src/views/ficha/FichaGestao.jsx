// A ficha da pessoa no visual novo da STRONIX Gestão (Johnny, 27/12/2026). As
// regras, as leituras e as gravações moram no useFicha, as mesmas da ficha do
// Stronilead (LeadProfileView); aqui é só o desenho. O cadastro não é aba: abre
// em gaveta pelo Editar cadastro, e o endereço /cadastro continua valendo.
import { useEffect, useRef, useState } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/gestao/avatar.jsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/gestao/tabs.jsx';
import { FichaJanelas } from '../../components/profile/FichaJanelas.jsx';
import { useFicha } from '../../hooks/useFicha.js';
import { textoDoBloqueio, travaEm } from '../../lib/bloqueioInadimplencia.js';
import { avisoDaFrequencia } from '../../lib/fichaTopo.js';
import { getKanbanInitials } from '../../lib/kanban.js';
import { AgendarDaFicha } from './AgendarDaFicha.jsx';
import { CadastroEmGaveta } from './CadastroEmGaveta.jsx';
import { ContratosDaFicha } from './ContratosDaFicha.jsx';
import { FinanceiroDaFicha } from './FinanceiroDaFicha.jsx';
import { FrequenciaDaFicha } from './FrequenciaDaFicha.jsx';
import { IndicacoesDaFicha } from './IndicacoesDaFicha.jsx';
import { LinhaDaFicha } from './LinhaDaFicha.jsx';
import { MudarFaseDaFicha } from './MudarFaseDaFicha.jsx';
import { Conversar, TopoDaFicha } from './TopoDaFicha.jsx';

const ABA = 'h-full flex-none px-0 text-[15px] pointer-coarse:min-h-11';

export function FichaGestao({
  lead, tab, onTab, onBack, onDeleteStart, onDeleteFailed, listenersActive = true, appUser, statuses, tags, lossReasons, usersList, db,
  funnels, sources = [],
}) {
  const ficha = useFicha({ lead, onTab, onDeleteStart, onDeleteFailed, listenersActive, appUser, statuses, usersList, db, funnels, tab, onBack, agendarEmJanela: true });
  const {
    freepassOn, contractThresholdDays, contratos, planos, renewalCheckpoints, modalities, financeiro, freepasses, leadAulas, isReadOnly,
    podeContrato, algumaDeContrato, canFreepass, financeiroOn, canIndicar, cadastroRequest, loading, headerGone, handleWin, openFreepass,
    endFreepass, canCardSchedule, remarcarAula, agendarAula, handleRenew, openContractAction, openContractEdit, openActivate, handleCadastroSave,
    firstName, isClient, presencasOn, aulasOn, activeProfileTab, referralsCount, referralItems, referralsLoading, titulos, titulosErro, hojeDia,
    faltoso, mesPresencas, setMesPresencas, presencas, bloqueio, canQuickReferral, setQuickReferralOpen, interactionsWithClass, leadContracts,
    verNaLinhaDoTempo, faixaFalta, canTimeline, composer, closeComposer, scheduleStart, esquecerEncaixe, freepassOpen, setFreepassOpen, aulaMove, setAulaMove,
  } = ficha;

  // A aba que fica atrás da gaveta do cadastro: a última que não era ele.
  const [atras, setAtras] = useState(activeProfileTab === 'cadastro' ? 'timeline' : activeProfileTab);
  if (activeProfileTab !== 'cadastro' && activeProfileTab !== atras) setAtras(activeProfileTab);
  const aba = activeProfileTab === 'cadastro' ? atras : activeProfileTab;

  // No celular as abas rolam de lado, e a aberta tem de aparecer.
  const abasRef = useRef(null);
  useEffect(() => {
    const caixa = abasRef.current;
    const aberta = caixa?.querySelector('[role="tab"][data-state="active"]');
    if (aberta) caixa.scrollLeft = aberta.offsetLeft - (caixa.clientWidth - aberta.offsetWidth) / 2;
  }, [aba]);

  const abas = [
    { id: 'timeline', nome: 'Linha do tempo' },
    { id: 'contratos', nome: 'Contratos' },
    financeiroOn && { id: 'financeiro', nome: 'Financeiro' },
    presencasOn && { id: 'frequencia', nome: 'Frequência', aviso: avisoDaFrequencia(faixaFalta, lead.risco) },
    isClient && { id: 'referrals', nome: 'Indicações', n: referralsCount || null },
  ].filter(Boolean);

  return (
    <div className="gestao -m-4 min-h-[calc(100%+2rem)] bg-background px-5 pt-5 pb-24 text-foreground md:-m-8 md:min-h-[calc(100%+4rem)] md:px-10 md:pt-7">
      <TopoDaFicha ficha={ficha} lead={lead} appUser={appUser} db={db} onBack={onBack} onTab={onTab} />

      <Tabs value={aba} onValueChange={onTab} className="mt-8 gap-0">
        <div className="sticky -top-4 z-20 -mx-5 flex h-14 items-center gap-4 border-b bg-page px-5 md:-top-8 md:-mx-10 md:px-10">
          {headerGone && (
            <span className="flex shrink-0 items-center gap-2 text-[15px] font-semibold max-md:hidden" aria-hidden="true">
              <Avatar className="size-7">
                {lead.photoUrl && <AvatarImage src={lead.photoUrl} alt="" />}
                <AvatarFallback className="text-[11px]">{getKanbanInitials(lead.name)}</AvatarFallback>
              </Avatar>
              {firstName}
            </span>
          )}
          <div ref={abasRef} className="relative h-full min-w-0 flex-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
            <TabsList variant="line" className="h-full! gap-6 p-0">
              {abas.map((a) => (
                <TabsTrigger key={a.id} value={a.id} className={ABA}>
                  {a.nome}{a.n != null && <span className="text-muted-foreground tabular-nums">{a.n}</span>}
                  {a.aviso && (
                    <>
                      <span aria-hidden="true" data-assunto={a.aviso.assunto} className="size-2 rounded-full bg-assunto" />
                      <span className="sr-only">{`, ${a.aviso.texto}`}</span>
                    </>
                  )}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {headerGone && <Conversar ficha={ficha} appUser={appUser} size="default" align="end" className="shrink-0" />}
        </div>

        <TabsContent value="timeline" className="pt-8">
          <LinhaDaFicha ficha={ficha} lead={lead} appUser={appUser} tags={tags} sources={sources} usersList={usersList} />
        </TabsContent>
        <TabsContent value="contratos" className="pt-8">
          <ContratosDaFicha
            lead={lead} leadContracts={leadContracts} firstName={firstName} isReadOnly={isReadOnly || !algumaDeContrato} pode={podeContrato}
            loading={loading} contractThresholdDays={contractThresholdDays} renewalCheckpoints={renewalCheckpoints}
            onEnroll={handleWin} onRenew={handleRenew} onContractAction={openContractAction} onEditContract={openContractEdit} onActivate={openActivate}
            isClient={isClient} freepasses={freepasses ?? []} freepassesLoading={freepasses === null} freepassOn={freepassOn}
            canFreepass={canFreepass && lead.status !== 'Perda'} onLaunchFreepass={openFreepass} onEndFreepass={endFreepass}
            leadAulas={leadAulas ?? []} canSchedule={canCardSchedule} onRemarcarAula={remarcarAula} onAgendarAula={agendarAula}
            db={db} appUser={appUser} titulos={financeiroOn ? titulos : null}
          />
        </TabsContent>
        {financeiroOn && (
          <TabsContent value="financeiro" className="pt-8">
            <FinanceiroDaFicha firstName={firstName} titulos={titulos} erro={titulosErro} contratos={leadContracts} db={db} lead={lead} appUser={appUser} ativo={listenersActive} />
          </TabsContent>
        )}
        {presencasOn && (
          <TabsContent value="frequencia" className="pt-8">
            <FrequenciaDaFicha
              estado={faltoso} risco={lead.risco} presencas={presencas} hojeDia={hojeDia} mes={mesPresencas} onMes={setMesPresencas}
              clienteSince={lead.clienteSince} ultimoDia={lead.presenca?.ultimoDia || null} interacoes={interactionsWithClass} usuarios={usersList}
              onVerNaLinha={verNaLinhaDoTempo} agendaOn={aulasOn} db={db} appUser={appUser} lead={lead} contratos={contratos} planos={planos}
              modalities={modalities} listenersActive={listenersActive}
              bloqueado={travaEm(bloqueio, 'equipe', financeiro) ? textoDoBloqueio(bloqueio) : null}
            />
          </TabsContent>
        )}
        {isClient && (
          <TabsContent value="referrals" className="pt-8">
            <IndicacoesDaFicha lead={lead} items={referralItems} loading={referralsLoading} onAdd={canQuickReferral ? () => setQuickReferralOpen(true) : null} canRefer={canIndicar} />
          </TabsContent>
        )}
      </Tabs>

      <CadastroEmGaveta aberta={activeProfileTab === 'cadastro'} onFechar={() => onTab(atras)} lead={lead} db={db} request={cadastroRequest} obrigatorio={ficha.cadastroObrigatorio} onSave={handleCadastroSave} />
      {canTimeline && composer.mode === 'schedule' && (
        <AgendarDaFicha key={scheduleStart.n} ficha={ficha} lead={lead} appUser={appUser} onFechar={() => { esquecerEncaixe(); closeComposer(); }} />
      )}
      {canTimeline && ficha.canMudarFase && composer.mode === 'status' && <MudarFaseDaFicha ficha={ficha} db={db} statuses={statuses} onTab={onTab} />}
      {freepassOpen && <AgendarDaFicha modo="passe" ficha={ficha} lead={lead} appUser={appUser} onFechar={() => setFreepassOpen(false)} />}
      {aulaMove && <AgendarDaFicha key={aulaMove.aula.id} modo="aula" ficha={ficha} lead={lead} appUser={appUser} onFechar={() => setAulaMove(null)} />}
      <FichaJanelas agendaPropria ficha={ficha} lead={lead} appUser={appUser} statuses={statuses} lossReasons={lossReasons} usersList={usersList} db={db} />
    </div>
  );
}
