// As contas da gaveta do horário quando ela agenda a pessoa ali mesmo
// (AgendarNoHorario, na Agenda diária). Puro, sem pacote.
import { normalizeAppointmentType } from '../dates.js';
import { getLeadAppointmentDate, getLeadAppointmentType } from '../leads.js';
import { diaPorExtenso } from './encaixe.js';
import { horaDe } from './horariosExp.js';

// A escolha que já vem marcada no passo Freepass: o freepass que corre, o tipo
// padrão do lançamento ou a aula avulsa. A pessoa troca no clique.
export function freepassJaMarcado(escolha) {
  if (!escolha || escolha.kind === 'loading') return null;
  if (escolha.kind === 'use') {
    const fp = escolha.freepass;
    return { key: 'use', kind: 'use', freepassId: fp.id, moving: Boolean(escolha.moving), label: fp.typeName };
  }
  if (escolha.kind === 'launch') {
    const tp = escolha.types.find((t) => t.padrao);
    return tp ? { key: `launch:${tp.id}`, kind: 'launch', typeId: tp.id, typeKind: tp.kind, quantity: tp.quantity, label: tp.name } : null;
  }
  return { key: 'avulsa', kind: 'avulsa', label: 'Avulsa' };
}

// Sem o Stronix 2.0, a aula leva a quantidade de aulas, que é o passe livre do
// lead (trialClassesPlanned) e faz dele Visitante. Já vem marcada com a do lead,
// que entra na lista mesmo fora das opções da academia (como no Remarcar da
// Meta), senão com a primeira opção (code review de 11/12/2026: sem ela o lead
// ficava sem passe).
const quantidadeDoLead = (lead) => {
  const n = Number(lead?.trialClassesPlanned);
  return Number.isInteger(n) && n > 0 ? n : null;
};
export function opcoesDeQuantidade(trialClassOptions, lead = null) {
  const lista = (trialClassOptions || []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const base = lista.length ? lista : [1];
  const doLead = quantidadeDoLead(lead);
  return doLead && !base.includes(doLead) ? [...base, doLead].sort((a, b) => a - b) : base;
}
export function quantidadeInicial(lead, trialClassOptions) {
  return quantidadeDoLead(lead) ?? opcoesDeQuantidade(trialClassOptions)[0];
}

// O que falta para confirmar, ou null quando dá. `porAulas`: o freepass
// escolhido marca mais de uma aula, que só o Agendar da ficha faz.
export function faltaParaAgendar({ visita, carregando, semLead, semHorario = false, fechado = null, escolha, fp, profs, porAulas }) {
  if (semHorario) return 'Esse horário saiu da grade. Escolha outro.';
  if (fechado === 'comecou') return 'Esse horário já começou. Escolha outro.';
  if (fechado === 'cheio') return 'Esse horário encheu. Escolha outro.';
  if (semLead) return 'Não deu para abrir os dados dessa pessoa.';
  if (carregando) return 'Carregando os dados da pessoa…';
  if (visita) return null;
  if (escolha && !fp) return 'Escolha o freepass.';
  if (porAulas) return 'Esse freepass marca várias aulas juntas. Continue pela ficha.';
  if (!profs.length) return 'Falta escolher o professor.';
  return null;
}

// O agendamento que a pessoa já tem e que este troca (o gravarAgendamento
// remarca como o Agendar da ficha: a aula muda de horário, e a visita, trocada
// por aula, é cancelada; e o contrário). Sem desfecho marcado e fora deste
// mesmo horário. Na gaveta não há o "A seguir" da ficha, então ela avisa
// (code review de 11/12/2026). Devolve { tipo, at, texto } ou null.
export function agendamentoQueTroca(lead, { visita, inicio, nome, agora = new Date() }) {
  const tipo = normalizeAppointmentType(getLeadAppointmentType(lead));
  const at = getLeadAppointmentDate(lead);
  if (!tipo || !at || lead?.appointmentOutcome) return null;
  const novo = visita ? 'visita' : 'aula_experimental';
  if (tipo === novo && at.getTime() === inicio.getTime()) return null;
  const dia = diaPorExtenso(at, agora);
  const quando = `${dia.charAt(0).toLowerCase()}${dia.slice(1)} às ${horaDe(at)}`;
  const oQue = tipo === 'visita' ? 'visita' : 'aula experimental';
  const efeito = tipo === novo ? `Agendar aqui muda a ${oQue} para este horário.` : `Agendar aqui cancela a ${oQue}.`;
  return { tipo, at, texto: `${nome} já tem ${oQue} marcada para ${quando}. ${efeito}` };
}
