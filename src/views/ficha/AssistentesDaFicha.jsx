// O assistente de Mudar fase dentro do Registrar. Por enquanto é o mesmo da ficha
// do Stronilead: o desenho novo entra depois, com o OK do Johnny. O Agendar já é
// a janela AgendarDaFicha.
import { PhaseChanger } from '../../components/profile/PhaseChanger.jsx';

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
