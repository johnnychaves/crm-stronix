import { useState } from 'react';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useFrozenWhileIdle, useMinuteClock } from './useMinuteClock.js';
import { useTeamRoutineMarks } from './useTeamRoutineMarks.js';
import { routineDayKey } from '../lib/rotinas.js';
import { findSelection, frozenDayText, personDomId, taskDomId, teamToday, todayHeadline } from '../lib/rotinasTela.js';

// A aba Hoje das Rotinas: a leitura dos checks, o relógio e a tarefa escolhida,
// iguais no Stronilead (TodayTab) e na STRONIX Gestão (HojeGestao). O gestor
// nunca marca nem desmarca o check de ninguém: nada aqui grava.
//
// Com o portão de ociosidade fechado (listenersActive falso), as assinaturas
// param e o relógio seguiria andando: toda tarefa que o consultor fez depois da
// pausa viraria atrasada sozinha. Por isso a aba congela o instante em que as
// assinaturas pararam (useFrozenWhileIdle) e calcula tudo nele: os estados, a
// frase do topo, as atrasadas, a linha do agora e o dia da leitura. O topo diz
// "Atualizado às HH:MM" (e "Atualizado ontem às HH:MM" quando o relógio de
// verdade já passou da meia-noite), e a aba volta ao relógio de agora quando a
// pessoa mexe na tela e as assinaturas voltam.
export function useRotinaDaEquipe({ db, people, models, tenantId, listenersActive = true }) {
  const clock = useMinuteClock();
  const now = useFrozenWhileIdle(clock, listenersActive);
  const { metaWeekdays = [1, 2, 3, 4, 5] } = useGeneralConfig();
  const { marks, loading, error } = useTeamRoutineMarks({ db, enabled: listenersActive, tenantId, dayKey: routineDayKey(now) });
  const [selected, setSelected] = useState(null); // { personId, taskId }

  const team = teamToday({ people, models, marksByPerson: marks, now, metaWeekdays });
  const headline = todayHeadline({ peopleCount: people.length, following: team.following, done: team.done, total: team.total, late: team.late });
  const detail = findSelection(team.cards, selected);
  const frozenDay = frozenDayText(now, clock);
  const toggle = (personId, taskId) =>
    setSelected((cur) => (cur?.personId === personId && cur?.taskId === taskId ? null : { personId, taskId }));
  // O Fechar desmonta o próprio botão, e o foco cairia no body. A tarefa que
  // estava aberta costuma estar na tela, então o foco vai para ela antes de
  // fechar. Se a linha dela saiu (o cartão da pessoa só diz quando a rotina
  // começa, depois de o consultor desfazer o único check), o foco vai para o
  // cartão da pessoa, que aceita foco por script (tabIndex -1).
  const close = () => {
    if (selected) {
      const row = document.getElementById(taskDomId(selected.personId, selected.taskId));
      (row ?? document.getElementById(personDomId(selected.personId)))?.focus();
    }
    setSelected(null);
  };

  return { now, loading, error, team, headline, detail, frozenDay, selected, toggle, close };
}
