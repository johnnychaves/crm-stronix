// O cartão do Pipeline da Gestão. O nome, a situação numa frase e, embaixo, de
// onde veio e quem cuida. As frases e as cores saem de src/lib/pipelineCartao.js.
import { memo } from 'react';
import { ArrowUpRight, Ban, Check, CircleAlert, Dumbbell, Ellipsis, MapPin, MessageCircle, Phone } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { Avatar, AvatarFallback } from '../../components/gestao/avatar.jsx';
import { Button } from '../../components/gestao/button.jsx';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../../components/gestao/dropdown-menu.jsx';
import { getKanbanInitials, opcoesId } from '../../lib/kanban.js';
import { avisoDoCartao, detalheDoCartao, situacaoDoCartao, valorDoContrato } from '../../lib/pipelineCartao.js';

const ICONES = { venda: Check, perda: Ban, alerta: CircleAlert, mensagem: MessageCircle, ligacao: Phone, visita: MapPin, aula: Dumbbell };
const TONS = {
  grave: 'font-medium text-grave-texto',
  atencao: 'font-medium text-atencao-texto',
  tranquilo: 'font-medium text-tranquilo-texto',
  normal: 'font-medium text-foreground',
  apagado: 'text-muted-foreground',
};

function OpcoesDoCartao({ lead, etapas, saida, podeMover, onMover, onFechouMenu }) {
  // Cliente que já fechou não volta de etapa (planStageMove recusa).
  const move = podeMover && lead.status !== 'Venda';
  const renovacao = Boolean(lead._renewalCard);
  const destinos = renovacao ? [] : etapas.filter((e) => e !== lead.status);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          id={opcoesId(lead.id)}
          size="icon-sm"
          variant="ghost"
          aria-label={`Opções de ${lead.name}`}
          className="absolute top-2 right-2 text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-foreground/10 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100 pointer-coarse:after:absolute pointer-coarse:after:-inset-2"
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60" onCloseAutoFocus={onFechouMenu}>
        <DropdownMenuItem asChild className="min-h-9">
          <LeadLink leadId={lead.id} draggable={false}>Abrir a ficha</LeadLink>
        </DropdownMenuItem>
        {/* No toque sairia do app para uma guia nova, sem o Voltar. */}
        <DropdownMenuItem asChild className="min-h-9 pointer-coarse:hidden">
          <LeadLink leadId={lead.id} draggable={false} target="_blank" rel="noopener">
            Abrir em outra guia
            <ArrowUpRight className="ml-auto text-muted-foreground" />
          </LeadLink>
        </DropdownMenuItem>
        {move && destinos.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Mover para</DropdownMenuLabel>
            {destinos.map((e) => (
              <DropdownMenuItem key={e} className="min-h-9" onSelect={() => onMover(lead, e)}>{e}</DropdownMenuItem>
            ))}
          </>
        )}
        {move && (
          <>
            <DropdownMenuSeparator />
            {/* Em Renovações as colunas seguem o vencimento: a única volta é
                desfazer a recusa, e o cliente cai na coluna do prazo dele. */}
            {renovacao && lead.renewalDeclined && (
              <DropdownMenuItem className="min-h-9" onSelect={() => onMover(lead, etapas[0])}>Desfazer a recusa</DropdownMenuItem>
            )}
            <DropdownMenuItem className="min-h-9" onSelect={() => onMover(lead, 'Venda')}>
              <i aria-hidden="true" className="size-2.5 rounded-full bg-tranquilo" />{saida.vende}
            </DropdownMenuItem>
            {lead.status !== 'Perda' && (
              <DropdownMenuItem className="min-h-9" onSelect={() => onMover(lead, 'Perda')}>
                <i aria-hidden="true" className="size-2.5 rounded-full bg-grave" />{saida.perde}
              </DropdownMenuItem>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// memo: o cartão só redesenha quando muda ele, o relógio do minuto ou o arrasto
// dele. Por isso `lastMs` e `agoraMs` são números, e não datas.
export const CartaoDoQuadro = memo(function CartaoDoQuadro({
  lead, lastMs, agoraMs, levando, podeMover, funilDeClientes, etapas, saida,
  onDragStart, onDragEnd, onMover, onFechouMenu,
}) {
  const agora = new Date(agoraMs);
  const situacao = situacaoDoCartao(lead, agora);
  const aviso = avisoDoCartao(lead, lastMs, agora);
  const Icone = ICONES[situacao.icone];
  const vendido = lead.status === 'Venda';
  return (
    <article
      draggable={podeMover}
      onDragStart={(e) => onDragStart(e, lead.id)}
      onDragEnd={onDragEnd}
      className={cn(
        'group relative shrink-0 rounded-2xl bg-muted transition-[background-color,opacity] hover:bg-secondary motion-reduce:transition-none dark:hover:bg-accent',
        podeMover && 'cursor-grab active:cursor-grabbing',
        levando && 'opacity-35'
      )}
    >
      {/* O link envolve o conteúdo, e o arrasto fica com o <article>. */}
      <LeadLink
        leadId={lead.id}
        draggable={false}
        className={cn('block rounded-2xl px-3.5 py-3 outline-none focus-visible:ring-inset focus-visible:anel-foco', podeMover && 'cursor-[inherit]')}
      >
        <span className="block truncate pr-7 text-[14px] leading-5 font-semibold" title={lead.name}>{lead.name}</span>
        <span className={cn('mt-1 flex items-center gap-1.5 text-[13px] leading-[18px]', TONS[situacao.tom])}>
          {Icone && <Icone className="size-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />}
          <span className="truncate" title={situacao.texto}>{situacao.texto}</span>
        </span>
        {aviso && <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">{aviso}</span>}
        <span className="mt-2 flex min-h-[18px] items-end justify-between gap-2">
          <span className="min-w-0 truncate text-[13px] leading-[18px] text-muted-foreground">{detalheDoCartao(lead, funilDeClientes)}</span>
          {vendido ? (
            <span className="shrink-0 text-[14px] leading-[18px] font-semibold tabular-nums">{valorDoContrato(lead)}</span>
          ) : lead.consultantName ? (
            <Avatar className="-my-0.5 size-[22px]" title={`Consultor: ${lead.consultantName}`}>
              <AvatarFallback className="bg-foreground/10 text-[10px] font-semibold text-foreground">
                <span aria-hidden="true">{getKanbanInitials(lead.consultantName)}</span>
                <span className="sr-only">Consultor: {lead.consultantName}</span>
              </AvatarFallback>
            </Avatar>
          ) : (
            <span className="shrink-0 text-[13px] leading-[18px] text-muted-foreground">Sem consultor</span>
          )}
        </span>
      </LeadLink>
      <OpcoesDoCartao lead={lead} etapas={etapas} saida={saida} podeMover={podeMover} onMover={onMover} onFechouMenu={onFechouMenu} />
    </article>
  );
});
