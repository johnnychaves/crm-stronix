// O que a equipe registrou na ficha do aluno, para a Linha do tempo da ficha no
// STRONIX Coach (Johnny, 27/12/2026: "aparecer pro coach também o que vem sendo
// registrado, principalmente o que os consultores vem colocando"). Puro.
// Lista fechada: { id, em, tipo, por, texto }. Fica de fora o Financeiro, o
// valor do contrato, o que o aluno escreveu, a mensagem automática e as linhas
// que o sistema grava sozinho.
import {
  ABSENCE_CONTACT_TYPE, COORDENACAO_TYPE, FINANCEIRO_TYPE, isAiInteraction, isMensagemAutomatica, isZapSignalInteraction,
} from '../src/lib/leads.js';
import { classifyInteraction, contractEventOf, isOwnerChangeText, ownerChangeText } from '../src/lib/timeline.js';
import { iso } from './_coachMetaRegras.js';

export const REGISTROS_LIDOS = 150;
const TEXTO_MAX = 1000;

const PREFIXOS = /^(?:📲\s*Mensagem WhatsApp enviada:|📞\s*Ligação:|OBSERVAÇÃO DO CADASTRO:)\s*/i;
// O texto já vem com o tipo escrito: o símbolo do começo sai.
const SIMBOLO = /^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u;
const CONTRATO = {
  matricula: 'Matrícula', renovacao: 'Renovação', cancelamento: 'Contrato cancelado',
  trancamento: 'Contrato trancado', reativacao: 'Contrato reativado',
};
// O contato concluído na Meta diária sem nada escrito.
const CONTATO_DA_META = /— Meta Diária concluída(?:\.| \(contato feito\)\.)$/;
// A observação que a pessoa digitou ao mudar a fase.
const FASE_COM_OBS = /\] — | Obs: /;

const limpo = (t) => t.replace(PREFIXOS, '').replace(SIMBOLO, '').trim();

// { tipo, texto } da linha, ou null para a que não vai ao Coach.
function lerLinha(i) {
  const t = String(i.text || '').trim();
  if (i.type === FINANCEIRO_TYPE || isMensagemAutomatica(i)) return null;
  if (isZapSignalInteraction(i)) return i.signal === 'pessoa_enviou' ? { tipo: 'WhatsApp', texto: 'Conversou com o aluno pelo WhatsApp.' } : null;
  if (i.type === ABSENCE_CONTACT_TYPE) return { tipo: 'Contato do professor', texto: limpo(t) };
  if (i.type === COORDENACAO_TYPE) return { tipo: 'Contato da coordenação', texto: limpo(t) };
  switch (classifyInteraction(i)) {
    case 'note': return { tipo: 'Anotação', texto: limpo(t) };
    case 'conversation': return { tipo: /^📞/.test(t) ? 'Ligação' : 'WhatsApp', texto: limpo(t) };
    case 'appointment': return { tipo: 'Agendamento', texto: limpo(t) };
    case 'contract': {
      const e = contractEventOf(t);
      if (!e || !CONTRATO[e.kind]) return null;
      // Cancelar, trancar e reativar contam o motivo. O texto com valor vira só o acontecimento e o plano.
      return { tipo: 'Contrato', texto: /R\$/.test(t) ? `${CONTRATO[e.kind]}${e.planName ? `, plano ${e.planName}` : ''}.` : t };
    }
    case 'status':
      if (isOwnerChangeText(t)) return { tipo: 'Responsável', texto: ownerChangeText(t) };
      return FASE_COM_OBS.test(t) ? { tipo: 'Fase', texto: ownerChangeText(limpo(t)) } : null;
    case 'system': return CONTATO_DA_META.test(t) ? { tipo: 'Contato', texto: 'Fez o contato da Meta diária.', marca: true } : null;
    default: return null;
  }
}

// Recebe as interações do aluno, da mais nova para a mais velha.
export function registrosDoAluno(interacoes) {
  const linhas = interacoes.flatMap((i) => {
    const em = iso(i.createdAt);
    const linha = em && i.consultantName ? lerLinha(i) : null;
    if (!linha?.texto) return [];
    const por = isAiInteraction(i) ? 'IA' : String(i.consultantName).trim().slice(0, 80);
    return [{ id: i.id, em, tipo: linha.tipo, por, texto: linha.texto.slice(0, TEXTO_MAX), marca: Boolean(linha.marca) }];
  });
  // A marca da Meta só aparece quando não há nada escrito pela mesma pessoa no mesmo lote.
  const escritas = new Set(linhas.filter((l) => !l.marca).map((l) => `${l.em}|${l.por}`));
  return linhas
    .filter((l) => !l.marca || !escritas.has(`${l.em}|${l.por}`))
    .map(({ id, em, tipo, por, texto }) => ({ id, em, tipo, por, texto }));
}
