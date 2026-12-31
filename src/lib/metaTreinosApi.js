// Os pedidos da Meta diária sobre treinos, mensagens e avaliações, que o
// servidor busca no STRONIX Coach (api/_metaDosTreinos.js).
import { pedir } from './coordenacaoApi.js';

export const lerMetaDosTreinos = (professorId = null) => pedir(
  'meta-treinos', { professorId }, 'Não deu para ler os treinos e as mensagens agora.',
);
// `tipo`: observacao, nota, checkin, combinado ou avaliacao. Sem `resposta` nos
// dados, é o "Já vi".
export const gravarNaMetaDosTreinos = ({ leadId, professorId = null, tipo, dados }) => pedir(
  'meta-treinos-gravar', { leadId, professorId, tipo, dados }, 'Não deu para enviar agora. Tente de novo.',
);
