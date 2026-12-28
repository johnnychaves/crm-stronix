import { useContext } from 'react';
import { Building2, CreditCard, GraduationCap, LogOut, Moon, Shield, Sun, User } from 'lucide-react';
import { Avatar } from '../ui/Avatar.jsx';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator,
} from '../ui/dropdown-menu.jsx';
import { AppLink } from '../nav/AppLink.jsx';
import { soDaAula } from '../../lib/acesso.js';
import { getKanbanInitials } from '../../lib/kanban.js';
import { cn } from '../../lib/utils.js';
import { CascaDaGestao } from './cascaDaGestao.js';

const Iniciais = ({ name }) => (
  <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-marca/16 dark:bg-accent text-[13px] font-semibold text-marca-texto">{getKanbanInitials(name)}</span>
);

// Menu da conta no canto superior direito (ícone de persona). Reúne o perfil da
// academia + Plano & faturas (só para o admin) e o logout. Consultor e
// professor veem apenas a própria identidade + Sair. Super-admin puro não tem
// academia → sem perfil.
// Perfil da academia e Plano & faturas são links (profileHref e billingHref,
// montados pelo App com a academia da sessão): Ctrl+clique abre em outra aba.
// O item do menu empresta o papel e o foco ao link (asChild) e fecha o menu no
// clique. Enter pelo teclado abre na mesma aba.
function PersonaMenu({ appUser, isAdmin, profileHref, billingHref, onLogout, onHelp, onToggleTheme, isDarkMode }) {
  const gestao = useContext(CascaDaGestao);
  const superOnly = !!appUser?.superAdminOnly;
  const professor = !superOnly && !isAdmin && soDaAula(appUser);
  const role = superOnly ? 'Super-admin' : isAdmin ? 'Acesso Master' : professor ? 'Professor' : 'Consultor';
  const RoleIcon = superOnly ? Shield : isAdmin ? Shield : professor ? GraduationCap : User;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          aria-label="Sua conta"
          className={cn('rounded-full transition active:scale-95 outline-none focus-visible:anel-foco focus-visible:ring-offset-2', gestao ? 'grid place-items-center pointer-coarse:size-11 focus-visible:ring-offset-background' : 'focus-visible:ring-offset-white dark:focus-visible:ring-offset-neutral-900')}
        >
          {gestao ? <Iniciais name={appUser?.name} /> : <Avatar name={appUser?.name} size={36} />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className={gestao ? 'gestao w-64 rounded-2xl border-border p-1.5 shadow-lg [&_[role=menuitem]]:h-9 pointer-coarse:[&_[role=menuitem]]:h-11 [&_[role=menuitem]]:rounded-xl [&_[role=menuitem]]:text-[14px]' : 'w-64 rounded-xl'}>
        <div className="flex items-center gap-2.5 px-2 py-2">
          {gestao ? <Iniciais name={appUser?.name} /> : <Avatar name={appUser?.name} size={38} />}
          <div className="min-w-0">
            <div className={cn('font-semibold truncate', gestao ? 'text-[14px]' : 'text-[13.5px] text-slate-900 dark:text-white')}>{appUser?.name || 'Conta'}</div>
            <div className={cn('flex items-center gap-1', gestao ? 'text-[13px] text-muted-foreground' : 'text-[11px] font-semibold text-brand-600 dark:text-brand-400')}>
              {!gestao && <RoleIcon className="w-3 h-3" />} {role}
            </div>
          </div>
        </div>
        {isAdmin && !superOnly && (profileHref || billingHref) && (
          <>
            <DropdownMenuSeparator />
            {profileHref && (
              <DropdownMenuItem asChild className="cursor-pointer">
                <AppLink to={profileHref}>
                  <Building2 className="size-4 text-slate-500" /> Perfil da academia
                </AppLink>
              </DropdownMenuItem>
            )}
            {billingHref && (
              <DropdownMenuItem asChild className="cursor-pointer">
                <AppLink to={billingHref}>
                  <CreditCard className="size-4 text-slate-500" /> Plano &amp; faturas
                </AppLink>
              </DropdownMenuItem>
            )}
          </>
        )}
        {/* No celular o header não comporta 🎓 + tema + sino, então esses dois
            moram aqui. No desktop continuam como ícones do topo; na Gestão, o
            tema mora sempre aqui. */}
        <DropdownMenuSeparator className={gestao ? undefined : 'sm:hidden'} />
        {onHelp && (
          <DropdownMenuItem onClick={onHelp} className="cursor-pointer sm:hidden">
            <GraduationCap className="size-4 text-slate-500" /> Central de ajuda
          </DropdownMenuItem>
        )}
        {onToggleTheme && (
          <DropdownMenuItem onClick={onToggleTheme} className={cn('cursor-pointer', !gestao && 'sm:hidden')}>
            {isDarkMode ? <Sun className="size-4 text-slate-500" /> : <Moon className="size-4 text-slate-500" />}
            {isDarkMode ? 'Tema claro' : 'Tema escuro'}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onLogout} className={cn('cursor-pointer', !gestao && 'text-rose-600 focus:text-rose-600 dark:text-rose-400 dark:focus:text-rose-400')}>
          <LogOut className="size-4" /> Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export { PersonaMenu };
