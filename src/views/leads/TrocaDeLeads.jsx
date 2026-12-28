// No menu da STRONIX Gestão, Leads é um item só do grupo CRM. As três telas
// dele se trocam aqui, no alto, com o endereço de cada uma.
import { AppLink } from '../../components/nav/AppLink.jsx';
import { cn } from '@/lib/utils';

const TELAS = [['leads', 'Todos os leads'], ['aulas', 'Aulas experimentais'], ['visitas', 'Visitas']];

export function TrocaDeLeads({ tela, menuHref }) {
  return (
    <nav aria-label="Telas de leads" className="gestao mb-4 flex shrink-0 md:mb-8 max-w-full overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
      <div className="inline-flex shrink-0 rounded-full bg-muted p-[3px]">
        {TELAS.map(([id, nome]) => (
          <AppLink
            key={id}
            to={menuHref(id)}
            aria-current={tela === id ? 'page' : undefined}
            className={cn(
              'grid h-8 place-items-center rounded-full px-2.5 text-[14px] font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:anel-foco focus-visible:ring-inset motion-reduce:transition-none sm:px-4 pointer-coarse:h-11',
              tela === id && 'bg-background text-foreground shadow-sm dark:bg-foreground/15',
            )}
          >
            {nome}
          </AppLink>
        ))}
      </div>
    </nav>
  );
}
