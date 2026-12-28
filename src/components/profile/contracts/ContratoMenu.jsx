// Os três pontinhos do contrato: tudo que não é o botão principal. Cancelar
// fica separado, em vermelho. A ação só roda depois de o menu fechar, senão ele
// tiraria o foco da janela que ela abre.
import { useRef } from 'react';
import { ArrowRightLeft, Ban, CalendarClock, CalendarPlus, Ellipsis, FileSignature, PauseCircle, Pencil, PlayCircle, Undo2 } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../ui/dropdown-menu.jsx';
import { BOTAO_CONTORNO, BOTAO_GRANDE } from '../../../views/financeiro/estilos.js';
import { cn } from '../../../lib/utils.js';

// Pelos nomes que o heroActionsOf devolve, mais `assinatura`.
const ITEM = {
  corrigir: { rotulo: 'Corrigir contrato', Icone: Pencil },
  trancar: { rotulo: 'Trancar', Icone: PauseCircle },
  reativar: { rotulo: 'Reativar', Icone: PlayCircle },
  mudarVolta: { rotulo: 'Mudar a volta', Icone: CalendarClock },
  desfazer: { rotulo: 'Desfazer trancamento', Icone: Undo2 },
  transferir: { rotulo: 'Transferir', Icone: ArrowRightLeft },
  darDias: { rotulo: 'Mudar validade', Icone: CalendarPlus },
  assinatura: { rotulo: 'Assinatura', Icone: FileSignature },
  cancelar: { rotulo: 'Cancelar contrato', Icone: Ban },
};
const LINHA = 'h-11 cursor-pointer gap-3 rounded-xl px-3 text-[14.5px]';

// `itens`: [{ id, rotulo?, onSelect }]. Sem nenhum, os pontinhos não aparecem.
export function ContratoMenu({ itens, rotulo = 'Mais ações do contrato', disabled }) {
  const depois = useRef(null);
  if (!itens.length) return null;
  const linha = ({ id, rotulo: nome, onSelect }) => {
    const { rotulo: padrao, Icone } = ITEM[id];
    const perigo = id === 'cancelar';
    return (
      <DropdownMenuItem key={id} onSelect={() => { depois.current = onSelect; }} className={cn(LINHA, perigo && 'text-rose-700 focus:text-rose-700 dark:text-rose-300 dark:focus:text-rose-300')}>
        <Icone className={cn('size-[18px]', perigo ? 'text-current' : 'text-muted-foreground')} aria-hidden="true" />
        {nome || padrao}
      </DropdownMenuItem>
    );
  };
  const comuns = itens.filter((i) => i.id !== 'cancelar');
  const cancelar = itens.filter((i) => i.id === 'cancelar');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={rotulo} disabled={disabled} className={cn(BOTAO_CONTORNO, BOTAO_GRANDE, 'w-11 shrink-0 px-0 disabled:opacity-50 data-[state=open]:bg-muted')}>
        <Ellipsis size={20} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-[248px] rounded-2xl p-1.5"
        onCloseAutoFocus={() => {
          const acao = depois.current;
          depois.current = null;
          if (acao) setTimeout(acao, 0);
        }}
      >
        {comuns.map(linha)}
        {comuns.length > 0 && cancelar.length > 0 && <DropdownMenuSeparator />}
        {cancelar.map(linha)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
