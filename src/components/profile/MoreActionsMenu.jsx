import { useRef } from 'react';
import { Ban, History, MoreHorizontal, Trash, Users, UserX } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../ui/dropdown-menu.jsx';

// "Mais ações" do cabeçalho da ficha: as ações que não se repetem todo dia e
// que encerram ou apagam (marcar perda, excluir). Cada uma só entra para quem
// tem a permissão (canLoss, canDelete), e o lead em Perda não recebe o
// canLoss; sem nenhuma, o botão não existe. O gatilho é o DropdownMenuTrigger,
// pelo mesmo motivo do ReferralsMenu.
//
// O Marcar perda abre o LossReasonModal, que ainda não é um Dialog e leva o foco
// para a lista de motivos. Ela só abre depois de o menu fechar (a lista do menu
// prende o foco enquanto existe), e o menu não devolve o foco ao botão nesse
// caso, senão ele ficaria atrás do fundo escuro da janela.
//
// O Registro geral (toda academia, quem tem "Ver o Registro geral") vem primeiro
// e abre a gaveta do mesmo jeito, depois de o menu fechar. `triggerRef` deixa a
// ficha devolver o foco ao botão quando a gaveta fecha.
export function MoreActionsMenu({ isClient, canRegistro = false, onRegistro, canComunidade = false, onComunidade, canQuerCancelar = false, onQuerCancelar, canLoss, lossDisabled, onLoss, canDelete, onDelete, triggerRef }) {
  const afterClose = useRef(null);
  if (!canRegistro && !canComunidade && !canQuerCancelar && !canLoss && !canDelete) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={triggerRef}
        data-tutorial={canRegistro ? 'novidade-registro' : undefined}
        aria-label="Mais ações"
        title="Mais ações"
        className="grid size-9 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:anel-foco data-[state=open]:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white dark:data-[state=open]:bg-white/[0.06]"
      >
        <MoreHorizontal size={16} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-52 rounded-xl"
        onCloseAutoFocus={(e) => {
          const run = afterClose.current;
          afterClose.current = null;
          if (run) { e.preventDefault(); run(); }
        }}
      >
        {canRegistro && (
          <DropdownMenuItem onSelect={() => { afterClose.current = onRegistro; }} className="cursor-pointer">
            <History className="size-4 text-slate-500 dark:text-slate-400" aria-hidden="true" /> Registro geral
          </DropdownMenuItem>
        )}
        {canComunidade && (
          <DropdownMenuItem onSelect={() => { afterClose.current = onComunidade; }} className="cursor-pointer">
            <Users className="size-4 text-slate-500 dark:text-slate-400" aria-hidden="true" /> Nome e foto na Comunidade
          </DropdownMenuItem>
        )}
        {(canRegistro || canComunidade) && (canQuerCancelar || canLoss || canDelete) && <DropdownMenuSeparator />}
        {canQuerCancelar && (
          <DropdownMenuItem onSelect={() => { afterClose.current = onQuerCancelar; }} className="cursor-pointer">
            <UserX className="size-4 text-slate-500 dark:text-slate-400" aria-hidden="true" /> Quer cancelar
          </DropdownMenuItem>
        )}
        {canLoss && (
          <DropdownMenuItem disabled={lossDisabled} onSelect={() => { afterClose.current = onLoss; }} className="cursor-pointer">
            <Ban className="size-4 text-slate-500 dark:text-slate-400" aria-hidden="true" /> Marcar perda
          </DropdownMenuItem>
        )}
        {(canQuerCancelar || canLoss) && canDelete && <DropdownMenuSeparator />}
        {canDelete && (
          <DropdownMenuItem onSelect={onDelete} className="cursor-pointer text-rose-700 focus:text-rose-700 dark:text-rose-300 dark:focus:text-rose-300">
            <Trash className="size-4 text-rose-600 dark:text-rose-300" aria-hidden="true" /> {isClient ? 'Excluir cliente' : 'Excluir lead'}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
