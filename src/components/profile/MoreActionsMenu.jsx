import { useRef } from 'react';
import { Ban, ChevronDown, CreditCard, History, Trash, Users, UserX } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../ui/dropdown-menu.jsx';
import { cn } from '../../lib/utils.js';

// "Mais ações" do cabeçalho da ficha, no lugar do antigo Ligar (Johnny,
// 24/12/2026): o que não se repete todo dia, em três grupos. Pagamento é o
// cartão do plano com recorrência, Cadastro é o Registro geral e a Comunidade,
// e Saída é o Quer cancelar, o Marcar perda e o Excluir. Cada um só entra para
// quem tem a permissão; sem nenhum, o botão não existe. O gatilho é o
// DropdownMenuTrigger, pelo mesmo motivo do ReferralsMenu.
//
// O que abre janela ou gaveta só abre depois de o menu fechar (a lista do menu
// prende o foco enquanto existe), e o menu não devolve o foco ao botão nesse
// caso, senão ele ficaria atrás do fundo escuro. `triggerRef` deixa a ficha
// devolver o foco ao botão quando ela fecha.
//
// `cartoes` são os contratos no cartão: `{ id, nome, selo }`, o selo do
// `seloDoCartao`. O nome do plano só aparece com mais de um. O ponto no botão
// avisa sem abrir o menu: vermelho no recusado ou vencido, âmbar no que falta
// cadastrar ou está para vencer.
const TEXTO = {
  verde: 'text-emerald-700 dark:text-emerald-300', ambar: 'text-amber-800 dark:text-amber-300',
  vermelho: 'text-rose-700 dark:text-rose-300', cinza: 'text-muted-foreground',
};
const ITEM = 'h-9 cursor-pointer gap-2.5 rounded-lg px-2 text-[13.5px]';
const ICONE = 'size-4 text-slate-500 dark:text-slate-400';

export function MoreActionsMenu({
  isClient, cartoes = [], onCartao, canRegistro = false, onRegistro, canComunidade = false, onComunidade,
  canQuerCancelar = false, onQuerCancelar, canLoss, lossDisabled, onLoss, canDelete, onDelete, triggerRef,
}) {
  const afterClose = useRef(null);
  const abrir = (acao) => () => { afterClose.current = acao; };
  const grupos = [
    cartoes.length > 0 && ['Pagamento', cartoes.map((c) => (
      <DropdownMenuItem key={c.id} onSelect={abrir(() => onCartao(c.id))} className={ITEM}>
        <CreditCard className={ICONE} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{cartoes.length > 1 ? `Cartão, ${c.nome}` : 'Cartão'}</span>
        <span className={cn('shrink-0 text-[12.5px] font-medium', TEXTO[c.selo.tom])}>{c.selo.texto}</span>
      </DropdownMenuItem>
    ))],
    (canRegistro || canComunidade) && ['Cadastro', [
      canRegistro && (
        <DropdownMenuItem key="registro" onSelect={abrir(onRegistro)} className={ITEM}>
          <History className={ICONE} aria-hidden="true" /> Registro geral
        </DropdownMenuItem>
      ),
      canComunidade && (
        <DropdownMenuItem key="comunidade" onSelect={abrir(onComunidade)} className={ITEM}>
          <Users className={ICONE} aria-hidden="true" /> Nome e foto na Comunidade
        </DropdownMenuItem>
      ),
    ]],
    (canQuerCancelar || canLoss || canDelete) && ['Saída', [
      canQuerCancelar && (
        <DropdownMenuItem key="quer-cancelar" onSelect={abrir(onQuerCancelar)} className={ITEM}>
          <UserX className={ICONE} aria-hidden="true" /> Quer cancelar
        </DropdownMenuItem>
      ),
      canLoss && (
        <DropdownMenuItem key="perda" disabled={lossDisabled} onSelect={abrir(onLoss)} className={ITEM}>
          <Ban className={ICONE} aria-hidden="true" /> Marcar perda
        </DropdownMenuItem>
      ),
      canDelete && (
        <DropdownMenuItem key="excluir" onSelect={onDelete} className={cn(ITEM, 'text-rose-700 focus:text-rose-700 dark:text-rose-300 dark:focus:text-rose-300')}>
          <Trash className="size-4 text-rose-600 dark:text-rose-300" aria-hidden="true" /> {isClient ? 'Excluir cliente' : 'Excluir lead'}
        </DropdownMenuItem>
      ),
    ]],
  ].filter(Boolean);
  if (!grupos.length) return null;
  const alerta = cartoes.find((c) => c.selo.tom === 'vermelho') || cartoes.find((c) => c.selo.tom !== 'verde');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={triggerRef}
        data-tutorial={canRegistro ? 'novidade-registro' : undefined}
        aria-label={alerta ? `Mais ações, cartão: ${alerta.selo.texto.toLowerCase()}` : 'Mais ações'}
        className="relative inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-[12.5px] font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:anel-foco active:scale-[.98] data-[state=open]:bg-slate-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08] dark:data-[state=open]:bg-white/[0.08]"
      >
        Mais ações
        <ChevronDown size={14} aria-hidden="true" className="text-slate-400" />
        {alerta && <span aria-hidden="true" className={cn('absolute -right-1 -top-1 size-2.5 rounded-full border-2 border-card dark:border-page', alerta.selo.tom === 'vermelho' ? 'bg-rose-600' : 'bg-amber-500')} />}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-[272px] rounded-xl p-1.5"
        onCloseAutoFocus={(e) => {
          const run = afterClose.current;
          afterClose.current = null;
          if (run) { e.preventDefault(); run(); }
        }}
      >
        {grupos.map(([nome, itens], i) => (
          <DropdownMenuGroup key={nome} aria-label={nome}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="px-2 pb-1 pt-1.5 text-[12px] font-medium text-muted-foreground">{nome}</DropdownMenuLabel>
            {itens}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
