// O pop-up que explica o "Link de indicação universal" do cabeçalho abre no
// primeiro clique de cada pessoa. A marca de "já viu" mora no mesmo mapa das
// apresentações das Rotinas (introsDismissed, no cadastro da própria pessoa),
// gravada por dismissIntro em src/lib/rotinasWrites.js. O appUser é montado
// uma vez no login e não acompanha o cadastro, então o botão também guarda o
// "já viu" na memória da sessão.
import { INTROS_DISMISSED_FIELD } from './rotinasIntro.js';

export const LINK_INDICACAO_INTRO_ID = 'link-indicacao';

export const linkIndicacaoIntroSeen = (user) => user?.[INTROS_DISMISSED_FIELD]?.[LINK_INDICACAO_INTRO_ID] === true;
