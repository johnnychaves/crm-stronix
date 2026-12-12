// O tutorial em balões da Agenda diária (pedido do Johnny em 11/12/2026: "igual
// como é feito no STRONIX Coach", com "poucos passos, apenas o necessário").
// Abre sozinho na primeira vez que a pessoa abre a Agenda, e o "Como usar" do
// cabeçalho mostra de novo.
//
// A marca de "já viu" é a mesma do Registro geral (introsDismissed, no cadastro
// da própria pessoa, pelo dismissIntro), com a memória da sessão porque o
// appUser não acompanha o cadastro.
import { INTROS_DISMISSED_FIELD } from './rotinasIntro.js';

export const AGENDA_TUTORIAL_ID = 'agenda-diaria';

const vistosNaSessao = new Set();

export const agendaTutorialVisto = (user) =>
  user?.[INTROS_DISMISSED_FIELD]?.[AGENDA_TUTORIAL_ID] === true || vistosNaSessao.has(user?.id || '');

export const marcarAgendaVistaNaSessao = (user) => { vistosNaSessao.add(user?.id || ''); };

// Os passos de cada vista, só o que não se entende olhando: a legenda do quadro
// já diz o que é cada bloco e o "3/4", então o passeio não repete.
// `vista`: 'exp' (experimentais e visitas, a única no Stronilead) ou 'aulas'
// (as aulas da grade, do Stronix 2.0). `trocaVista`: aparece a troca entre as
// duas vistas. `cancelaDia`: aparece o "…" de cancelar o dia.
export function passosDaAgenda({ vista = 'exp', trocaVista = false, cancelaDia = false } = {}) {
  const exp = vista === 'exp';
  return [
    {
      id: 'bloco',
      titulo: 'Agenda diária',
      texto: exp
        ? 'Clique num horário para ver quem está marcado e agendar alguém ali mesmo. O Cancelar tira a pessoa.'
        : 'Clique numa aula para marcar o aluno, pôr na fila quando lotar, ou cancelar.',
      alvos: ['agenda-bloco'],
    },
    !exp && cancelaDia && {
      id: 'dia',
      titulo: 'Feriado',
      texto: 'O "…" do dia cancela todas as aulas dele de uma vez.',
      alvos: ['agenda-dia'],
    },
    trocaVista && {
      id: 'vista',
      titulo: exp ? 'Aulas da grade' : 'Experimentais e visitas',
      texto: exp ? 'Aqui você volta para as aulas da grade.' : 'Aqui ficam os horários de aula experimental e de visita.',
      alvos: ['agenda-vista'],
    },
  ].filter(Boolean);
}

// O passeio acende o primeiro horário do quadro que ainda não passou nem foi
// cancelado (o data-tutorial do bloco, pelo `tutorial` do QuadroSemana).
export const blocoDoTutorial = (info) => (info && info.estado !== 'passou' && info.estado !== 'cancelada' ? 'agenda-bloco' : undefined);
