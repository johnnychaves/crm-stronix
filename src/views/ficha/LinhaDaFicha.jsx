// A aba Linha do tempo da ficha da STRONIX Gestão: registrar, o que vem a seguir
// e o histórico de um lado, e o contexto comercial do outro. No celular o
// contexto fica entre o "A seguir" e o histórico, fechado.
import { PhaseChangerDaFicha } from './AssistentesDaFicha.jsx';
import { HistoricoDaFicha, ASeguir } from './HistoricoDaFicha.jsx';
import { RegistrarDaFicha } from './RegistrarDaFicha.jsx';
import { SobreDaFicha } from './SobreDaFicha.jsx';
import { TIMELINE_MOSTRA } from '../../hooks/useFicha.js';
import { firstName as contactFirstName } from '../../lib/guardian.js';
import { cn } from '../../lib/utils.js';

export function LinhaDaFicha({ ficha, lead, appUser, statuses, tags, sources, usersList, db, onTab }) {
  const {
    interactions, canTimeline, canEditCadastro, canMudarFase, canTrocarResponsavel, isReadOnly, safeFunnels, loading,
    composer, composerDrafts, setComposerDrafts, openComposer, closeComposer, composerRef, registroRef, savingOutcomeId, flashId,
    setTimelineLimit, timelineFilter, setTimelineFilter, showSystem, setShowSystem, timelineQuery, setTimelineQuery, contact,
    contextEdit, setContextEdit, handleContextSave, submitComposerText, firstName, lastText, stageTransitions, outcomeOrigin,
    systemHiddenCount, timelineCounts, groupedEvents, timelineHidden, hasOriginMarker, upNext, handleReschedule, handleOutcome, goToEvent,
  } = ficha;
  // O Agendar abre em janela, por cima: o Registrar continua na Anotação atrás dela.
  const modo = composer.mode === 'schedule' ? 'note' : composer.mode;
  const mudandoFase = modo === 'status';
  const inteiro = timelineFilter === 'all' && !timelineQuery;

  return (
    <div className={cn('grid gap-x-14 gap-y-9', !mudandoFase && 'lg:grid-cols-[minmax(0,1fr)_272px]')}>
      <div className="flex min-w-0 flex-col gap-9 lg:col-start-1">
        {canTimeline && (
          <div ref={composerRef}>
            <RegistrarDaFicha
              mode={modo} onOpen={openComposer} onClose={closeComposer}
              drafts={composerDrafts} onDrafts={setComposerDrafts}
              firstName={firstName} whatsappName={contact.viaGuardian ? contactFirstName(contact.name) : null}
              lastText={lastText} onGoto={goToEvent} stronizapOn={Boolean(appUser?.tenantZap)}
              canMudarFase={canMudarFase} loading={loading} onSubmitText={submitComposerText}
              renderStatus={() => <PhaseChangerDaFicha ficha={ficha} db={db} statuses={statuses} onTab={onTab} />}
            />
          </div>
        )}
        {inteiro && (
          <ASeguir
            itens={upNext} nome={firstName} canOutcome={canMudarFase && !isReadOnly} savingId={savingOutcomeId} loading={loading}
            onReschedule={canTimeline ? handleReschedule : null} onOutcome={handleOutcome}
            onAgendar={canTimeline ? () => openComposer('schedule') : null}
          />
        )}
      </div>
      <SobreDaFicha
        className={cn('lg:sticky lg:top-16 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start', mudandoFase && 'lg:hidden')}
        lead={lead} nome={firstName} sources={sources} usersList={usersList} tagsCatalog={tags}
        canEdit={canEditCadastro} canTrocarResponsavel={canTrocarResponsavel} onSave={handleContextSave} edit={contextEdit} setEdit={setContextEdit}
      />
      <div className="min-w-0 lg:col-start-1">
        <HistoricoDaFicha
          sectionRef={registroRef} nome={firstName} total={interactions.length} grupos={groupedEvents} contagens={timelineCounts}
          filtro={timelineFilter} onFiltro={setTimelineFilter} mostrarSistema={showSystem} doSistema={systemHiddenCount}
          onSistema={() => setShowSystem(!showSystem)} busca={timelineQuery} onBusca={setTimelineQuery}
          funnels={safeFunnels} stageTransitions={stageTransitions} outcomeOrigin={outcomeOrigin} flashId={flashId}
          escondidos={timelineHidden} porVez={TIMELINE_MOSTRA} onMais={() => setTimelineLimit((n) => n + TIMELINE_MOSTRA)}
          inicio={timelineHidden === 0 && inteiro && !hasOriginMarker ? lead.createdAt?.toLocaleDateString('pt-BR') || null : null}
        />
      </div>
    </div>
  );
}
