// Os erros da gravação da Agenda (agendaWrites.js) em frase de tela. Nunca a
// mensagem crua do Firestore. Usado pela aba Frequência da ficha; a gaveta da aula
// ainda tem a cópia dela e pode passar a importar daqui.
import { ddmm } from '../faltosos/dias.js';

export const FRASES_DA_AGENDA = Object.freeze({
  JA_MARCADO: 'Este aluno já está nesta aula.',
  LOTADA: 'A aula lotou enquanto a tela estava aberta.',
  NAO_MARCADO: 'Este aluno já não estava marcado nesta aula.',
  JA_FIXO: 'Este aluno já é fixo neste horário.',
  SEM_VAGA_DE_FIXO: 'As vagas de horário fixo acabaram enquanto a tela estava aberta.',
  LEAD_SUMIU: 'O cadastro deste aluno foi excluído.',
  NAO_FIXO: 'Este aluno já não era fixo neste horário.',
  AULA_FECHADA: 'Esta aula foi fechada e não aceita mais mudanças.',
  ACIMA_DAS_VAGAS: 'A aula tem mais alunos que vagas. Ajuste as vagas na Grade de horários.',
  DESDE_INVALIDO: 'A data de início do horário fixo não vale.',
  JA_NA_FILA: 'Este aluno já está na fila.',
  NAO_NA_FILA: 'Este aluno já não estava na fila.',
  TEM_VAGA: 'Abriu uma vaga nesta aula. Marque o aluno direto.',
  FILA_CHEIA: 'A fila desta aula está cheia.',
  FILA_FECHADA: 'A fila desta aula já fechou.',
  AULA_NAO_COMECOU: 'A presença se confirma depois que a aula começa.',
  AULA_ANTIGA: 'Esta aula já passou do prazo para confirmar a presença, que é de 7 dias.',
  JA_CONFIRMADA: 'Esta aula já foi confirmada. Para corrigir depois do dia, fale com a recepção ou com o gestor.',
  AULA_VAZIA: 'Não tem aluno nesta aula para confirmar.',
  LISTA_MUDOU: 'A lista de alunos mudou enquanto a tela estava aberta. Confira de novo.',
  MOTIVO_VAZIO: 'Escreva o motivo.',
});

// A recusa que veio do servidor (aulaDaEquipeApi.js) já traz a frase pronta.
export const DO_SERVIDOR = 'SERVIDOR';

// true quando o erro é um dos esperados (sem console.error).
export const erroConhecido = (err) => err?.code === DO_SERVIDOR || Boolean(FRASES_DA_AGENDA[err?.code]) || err?.code === 'AULA_LOTADA';

export function fraseDoErro(err) {
  if (err?.code === DO_SERVIDOR) return err.message;
  if (err?.code === 'AULA_LOTADA') return `A aula de ${ddmm(err.dia)} já está lotada. Comece o horário fixo em ${ddmm(err.proximoDia)}.`;
  return FRASES_DA_AGENDA[err?.code] ?? 'Não deu para gravar. Tente de novo.';
}
