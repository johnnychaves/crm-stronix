// O Pipeline da STRONIX Gestão, no visual novo. As regras (o que cada coluna lê,
// quem pode mover, o que cada soltar grava) são as do useKanbanBoard, o mesmo do
// Pipeline do Stronilead (KanbanView.jsx): aqui mora só o desenho.
import { useCallback, useMemo } from 'react';
import { CircleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LancarDoQuadro } from '../../components/pipeline/LancarDoQuadro.jsx';
import { useKanbanBoard } from '../../hooks/useKanbanBoard.js';
import { useLatestRef } from '../../hooks/useLatestRef.js';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { CONTRACT_CANCEL_REASONS } from '../../lib/contracts.js';
import { columnHeadingId, defaultRespFilterFor, isOverdueLead, opcoesId } from '../../lib/kanban.js';
import { fraseDoQuadro, SAIDAS, vencendoEm30 } from '../../lib/pipelineCartao.js';
import { ColunaDoQuadro } from './ColunaDoQuadro.jsx';
import { FiltrosDoQuadro } from './FiltrosDoQuadro.jsx';
import { MotivoDaPerda } from './MotivoDaPerda.jsx';
import { SaidasDoQuadro } from './SaidasDoQuadro.jsx';
import { TrocaFunil } from './TrocaFunil.jsx';

// A borda esfumada mostra que há coluna escondida daquele lado.
const mascara = ({ left, right }) =>
  `linear-gradient(90deg,${left ? 'transparent,#000 40px' : '#000,#000'},${right ? '#000 calc(100% - 56px),transparent' : '#000,#000'})`;

const SEM_MOTIVO = [{ name: 'Sem motivo configurado' }];

export function PipelineGestao({
  leads, interactions, appUser, statuses, usersList, lossReasons, db, funnels, selectedFunnelId, setSelectedFunnelId,
}) {
  const board = useKanbanBoard({
    leads, interactions, appUser, statuses, usersList, db, funnels, selectedFunnelId, setSelectedFunnelId, perguntaMotivo: true,
  });
  const {
    tipoDoFunil, isRenewalView, isExpiredView, isUpgradeView, isClientFunnelView, canMudarFase, canPerda, canContrato,
    pipelineColumns, getLeadsByStatus, wonLeads, perdaLeads, interactionIndex, boardSafra, month, lostFunnelId, safraKey,
    draggingLeadId, draggedOverColumn, onColumnDragOver, onColumnDragLeave, onDropLead, handleDragStart, handleDragEnd,
    kanbanScrollRef, updateHiddenSides, moveFocusRef, moveLeadToStatus, perdendo, setLossModalLeadId, confirmKanbanLoss,
  } = board;
  const agora = useMinuteClock();
  const saida = SAIDAS[tipoDoFunil];

  const abertos = pipelineColumns.flatMap((c) => getLeadsByStatus(c.name));
  const atrasados = abertos.filter((l) => isOverdueLead(l, agora)).length;
  // A Perda junta tudo o que o funil já perdeu: na conta, ela achataria as
  // barras das etapas.
  const maior = Math.max(1, wonLeads.length, ...pipelineColumns.map((c) => getLeadsByStatus(c.name).length));

  // Só muda quando muda um nome: é o que segura o memo dos cartões.
  const nomes = pipelineColumns.map((c) => c.name).join('\n');
  const etapas = useMemo(() => (nomes ? nomes.split('\n') : []), [nomes]);

  // Pelo menu "…": quando abre uma janela, o foco é dela; senão vai para o
  // título da coluna onde o cartão caiu.
  const moverRef = useLatestRef((lead, destino) => {
    const abreJanela = (destino === 'Venda' && canContrato) || (destino === 'Perda' && canPerda);
    moveFocusRef.current = { destino: abreJanela ? null : destino };
    moveLeadToStatus(lead, destino);
  });
  const onMover = useCallback((lead, destino) => moverRef.current(lead, destino), [moverRef]);
  const onFechouMenu = useCallback((e) => {
    const escolha = moveFocusRef.current;
    moveFocusRef.current = null;
    if (!escolha) return;
    e.preventDefault();
    if (escolha.destino) document.getElementById(columnHeadingId(escolha.destino))?.focus();
  }, [moveFocusRef]);

  const motivos = perdendo?._renewalCard || perdendo?._expiredCard
    ? CONTRACT_CANCEL_REASONS
    : (lossReasons?.length ? lossReasons : SEM_MOTIVO).map((r) => r.name);

  const colunas = {
    agoraMs: agora.getTime(), interactionIndex, funilDeClientes: isClientFunnelView, etapas, saida, maior,
    podeMover: canMudarFase, levandoId: draggingLeadId,
    onColumnDragOver, onColumnDragLeave, onDropLead, onDragStart: handleDragStart, onDragEnd: handleDragEnd, onMover, onFechouMenu,
  };
  const falhou = isExpiredView && board.expiredError ? 'os clientes vencidos'
    : isUpgradeView && board.upgradeError ? 'o funil Upgrade' : null;

  return (
    <div className="gestao relative -m-4 flex h-[calc(100%+2rem)] flex-col bg-background text-foreground animate-fade-in md:-m-8 md:h-[calc(100%+4rem)]">
      <header className="flex shrink-0 items-start justify-between gap-4 px-5 pt-5 md:px-8 md:pt-7">
        <div className="min-w-0">
          <h1>
            <TrocaFunil
              funis={funnels}
              escolhido={board.selectedFunnelId}
              totais={board.funnelCounts}
              partesDe={(id) => board.partsByFunnel.get(id)}
              onTroca={(id) => { board.pickFunnel(id); if (kanbanScrollRef.current) kanbanScrollRef.current.scrollLeft = 0; }}
            />
          </h1>
          <p className="mt-1.5 text-[15px] text-muted-foreground">
            <span aria-live="polite">
              {fraseDoQuadro(board.boardParts, { clientes: isClientFunnelView, vencendo: isRenewalView ? vencendoEm30(abertos, agora) : null })}
            </span>
            {board.hasActiveFilters && (
              <>
                {' '}
                <button
                  type="button"
                  onClick={() => board.setParams({ monthKey: null, overdue: false, resp: defaultRespFilterFor(appUser) })}
                  className="rounded font-medium text-marca-texto outline-none hover:underline focus-visible:anel-foco"
                >
                  Limpar filtros
                </button>
              </>
            )}
          </p>
        </div>
        <FiltrosDoQuadro board={board} euId={appUser?.id} atrasados={atrasados} />
      </header>

      {/* A busca do quadro e a contagem do funil são consultas separadas: se a
          primeira falha, a tela diz, em vez de parecer um funil vazio. */}
      {falhou && (
        <p role="alert" className="mx-5 mt-4 flex items-start gap-2 rounded-2xl bg-muted px-4 py-3 text-[14px] md:mx-8">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-atencao-texto" aria-hidden="true" />
          Não deu para carregar {falhou} agora. O número do funil vem de outra consulta, por isso ele continua aparecendo.
          Recarregue a página; se persistir, avise o suporte.
        </p>
      )}

      <div
        ref={kanbanScrollRef}
        onMouseDown={board.handleKanbanMouseDown}
        onMouseMove={board.handleKanbanMouseMove}
        onMouseUp={board.stopKanbanPan}
        onMouseLeave={board.stopKanbanPan}
        onScroll={updateHiddenSides}
        style={{ maskImage: mascara(board.hiddenSides) }}
        className={cn(
          'mt-5 flex min-h-0 flex-1 gap-3 overflow-x-auto overscroll-x-contain px-3 [scrollbar-width:none] max-md:snap-x max-md:snap-mandatory max-md:scroll-px-3 md:px-[22px]',
          board.isPanning ? 'cursor-grabbing select-none' : 'cursor-grab',
        )}
      >
        {pipelineColumns.map((c) => {
          const lista = getLeadsByStatus(c.name);
          const pagina = isExpiredView && c.isEntry;
          return (
            <ColunaDoQuadro
              key={c.id}
              nome={c.name}
              leads={lista}
              total={lista.length}
              contaAtraso={!isRenewalView}
              estado={board.stageColumnState(c)}
              sobre={draggedOverColumn === c.name}
              temMais={Boolean(pagina && board.expiredHasMore)}
              onMais={pagina ? board.expiredLoadMore : null}
              {...colunas}
            />
          );
        })}
        {/* A key leva o funil e o mês: trocar um dos dois volta o "Mostrar mais"
            da coluna ao começo. */}
        <ColunaDoQuadro
          key={`__venda:${lostFunnelId || ''}:${safraKey}`}
          nome="Venda"
          especial="win"
          leads={wonLeads}
          total={wonLeads.length}
          estado={board.vendaState}
          sobre={draggedOverColumn === 'Venda'}
          // Na safra o quadro inteiro já é do mês escolhido. Sem ela, a Venda é
          // a do mês corrente e diz qual.
          mes={boardSafra ? null : month.label}
          {...colunas}
        />
        <ColunaDoQuadro
          key={`__perda:${lostFunnelId || ''}:${safraKey}`}
          nome="Perda"
          especial="loss"
          leads={perdaLeads}
          total={board.perdaHeaderCount ?? perdaLeads.length}
          contado={board.perdaHeaderCount != null}
          estado={board.perdaState}
          sobre={draggedOverColumn === 'Perda'}
          temMais={Boolean(board.lostHasMore)}
          onMais={board.lostLoadMore}
          buscando={board.lostLoading}
          {...colunas}
        />
      </div>

      {canMudarFase && (
        <SaidasDoQuadro
          visivel={Boolean(draggingLeadId)}
          saida={saida}
          sobre={draggedOverColumn}
          onColumnDragOver={onColumnDragOver}
          onColumnDragLeave={onColumnDragLeave}
          onDropLead={onDropLead}
        />
      )}

      <p role="status" className="sr-only">{board.aviso}</p>

      {perdendo && (
        <MotivoDaPerda
          key={perdendo.id}
          nome={perdendo.name}
          saida={saida}
          motivos={motivos}
          onFecha={() => setLossModalLeadId(null)}
          onConfirma={confirmKanbanLoss}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            (document.getElementById(opcoesId(perdendo.id)) || document.getElementById(columnHeadingId('Perda')))?.focus();
          }}
        />
      )}
      <LancarDoQuadro board={board} usersList={usersList} appUser={appUser} db={db} />
    </div>
  );
}
