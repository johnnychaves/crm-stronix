// As peças do Agora de um aluno que as Metas do professor e da coordenação dividem.
import { ChevronRight } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { Rosto, Telefone } from '../lista/pecas.jsx';
import { BOTAO, Etiqueta } from './PartesDaMeta.jsx';

export function Topo({ leadId, nome, lead, assunto, etiqueta, etiquetaNoCelular = false }) {
  return (
    <div className="flex items-center gap-3">
      <Rosto nome={nome} foto={lead?.photoUrl} className="size-10 [&_[data-slot=avatar-fallback]]:bg-background dark:[&_[data-slot=avatar-fallback]]:bg-tinta-forte [&_[data-slot=avatar-fallback]]:text-assunto-texto" />
      <div className="min-w-0 flex-1">
        <h2 className="text-[17px] leading-[22px] font-semibold tracking-[-.01em]">
          <LeadLink leadId={leadId} draggable={false} className="relative inline-flex max-w-full items-center gap-0.5 rounded-md outline-none after:absolute after:-inset-x-2 after:-inset-y-3 hover:underline focus-visible:anel-foco">
            <span className="truncate">{nome}</span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="sr-only">, abrir ficha</span>
          </LeadLink>
        </h2>
        {lead && <p className="truncate text-[14px] leading-5 text-muted-foreground tabular-nums"><Telefone lead={lead} comNome /></p>}
      </div>
      <Etiqueta assunto={assunto} className={etiquetaNoCelular ? undefined : 'max-sm:hidden'}>{etiqueta}</Etiqueta>
    </div>
  );
}

export const Pular = ({ onPular }) => onPular && <Button size="lg" variant="ghost" className="-mr-2 px-2.5 font-normal text-muted-foreground hover:bg-tinta-forte max-sm:h-11 max-sm:w-full sm:ml-auto" onClick={onPular}>Pular por agora</Button>;
export const Outro = ({ onClick, children, ...props }) => <Button size="lg" variant="secondary" className={BOTAO} onClick={onClick} {...props}>{children}</Button>;
