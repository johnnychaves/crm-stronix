import { useState, memo } from 'react';
import { getSafeDateOrNull } from '../lib/dates.js';
import { lastInteractionDateOf } from '../lib/leadStatus.js';
import { daysToExpiryOf } from '../lib/renewalGoal.js';
import { LIFECYCLE_BUCKETS } from '../lib/leadQueries.js';
import { fmtBRL } from '../lib/format.js';
import { getKanbanColumnAccent, getKanbanAvatarPalette, getKanbanInitials, fmtKanbanRelDate, KANBAN_PAGE_SIZE, kanbanSilence, isOverdueLead, columnHeadingId } from '../lib/kanban.js';
import { cn } from '@/lib/utils';
import { FollowUpIcon } from '../components/ui/Badges.jsx';
import { LeadLink } from '../components/nav/AppLink.jsx';
import { LossReasonModal } from '../modals/LossReasonModal.jsx';
import { AlertCircle, ArrowRightLeft, ArrowUpRight, Ban, Check, CheckCircle, SlidersHorizontal, TrendingUp } from 'lucide-react';
import { FunnelSwitcher, StageBar } from '../components/layout/FunnelSwitcher.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover.jsx';
import { FOCUS_RING } from '../components/focusRing.js';
import { FilterBar, FilterChip, PeriodControl } from './dashboard/DashFilterBar.jsx';
import { useKanbanBoard } from '../hooks/useKanbanBoard.js';
import { LancarDoQuadro } from '../components/pipeline/LancarDoQuadro.jsx';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog.jsx';
import { ConsultoresControl } from './relatorios/RelatoriosToolbar.jsx';

// Avatar de iniciais compacto (card 22px / bubble 24px). O KanbanAvatar
// derivaria a fonte do tamanho; o protótipo fixa 9px/9.5px weight 700.
function InitialsAvatar({ name = '', size = 22, textSize = 9 }) {
  const [bg, fg, fgDark] = getKanbanAvatarPalette(name);
  return (
    <span
      className="rounded-full grid place-items-center font-bold shrink-0 [color:var(--ka-fg)] dark:[color:var(--ka-fg-dark)]"
      style={{ width: size, height: size, background: bg, fontSize: textSize, '--ka-fg': fg, '--ka-fg-dark': fgDark || fg }}
    >
      {getKanbanInitials(name)}
    </span>
  );
}

// --- Card do Kanban: leitura do lead → o que a ficha mostra -----------------

// Etiqueta da linha 1, em letra normal e 11px (era 9,5px em caixa alta). Só
// aparece quando informa algo: agendado para amanhã ou semana que vem não é
// notícia, então não leva selo.
function cardBadge({ isWon, isLost, isOverdue, isToday, hasFollowUp, renewalDaysLeft }) {
  // Card do funil Renovações: o que importa é o relógio do contrato, não o
  // follow-up. Quanto menos tempo sobra, mais quente a etiqueta.
  if (Number.isFinite(renewalDaysLeft)) {
    const tom = renewalDaysLeft <= 7
      ? 'bg-rose-500/[0.07] text-rose-700 dark:text-rose-400'
      : renewalDaysLeft <= 30
        ? 'bg-amber-500/10 text-[#B45309] dark:text-amber-300'
        : 'bg-[#EAF0FF] text-[#1C3FC4] dark:bg-brand-500/15 dark:text-brand-300';
    // <= 0 pega os três casos do último dia de uma vez: o -0 do contrato que
    // vence mais cedo hoje, o 0 redondo, e o negativo da aba aberta desde antes
    // do vencimento. "Vence em 0d" não é como uma pessoa fala.
    const label = renewalDaysLeft <= 0 ? 'Vence hoje' : `Vence em ${renewalDaysLeft}d`;
    return { label, className: tom };
  }
  if (isWon) return { label: 'Matriculado', className: 'bg-emerald-500/[0.08] text-[#0F9D6E] dark:text-emerald-300' };
  if (isLost) return { label: 'Perdido', className: 'bg-[#eef0f5] text-slate-500 dark:bg-white/[0.06] dark:text-neutral-400' };
  if (isOverdue) return { label: 'Atrasado', className: 'bg-rose-500/[0.07] text-rose-700 dark:text-rose-400' };
  if (isToday) return { label: 'Hoje', className: 'bg-[#EAF0FF] text-[#1C3FC4] dark:bg-brand-500/15 dark:text-brand-300' };
  if (!hasFollowUp) return { label: 'Sem agenda', className: 'bg-amber-500/10 text-[#B45309] dark:text-amber-300' };
  return null;
}

// "ontem às 15:30". O tipo e a data ficam em pedaços separados da linha do
// compromisso, então a data não leva o "·" que o fmtKanbanRelDateTime traria.
const relWhen = (dt) =>
  `${fmtKanbanRelDate(dt).toLowerCase()} às ${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;

// Rótulo curto do tipo de follow-up, casando com os ícones de FollowUpIcon.
const followUpLabel = (type) => {
  if (type === 'Ligação') return 'Ligação';
  if (type === 'Presencial' || type === 'Visita') return 'Visita';
  if (type === 'Aula Experimental' || type === 'Aula experimental') return 'Aula';
  return 'Mensagem';
};

// Cor do bloco de compromisso e do rodapé — é o que faz uma coluna cheia de
// atrasados aparecer como bloco, em vez de card a card.
const COMMITMENT_TONE = {
  overdue: 'text-rose-700 dark:text-rose-400',
  none: 'text-[#B45309] dark:text-amber-400',
  today: 'text-[#1C3FC4] dark:text-brand-300',
  won: 'text-[#0F9D6E] dark:text-emerald-300',
  lost: 'text-slate-500 dark:text-neutral-400',
  normal: 'text-slate-700 dark:text-neutral-300'
};
// Borda de urgência à esquerda do card (no lugar do rodapé pintado).
const EDGE_TONE = {
  overdue: 'bg-rose-500',
  none: 'bg-amber-500',
  won: 'bg-emerald-500',
};
const SILENCE_TONE = {
  // slate-500 no branco dá 4,8:1 (o slate-400 de antes dava 2,6:1).
  muted: 'text-slate-500 dark:text-neutral-400',
  warn: 'text-[#B45309] dark:text-amber-400',
  cold: 'text-slate-600 dark:text-neutral-300'
};

// Pílula Situação: o antigo "Somente em atraso" (parâmetro `atraso`).
const SITUACAO_OPTIONS = [{ key: 'todos', label: 'Todos' }, { key: 'atraso', label: 'Em atraso' }];

// O que soltar em Venda e em Perda faz em cada funil.
// `moveWin` e `moveLoss` são o mesmo desfecho dito no menu Mover.
const EXIT_LABELS = {
  lead: { win: 'Soltar para matricular', loss: 'Soltar para marcar perda', moveWin: 'matrícula', moveLoss: 'lead perdido' },
  renewal: { win: 'Soltar para renovar', loss: 'Soltar se não vai renovar', moveWin: 'renovar', moveLoss: 'não vai renovar' },
  expired: { win: 'Soltar para matricular de novo', loss: 'Soltar se não volta', moveWin: 'matricular de novo', moveLoss: 'não volta' },
  upgrade: { win: 'Soltar para fechar o upgrade', loss: 'Soltar e escolher o motivo', moveWin: 'fechar o upgrade', moveLoss: 'não quis o upgrade' },
};

// Faixa de saída do arrasto: Venda e Perda no pé do quadro, só enquanto um
// card é arrastado. Fica fora da leitura de tela de propósito: quem usa teclado
// ou toque move pelo botão Mover do card, que já lista Venda e Perda.
function ExitDock({ visible, labels, hovered, onColumnDragOver, onColumnDragLeave, onDropLead }) {
  const target = (name, special, Icon, text) => {
    const over = hovered === name;
    const win = special === 'win';
    return (
      <div
        onDragOver={(e) => { e.preventDefault(); onColumnDragOver(name); }}
        onDragLeave={(e) => { if (e.currentTarget.contains(e.relatedTarget)) return; onColumnDragLeave(name); }}
        onDrop={(e) => onDropLead(e, name, special)}
        className={cn(
          'flex h-16 w-[min(240px,40vw)] items-center gap-3 rounded-xl border-[1.5px] border-dashed px-4 transition-colors',
          win
            ? 'border-emerald-500 text-[#0F9D6E] dark:text-emerald-300'
            : 'border-slate-300 text-slate-500 dark:border-neutral-600 dark:text-neutral-400',
          over && (win ? 'bg-emerald-500/10' : 'bg-slate-100 dark:bg-white/5')
        )}
      >
        <Icon className="size-[22px] shrink-0" strokeWidth={2} />
        <span className="min-w-0">
          <span className="block text-[14px] font-bold">{name}</span>
          <span className="block truncate text-[12px] opacity-85">{text}</span>
        </span>
      </div>
    );
  };
  return (
    <div
      aria-hidden="true"
      data-no-pan="true"
      className={cn(
        'pointer-events-none absolute inset-x-0 bottom-5 z-30 flex justify-center transition-[opacity,transform] duration-150 motion-reduce:transition-none',
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
      )}
    >
      <div className={cn(
        'flex gap-3 rounded-[18px] border border-slate-200 bg-white p-2.5 shadow-[0_20px_50px_-14px_rgba(14,26,64,.45)] dark:border-neutral-700 dark:bg-neutral-900',
        visible && 'pointer-events-auto'
      )}>
        {target('Venda', 'win', CheckCircle, labels.win)}
        {target('Perda', 'loss', Ban, labels.loss)}
      </div>
    </div>
  );
}

// Ficha de 115px: nome + etiqueta, compromisso, chips de contexto e um rodapé
// que mede SILÊNCIO (dias sem contato). Anatomia uniforme — todo card tem as
// mesmas linhas, o que muda é a cor.
// React.memo: durante o drag só o card arrastado muda de prop (isDragging);
// os demais não re-renderizam. Handlers vêm estáveis (useCallback) do pai.
// Exportado para o teste em node conferir os links do card sem montar a tela.
// `lastMs` e não um Date: o Date da última interação nasce de novo a cada
// render (o toDate do Timestamp), e um objeto novo anularia o memo do card.
// `canMove` vem da permissão de mudar fase: sem ela o card não arrasta e não
// tem o Mover.
export const KanbanCard = memo(function KanbanCard({ lead, isDragging, lastMs = null, canMove = true, onDragStart, onDragEnd, onMoveRequest }) {
  const lastDate = lastMs == null ? null : new Date(lastMs);
  const isWon = lead.status === 'Venda';
  const isLost = lead.status === 'Perda';
  const hasFollowUp = lead.nextFollowUp instanceof Date && !isNaN(lead.nextFollowUp.getTime());
  const now = new Date();
  const isOverdue = isOverdueLead(lead, now);
  const isToday = !isWon && !isLost && hasFollowUp && !isOverdue &&
    lead.nextFollowUp.toDateString() === now.toDateString();
  const convertedAt = getSafeDateOrNull(lead.convertedAt);

  // Card projetado do funil Renovações: dias até vencer e se o marco daquela
  // coluna já foi tratado (a Meta grava isso em renewalHandledCheckpoints).
  const renewalDaysLeft = lead._renewalCard
    ? daysToExpiryOf(lead.currentContractEndsAt, now)
    : null;
  const marcoTratado = Boolean(
    lead._renewalCard &&
    Array.isArray(lead.renewalHandledCheckpoints) &&
    lead.renewalHandledCheckpoints.includes(lead._renewalDays)
  );

  const badge = cardBadge({ isWon, isLost, isOverdue, isToday, hasFollowUp, renewalDaysLeft });
  const tone = isWon ? 'won' : isLost ? 'lost' : isOverdue ? 'overdue' : !hasFollowUp ? 'none' : isToday ? 'today' : 'normal';
  // A urgência mora numa borda à esquerda do card, e não mais num rodapé
  // pintado: a coluna cheia de atrasados continua aparecendo como bloco, sem
  // o quadro virar uma colcha. O card do Renovações não leva borda: o relógio
  // dele é a etiqueta "Vence em".
  const edge = lead._renewalCard ? null : EDGE_TONE[tone];
  const silence = kanbanSilence(lastDate, now);

  // Chips de contexto: contorno e não preenchimento — são contexto, não status.
  const chips = [lead.source, lead.modalidade || lead.appointmentModality || lead.dor].filter(Boolean);
  // Valor do plano fechado; sem valor, o rodapé cai no silêncio como os demais.
  const wonValue = isWon && lead.currentContractValue != null && Number.isFinite(Number(lead.currentContractValue))
    ? fmtBRL(lead.currentContractValue)
    : null;

  return (
    <article
      data-no-pan="true"
      draggable={canMove}
      onDragStart={(e) => onDragStart(e, lead.id)}
      onDragEnd={onDragEnd}
      className={cn(
        // shrink-0: sem isto o card (filho flex do container flex-col da coluna)
        // encolhe verticalmente pra caber quando a lista cresce, em vez de a
        // coluna rolar — é o bug dos cards "espremidos".
        'group relative shrink-0 rounded-[11px] bg-white dark:bg-neutral-900 border overflow-hidden transition-[border-color,box-shadow]',
        canMove && 'cursor-grab active:cursor-grabbing',
        // O anel por fora (ring) e não uma borda de 2px: o card não muda de
        // tamanho ao arrastar, e a coluna não pula.
        isDragging
          ? 'border-brand-600 ring-1 ring-brand-600 shadow-[0_14px_30px_-12px_rgba(15,23,42,.35)] z-50'
          : 'border-[#e6eaf2] shadow-[0_1px_2px_rgba(14,26,64,.05)] dark:border-neutral-800 dark:shadow-none hover:border-brand-200 dark:hover:border-brand-500/45 hover:shadow-[0_10px_24px_-12px_rgba(14,26,64,.28)]'
      )}
    >
      {edge && <span aria-hidden="true" className={cn('absolute inset-y-0 left-0 w-[3px]', edge)} />}
      {/* O link ENVOLVE o conteúdo em vez de esticar uma camada por cima: com
          uma camada, os tooltips dos chips, do motivo da perda e do consultor
          parariam de aparecer. draggable={false} deixa o arrasto com o
          <article>, então a imagem arrastada continua sendo o card e o arrasto
          não leva a URL. */}
      <LeadLink
        leadId={lead.id}
        draggable={false}
        className="block rounded-t-[11px] pl-[13px] pr-3 pt-2.5 pb-[9px] cursor-grab active:cursor-grabbing outline-none focus-visible:ring-inset focus-visible:anel-foco"
      >
        <div className="flex items-center gap-2">
          {/* O nome NUNCA muda de cor: é identidade. Urgência é trabalho da
              etiqueta, da borda e da linha do compromisso. */}
          <span
            className={cn('flex-1 min-w-0 truncate text-[14px] font-semibold leading-[1.3]',
              isLost ? 'text-slate-700 dark:text-neutral-300' : 'text-gray-900 dark:text-white')}
            title={lead.name}
          >
            {lead.name}
          </span>
          {badge && (
            <span className={cn(
              'shrink-0 h-5 px-2 rounded-full inline-flex items-center text-[11px] font-semibold whitespace-nowrap',
              badge.className
            )}>
              {badge.label}
            </span>
          )}
        </div>

        <div className={cn('mt-[3px] flex items-center gap-1.5 min-w-0 text-[12px] font-semibold', COMMITMENT_TONE[tone])}>
          {lead._renewalCard ? (
            marcoTratado ? (
              <>
                <Check className="size-3 shrink-0" strokeWidth={2.2} />
                <span className="truncate">Marco de {lead._renewalDays} dias tratado</span>
              </>
            ) : (
              <>
                <AlertCircle className="size-3 shrink-0" strokeWidth={2.2} />
                <span className="truncate">Aguardando contato</span>
              </>
            )
          ) : isWon ? (
            <>
              <CheckCircle className="size-3 shrink-0" strokeWidth={2.2} />
              <span className="shrink-0">{convertedAt ? 'Fechou' : 'Matriculado'}</span>
              {convertedAt && <span className="truncate font-medium tabular-nums">{relWhen(convertedAt)}</span>}
            </>
          ) : isLost ? (
            <>
              <Ban className="size-3 shrink-0" strokeWidth={2.2} />
              <span className="truncate font-medium" title={lead.lossReason || 'Perdido'}>{lead.lossReason || 'Perdido'}</span>
            </>
          ) : hasFollowUp ? (
            <>
              <FollowUpIcon type={lead.nextFollowUpType} className="size-3 shrink-0" />
              <span className="shrink-0">{followUpLabel(lead.nextFollowUpType)}</span>
              <span className={cn('truncate font-medium tabular-nums', tone === 'normal' && 'text-slate-500 dark:text-neutral-400')}>
                {relWhen(lead.nextFollowUp)}
              </span>
            </>
          ) : (
            <>
              <AlertCircle className="size-3 shrink-0" strokeWidth={2.2} />
              <span className="truncate">Sem agendamento</span>
            </>
          )}
        </div>

        {chips.length > 0 && (
          // Chip em bloco, com reticências: o inline-flex de antes cortava a
          // palavra no meio ("Condicionamento físic"). Com dois chips, o
          // segundo encolhe antes do primeiro.
          <div className="mt-2 flex min-w-0 gap-1">
            {chips.map((c, i) => (
              <span
                key={c}
                title={c}
                className={cn(
                  'block h-5 min-w-0 max-w-full truncate rounded-md border border-[#e3e7ef] dark:border-neutral-800 px-[7px] text-[11px] leading-[18px] text-slate-600 dark:text-neutral-400',
                  chips.length > 1 && i === 0 && 'shrink-0 max-w-[48%]'
                )}
              >
                {c}
              </span>
            ))}
          </div>
        )}
      </LeadLink>

      <div className="flex h-8 items-center gap-1.5 border-t border-[#e6eaf2] dark:border-neutral-800 pl-[13px] pr-2.5 text-[11.5px]">
        {lead.consultantName && <InitialsAvatar name={lead.consultantName} size={18} textSize={8} />}
        {/* Segundo link do card, para o lado esquerdo do rodapé também abrir a
            ficha. Fora da ordem do Tab, como a setinha: os três links do card
            levam ao mesmo lugar, então o teclado para uma vez só, no link de
            cima. O aria-label começa pelo texto que está na tela e só
            depois diz para onde vai: sem ele, quem usa leitor de tela ouve um
            link chamado "Sem responsável", que não leva a lugar nenhum pelo
            nome; e sem o nome do consultor dentro dele, some da leitura quem é
            o dono do lead. O title continua sendo o tooltip do mouse. */}
        <LeadLink
          leadId={lead.id}
          draggable={false}
          tabIndex={-1}
          className="flex-1 min-w-0 truncate text-slate-500 dark:text-neutral-400 cursor-grab active:cursor-grabbing outline-none"
          title={lead.consultantName ? `Consultor: ${lead.consultantName}` : undefined}
          aria-label={`${lead.consultantName || 'Sem responsável'}, abrir ficha de ${lead.name}`}
        >
          {lead.consultantName || 'Sem responsável'}
        </LeadLink>

        {/* Ações no rodapé — nunca sobrepostas ao conteúdo. No hover cedem o
            espaço do silêncio; em telas de toque ficam sempre visíveis.
            has-[:focus-visible] e não focus-within: depois de um clique de
            mouse no link o foco FICA no link, e com focus-within o card
            continuava mostrando as ações e escondendo o valor até a pessoa
            clicar em outro lugar. O teclado continua abrindo as ações, porque
            aí o foco é visível. */}
        {/* sr-only fora do hover e do foco, e não display:none: o leitor de
            tela continua achando o Mover. */}
        <span className="shrink-0 flex items-center gap-0.5 sr-only group-hover:not-sr-only group-has-[:focus-visible]:not-sr-only pointer-coarse:not-sr-only">
          {canMove && <button
            type="button"
            data-no-pan="true"
            onClick={() => onMoveRequest(lead)}
            title="Mover para outra etapa"
            aria-label="Mover lead para outra etapa"
            className="size-6 grid place-items-center rounded-[7px] text-slate-500 hover:bg-[#EAF0FF] hover:text-brand-600 dark:text-neutral-400 dark:hover:bg-brand-500/15 dark:hover:text-brand-300 focus-visible:outline-none focus-visible:anel-foco transition-colors"
          >
            <ArrowRightLeft className="size-3" />
          </button>}
          {/* Clique simples aqui abre a ficha em OUTRA GUIA e o Pipeline fica
              intacto nesta. É assim que o consultor abre vários cards sem sair
              do quadro. Ctrl+clique e botão do meio abrem a guia em segundo
              plano, coisa que nenhum site consegue forçar num clique comum.
              pointer-coarse:hidden porque abrir vários cards é coisa de mouse:
              no celular e no tablet um toque aqui sairia do app para uma guia
              nova, com o app carregando do zero e sem o Voltar. Ali o toque no
              corpo do card já abre a ficha na mesma tela.
              O data-no-pan é redundante (o <article> já tem, e o pan procura
              com closest), e fica de propósito: é a mesma defesa do botão
              Mover ao lado, e ninguém precisa ir conferir o ancestral.
              tabIndex={-1} pelo mesmo motivo do link do consultor: é o terceiro
              caminho para a MESMA ficha, e sem ele o Tab pararia três vezes em
              cada card. Quem usa teclado abre em outra guia pelo link de cima,
              com Ctrl+Enter. */}
          <LeadLink
            leadId={lead.id}
            draggable={false}
            data-no-pan="true"
            tabIndex={-1}
            target="_blank"
            rel="noopener"
            title="Abrir ficha em outra guia"
            aria-label="Abrir ficha em outra guia"
            className="size-6 pointer-coarse:hidden grid place-items-center rounded-[7px] text-slate-400 hover:bg-[#EAF0FF] hover:text-brand-600 dark:hover:bg-brand-500/15 dark:hover:text-brand-300 focus-visible:outline-none focus-visible:anel-foco transition-colors"
          >
            <ArrowUpRight className="size-3" />
          </LeadLink>
        </span>

        <span className={cn(
          'shrink-0 font-semibold tabular-nums group-hover:hidden group-has-[:focus-visible]:hidden pointer-coarse:hidden',
          wonValue ? 'text-[#0F9D6E] dark:text-emerald-300' : SILENCE_TONE[silence.tone]
        )}>
          {wonValue || silence.text}
        </span>
      </div>
    </article>
  );
});

// Coluna como faixa: fundo próprio, a régua da cor da etapa no alto, o nome em
// letra normal, o total e quantos estão atrasados. A lista reserva o lugar da
// barra de rolagem (scrollbar-gutter: stable), então o card tem a mesma
// largura na coluna que rola e na que não rola, e a barra não encosta nele.
// React.memo: o hover do drag (draggedOverColumn) re-renderiza SÓ as 2
// colunas afetadas via isHovered.
const KanbanColumn = memo(function KanbanColumn({
  name, color, special, columnLeads, note = null, isHovered, totalCount = null, showLate = true,
  state = null, canMove = true,
  draggingLeadId, interactionIndex, hasMore = false, onLoadMore = null, loadingMore = false,
  onColumnDragOver, onColumnDragLeave, onDropLead,
  onDragStart, onDragEnd, onMoveRequest,
}) {
  const accent = getKanbanColumnAccent(color);
  const isWinCol = special === 'win';
  const isLossCol = special === 'loss';
  // Paginação da coluna: 10 por vez. Renderizar a lista inteira enche uma
  // coluna que ninguém rola até o fim — e, nas terminais, trava o board.
  // "Carregar mais" revela os próximos 10 do que já está em memória; quando
  // acaba, cede a vez ao onLoadMore (que busca a próxima página no
  // Firestore, hoje só na coluna Perda).
  const [visibleCount, setVisibleCount] = useState(KANBAN_PAGE_SIZE);
  const shownLeads = columnLeads.length > visibleCount ? columnLeads.slice(0, visibleCount) : columnLeads;
  const localHasMore = columnLeads.length > shownLeads.length;
  const now = new Date();
  const late = !special && showLate ? columnLeads.filter((l) => isOverdueLead(l, now)).length : 0;
  // A Venda soma o valor dos contratos que estão na coluna (contrato sem valor
  // fica de fora, como no Gerencial).
  const money = isWinCol
    ? columnLeads.reduce((sum, l) => {
      const v = Number(l.currentContractValue);
      return l.currentContractValue != null && Number.isFinite(v) ? sum + v : sum;
    }, 0)
    : 0;
  // `state`: a primeira leitura da coluna ainda não chegou ('loading') ou
  // falhou ('error'). Nos dois casos a coluna não diz que está vazia nem mostra
  // um total, porque não sabe.
  const emptyText = state === 'loading'
    ? 'Carregando…'
    : state === 'error'
      ? 'Não deu para carregar esta coluna.'
      : isHovered
    ? 'Soltar aqui'
    : isWinCol
      ? 'Nenhuma venda aqui'
      : isLossCol
        ? 'Arraste para marcar perda'
        : 'Nenhum lead nesta etapa';

  return (
    <section
      aria-labelledby={columnHeadingId(name)}
      onDragOver={(e) => {
        e.preventDefault();
        onColumnDragOver(name);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        onColumnDragLeave(name);
      }}
      onDrop={(e) => onDropLead(e, name, special)}
      className={cn(
        'relative w-[280px] shrink-0 flex flex-col max-h-full rounded-[14px] border transition-colors',
        isHovered
          ? 'border-brand-200 bg-brand-50 ring-2 ring-brand-100 dark:border-brand-500/40 dark:bg-brand-500/[0.08] dark:ring-brand-500/30'
          : 'border-paper-200 bg-paper-100/80 dark:border-white/[0.06] dark:bg-white/[0.03]'
      )}
    >
      <span aria-hidden="true" className="absolute inset-x-3 top-0 h-[3px] rounded-b-[3px]" style={{ background: accent.border }} />
      <header className="flex shrink-0 items-center gap-2 px-3.5 pt-3.5 pb-2.5">
        {/* tabIndex -1: o menu Mover leva o foco até aqui depois de mover. */}
        <h3 id={columnHeadingId(name)} tabIndex={-1} className="min-w-0 truncate rounded-sm text-[13.5px] font-semibold text-gray-900 outline-none focus-visible:anel-foco dark:text-white" title={name}>
          {name}
        </h3>
        {!state && (
          <span className="shrink-0 rounded-[7px] border border-paper-200 bg-white px-1.5 text-[11.5px] font-bold leading-[18px] text-slate-500 tabular-nums dark:border-white/[0.08] dark:bg-neutral-900 dark:text-neutral-400">
            {totalCount != null ? totalCount : columnLeads.length}
          </span>
        )}
        {note && (
          <span className="min-w-0 truncate text-[11.5px] text-slate-500 dark:text-neutral-400" title={note}>
            {note}
          </span>
        )}
        {money > 0 ? (
          <span className="ml-auto shrink-0 text-[12px] font-bold text-[#0F9D6E] tabular-nums dark:text-emerald-300">{fmtBRL(money)}</span>
        ) : late > 0 ? (
          <span className="ml-auto shrink-0 text-[11.5px] font-semibold text-[#E11D48] tabular-nums dark:text-rose-400">
            {late} {late === 1 ? 'atrasado' : 'atrasados'}
          </span>
        ) : null}
      </header>

      {/* data-no-pan: o pan do quadro não começa na lista nem na barra de
          rolagem dela. */}
      <div data-no-pan="true" className="flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable] flex flex-col gap-2 pl-2.5 pr-1 pt-0.5 pb-3 custom-scrollbar">
        {columnLeads.length === 0 ? (
          <div
            className={cn(
              // A altura do card, pra não haver salto ao soltar.
              'min-h-[116px] rounded-[11px] border-[1.5px] border-dashed grid place-items-center text-[12.5px] text-center px-3 transition-colors',
              !state && isHovered
                ? 'border-brand-300 text-brand-600 dark:border-brand-500/40 dark:text-brand-300'
                : 'border-slate-300 text-slate-500 dark:border-neutral-700 dark:text-neutral-400',
              state === 'error' && 'border-amber-300 text-amber-800 dark:border-amber-500/40 dark:text-amber-300'
            )}
          >
            {emptyText}
          </div>
        ) : (
          <>
            {shownLeads.map(lead => (
              <KanbanCard
                key={lead.id}
                lead={lead}
                isDragging={draggingLeadId === lead.id}
                lastMs={lastInteractionDateOf(lead, interactionIndex)?.getTime() ?? null}
                canMove={canMove}
                onDragStart={onDragStart}
                onDragEnd={onDragEnd}
                onMoveRequest={onMoveRequest}
              />
            ))}
            {localHasMore ? (
              <button
                type="button"
                data-no-pan="true"
                onClick={() => setVisibleCount(v => v + KANBAN_PAGE_SIZE)}
                className="mt-0.5 py-2 text-center text-[12px] font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 transition-colors"
              >
                Carregar mais <span className="tabular-nums font-normal text-slate-500 dark:text-neutral-400">({columnLeads.length - shownLeads.length})</span>
              </button>
            ) : onLoadMore && hasMore ? (
              <button
                type="button"
                data-no-pan="true"
                // A página nova já aparece: sem somar aqui, ela ficava atrás de
                // um segundo "Carregar mais".
                onClick={() => { setVisibleCount((v) => v + KANBAN_PAGE_SIZE); onLoadMore(); }}
                disabled={loadingMore}
                className="mt-0.5 py-2 text-center text-[12px] font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 disabled:opacity-50 transition-colors"
              >
                {loadingMore ? 'Carregando…' : 'Carregar mais'}
              </button>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
});

function KanbanView({ leads, interactions, appUser, statuses, usersList, lossReasons, db, funnels, selectedFunnelId: savedFunnelId, setSelectedFunnelId: rememberFunnel }) {
  // Leituras, filtros, arrasto e gravações: hooks/useKanbanBoard.js. Aqui só o desenho.
  const board = useKanbanBoard({
    leads, interactions, appUser, statuses, usersList, db, funnels,
    selectedFunnelId: savedFunnelId, setSelectedFunnelId: rememberFunnel,
  });
  const {
    selectedFunnelId, monthKey, respFilter, onlyOverdue, setParams, pickFunnel, pickMonth, respIsDefault, respOptions,
    showPeriod, hasActiveFilters, monthOptions, monthValue, monthIdx, canMudarFase, canPerda, canContrato,
    tipoDoFunil, isRenewalView, isExpiredView, isUpgradeView, pipelineColumns, getLeadsByStatus, wonLeads, perdaLeads,
    interactionIndex, boardSafra, month, lostFunnelId, safraKey, perdaHeaderCount, expiredHasMore, expiredLoadMore,
    lostHasMore, lostLoadMore, lostLoading, wonLoading, stageColumnState, vendaState, perdaState, expiredError,
    upgradeError, boardParts, boardSummary, partsByFunnel, funnelCounts, draggingLeadId, draggedOverColumn,
    handleDragStart, handleDragEnd, onColumnDragOver, onColumnDragLeave, onDropLead, kanbanScrollRef, hiddenSides,
    updateHiddenSides, isPanning, handleKanbanMouseDown, handleKanbanMouseMove, stopKanbanPan, moveLead, setMoveLead,
    onMoveRequest, moveLeadToStatus, moveFocusRef, aviso, lossModalLeadId, setLossModalLeadId, confirmKanbanLoss,
  } = board;

  // Pílulas da barra, as mesmas dos painéis e dos Relatórios. `compact` é o
  // balão do celular, onde cada controle ocupa a largura toda.
  const filterControls = (compact) => (
    <>
      {showPeriod && (
        <PeriodControl
          label={isExpiredView && monthKey ? `Venceram em ${monthOptions[monthIdx]?.label.toLowerCase()}` : monthOptions[monthIdx]?.label}
          options={monthOptions}
          value={monthValue}
          onPick={pickMonth}
          canPrev={monthIdx < monthOptions.length - 1}
          onPrev={() => pickMonth(monthOptions[monthIdx + 1].key)}
          canNext={monthIdx > 1}
          onNext={() => pickMonth(monthOptions[monthIdx - 1].key)}
          ariaLabel={isExpiredView ? 'Mês de vencimento dos contratos' : 'Mês de cadastro dos leads'}
        />
      )}
      {!compact && showPeriod && <span aria-hidden="true" className="h-[22px] w-px shrink-0 bg-border" />}
      {/* Carteira: aberta para a equipe inteira, gestor ou consultor. Quem
          manda no que aparece é este filtro — a base que chega na tela é
          sempre a academia toda (ver lib/kanban.js). */}
      <ConsultoresControl
        resp={respFilter}
        people={respOptions}
        onResp={(ids) => setParams({ resp: ids })}
        active={!respIsDefault}
        compact={compact}
      />
      <FilterChip
        icon={AlertCircle}
        label="Situação"
        valueText={onlyOverdue ? 'Em atraso' : 'Todos'}
        active={onlyOverdue}
        options={SITUACAO_OPTIONS}
        value={onlyOverdue ? 'atraso' : 'todos'}
        onPick={(k) => setParams({ overdue: k === 'atraso' })}
      />
    </>
  );

  // O que soltar em Venda e em Perda faz em cada funil (os handlers são os das
  // colunas; só o texto muda).
  const exitLabels = EXIT_LABELS[tipoDoFunil];

  return (
    <>
      {/* Full-bleed: cancela o padding do container para o quadro correr de
          borda a borda. A altura
          é a da área de conteúdo mais o recuo dela (100% + 2rem / 4rem), e
          não 100vh - 4rem: com a faixa do teste, da mensalidade ou do
          "Acessar como", o 100vh passava do fim da tela e a barra de
          rolagem do quadro sumia embaixo. */}
      <div className="-m-4 md:-m-8 h-[calc(100%+2rem)] md:h-[calc(100%+4rem)] flex flex-col animate-fade-in">
        {/* Cabeçalho no cartão dos painéis (FilterBar, o mesmo do Gerencial,
            do CRM e do Operacional): o funil é o título, com o seletor, e a
            linha de apoio diz o total e onde os leads estão; à direita, as
            pílulas de filtro. */}
        <FilterBar
          className="shrink-0 md:px-7"
          title={(
            <FunnelSwitcher
              funnels={funnels}
              selectedId={selectedFunnelId}
              counts={funnelCounts}
              partsOf={(id) => partsByFunnel.get(id)}
              onSelect={pickFunnel}
            />
          )}
          subline={(
            <>
              <span>{boardSummary}</span>
              <StageBar parts={boardParts} className="ml-2.5 inline-flex w-[132px] align-middle" />
            </>
          )}
        >
          <div className="hidden md:flex items-center gap-2">{filterControls(false)}</div>

          {/* No celular os filtros entram num balão, como nos Relatórios: o
              botão acende e ganha um ponto quando há filtro fora do padrão. */}
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={hasActiveFilters ? 'Filtros do Pipeline, há filtro ativo' : 'Filtros do Pipeline'}
                className={cn(
                  'relative md:hidden size-[38px] shrink-0 rounded-[11px] border grid place-items-center transition-colors',
                  FOCUS_RING,
                  hasActiveFilters
                    ? 'bg-brand-50 border-brand-200 text-brand-700 dark:bg-brand-500/15 dark:border-brand-500/30 dark:text-brand-300'
                    : 'bg-card border-border text-muted-foreground'
                )}
              >
                <SlidersHorizontal className="size-[17px]" aria-hidden="true" />
                {hasActiveFilters && <span aria-hidden="true" className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-brand-600" />}
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" aria-label="Filtros" className="flex w-[288px] max-h-(--radix-popover-content-available-height) flex-col gap-2.5 overflow-y-auto overscroll-y-contain rounded-[14px] border-border shadow-card-lg [&>*]:shrink-0">
              {filterControls(true)}
            </PopoverContent>
          </Popover>
        </FilterBar>

        {/* O board dos funis de sistema é alimentado por uma busca própria, e o
            número da aba vem de uma CONTAGEM separada. Quando a busca falha, o
            usePagedLeads devolve lista vazia e a tela mostrava "Sem leads" com
            a aba cheia — foi assim que o Vencidos ficou semanas parecendo um
            funil vazio. Agora ele fala. */}
        {isExpiredView && expiredError && (
          <div className="mx-4 md:mx-7 mt-1 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-500/30 dark:bg-amber-500/10">
            <AlertCircle className="size-4 shrink-0 mt-px text-amber-600 dark:text-amber-400" />
            <span className="text-[12.5px] text-amber-900 dark:text-amber-200">
              Não deu para carregar os clientes vencidos agora. O número na aba vem de outra
              consulta, por isso ele continua aparecendo. Recarregue a página; se persistir, avise o suporte.
            </span>
          </div>
        )}

        {isUpgradeView && upgradeError && (
          <div className="mx-4 md:mx-7 mt-1 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-500/30 dark:bg-amber-500/10">
            <AlertCircle className="size-4 shrink-0 mt-px text-amber-600 dark:text-amber-400" />
            <span className="text-[12.5px] text-amber-900 dark:text-amber-200">
              Não deu para carregar o funil Upgrade agora. O número na aba vem de outra
              consulta, por isso ele continua aparecendo. Recarregue a página; se persistir, avise o suporte.
            </span>
          </div>
        )}

        {/* Board denso, num invólucro que segura a faixa de saída do arrasto */}
        <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={kanbanScrollRef}
          onMouseDown={handleKanbanMouseDown}
          onMouseMove={handleKanbanMouseMove}
          onMouseUp={stopKanbanPan}
          onMouseLeave={stopKanbanPan}
          onScroll={updateHiddenSides}
          className={cn(
            // mx no lugar de px: a borda do quadro fica alinhada com a do
            // cartão do título, e as colunas não aparecem cortadas no recuo,
            // fora do alinhamento.
            'flex-1 min-h-0 overflow-x-auto overscroll-x-contain overflow-y-hidden custom-scrollbar select-none mx-4 md:mx-7 pt-1 pb-5',
            hiddenSides.left && hiddenSides.right && '[mask-image:linear-gradient(to_right,transparent,#000_28px,#000_calc(100%-28px),transparent)]',
            hiddenSides.left && !hiddenSides.right && '[mask-image:linear-gradient(to_right,transparent,#000_28px)]',
            !hiddenSides.left && hiddenSides.right && '[mask-image:linear-gradient(to_left,transparent,#000_28px)]',
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          )}
        >
          <div className="flex gap-4 min-w-max h-full">
            {pipelineColumns.map((column) => (
              <KanbanColumn
                key={column.id}
                name={column.name}
                color={column.color}
                special={null}
                columnLeads={getLeadsByStatus(column.name)}
                // Vencidos: o volume mora na coluna de entrada, e é ela que
                // pagina. Renovações não pagina no servidor — a coluna carrega a
                // faixa inteira e o KanbanColumn revela de 10 em 10.
                // Card do Renovações não tem "Atrasado": o relógio dele é o vencimento.
                showLate={!isRenewalView}
                state={stageColumnState(column)}
                canMove={canMudarFase}
                hasMore={isExpiredView && column.isEntry ? expiredHasMore : false}
                onLoadMore={isExpiredView && column.isEntry ? expiredLoadMore : null}
                isHovered={draggedOverColumn === column.name}
                draggingLeadId={draggingLeadId}
                interactionIndex={interactionIndex}
                onColumnDragOver={onColumnDragOver}
                onColumnDragLeave={onColumnDragLeave}
                onDropLead={onDropLead}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
                onMoveRequest={onMoveRequest}
              />
            ))}

            {/* A key leva o funil e o mês: trocar um dos dois volta o "Carregar
                mais" local da coluna ao começo. */}
            <KanbanColumn
              key={`__venda:${lostFunnelId || ''}:${safraKey}`}
              name="Venda"
              color="green"
              special="win"
              state={vendaState}
              canMove={canMudarFase}
              columnLeads={wonLeads}
              loadingMore={wonLoading}
              // Na safra o quadro inteiro já é do mês escolhido. Sem ela, a
              // Venda é a do mês corrente e diz qual.
              note={boardSafra ? null : month.label}
              isHovered={draggedOverColumn === 'Venda'}
              draggingLeadId={draggingLeadId}
              interactionIndex={interactionIndex}
              onColumnDragOver={onColumnDragOver}
              onColumnDragLeave={onColumnDragLeave}
              onDropLead={onDropLead}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
              onMoveRequest={onMoveRequest}
            />

            <KanbanColumn
              key={`__perda:${lostFunnelId || ''}:${safraKey}`}
              name="Perda"
              color="gray"
              special="loss"
              state={perdaState}
              canMove={canMudarFase}
              columnLeads={perdaLeads}
              totalCount={perdaHeaderCount}
              hasMore={lostHasMore}
              onLoadMore={lostLoadMore}
              loadingMore={lostLoading}
              isHovered={draggedOverColumn === 'Perda'}
              draggingLeadId={draggingLeadId}
              interactionIndex={interactionIndex}
              onColumnDragOver={onColumnDragOver}
              onColumnDragLeave={onColumnDragLeave}
              onDropLead={onDropLead}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
              onMoveRequest={onMoveRequest}
            />
          </div>
        </div>

        {/* Faixa de saída: aparece só enquanto um card é arrastado, para Venda
            e Perda estarem ao alcance mesmo com as colunas delas fora da tela
            (com 5 etapas o quadro passa de 2.000 px). Solta pelos mesmos
            handlers das colunas. */}
        <ExitDock
          visible={Boolean(draggingLeadId)}
          labels={exitLabels}
          hovered={draggedOverColumn}
          onColumnDragOver={onColumnDragOver}
          onColumnDragLeave={onColumnDragLeave}
          onDropLead={onDropLead}
        />
        </div>
      </div>

      {lossModalLeadId && (
        <LossReasonModal
          lossReasons={lossReasons}
          onClose={() => setLossModalLeadId(null)}
          onConfirm={confirmKanbanLoss}
        />
      )}

      <LancarDoQuadro board={board} usersList={usersList} appUser={appUser} db={db} />

      <MoveLeadModal
        lead={moveLead}
        columns={pipelineColumns}
        exitLabels={exitLabels}
        onMove={(statusName) => {
          // Venda e a Perda com motivo abrem outra janela, que fica com o foco.
          const abreJanela = (statusName === 'Venda' && canContrato)
            || (statusName === 'Perda' && canPerda && !moveLead._renewalCard && !moveLead._expiredCard);
          moveFocusRef.current = { destino: abreJanela ? null : statusName };
          moveLeadToStatus(moveLead, statusName);
          setMoveLead(null);
        }}
        onClose={() => setMoveLead(null)}
        onCloseAutoFocus={(e) => {
          // Depois de mover, o foco vai ao título da coluna de destino (o card
          // pode ainda não ter chegado nela, e o botão Mover do card de antes
          // pode ter saído da tela). Venda e Perda que abrem outra janela
          // ficam com o foco dela.
          const escolha = moveFocusRef.current;
          moveFocusRef.current = null;
          if (!escolha) return; // cancelou: o foco volta ao botão Mover
          e.preventDefault();
          if (escolha.destino) document.getElementById(columnHeadingId(escolha.destino))?.focus();
        }}
      />

      {/* Região viva, sempre montada: diz ao leitor de tela o que o último
          movimento fez. */}
      <p role="status" className="sr-only">{aviso}</p>
    </>
  );
}

// Seletor de etapa para mover um lead sem arrastar (toque/teclado). Lista as
// etapas do funil, Venda e Perda, menos a fase atual. É o Dialog do shadcn:
// título, Esc, foco preso dentro e devolvido ao botão Mover ao cancelar.
function MoveLeadModal({ lead, columns, exitLabels, onMove, onClose, onCloseAutoFocus }) {
  const targets = lead ? [
    ...(columns || []).map(c => ({ name: c.name, color: c.color, kind: 'stage' })),
    { name: 'Venda', color: 'green', kind: 'win', note: exitLabels?.moveWin },
    { name: 'Perda', color: 'gray', kind: 'loss', note: exitLabels?.moveLoss }
  ].filter(t => t.name !== lead.status) : [];

  return (
    <Dialog open={Boolean(lead)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="z-[210] gap-0 p-0 sm:max-w-sm max-h-[80vh] flex flex-col overflow-hidden rounded-2xl"
        overlayClassName="z-[210]"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <div className="px-5 py-4 pr-12 border-b border-border">
          <DialogTitle className="text-[15px] font-semibold text-foreground">Mover lead</DialogTitle>
          <DialogDescription className="text-[12px] text-muted-foreground truncate mt-0.5">
            <span className="font-medium text-foreground">{lead?.name}</span> · de <span className="font-medium">{lead?.status}</span>
          </DialogDescription>
        </div>
        <div className="p-2 overflow-y-auto custom-scrollbar flex flex-col">
          {targets.map((t) => {
            const accent = getKanbanColumnAccent(t.color);
            return (
              <button
                key={t.name}
                type="button"
                onClick={() => onMove(t.name)}
                className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left outline-none hover:bg-muted focus-visible:anel-foco transition-colors"
              >
                {t.kind === 'win' ? (
                  <span className="size-6 rounded-md grid place-items-center bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 shrink-0"><TrendingUp className="size-3.5" aria-hidden="true" /></span>
                ) : t.kind === 'loss' ? (
                  <span className="size-6 rounded-md grid place-items-center bg-gray-100 text-gray-600 dark:bg-neutral-800 dark:text-neutral-400 shrink-0"><Ban className="size-3.5" aria-hidden="true" /></span>
                ) : (
                  <span aria-hidden="true" className={`size-2.5 rounded-full shrink-0 ${accent.dot}`} />
                )}
                <span className="text-[13.5px] font-medium text-foreground truncate">{t.name}</span>
                {t.note && (
                  <span className={cn('ml-auto shrink-0 text-[11px] font-semibold', t.kind === 'win' ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground')}>
                    {t.note}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
export { KanbanView };
