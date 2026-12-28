import { Avatar, AvatarFallback, AvatarImage } from '../../../components/gestao/avatar.jsx';
import { cn } from '../../../lib/utils.js';
import { fotoDe } from '../../../lib/equipe/ficha.js';

const iniciais = (nome) => String(nome || '?').trim().split(/\s+/)
  .filter((_, i, a) => i === 0 || i === a.length - 1).map((w) => w[0]).join('').toUpperCase();

// A foto da pessoa da equipe ou, sem foto, as iniciais. O nome está sempre ao lado.
export function FotoDaPessoa({ pessoa, grande = false }) {
  const url = fotoDe(pessoa);
  return (
    <Avatar className={grande ? 'size-[72px]' : 'size-10'} aria-hidden="true">
      {url && <AvatarImage src={url} alt="" className="object-cover" />}
      <AvatarFallback className={cn('bg-secondary font-semibold text-secondary-foreground', grande ? 'text-[24px]' : 'text-[14px]')}>{iniciais(pessoa?.nome)}</AvatarFallback>
    </Avatar>
  );
}
