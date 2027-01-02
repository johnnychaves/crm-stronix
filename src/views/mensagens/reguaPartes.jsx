// As peças das réguas de leads que a lista e o editor dividem: o ícone de cada
// régua e de cada tipo de etapa. O texto sempre diz o tipo.
/* eslint-disable react-refresh/only-export-components */
import { CalendarX2, Hourglass, MessageCircle, Phone, Ticket, UserPlus } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { Icone } from '../financeiro/pecas.jsx';

const DA_REGUA = { faltou: CalendarX2, veio: Hourglass, cadastro: UserPlus };
export const DA_ETAPA = Object.freeze({
  zap: { Icone: MessageCircle, nome: 'WhatsApp' },
  tarefa: { Icone: Phone, nome: 'Ligação na Meta diária' },
  passe: { Icone: Ticket, nome: 'Passe livre' },
});

export const IconeDaRegua = ({ id, className }) => <Icone de={DA_REGUA[id] || UserPlus} assunto="laranja" className={className} />;

export function IconeDaEtapa({ tipo, className }) {
  const { Icone: Desenho } = DA_ETAPA[tipo] || DA_ETAPA.zap;
  return <span aria-hidden="true" className={cn('grid size-8 shrink-0 place-items-center rounded-full bg-foreground/[.08]', className)}><Desenho className="size-4" strokeWidth={2} /></span>;
}
