// A Agenda diária do Stronilead: só a vista dos horários de aula experimental e
// de visita. A semana de turmas existe com o Stronix 2.0, na tela da STRONIX
// Gestão (gestao/AgendaGestao.jsx). A semana e o bloco aberto moram no endereço
// (screenParams `agenda`).
import { useMemo } from 'react';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { useFrozenWhileIdle, useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { AgendaExperimentais } from './AgendaExperimentais.jsx';

const SEM_GRADES = [];

export function AgendaView({ db, appUser, modalities = [], units = [], professores = [], listenersActive }) {
  // Com a pausa por inatividade, o relógio para no instante da pausa (como a Meta).
  const agora = useFrozenWhileIdle(useMinuteClock(), listenersActive);
  const hoje = hojeEmBrasilia(agora);
  const ctx = useMemo(() => ({ hoje, modalidades: modalities, grades: SEM_GRADES, professores }), [hoje, modalities, professores]);
  const [f, setF] = useScreenParams('agenda', ctx);
  return <AgendaExperimentais db={db} appUser={appUser} modalities={modalities} units={units} agora={agora} hoje={hoje} f={f} setF={setF} listenersActive={listenersActive} />;
}
