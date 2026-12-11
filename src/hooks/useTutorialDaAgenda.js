// O passeio da Agenda diária (src/lib/agendaTutorial.js), dividido pelas duas
// vistas: abre sozinho na primeira vez, 600 ms depois de a tela ter o quadro, e
// fechar grava a marca de "já viu" (introsDismissed) e devolve o foco ao título.
import { useEffect, useState } from 'react';
import { AGENDA_TUTORIAL_ID, agendaTutorialVisto, marcarAgendaVistaNaSessao } from '../lib/agendaTutorial.js';
import { dismissIntro } from '../lib/rotinasWrites.js';

export function useTutorialDaAgenda({ db, appUser, pronta, tituloRef }) {
  const [passo, setPasso] = useState(null);
  const [jaViu, setJaViu] = useState(() => agendaTutorialVisto(appUser));
  useEffect(() => {
    // A outra vista pode ter mostrado o passeio nesta sessão.
    if (!pronta || jaViu || agendaTutorialVisto(appUser)) return undefined;
    const t = window.setTimeout(() => setPasso((p) => (p == null ? 0 : p)), 600);
    return () => window.clearTimeout(t);
  }, [pronta, jaViu, appUser]);
  const fechar = () => {
    setPasso(null);
    tituloRef?.current?.focus();
    if (jaViu) return;
    setJaViu(true);
    marcarAgendaVistaNaSessao(appUser);
    if (db && appUser?.id) dismissIntro({ db, userId: appUser.id, introId: AGENDA_TUTORIAL_ID }).catch(() => {});
  };
  return { passo, setPasso, abrir: () => setPasso(0), fechar };
}
