// Monta o que o "Registrar contato" e o "Já voltou" da Meta do professor
// gravam. Puro: a gravação está em contatoDeFaltaWrites.js. `agora` é o
// serverTimestamp() de quem grava (as regras exigem a hora do servidor).
import { ABSENCE_CONTACT_TYPE, getInteractionSecurityFields } from '../leads.js';
import { CANAIS, RESULTADOS, canalTexto, ehPendente, ehPendenteDeRisco, resultadoTexto } from './metaProfessor.js';
import { TAREFA } from './planoImportacao.js';

const OBS_MAX = 500;

// `risco`: a tarefa de risco de abandono, que não tem marco.
export function textoDoContato({ marco, urgente, canal, resultado, observacao, risco = false }) {
  const obs = String(observacao || '').trim().slice(0, OBS_MAX);
  const qual = risco ? 'Contato de risco de abandono' : `Contato de falta (${urgente ? 'urgente' : `${marco} dias`})`;
  const base = `${qual}, ${canalTexto(canal)}: ${resultadoTexto(resultado).toLowerCase()}.`;
  return obs ? `${base} ${obs}` : base;
}

// A mesma regra de pendente da tela: a de falta, aberta e do período de falta
// atual, ou a de risco de abandono, aberta.
function conferirPendente(estado) {
  if (!ehPendente(estado) && !ehPendenteDeRisco(estado)) throw new Error('A tarefa deste aluno não está pendente.');
}

const fechar = (estado, quem, agora, status, canal, resultado) => ({
  ...estado.tarefa, status, feitaEm: agora, feitaPor: quem?.id || null, feitaPorNome: quem?.name || null, canal, resultado,
});

export function montarContato({ lead, estado, quem, canal, resultado, observacao = '', agora }) {
  conferirPendente(estado);
  if (!CANAIS.some((c) => c.id === canal)) throw new Error('Canal do contato desconhecido.');
  if (!RESULTADOS.some((r) => r.id === resultado)) throw new Error('Resultado do contato desconhecido.');
  const risco = ehPendenteDeRisco(estado);
  const marco = risco ? null : estado.tarefa.marco;
  const urgente = !risco && Boolean(estado.urgente || estado.tarefa.urgente);
  const interacao = {
    leadId: lead.id,
    leadName: lead.name || null,
    consultantName: quem?.name || null,
    ...getInteractionSecurityFields(lead, quem),
    actorId: quem?.id || null,
    actorAuthUid: quem?.authUid || null,
    createdAt: agora,
    type: ABSENCE_CONTACT_TYPE,
    canal, resultado, marco, urgente,
    // No risco, o dia em que a tarefa abriu (o inicioFalta do estado é de uma falta antiga).
    inicioFalta: (risco ? estado.tarefa.inicioFalta : estado.inicioFalta) || null,
    professorId: estado.professorId || null,
    text: textoDoContato({ marco, urgente, canal, resultado, observacao, risco }),
  };
  const estadoPatch = { tarefa: fechar(estado, quem, agora, TAREFA.FEITA, canal, resultado) };
  if (resultado === 'quer_cancelar') {
    Object.assign(estadoPatch, { querCancelarEm: agora, querCancelarPorNome: quem?.name || null, querCancelarAluno: lead.name || null });
  }
  return { interacao, estadoPatch };
}

export function montarJaVoltou({ estado, quem, agora }) {
  conferirPendente(estado);
  // O aluno em risco nunca saiu: "Já voltou" fecharia a tarefa sem contato.
  if (ehPendenteDeRisco(estado)) throw new Error('A tarefa de risco não tem "Já voltou".');
  return { tarefa: fechar(estado, quem, agora, TAREFA.VOLTOU, null, null) };
}

// O que identifica a tarefa que a pessoa viu na tela. A gravação relê o estado
// no servidor e para quando a tarefa de lá é outra: a conta diária trocou o
// marco ou abriu a falta no lugar do risco, a catraca fechou a falta, ou outra
// pessoa registrou o contato com a janela aberta.
export const TAREFA_MUDOU = 'tarefa-mudou';
const chaveDaTarefa = (estado) => {
  const t = estado?.tarefa || {};
  return [t.tipo || 'falta', t.inicioFalta, t.criadaEm, t.marco ?? '', t.urgente ? 1 : 0, t.status].join('|');
};
export function conferirMesmaTarefa(vista, atual) {
  if (!atual || chaveDaTarefa(vista) !== chaveDaTarefa(atual)) {
    const err = new Error('A tarefa deste aluno mudou.');
    err.code = TAREFA_MUDOU;
    throw err;
  }
}
