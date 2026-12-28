// Monta o que o "Registrar contato" e o "Já voltou" da Meta do professor
// gravam. Puro: a gravação está em contatoDeFaltaWrites.js. `agora` é o
// serverTimestamp() de quem grava (as regras exigem a hora do servidor).
import { ABSENCE_CONTACT_TYPE, getInteractionSecurityFields } from '../leads.js';
import {
  CANAIS, RESULTADOS, RESULTADOS_DO_COACH, canalTexto, ehPendente, ehPendenteDeRisco, momentoDoContato, resultadoTexto,
} from './metaProfessor.js';
import { ddmm, diaValido, somarDias } from './dias.js';
import { TAREFA } from './planoImportacao.js';
import { faltaFrase, motivoDe, motivoServe, motivoTexto } from '../motivos.js';

const OBS_MAX = 500;

// `risco`: a tarefa de risco de abandono, que não tem marco.
export function textoDoContato({ marco, urgente, canal, resultado, observacao, risco = false, extra = '' }) {
  const obs = String(observacao || '').trim().slice(0, OBS_MAX);
  const qual = risco ? 'Contato de risco de abandono' : `Contato de falta (${urgente ? 'urgente' : `${marco} dias`})`;
  const base = `${qual}, ${canalTexto(canal)}: ${resultadoTexto(resultado).toLowerCase()}${extra ? ` (${extra})` : ''}.`;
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

// `motivo`: o id da lista única, obrigatório quando houve conversa.
export function montarContato({ lead, estado, quem, canal, resultado, motivo = null, observacao = '', agora }) {
  conferirPendente(estado);
  if (!CANAIS.some((c) => c.id === canal)) throw new Error('Canal do contato desconhecido.');
  if (!RESULTADOS.some((r) => r.id === resultado)) throw new Error('Resultado do contato desconhecido.');
  const momento = momentoDoContato(resultado);
  if (momento && !motivoServe(momento, motivo)) throw new Error('Escolha o motivo.');
  if (momento && faltaFrase(motivo, observacao)) throw new Error('O motivo "Outro" pede uma frase.');
  const porque = momento ? motivoDe(motivo) : null;
  const { interacao, estadoPatch } = montarSemConferir({ lead, estado, quem, canal, resultado, observacao, agora, extra: porque ? motivoTexto(porque) : '' });
  if (!porque) return { interacao, estadoPatch };
  // O motivo vai só na interação: a regra do professor (professorFaltosoOk) não
  // aceita outra chave na tarefa.
  return { interacao: { ...interacao, motivo: porque }, estadoPatch };
}

function montarSemConferir({ lead, estado, quem, canal, resultado, observacao, agora, extra = '' }) {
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
    text: textoDoContato({ marco, urgente, canal, resultado, observacao, risco, extra }),
  };
  const estadoPatch = { tarefa: fechar(estado, quem, agora, TAREFA.FEITA, canal, resultado) };
  if (resultado === 'quer_cancelar') {
    Object.assign(estadoPatch, { querCancelarEm: agora, querCancelarPorNome: quem?.name || null, querCancelarAluno: lead.name || null });
  }
  return { interacao, estadoPatch };
}

// O detalhe do contato registrado no STRONIX Coach: o que o resultado pede
// (causa do risco, motivo de cancelar, dia combinado) e o dia em que o aluno
// volta para a lista se nada mudar. Devolve { detalhe } ou { problema }, com o
// campo que falta. O dia combinado vai de hoje a DIAS_COMBINADOS à frente.
export const DIAS_COMBINADOS = 60;
export function detalheDoCoach({ estado, resultado, causa = null, motivo = null, dia = null, hojeDia }) {
  const lista = RESULTADOS_DO_COACH[ehPendenteDeRisco(estado) ? 'risco' : 'falta'];
  const r = lista.find((x) => x.id === resultado);
  if (!r) return { problema: 'resultado' };
  if (r.pedeCausa && !motivoServe('falta', causa)) return { problema: 'causa' };
  // No contato de falta o motivo é opcional aqui: a tela do Coach de antes da
  // lista única não o manda. Quem o exige é a tela nova de lá.
  const momento = r.pedeCausa ? null : momentoDoContato(resultado);
  if (momento && (r.pedeMotivo || motivo != null) && !motivoServe(momento, motivo)) return { problema: 'motivo' };
  if (r.pedeDia && !(diaValido(dia) && dia >= hojeDia && dia <= somarDias(hojeDia, DIAS_COMBINADOS))) return { problema: 'dia' };
  return {
    detalhe: {
      causa: r.pedeCausa ? motivoDe(causa) : null,
      motivo: momento ? motivoDe(motivo) : null,
      dia: r.pedeDia ? dia : null,
      voltaEm: r.pedeDia ? somarDias(dia, 1) : (r.volta ? somarDias(hojeDia, r.volta) : null),
    },
  };
}

// O contato do Coach: o mesmo do montarContato, com o detalhe na interação, no
// texto e na tarefa, que guarda também o `voltaEm`.
export function montarContatoDoCoach({ lead, estado, quem, canal, resultado, observacao = '', agora, detalhe }) {
  conferirPendente(estado);
  if (!CANAIS.some((c) => c.id === canal)) throw new Error('Canal do contato desconhecido.');
  const extra = [
    motivoTexto(detalhe.causa || detalhe.motivo),
    detalhe.dia ? `para ${ddmm(detalhe.dia)}` : '',
  ].filter(Boolean).join(', ');
  const { interacao, estadoPatch } = montarSemConferir({ lead, estado, quem, canal, resultado, observacao, agora, extra });
  const { causa, motivo, dia, voltaEm } = detalhe;
  return {
    interacao: { ...interacao, causa, motivo, dia, via: 'coach' },
    estadoPatch: { ...estadoPatch, tarefa: { ...estadoPatch.tarefa, causa, motivo, dia, voltaEm } },
  };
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
export const chaveDaTarefa = (estado) => {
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
