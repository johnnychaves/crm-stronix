// A situação de uma pessoa numa lista de achados da Gestão (a busca do topo e as
// janelas que pedem uma pessoa): a pílula e o anel da foto na mesma cor (Johnny,
// 28/12/2026, sobre a busca: "tu tirou as cores também de ativo, inativo, lead").
import { assuntoDoEstado } from '../../lib/leadState.js';
import { stateChipText } from '../../lib/profileBand.js';
import { cn } from '../../lib/utils.js';
import { Badge } from './badge.jsx';

export const SituacaoDaPessoa = ({ estado }) => (
  <Badge variant="secondary" data-assunto={assuntoDoEstado(estado)} className="h-6 shrink-0 bg-tinta-forte px-2.5 text-assunto-texto">
    {stateChipText(estado.label)}
  </Badge>
);

export const AnelDaSituacao = ({ estado, className, children }) => (
  <span data-assunto={assuntoDoEstado(estado)} style={{ outlineColor: 'var(--assunto)' }} className={cn('shrink-0 rounded-full outline-2 outline-offset-2 outline-solid', className)}>
    {children}
  </span>
);
