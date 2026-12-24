// O menu ⋯ de uma parcela em aberto (spec 2026-12-01, "Aba A receber"):
// Receber, Trocar vencimento, Renegociar (só em contrato), Abrir ficha e
// Cancelar parcela, cada ação pela permissão do perfil (acoesDoFinanceiro). A ação roda depois de o menu fechar e
// devolver o foco ao botão, como no menu da aba Financeiro da ficha: assim a
// janela que abre guarda o botão para devolver o foco.
import { useRef } from 'react';
import { MoreHorizontal } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useLeadProfile } from '../../contexts/LeadProfileContext.jsx';

export function MenuDaParcela({ titulo, nome, pode, podeLink = false, onAcao }) {
  const depois = useRef(null);
  const { leadHref, from } = useLeadProfile();
  const ficha = leadHref?.(titulo.leadId);
  const quando = (tipo) => () => { depois.current = () => onAcao(tipo); };
  const oque = titulo.contratoId ? `da parcela ${titulo.rotulo}` : titulo.descricao ? `da cobrança ${titulo.descricao}` : 'da cobrança avulsa';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Mais ações ${oque} de ${nome}`}
        className="grid size-8 place-items-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:anel-foco data-[state=open]:bg-muted"
      >
        <MoreHorizontal size={15} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-52 rounded-xl"
        onCloseAutoFocus={() => {
          const run = depois.current;
          depois.current = null;
          if (run) setTimeout(run, 0);
        }}
      >
        {pode.receber && <DropdownMenuItem onSelect={quando('receber')} className="cursor-pointer">Receber</DropdownMenuItem>}
        {podeLink && <DropdownMenuItem onSelect={quando('link')} className="cursor-pointer">Link para pagar</DropdownMenuItem>}
        {pode.vencimento && <DropdownMenuItem onSelect={quando('trocar')} className="cursor-pointer">Trocar vencimento</DropdownMenuItem>}
        {titulo.contratoId && pode.renegociar && <DropdownMenuItem onSelect={quando('renegociar')} className="cursor-pointer">Renegociar</DropdownMenuItem>}
        {ficha && (
          <DropdownMenuItem asChild className="cursor-pointer">
            <AppLink to={`${ficha}/financeiro`} state={{ from: from ?? null }}>Abrir ficha</AppLink>
          </DropdownMenuItem>
        )}
        {pode.cancelar && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={quando('cancelar')} className="cursor-pointer text-rose-700 focus:text-rose-700 dark:text-rose-300 dark:focus:text-rose-300">
              Cancelar parcela
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
