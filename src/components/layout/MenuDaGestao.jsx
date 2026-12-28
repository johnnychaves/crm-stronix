// As peças do menu lateral na STRONIX Gestão. Recebem as mesmas props das de
// Sidebar.jsx, que escolhe entre as duas pelo contexto da casca.
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AppLink } from '../nav/AppLink.jsx';

const LINHA = 'flex w-full items-center rounded-xl text-left text-[14px] text-foreground outline-none transition-colors hover:bg-foreground/5 focus-visible:anel-foco focus-visible:ring-inset motion-reduce:transition-none dark:hover:bg-foreground/10';
const ACESA = 'bg-marca/13 dark:bg-foreground/[.12] font-semibold text-marca-texto hover:bg-marca/18 dark:hover:bg-foreground/[.16]';
const NUMERO = 'ml-auto shrink-0 text-[13px] font-medium text-marca-texto tabular-nums';

// Com `href` é link de verdade; sem, é botão. Os dois têm a mesma aparência.
function Linha({ href, onNavigate, onClick, active, className, children }) {
  const classes = cn(LINHA, active && ACESA, className);
  return href
    ? <AppLink to={href} onNavigate={onNavigate} aria-current={active ? 'page' : undefined} className={classes}>{children}</AppLink>
    : <button type="button" onClick={onClick} className={classes}>{children}</button>;
}

const Icone = ({ aceso, children }) => (
  <span aria-hidden="true" className={cn('shrink-0 [&_svg]:stroke-[1.7]', aceso ? 'text-marca' : 'text-muted-foreground')}>{children}</span>
);

// O balão é irmão do link, nunca filho (ver o SidebarItem).
const comNovo = (linha, novo) => <div className="relative">{linha}<div className="absolute top-1/2 right-2 flex -translate-y-1/2">{novo}</div></div>;

export function ItemDaGestao({ icon, label, active, badge, href, onNavigate, onClick, novo }) {
  const linha = (
    <Linha href={href} onNavigate={onNavigate} onClick={onClick} active={active} className="h-9 gap-3 px-3 pointer-coarse:h-11">
      <Icone aceso={active}>{icon}</Icone>
      <span className={cn('min-w-0 truncate', novo && 'pr-14')}>{label}</span>
      {badge != null && <span className={cn(NUMERO, novo && 'mr-14')}>{badge}</span>}
    </Linha>
  );
  if (!novo) return linha;
  return comNovo(linha, novo);
}

export function GrupoDaGestao({ icon, label, active, open, onToggle, children }) {
  return (
    <div>
      <button type="button" onClick={onToggle} aria-expanded={!!open} className={cn(LINHA, 'h-9 gap-3 px-3 pointer-coarse:h-11', active && 'font-semibold')}>
        <Icone aceso={active}>{icon}</Icone>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <ChevronRight aria-hidden="true" className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-90')} />
      </button>
      {/* Fechado, o que está dentro sai do Tab e da leitura de tela. */}
      <div inert={!open} className={cn('grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none', open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
        <div className="min-h-0 overflow-hidden"><div className="flex flex-col gap-0.5 py-0.5">{children}</div></div>
      </div>
    </div>
  );
}

export function SubItemDaGestao({ label, active, badge, badgeTexto, href, onNavigate, onClick, novo }) {
  const linha = (
    <Linha href={href} onNavigate={onNavigate} onClick={onClick} active={active} className={cn('h-8 gap-2 pr-3 pl-[42px] pointer-coarse:h-11', !active && 'text-muted-foreground')}>
      <span className="min-w-0 truncate">{label}</span>
      {badge > 0 && <span className={NUMERO}>{badge}{badgeTexto && <span className="sr-only"> {badgeTexto}</span>}</span>}
    </Linha>
  );
  if (!novo) return linha;
  // O ponto do "Novo" fica no recuo, à esquerda, e o nome usa a linha inteira.
  return <div className="relative">{linha}<div className="absolute top-1/2 left-[17px] flex -translate-y-1/2">{novo}</div></div>;
}
