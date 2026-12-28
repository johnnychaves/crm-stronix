// Os assistentes de Agendar e de Mudar fase dentro do Registrar. Por enquanto
// são os mesmos da ficha do Stronilead: o desenho novo das janelas entra depois,
// com o OK do Johnny, sem mudar estas ligações.
import { PhaseChanger } from '../../components/profile/PhaseChanger.jsx';
import { ScheduleWizard } from '../../components/profile/ScheduleWizard.jsx';

export function PhaseChangerDaFicha({ ficha, db, statuses, onTab }) {
  const { isClient, firstName, upgradeFunnel, phaseChangerLead, phaseChangerFunnels, handlePhaseConfirm, closeComposer } = ficha;
  return (
    <>
      {isClient && (
        <p data-assunto="atencao" className="mb-4 rounded-2xl bg-tinta px-4 py-3 text-[14px]">
          <span className="font-medium">{firstName} é cliente e não volta a ser lead.</span>{' '}
          {upgradeFunnel
            ? 'Aqui você põe o cliente no funil Upgrade ou muda a etapa dele lá. '
            : 'O funil Upgrade ainda não foi criado nesta academia: ele nasce quando um gestor abre o app. '}
          A matrícula e o contrato ficam na{' '}
          <button type="button" onClick={() => onTab('contratos')} className="rounded font-medium underline underline-offset-4 outline-none focus-visible:anel-foco">aba Contratos</button>.
        </p>
      )}
      <PhaseChanger lead={phaseChangerLead} db={db} funnels={phaseChangerFunnels} statuses={statuses} onConfirm={handlePhaseConfirm} onCancel={closeComposer} />
    </>
  );
}

export function ScheduleDaFicha({ ficha, lead }) {
  const {
    scheduleStart, handleWizardConfirm, esquecerEncaixe, closeComposer, loading, activeUsers, freepassOn, freepassChoice, firstName, horariosOn,
    registrosDosHorarios, erroDosHorarios, agendamentosDoLead, podeEncaixar, irEncaixar,
  } = ficha;
  return (
    <ScheduleWizard
      key={scheduleStart.n}
      initialTypeId={scheduleStart.type}
      initialModalidade={scheduleStart.modalidade}
      freshFreepassId={scheduleStart.freepassId}
      onConfirm={handleWizardConfirm}
      onCancel={() => { esquecerEncaixe(); closeComposer(); }}
      submitting={loading}
      usersList={activeUsers}
      leadOwnerName={lead.consultantName || null}
      leadOwnerId={lead.consultantId || null}
      freepassOn={freepassOn}
      freepassChoice={freepassOn && lead.status !== 'Perda' ? freepassChoice : null}
      leadFirstName={firstName}
      horariosOn={horariosOn}
      registrosDosHorarios={registrosDosHorarios}
      erroDosHorarios={erroDosHorarios}
      ignorarIds={scheduleStart.freepassId ? [] : agendamentosDoLead}
      initialEncaixe={scheduleStart.encaixe || null}
      onEncaixar={podeEncaixar && !scheduleStart.freepassId ? irEncaixar : null}
    />
  );
}
