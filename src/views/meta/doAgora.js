// O que o bloco Agora e a fila da Meta diária da Gestão dividem: as cores da
// tarefa e da presença e as saídas do Conversar.
import { MessageCircle } from 'lucide-react';
import { StronizapMark } from '../../components/brand/StronizapMark.jsx';
import { DAILY_GOAL_CATEGORIES as C } from '../../lib/leads.js';
import { FOCO_ESPERA } from '../../lib/metaFocoCodes.js';

export const TOM_DA_PRESENCA = { ok: 'text-tranquilo-texto', warn: 'text-atencao-texto', late: 'text-grave-texto' };

// A cor da tarefa: vermelho no que passou, amarelo no que pede atenção, laranja
// em quem espera resposta e azul no resto.
export function assuntoDaTarefa(slug, tom) {
  if (tom === 'late') return 'grave';
  if (slug === FOCO_ESPERA) return 'laranja';
  return tom === 'warn' || slug === C.RENOVACAO || slug === C.VENCIDO ? 'atencao' : 'azul';
}

export const saidasDaConversa = ({ onWhatsapp, onStronizap }) => [
  { id: 'whatsapp', nome: 'WhatsApp', Icone: MessageCircle, acao: onWhatsapp },
  { id: 'stronizap', nome: onStronizap ? 'Stronizap' : 'Stronizap não conectado', Icone: StronizapMark, acao: onStronizap, desligado: !onStronizap },
];
