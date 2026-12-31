// O selo dos perfis que não se excluem.
import { Lock } from 'lucide-react';
import { Etiqueta } from '../../meta/PartesDaMeta.jsx';

export const Fixo = ({ className }) => (
  <Etiqueta className={className}><Lock className="mr-1 size-3.5" aria-hidden="true" />Fixo</Etiqueta>
);
