import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { motivoComFrase } from '../lib/motivos.js';
import { serverTimestamp, doc, getDoc, updateDoc } from 'firebase/firestore';
import { canEditLead, normalizeLeadDoc } from '../lib/leads.js';
import { ACTIONS, can, isSeller } from '../lib/acesso.js';
import { logInteraction } from '../lib/interactions.js';
import { withBucket } from '../lib/leadDerived.js';
import { planStageMove, planLoss, planUpgradeMove, planUpgradeDecline, stageMoveBlockMessage, STAGE_MOVE_BLOCK, withStageEntered } from '../lib/stageMove.js';
import { getDefaultFunnel, isItemInFunnel } from '../lib/funnels.js';
import { isClientFunnel } from '../lib/crm/scope.js';
import { buildInteractionIndex } from '../lib/leadStatus.js';
import { usePagedLeads } from './usePagedLeads.js';
import { useLatestRef } from './useLatestRef.js';
import { useRenewalBoard } from './useRenewalBoard.js';
import { useLeadCount } from './useLeadCount.js';
import { getExpiredFunnel, splitExpiredForBoard } from '../lib/expiredFunnel.js';
import { getUpgradeFunnel, projectUpgradeLeads } from '../lib/upgradeFunnel.js';
import { getRenewalFunnel, renewalColumnsFromCheckpoints, splitRenewalForBoard } from '../lib/renewalFunnel.js';
import { renewalDecline, renewalDeclineStamp, renewalUndoDecline } from '../lib/renewalGoal.js';
import { useFunnelCounts } from './useFunnelCounts.js';
import { useScreenParams } from './useScreenParams.js';
import { bucketByFunnelQuerySpec, bucketByFunnelInMonthQuerySpec, wonInMonthQuerySpec, LIFECYCLE_BUCKETS, expiredClientsQuerySpec, upgradeClientsQuerySpec } from '../lib/leadQueries.js';
import { LEADS_PATH, appId } from '../lib/firebase.js';
import { filterKanbanLeads, wonColumnLeads, lostColumnLeads, funnelBoardParts, leadChangedOnServer, partitionLeadsByStatus, KANBAN_PAGE_SIZE, stageParts, funnelSummary, monthWindow, defaultRespFilterFor, isDefaultRespFilter, kanbanMonthOptions, createdInWindow, expiredWindowOf, KANBAN_ALL_MONTHS } from '../lib/kanban.js';
import { monthKeyOf, monthRange } from '../lib/operacional/month.js';
import { markConvertingAula } from '../lib/aulasWrites.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';

// Tudo o que o quadro do Pipeline sabe fazer, sem desenhar nada: filtros do
// endereço, as leituras de cada funil, o arrasto, as gravações e o estado das
// janelas. Duas telas usam: a do Stronilead (views/KanbanView.jsx) e a da
// STRONIX Gestão (views/pipeline/PipelineGestao.jsx). Regra que muda aqui muda
// nas duas.

// Lista vazia única: um [] novo por render anularia o memo das colunas.
const EMPTY_LEADS = [];
// Bucket que a contagem da coluna Perda recebe. Uma lista só, estável.
const PERDA_BUCKETS = [LIFECYCLE_BUCKETS.PERDA];

// A recusa da renovação ou do vencido. O "Outro" da Gestão leva uma frase, e ela
// vai para a linha do tempo junto do motivo, como no pop-up da Meta. Sem frase,
// grava só o lead, como sempre.
const gravarRecusa = ({ db, lead, appUser, patch, reason, frase }) => (frase
  ? logInteraction(db, lead, appUser, {
    text: `Motivo da perda de renovação: ${motivoComFrase(reason, frase)}.`, type: 'note', renewalOutcome: 'declined', renewalDeclineReason: reason,
  }, patch)
  : updateDoc(doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, lead.id), patch));

// `perguntaMotivo`: Renovações e Vencidos também abrem a janela de motivo.
export function useKanbanBoard({ leads, interactions, appUser, statuses, usersList, db, funnels, selectedFunnelId: savedFunnelId, setSelectedFunnelId: rememberFunnel, perguntaMotivo = false }) {
  const toast = useToast();
  const [moveLead, setMoveLead] = useState(null); // lead com o menu "Mover" aberto (toque/teclado)
  // Responsável é quem vende: o professor não é dono de lead e fica fora do
  // filtro e do endereço (isSeller, em src/lib/acesso.js).
  const sellers = useMemo(() => (usersList || []).filter(isSeller), [usersList]);
  // Funil, responsáveis e atraso vêm do endereço: F5 mantém, o link abre igual
  // e cada aba pode estar num recorte diferente. Sem funil no endereço vale o
  // último funil usado, que o App guarda por academia no navegador.
  // Responsável: conjunto vazio é toda a equipe, e sem nada no endereço vale o
  // padrão do papel (a carteira do consultor, a equipe do gestor), regra em
  // lib/kanban.js. Aqui a seção Responsável é de todos, então o parâmetro vale
  // para qualquer papel.
  // O mês de cadastro (a safra) também vem do endereço. Sem ele, todos os
  // meses: o quadro de sempre (spec 2026-10-16-pipeline-acertado-e-mes).
  const currentKey = monthKeyOf(new Date());
  const paramsCtx = useMemo(() => ({
    users: sellers,
    funis: funnels,
    funilPadrao: savedFunnelId,
    podeResp: true,
    respPadrao: defaultRespFilterFor(appUser),
    currentKey,
  }), [sellers, funnels, savedFunnelId, appUser, currentKey]);
  const [{ funnel, monthKey, resp: respFilter, overdue: onlyOverdue }, setParams] = useScreenParams('kanban', paramsCtx);
  const selectedFunnelId = funnel;
  const [lossModalLeadId, setLossModalLeadId] = useState(null);
  // Lead aguardando matrícula no ContractModal (caminho de Venda do Kanban).
  const [matriculaLead, setMatriculaLead] = useState(null);
  const [draggingLeadId, setDraggingLeadId] = useState(null);
  const [draggedOverColumn, setDraggedOverColumn] = useState(null);

  // Permissões do quadro, as mesmas da ficha (LeadProfileView): mudar de fase
  // ou de funil pede o login vinculado e ficha.mudarFase; a perda pede também
  // lead.perda; abrir a venda pede contrato.editar. Sem mudar fase, o card não
  // arrasta e não tem o Mover. Cada handler confere de novo.
  const canMudarFase = canEditLead(appUser) && can(appUser, ACTIONS.FICHA_MUDAR_FASE);
  const canPerda = canMudarFase && can(appUser, ACTIONS.LEAD_PERDA);
  const canContrato = canMudarFase && can(appUser, ACTIONS.CONTRATO_EDITAR);
  const negarAcesso = useCallback(() => toast.warning('Essa ação não está liberada para o seu acesso.'), [toast]);
  // Ids dos leads com gravação no ar: soltar o mesmo card duas vezes, ou
  // confirmar a perda duas vezes, antes da resposta, grava uma vez só.
  const savingRef = useRef(new Set());
  // O que o último movimento fez, para o leitor de tela (região viva, sempre
  // montada). Só o primeiro nome e a etapa.
  const [aviso, setAviso] = useState('');
  const avisarMovido = useCallback((lead, destino) => {
    const nome = String(lead?.name || '').trim().split(/\s+/)[0] || 'O lead';
    setAviso(`${nome} foi para ${destino}.`);
  }, []);
  // Depois de mover pelo menu, o foco vai para o título da coluna de destino.
  const moveFocusRef = useRef(null);

  const kanbanScrollRef = useRef(null);
  // Lados do quadro com colunas escondidas: neles as colunas esfumam em vez
  // de serem cortadas secas. Só muda de estado quando um lado vira, então rolar
  // não renderiza a tela a cada pixel.
  const [hiddenSides, setHiddenSides] = useState({ left: false, right: false });
  const updateHiddenSides = useCallback(() => {
    const el = kanbanScrollRef.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setHiddenSides((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);
  // O ResizeObserver avisa ao montar, quando a janela muda e quando entram ou
  // saem colunas (ele observa também a fileira de colunas).
  useEffect(() => {
    const el = kanbanScrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(updateHiddenSides);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [updateHiddenSides]);
const dragScrollRef = useRef({
  isDown: false,
  startX: 0,
  scrollLeft: 0
});
const [isPanning, setIsPanning] = useState(false);

  const defaultFunnelId = useMemo(() => getDefaultFunnel(funnels)?.id || null, [funnels]);

  // Os funis de clientes não têm mês de cadastro: neles o período some e o
  // quadro é o de sempre, mesmo com `mes` no endereço.
  const isClientFunnelView = isClientFunnel((funnels || []).find((f) => f.id === selectedFunnelId));
  const safra = useMemo(() => {
    if (!monthKey) return null;
    const { start, end } = monthRange(monthKey);
    return { startMs: start.getTime(), endMs: end.getTime() };
  }, [monthKey]);
  const boardSafra = isClientFunnelView ? null : safra;

  const funnelLeads = useMemo(
    () => (leads || []).filter(l => isItemInFunnel(l, selectedFunnelId, defaultFunnelId)
      && (!boardSafra || createdInWindow(l, boardSafra.startMs, boardSafra.endMs))),
    [leads, selectedFunnelId, defaultFunnelId, boardSafra]
  );

  // Recorte do board extraído p/ lib/kanban.js (clientes/convertidos saem;
  // filtros de responsável e atraso) — coberto por teste de caracterização.
  // FUNIL VENCIDOS (funil de sistema): cliente com contrato vencido, carregado
  // por query própria e SÓ quando a aba está aberta — quem nunca abrir não paga
  // leitura. Regra e projeção em lib/expiredFunnel.js.
  const expiredFunnel = useMemo(() => getExpiredFunnel(funnels), [funnels]);
  const isExpiredView = Boolean(expiredFunnel && selectedFunnelId === expiredFunnel.id);
  // Corte do "venceu": fixado uma vez na montagem. useState com inicializador
  // roda fora do render, então não fere a pureza — e um contrato que vence no
  // meio da sessão é caso de borda que o próximo carregamento resolve.
  const [expiredCutoffMs] = useState(() => Date.now());
  // Neste funil o mês do endereço é o de VENCIMENTO do contrato (nos funis de
  // leads é o de cadastro). Sem mês, é o funil de sempre: todos que venceram.
  const expiredWindow = useMemo(() => expiredWindowOf(safra, expiredCutoffMs), [safra, expiredCutoffMs]);
  const expiredSpec = useMemo(
    () => (isExpiredView ? expiredClientsQuerySpec(expiredWindow.beforeMs, KANBAN_PAGE_SIZE, expiredWindow.afterMs) : null),
    [isExpiredView, expiredWindow]
  );
  const {
    items: expiredDocs, hasMore: expiredHasMore, loadMore: expiredLoadMore, patchItem: expiredPatchLead,
    error: expiredError, ready: expiredReady,
  } = usePagedLeads({
    db, path: LEADS_PATH, spec: expiredSpec, specKey: `vencidos:${isExpiredView ? '1' : '0'}:${monthKey || ''}`,
    enabled: !!db && isExpiredView,
  });
  // O status EXIBIDO vira o nome da etapa derivada (o real continua 'Venda').
  // O respFilter continua valendo; onlyOverdue não faz sentido aqui (cliente
  // vencido não tem follow-up de prospecção), então é ignorado.
  // Divide entre as ETAPAS e a coluna PERDA: quem recusou (renewalDeclined) vai
  // para a Perda, que o board já renderiza em todo funil. Ele continua CLIENTE —
  // muda só onde o card aparece, nunca o lifecycleBucket.
  const expiredSplit = useMemo(() => {
    if (!isExpiredView) return { cards: EMPTY_LEADS, declined: EMPTY_LEADS };
    const { cards, declined } = splitExpiredForBoard(expiredDocs || [], statuses, expiredFunnel?.id);
    if (respFilter.length === 0) return { cards, declined };
    const meu = (l) => respFilter.includes(l.consultantId);
    return { cards: cards.filter(meu), declined: declined.filter(meu) };
  }, [isExpiredView, expiredDocs, statuses, expiredFunnel, respFilter]);
  const expiredLeads = expiredSplit.cards;

  // FUNIL UPGRADE (funil de sistema): cliente que o consultor colocou à mão
  // para vender um plano melhor. Mesmo molde do Vencidos — query própria só
  // com a aba aberta, projeção em memória, o status real continua 'Venda' —
  // com uma diferença: ninguém cai aqui sozinho, a entrada é pela ficha e
  // grava upgradeStageId. Regras em lib/upgradeFunnel.js.
  const upgradeFunnel = useMemo(() => getUpgradeFunnel(funnels), [funnels]);
  const isUpgradeView = Boolean(upgradeFunnel && selectedFunnelId === upgradeFunnel.id);
  const [upgradeCountEpoch, setUpgradeCountEpoch] = useState(0);
  const upgradeSpec = useMemo(() => (isUpgradeView ? upgradeClientsQuerySpec() : null), [isUpgradeView]);
  // normalizeLeadDoc: nextFollowUp/createdAt viram Date, senão todo card sai "sem agendamento".
  const {
    items: upgradeDocs, reload: upgradeReload, patchItem: upgradePatchLead, error: upgradeError, ready: upgradeReady,
  } = usePagedLeads({
    db, path: LEADS_PATH, spec: upgradeSpec, specKey: `upgrade:${isUpgradeView ? '1' : '0'}`,
    enabled: !!db && isUpgradeView, mapDoc: normalizeLeadDoc,
  });
  // Mesmo recorte do Vencidos: respFilter vale, onlyOverdue é ignorado (cliente
  // não tem follow-up de prospecção). A coluna Perda deste funil fica vazia:
  // quem recusou sai do funil, não muda de coluna.
  const upgradeLeads = useMemo(() => {
    if (!isUpgradeView) return EMPTY_LEADS;
    const cards = projectUpgradeLeads(upgradeDocs || [], statuses, upgradeFunnel?.id);
    return respFilter.length === 0 ? cards : cards.filter((l) => respFilter.includes(l.consultantId));
  }, [isUpgradeView, upgradeDocs, statuses, upgradeFunnel, respFilter]);

  // FUNIL RENOVAÇÕES (funil de sistema): cliente cujo contrato entrou na janela
  // dos marcos. Mesmo molde do Vencidos — projeção em memória, o status real
  // continua 'Venda' — com uma diferença: as COLUNAS são virtuais, derivadas
  // dos marcos da config, e ninguém arrasta entre elas. Regras em
  // lib/renewalFunnel.js.
  const { renewalCheckpoints, contractThresholdDays } = useGeneralConfig();
  const renewalFunnel = useMemo(() => getRenewalFunnel(funnels), [funnels]);
  const isRenewalView = Boolean(renewalFunnel && selectedFunnelId === renewalFunnel.id);
  const renewalColumns = useMemo(
    // `[]` literal é estável aqui porque está dentro do useMemo (EMPTY_LEADS é
    // para leads e o nome mentiria).
    () => (isRenewalView ? renewalColumnsFromCheckpoints(renewalCheckpoints) : []),
    [isRenewalView, renewalCheckpoints]
  );
  // Mesmo corte do Vencidos, fixado uma vez na montagem: os dois boards partem o
  // eixo no MESMO ponto, senão um cliente aparece nos dois ou some dos dois.
  const {
    pages: renewalPages, failed: renewalFailedRaw,
    reload: renewalReload, patchLead: renewalPatchLead,
  } = useRenewalBoard({
    db, columns: renewalColumns, cutoffMs: expiredCutoffMs,
    enabled: !!db && isRenewalView,
  });
  // Mesmo recorte do Vencidos: o respFilter continua valendo, mas onlyOverdue é
  // ignorado — cliente em renovação não tem follow-up de prospecção, então o
  // filtro não se aplica às colunas de marco nem à Perda daqui. Com ele ligado o
  // que muda na tela é só a coluna Venda, que tem fonte própria (wonLeads).
  const renewalSplit = useMemo(() => {
    if (!isRenewalView) return { cardsByColumn: new Map(), declined: EMPTY_LEADS };
    const { cardsByColumn, declined } = splitRenewalForBoard(renewalPages, renewalColumns);
    if (respFilter.length === 0) return { cardsByColumn, declined };
    const meu = (l) => respFilter.includes(l.consultantId);
    const filtrado = new Map();
    cardsByColumn.forEach((cards, nome) => filtrado.set(nome, cards.filter(meu)));
    return { cardsByColumn: filtrado, declined: declined.filter(meu) };
  }, [isRenewalView, renewalPages, renewalColumns, respFilter]);

  const kanbanLeads = useMemo(
    // Nos funis Vencidos e Upgrade os cards vêm da query própria já projetada,
    // não da assinatura de leads ativos — cliente não está no board de prospecção.
    () => (isExpiredView ? expiredLeads : isUpgradeView ? upgradeLeads : filterKanbanLeads(funnelLeads, { respFilter, onlyOverdue })),
    [isExpiredView, expiredLeads, isUpgradeView, upgradeLeads, funnelLeads, respFilter, onlyOverdue]
  );

  // Índice leadId → { count, lastDate }. Percorre interactions UMA vez,
  // evitando que cada card refaça interactions.filter()/getLastInteraction
  // (era O(cards × interações) a cada render/drag).
  const interactionIndex = useMemo(() => buildInteractionIndex(interactions), [interactions]);

  // Coluna Perda (E1c): em vez de fatiar TODAS as perdas do prop global, busca
  // uma página (LIST_PAGE_SIZE) das mais recentes do funil por query (getDocs) +
  // "Carregar mais". Ordena
  // por createdAt (índice #2 via bucketByFunnelQuerySpec) e NÃO por lostAt: o
  // backfill não materializou lostAt, e orderBy lostAt derrubaria perdas legadas
  // sem o campo. Não é ao vivo — recarrega (lostReload) ao marcar/desfazer perda.
  const lostFunnelId = selectedFunnelId || defaultFunnelId;
  // Com um mês escolhido, a Perda é a da safra: perdidos cadastrados no mês.
  // Mesmo índice #2 (bucketByFunnelInMonthQuerySpec, em leadQueries.js).
  const safraKey = boardSafra ? monthKey : '';
  const lostSpec = useMemo(
    () => (boardSafra
      ? bucketByFunnelInMonthQuerySpec(LIFECYCLE_BUCKETS.PERDA, lostFunnelId, boardSafra.startMs, boardSafra.endMs, KANBAN_PAGE_SIZE)
      : bucketByFunnelQuerySpec(LIFECYCLE_BUCKETS.PERDA, lostFunnelId, KANBAN_PAGE_SIZE)),
    [lostFunnelId, boardSafra]
  );
  const {
    items: lostDocs, loading: lostLoading, hasMore: lostHasMore,
    loadMore: lostLoadMore, reload: lostReload, ready: lostReady, error: lostError,
  } = usePagedLeads({
    db, path: LEADS_PATH, spec: lostSpec, specKey: `perda:${lostFunnelId || ''}:${safraKey}`,
    // normalizeLeadDoc: as datas viram Date, como nos leads ativos.
    enabled: !!db && !!lostFunnelId, mapDoc: normalizeLeadDoc,
  });
  // Refino client-side sobre a página carregada, espelhando filterKanbanLeads
  // para perdas: respFilter por consultantId; onlyOverdue exclui perdas (elas
  // não têm follow-up ativo), então a coluna fica vazia com o filtro ligado.
  // A consulta compara funnelId ==, então o lead antigo sem funnelId não
  // chega aqui; o filtro só garante a mesma regra das etapas.
  const lostLeads = useMemo(
    () => lostColumnLeads(lostDocs, { funnelId: lostFunnelId, defaultFunnelId, respFilter, onlyOverdue }),
    [lostDocs, lostFunnelId, defaultFunnelId, respFilter, onlyOverdue]
  );

  // Coluna Venda: matrículas fechadas no MÊS CORRENTE, com fonte própria.
  // Pós-flip o prop `leads` é só o balde 'ativo', então o card sumia no instante
  // em que a venda fechava e a coluna vivia vazia. Agora ela mostra o mês —
  // e vira sozinha na virada, porque a janela é recalculada a cada render
  // (monthKey muda no dia 1 e refaz a spec).
  const monthRef = new Date();
  const monthYear = monthRef.getFullYear();
  const monthIndex = monthRef.getMonth();
  const month = useMemo(() => monthWindow(new Date(monthYear, monthIndex, 1)), [monthYear, monthIndex]);
  // Com um mês escolhido, a Venda é a da safra: os leads do funil cadastrados
  // no mês que viraram cliente, em qualquer data depois. Sem página: o mês vem
  // inteiro, como o mês corrente.
  const wonSpec = useMemo(
    () => (boardSafra && lostFunnelId
      ? bucketByFunnelInMonthQuerySpec(LIFECYCLE_BUCKETS.CLIENTE, lostFunnelId, boardSafra.startMs, boardSafra.endMs)
      : wonInMonthQuerySpec(month.startMs, month.endMs)),
    [boardSafra, lostFunnelId, month]
  );
  const {
    items: wonDocs, loading: wonLoading, reload: wonReload, ready: wonReady, error: wonError,
  } = usePagedLeads({
    db, path: LEADS_PATH, spec: wonSpec,
    specKey: boardSafra ? `venda-safra:${lostFunnelId || ''}:${safraKey}` : `venda:${monthYear}-${monthIndex}`,
    enabled: !!db, mapDoc: normalizeLeadDoc,
  });
  // A query do mês corrente não escopa por funil (evita índice novo) — o
  // refino acontece aqui, sobre o MÊS INTEIRO, então a contagem da coluna é
  // exata, e o lead sem funnelId conta no funil padrão. Quem a importação de
  // clientes criou ou promoveu fica de fora, com ou sem mês, como nos painéis.
  // Na safra a consulta compara funnelId ==, e o lead sem funnelId não chega.
  const wonLeads = useMemo(
    () => wonColumnLeads(wonDocs, { funnelId: lostFunnelId, defaultFunnelId, respFilter, onlyOverdue }),
    [wonDocs, respFilter, onlyOverdue, lostFunnelId, defaultFunnelId]
  );

  // Lookup dos leads ARRASTÁVEIS por id: ativos (prop) + as páginas das colunas
  // terminais (Perda e Venda). Pós-flip o prop é só 'ativo', então sem incluir
  // esses docs os handlers de drag não achavam o card pelo id — quebrava
  // DESFAZER (arrastar de volta pra uma etapa). Ativo tem prioridade no id.
  const draggableById = useMemo(() => {
    const m = new Map();
    (leads || []).forEach((l) => m.set(l.id, l));
    (lostDocs || []).forEach((l) => { if (!m.has(l.id)) m.set(l.id, l); });
    (wonDocs || []).forEach((l) => { if (!m.has(l.id)) m.set(l.id, l); });
    // Cards PROJETADOS do funil Renovações. Eles não existem em nenhuma das três
    // fontes acima: são cópias em memória que só o board conhece. Sem isto o
    // arrasto não acha o card pelo id e não faz nada — e, pior, o cliente que
    // fechou contrato ESTE mês está em wonDocs como documento CRU, sem a flag
    // _renewalCard: o guard não pegaria e o handler gravaria o nome da coluna no
    // status dele, que é a corrupção que a projeção existe para impedir.
    //
    // Entram por ÚLTIMO e SOBRESCREVENDO (m.set, não o `if (!m.has)` das linhas
    // acima), porque a versão projetada é a que os handlers precisam ver.
    if (isRenewalView) {
      renewalSplit.cardsByColumn.forEach((cards) => cards.forEach((l) => m.set(l.id, l)));
      (renewalSplit.declined || []).forEach((l) => m.set(l.id, l));
    }
    // Mesma coisa para o funil VENCIDOS, pelo mesmo motivo. Sem isto o arrasto
    // não achava o card e saía calado — e o cliente que fechou contrato ESTE mês
    // está em wonDocs como doc CRU, sem a flag _expiredCard: o guard não pegava
    // e o handler gravava o nome da etapa no status dele.
    if (isExpiredView) {
      (expiredSplit.cards || []).forEach((l) => m.set(l.id, l));
      (expiredSplit.declined || []).forEach((l) => m.set(l.id, l));
    }
    // Mesma coisa para o funil UPGRADE: o cliente que fechou contrato ESTE mês
    // está em wonDocs como doc cru, sem a flag _upgradeCard.
    if (isUpgradeView) {
      upgradeLeads.forEach((l) => m.set(l.id, l));
    }
    return m;
  }, [leads, lostDocs, wonDocs, isRenewalView, renewalSplit, isExpiredView, expiredSplit, isUpgradeView, upgradeLeads]);

  // E1d: total REAL de perdas do funil via getCountFromServer (o header da
  // coluna, depois do E1c, mostraria só a página carregada). Recontado quando
  // uma perda é marcada/desfeita (countEpoch).
  const [countEpoch, setCountEpoch] = useState(0);
  const { counts: funnelBucketCounts } = useFunnelCounts({
    db, path: LEADS_PATH, funnelId: lostFunnelId, buckets: PERDA_BUCKETS,
    enabled: !!db && !!lostFunnelId, reloadKey: countEpoch,
  });
  // Na safra, o total da Perda é a contagem do servidor sobre a consulta do mês.
  const safraLostCount = useLeadCount({
    db, path: LEADS_PATH, spec: boardSafra ? lostSpec : null,
    specKey: `perda-safra:${lostFunnelId || ''}:${safraKey}:${countEpoch}`, enabled: !!db && !!boardSafra && !!lostFunnelId,
  });
  // Recarrega a página E reconta a coluna Perda juntas.
  const refreshLost = useCallback(() => {
    lostReload();
    setCountEpoch((e) => e + 1);
  }, [lostReload]);
  // As recargas que rodam depois de uma gravação: o `onDone` do ContractModal e os handlers que
  // esperam o `await` (mover de etapa, recusar o upgrade, marcar perda). Esses callbacks são da
  // renderização em que a pessoa agiu, e com a internet fora a gravação pode terminar depois de o
  // mês ou o funil do quadro terem mudado: pelo closure, as recargas buscariam a consulta velha e
  // poriam os leads dela na coluna de agora. Por este ref são sempre as da última renderização,
  // e toda chamada de uma delas passa por aqui (a varredura dos chamadores do modal cobra).
  const reloadsRef = useLatestRef({ refreshLost, renewalReload, upgradeReload, wonReload });
  // Total no header da Perda: a contagem do servidor vale quando NÃO há refino
  // client-side (respFilter/onlyOverdue). Com refino, cai no tamanho da página
  // refinada (undefined → a coluna usa columnLeads.length), como era antes.
  //
  // LIMITAÇÕES CONHECIDAS E ACEITAS (revisão do E1, revisitar na PR H de
  // paginação real):
  //  A) respFilter na Perda filtra só a página carregada — num funil com mais
  //     perdas que a página, um responsável com perdas antigas aparece
  //     subcontado até "Carregar mais". Caminho comum (sem filtro) é exato.
  //  B) perdas sem createdAt (legado/importado, ver App.createdAtMissing) somem
  //     do orderBy. É AUTO-DETECTÁVEL: se este total do servidor (que conta tudo)
  //     passar do total de cards carregáveis, é esse caso — aí rodar backfill de
  //     createdAt. Empiricamente 0 nos funis testados.
  // Nos funis de clientes a Perda não é do bucket 'perda' (é quem recusou), e a
  // contagem do servidor daria 0 com cards na coluna: lá vale o tamanho da lista.
  const perdaHeaderCount = (respFilter.length === 0 && !onlyOverdue && !isClientFunnelView)
    ? (boardSafra ? safraLostCount : funnelBucketCounts[LIFECYCLE_BUCKETS.PERDA])
    : undefined;

  // ── Abas de funil: contagem por funil (mesmo recorte de funnelLeads) ──
  // Total do funil VENCIDOS para o badge da aba: agregação no servidor, 1
  // leitura. O board dele não exclui ninguém no cliente (só separa quem recusou
  // numa coluna), então o número do servidor é exatamente o da tela.
  const expiredCountSpec = useMemo(
    () => (expiredFunnel ? expiredClientsQuerySpec(expiredWindow.beforeMs, null, expiredWindow.afterMs) : null),
    [expiredFunnel, expiredWindow]
  );
  const expiredCount = useLeadCount({
    db, path: LEADS_PATH, spec: expiredCountSpec,
    specKey: `vencidos:${expiredCutoffMs}:${monthKey || ''}`, enabled: !!db && !!expiredFunnel,
  });

  // Total do funil UPGRADE para o badge da aba: agregação no servidor, 1
  // leitura. O board não exclui ninguém no cliente, então o número bate.
  const upgradeCountSpec = useMemo(() => (upgradeFunnel ? upgradeClientsQuerySpec() : null), [upgradeFunnel]);
  // O epoch refaz a contagem depois de recusa ou fechamento pela própria tela; sem ele o número da aba ficava velho a sessão inteira.
  const upgradeCount = useLeadCount({
    db, path: LEADS_PATH, spec: upgradeCountSpec,
    specKey: `upgrade:${upgradeCountEpoch}`, enabled: !!db && !!upgradeFunnel,
  });

  // Total do funil RENOVAÇÕES: somado do que o board carregou, não do servidor.
  // A contagem agregada incluiria contrato cancelado e trancado, que o board
  // exclui — e excluir isso no servidor exigiria filtrar por
  // currentContractStatus, campo sem backfill que derrubaria em silêncio todo
  // cliente antigo que não o tem. Como cada coluna carrega a faixa INTEIRA
  // (useRenewalBoard não pagina), esta soma é o total de verdade.
  const renewalTotal = useMemo(() => {
    if (!isRenewalView) return null;
    let n = renewalSplit.declined.length;
    renewalSplit.cardsByColumn.forEach((cards) => { n += cards.length; });
    return n;
  }, [isRenewalView, renewalSplit]);

  // Etapas de cada funil de leads, para a barrinha do menu de funis, e o
  // número dele: o que o quadro mostra (sem cliente e com o status de uma etapa
  // do funil), com a safra quando há mês escolhido.
  const partsByFunnel = useMemo(() => {
    const map = new Map();
    (funnels || []).filter((f) => !isClientFunnel(f)).forEach((f) => {
      map.set(f.id, funnelBoardParts(leads, statuses, { funnelId: f.id, defaultFunnelId, safra }));
    });
    return map;
  }, [funnels, leads, statuses, defaultFunnelId, safra]);

  const funnelCounts = useMemo(() => {
    const map = new Map();
    partsByFunnel.forEach((parts, id) => map.set(id, parts.reduce((sum, p) => sum + p.count, 0)));
    // Funil de SISTEMA projeta clientes: ninguém tem funnelId apontando para
    // ele, e o prop `leads` só traz o balde 'ativo' desde o flip da PR G. Contar
    // por funnelId dava ZERO num board cheio — era o bug. Cada um tem a fonte
    // que consegue ser exata:
    //   • Vencidos: o servidor.
    //   • Renovações: o próprio board. Fora da aba fica `null`, e o badge some
    //     em vez de mostrar um número que conta cancelado.
    if (expiredFunnel) map.set(expiredFunnel.id, expiredCount);
    if (renewalFunnel) map.set(renewalFunnel.id, renewalTotal);
    if (upgradeFunnel) map.set(upgradeFunnel.id, upgradeCount);
    return map;
  }, [partsByFunnel, expiredFunnel, expiredCount, renewalFunnel, renewalTotal, upgradeFunnel, upgradeCount]);

  const stopKanbanPan = () => {
  dragScrollRef.current.isDown = false;
  setIsPanning(false);
};

const handleKanbanMouseDown = (e) => {
  if (e.button !== 0) return;

  // Não iniciar pan em card, botão, link nem na lista de uma coluna (a barra
  // de rolagem dela).
  if (e.target.closest('[data-no-pan="true"], button, a')) return;

  const container = kanbanScrollRef.current;
  if (!container) return;

  dragScrollRef.current = {
    isDown: true,
    startX: e.pageX,
    scrollLeft: container.scrollLeft
  };

  setIsPanning(true);
};

const handleKanbanMouseMove = (e) => {
  const container = kanbanScrollRef.current;
  const state = dragScrollRef.current;

  if (!container || !state.isDown) return;

  e.preventDefault();

  const walk = e.pageX - state.startX;
  container.scrollLeft = state.scrollLeft - walk;
};

  // ── Lógica core de movimentação, compartilhada entre o drag (desktop)
  //    e o menu "Mover" (toque/teclado). ──────────────────────────────

  // Relê o lead antes de gravar a troca de etapa ou a perda: o card é uma foto,
  // e outra aba pode ter matriculado o lead ou mudado a etapa dele. Devolve o
  // lead relido, ou null depois de avisar.
  // shortcut: a leitura vem antes do lote, não numa transação; uma gravação
  // entre a leitura e o lote ainda passa. Se isso acontecer, ler e gravar
  // numa runTransaction.
  const rereadLead = useCallback(async (card) => {
    const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, card.id));
    const fresh = snap.exists() ? normalizeLeadDoc(snap) : null;
    if (leadChangedOnServer(card, fresh)) {
      toast.warning('Esse lead mudou em outra aba. Confira o quadro.');
      return null;
    }
    return fresh;
  }, [db, toast]);

  // Move para uma etapa normal (não Venda/Perda). Mover só muda a FASE:
  // não inventa agendamento (ver P4). O que pode e o que gravar é regra de
  // src/lib/stageMove.js (a MESMA da ficha): cliente não volta a ser lead —
  // o card da coluna Venda do mês é arrastável, e antes isso "desfazia" a
  // conversão de um cliente com contrato.
  const applyMoveToStage = useCallback(async (card, newStatus) => {
    if (!canMudarFase) { negarAcesso(); return; }
    if (savingRef.current.has(card.id)) return;
    savingRef.current.add(card.id);
    try {
      const lead = await rereadLead(card);
      if (!lead) return;
      const plan = planStageMove(lead, newStatus, { funnelId: lead.funnelId ? null : selectedFunnelId });
      if (!plan.ok) {
        toast.warning(stageMoveBlockMessage(lead, plan.reason));
        return;
      }
      // Etapa customizada com nome de matrícula ("Matriculado", "Convertido"...)
      // conta como conversão nas métricas — então precisa do carimbo de data.
      // Sem ele, a matrícula caía no mês do CADASTRO do lead, não no do
      // fechamento. O carimbo é do SDK, por isso entra aqui e não na regra pura.
      const leadPatch = withStageEntered(
        plan.stampConvertedAt ? { ...plan.patch, convertedAt: serverTimestamp() } : plan.patch,
        plan.stageChange,
        serverTimestamp()
      );

      await logInteraction(
        db, lead, appUser,
        { text: `Movido para a etapa [${newStatus}] via Kanban.`, type: 'status_change', ...plan.stageChange },
        leadPatch
      );
      // Histórico de aulas (dual-write best-effort): atribui a conversão à
      // última aula atendida do lead.
      if (plan.stampConvertedAt) {
        try { await markConvertingAula({ db, leadId: lead.id }); } catch (e) { console.error('markConvertingAula falhou', e); }
      }
      // Saiu da Perda: refaz query+contagem. Pelo ref, porque a gravação acima pode terminar depois
      // de o quadro ter trocado de mês ou de funil (internet fora), e aí vale a consulta de agora.
      if (lead.status === 'Perda') reloadsRef.current.refreshLost();
      avisarMovido(lead, newStatus);
    } catch (err) {
      console.error("Erro Kanban:", err);
      toast.error('Não foi possível mover o lead. Tente novamente.');
    } finally {
      savingRef.current.delete(card.id);
    }
  }, [db, appUser, selectedFunnelId, toast, reloadsRef, canMudarFase, negarAcesso, rereadLead, avisarMovido]);

  // A Venda no Kanban agora abre o ContractModal (plano/valor/vigência) em vez
  // de gravar direto — mesmo fluxo da ficha. A escrita do contrato + resumo do
  // lead + timeline acontece dentro do modal (lib/contracts.js).
  const openMatricula = useCallback((lead) => {
    if (!canContrato) { negarAcesso(); return; }
    setMatriculaLead(lead);
  }, [canContrato, negarAcesso]);

  // ── Desfechos do card projetado de Renovações, num lugar só ──────────
  // O arrasto e o menu "Mover" chamam os MESMOS dois helpers. Estavam escritos
  // quatro vezes e já tinham divergido: o arrasto para a Perda gravava sem
  // checar permissão. Por isso a checagem mora aqui DENTRO — canEditLead é a
  // única política que existe, e hoje ela só pede que o usuário tenha vínculo
  // (authUid): gestor e consultor mexem no card de qualquer carteira.
  //
  // Os dois NÃO recarregam o board: aplicam o mesmo patch na cópia local
  // (renewalPatchLead) depois do ack do servidor. Recarregar aqui era caro e
  // mentia — o reload devolve TODAS as colunas para os 10 primeiros, então quem
  // paginou perde o lugar e o card que veio da página 2 SOME da tela ao ser
  // recusado (a coluna do marco volta sem ele, e a Perda só mostra recusados das
  // páginas carregadas). Como splitRenewalForBoard já decide coluna x Perda pelo
  // renewalDeclined, mudar o campo na cópia local basta para o card andar.
  //
  // O patch vai no .then e não antes: se a escrita falhar, a tela não pode ter
  // mostrado o card no lugar novo.

  // ── Desfechos do card projetado do funil VENCIDOS ────────────────────────
  // Os dois caminhos da tela (arrasto e menu "Mover") passam por aqui, e é o
  // que impede eles de divergirem: a permissão morava só no arrasto, e o menu
  // gravava sem checar nada. As rules deixam qualquer membro do tenant
  // atualizar qualquer lead, então canEditLead é a única política que existe.
  const moveExpiredToStage = useCallback((lead, statusName) => {
    if (!canMudarFase) { negarAcesso(); return; }
    const etapa = (statuses || []).find(
      st => st.funnelId === expiredFunnel?.id && st.name === statusName
    );
    if (!etapa) return;
    // Sair da Perda de volta para uma etapa: a recusa deixa de valer, senão o
    // card sumiria das etapas na próxima renderização. Data e motivo saem junto.
    const patch = { reactivationStageId: etapa.id, ...renewalUndoDecline() };
    updateDoc(doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, lead.id), patch)
      .then(() => { expiredPatchLead(lead.id, patch); avisarMovido(lead, statusName); })
      .catch(err => {
        console.error('Erro ao mover card do funil de vencidos', err);
        toast.error('Não foi possível mover o card.');
      });
  }, [db, toast, statuses, expiredFunnel, expiredPatchLead, canMudarFase, negarAcesso, avisarMovido]);

  const declineExpired = useCallback((lead, reason = null, frase = '') => {
    if (!canPerda) { negarAcesso(); return; }
    // Já recusado: recusar de novo não regrava a data da recusa.
    if (lead.renewalDeclined) return;
    // Quando e por quê, como na Meta Diária. Sem motivo escolhido (o quadro do
    // Stronilead não pergunta), vai 'Outro'.
    const patch = { ...renewalDeclineStamp({ reason }), reactivationStageId: null };
    gravarRecusa({ db, lead, appUser, patch, reason, frase })
      .then(() => { expiredPatchLead(lead.id, patch); avisarMovido(lead, 'Perda'); })
      .catch(err => {
        console.error('Erro ao marcar recusa no funil de vencidos', err);
        toast.error('Não foi possível mover o card.');
      });
  }, [appUser, db, toast, expiredPatchLead, canPerda, negarAcesso, avisarMovido]);

  // ── Desfechos do card projetado do funil UPGRADE ────────────────────────
  // Arrasto e menu "Mover" passam por aqui. A etapa mora em upgradeStageId; o
  // status real continua 'Venda' (regra em lib/stageMove.js). Cada movimento
  // deixa evento na linha do tempo, por isso logInteraction e não updateDoc.
  const moveUpgradeToStage = useCallback((lead, statusName) => {
    if (!canMudarFase) { negarAcesso(); return; }
    const etapa = (statuses || []).find(
      (st) => st.funnelId === upgradeFunnel?.id && st.name === statusName
    );
    const plan = planUpgradeMove(lead, etapa);
    if (!plan.ok) { toast.warning(stageMoveBlockMessage(lead, plan.reason)); return; }
    const patch = plan.entering ? { ...plan.patch, upgradeEnteredAt: serverTimestamp() } : plan.patch;
    logInteraction(db, lead, appUser, { text: plan.interactionText, type: 'status_change' }, patch)
      .then(() => { upgradePatchLead(lead.id, plan.patch); avisarMovido(lead, statusName); })
      .catch((err) => {
        console.error('Erro ao mover card do funil Upgrade', err);
        toast.error('Não foi possível mover o card.');
      });
  }, [appUser, db, toast, statuses, upgradeFunnel, upgradePatchLead, canMudarFase, negarAcesso, avisarMovido]);

  // "Não quis o upgrade": sai do funil e mais nada — a pessoa segue cliente.
  // Recarrega o board porque o card precisa sumir de verdade.
  const declineUpgrade = useCallback(async (lead, reason, frase = '') => {
    if (!canPerda) { negarAcesso(); return; }
    const plan = planUpgradeDecline(lead, frase ? motivoComFrase(reason, frase) : reason);
    try {
      await logInteraction(
        db, lead, appUser,
        { text: plan.interactionText, type: 'status_change' },
        { ...plan.patch, upgradeDeclinedAt: serverTimestamp() }
      );
      reloadsRef.current.upgradeReload(); // pelo ref: a consulta de agora, se o quadro mudou na espera
      setUpgradeCountEpoch((e) => e + 1);
      toast.success('Recusa registrada. O cliente saiu do funil Upgrade e segue cliente.');
    } catch (err) {
      console.error('Erro ao registrar recusa de upgrade', err);
      toast.error('Não foi possível registrar a recusa.');
    }
  }, [appUser, db, toast, reloadsRef, canPerda, negarAcesso]);

  // "Não vai renovar": a MESMA flag que a Meta Diária usa. A pessoa NÃO vira
  // lead perdido — segue cliente, com ficha e contratos, e continua na aba
  // Clientes. Perda de venda != perda de funil.
  const declineRenewal = useCallback((lead, reason = null, frase = '') => {
    if (!canPerda) { negarAcesso(); return; }
    // Já recusado: recusar de novo não regrava a data da recusa.
    if (lead.renewalDeclined) return;
    // Marca o marco atual como tratado junto: sem isso o cliente continuaria
    // sendo cobrado hoje na Meta, no mesmo marco que ele acabou de recusar.
    // O MESMO objeto vai para o banco e para a cópia local — só assim o card já
    // troca a linha de compromisso para "Marco de X dias tratado", que lê
    // renewalHandledCheckpoints.
    const patch = renewalDecline(lead, lead._renewalDays, { reason });
    gravarRecusa({ db, lead, appUser, patch, reason, frase }).then(() => { renewalPatchLead(lead.id, patch); avisarMovido(lead, 'Perda'); }).catch(err => {
      console.error('Erro ao marcar recusa de renovação', err);
      toast.error('Não foi possível marcar a recusa.');
    });
  }, [appUser, db, toast, renewalPatchLead, canPerda, negarAcesso, avisarMovido]);

  // A recusa da renovação e a do vencido. Com `perguntaMotivo` (o quadro da
  // Gestão), abre a mesma janela de motivo da perda, e quem grava é o
  // gravarPerda; sem ele, grava na hora, com 'Outro'.
  const recusarCliente = useCallback((lead) => {
    if (perguntaMotivo && canPerda && !lead.renewalDeclined) { setLossModalLeadId(lead.id); return; }
    if (lead._renewalCard) declineRenewal(lead);
    else declineExpired(lead);
  }, [perguntaMotivo, canPerda, declineRenewal, declineExpired]);

  // Desfazer a recusa (sair da Perda de volta para um marco). NÃO tira o marco
  // de renewalHandledCheckpoints de propósito: o consultor conversou com o
  // cliente naquele marco, e quem pega ele de novo é o marco seguinte.
  const undoRenewalDecline = useCallback((lead) => {
    if (!canMudarFase) { negarAcesso(); return; }
    const patch = renewalUndoDecline();
    updateDoc(doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, lead.id), patch)
      .then(() => renewalPatchLead(lead.id, patch)).catch(err => {
        console.error('Erro ao desfazer a recusa de renovação', err);
        toast.error('Não foi possível mover o card.');
      });
  }, [db, toast, renewalPatchLead, canMudarFase, negarAcesso]);

  // Despacha um destino (etapa / Venda / Perda) com checagem de permissão.
  // Usada pelo menu "Mover" — funciona em toque, mouse e teclado, sem
  // depender do drag-and-drop nativo (que não dispara em telas de toque).
  const moveLeadToStatus = (lead, statusName) => {
    if (!lead || lead.status === statusName) return;
    if (!canMudarFase) { negarAcesso(); return; }
    // BIFURCAÇÃO do card projetado do funil Renovações. applyMoveToStage grava
    // `status` no documento, e o status real de um cliente é 'Venda' — gravar o
    // nome da coluna ali corromperia o estado de cliente e a aba Clientes.
    if (lead._renewalCard) {
      if (statusName === 'Venda') return openMatricula(lead);
      if (statusName === 'Perda') return recusarCliente(lead);
      // Sair da Perda de volta para um marco desfaz a recusa — a MESMA volta que
      // o arrasto permite (handleDrop). Sem isto o menu divergiria do mouse e no
      // celular não haveria como desfazer.
      if (lead.renewalDeclined) return undoRenewalDecline(lead);
      toast.warning('As colunas de Renovações seguem o vencimento do contrato e não podem ser movidas à mão.');
      return;
    }
    // MESMA bifurcação para o funil VENCIDOS. Este é o caminho do menu "Mover",
    // que existe porque drag nativo não dispara em tela de toque — e era o único
    // que não tinha guard nenhum: em tablet, mover um card de lá gravava o nome
    // da etapa no status de um CLIENTE.
    if (lead._expiredCard) {
      if (statusName === 'Venda') return openMatricula(lead);
      if (statusName === 'Perda') return recusarCliente(lead);
      return moveExpiredToStage(lead, statusName);
    }
    // Funil UPGRADE: Venda abre o contrato, Perda pede o motivo e tira do
    // funil, etapa grava upgradeStageId.
    if (lead._upgradeCard) {
      if (statusName === 'Venda') return openMatricula(lead);
      if (statusName === 'Perda') { if (!canPerda) { negarAcesso(); return; } setLossModalLeadId(lead.id); return; }
      return moveUpgradeToStage(lead, statusName);
    }
    if (statusName === 'Venda') return openMatricula(lead);
    if (statusName === 'Perda') {
      if (!canPerda) { negarAcesso(); return; }
      // Cliente não vira lead perdido (src/lib/stageMove.js). O card cru da
      // coluna Venda do mês chega aqui sem flag de projeção — inclusive cliente
      // que está no funil Upgrade: recusar o upgrade é gesto da aba Upgrade
      // (card projetado), não daqui, senão sumiria do funil sem aviso.
      const loss = planLoss(lead);
      if (!loss.ok || loss.kind === 'upgrade') {
        toast.warning(stageMoveBlockMessage(lead, STAGE_MOVE_BLOCK.CLIENTE_NAO_VIRA_PERDA));
        return;
      }
      setLossModalLeadId(lead.id);
      return;
    }
    return applyMoveToStage(lead, statusName);
  };

  // ── Handlers de drag (desktop): extraem o leadId e delegam ao core ──
  const handleDrop = useCallback((e, newStatus) => {
    e.preventDefault();
    const leadId = e.dataTransfer.getData('leadId');
    const lead = leadId && draggableById.get(leadId);
    if (!lead || lead.status === newStatus) return;
    if (!canMudarFase) { negarAcesso(); return; }
    // FUNIL RENOVAÇÕES: as colunas são faixas de tempo, não etapas de conversa.
    // Mover à mão mentiria na tela — o card voltaria para a coluna do relógio na
    // próxima carga. A única volta permitida é sair da Perda (desfazer a recusa).
    if (lead._renewalCard) {
      if (newStatus === 'Perda' || newStatus === 'Venda') return; // tratados pelos handlers próprios
      if (!lead.renewalDeclined) {
        toast.warning('As colunas de Renovações seguem o vencimento do contrato e não podem ser movidas à mão.');
        return;
      }
      undoRenewalDecline(lead);
      return;
    }
    // BIFURCAÇÃO do funil Vencidos. O card ali é um CLIENTE, cujo status real é
    // 'Venda' — gravar a etapa em `status` corromperia o estado de cliente e a
    // aba Clientes. A etapa dele mora num campo próprio, reactivationStageId.
    // O `status` que chega aqui é o projetado (nome da etapa), não o do banco.
    if (lead._expiredCard) return moveExpiredToStage(lead, newStatus);
    if (lead._upgradeCard) return moveUpgradeToStage(lead, newStatus);
    applyMoveToStage(lead, newStatus);
  }, [draggableById, toast, applyMoveToStage, undoRenewalDecline, moveExpiredToStage, moveUpgradeToStage, canMudarFase, negarAcesso]);

  const handleWinDrop = useCallback((e) => {
    e.preventDefault();
    const leadId = e.dataTransfer.getData('leadId');
    const lead = leadId && draggableById.get(leadId);
    if (!lead || lead.status === 'Venda') return;
    if (!canMudarFase) { negarAcesso(); return; }
    openMatricula(lead);
  }, [draggableById, openMatricula, canMudarFase, negarAcesso]);

  const handleLossDrop = useCallback((e) => {
    e.preventDefault();
    const leadId = e.dataTransfer.getData('leadId');
    const alvo = leadId && draggableById.get(leadId);
    // FUNIL RENOVAÇÕES: "não vai renovar" é a MESMA flag que a Meta Diária usa.
    // A pessoa NÃO vira lead perdido — segue cliente, com ficha e contratos, e
    // continua na aba Clientes. Perda de venda != perda de funil.
    // A permissão é checada DENTRO do helper: este ramo corre antes do
    // canEditLead lá de baixo, e sem isso o arrasto gravaria sem passar por
    // guarda nenhuma.
    if (alvo?._renewalCard) {
      recusarCliente(alvo);
      return;
    }
    // Funil VENCIDOS: "não volta" é venda perdida, mas a pessoa NÃO vira lead
    // perdido — ela segue cliente, com ficha e contratos, e continua na aba
    // Clientes. O que muda é só a flag que já existe e que a Meta também usa.
    if (alvo?._expiredCard) return recusarCliente(alvo);
    if (!alvo || alvo.status === 'Perda') return;
    // Marcar perda pede mudar fase e a permissão dela (perfis de acesso, spec
    // 2026-12-01), também a recusa do upgrade, antes de abrir o motivo.
    if (!canPerda) { negarAcesso(); return; }
    // Funil UPGRADE: a Perda do card projetado é "não quis o upgrade" — abre o
    // modal de motivo e confirmKanbanLoss chama declineUpgrade.
    if (alvo._upgradeCard) { setLossModalLeadId(alvo.id); return; }
    // Cliente não vira lead perdido (src/lib/stageMove.js). O card cru da
    // coluna Venda do mês é arrastável e chega aqui sem flag de projeção —
    // inclusive cliente que está no funil Upgrade: recusar o upgrade é gesto
    // da aba Upgrade (card projetado, tratado acima), não daqui.
    const loss = planLoss(alvo);
    if (!loss.ok || loss.kind === 'upgrade') {
      toast.warning(stageMoveBlockMessage(alvo, STAGE_MOVE_BLOCK.CLIENTE_NAO_VIRA_PERDA));
      return;
    }
    setLossModalLeadId(alvo.id);
  }, [draggableById, toast, recusarCliente, canPerda, negarAcesso]);

  const confirmKanbanLoss = async (reason, frase = '') => {
    if (!lossModalLeadId) return;
    if (!canPerda) { setLossModalLeadId(null); negarAcesso(); return; }
    // draggableById e não `leads`: o card projetado do Upgrade e o doc cru da
    // coluna Venda do mês não estão no prop de leads ativos.
    const card = draggableById.get(lossModalLeadId);
    if (!card || savingRef.current.has(card.id)) return;
    savingRef.current.add(card.id);
    try {
      await gravarPerda(card, reason, frase);
    } finally {
      savingRef.current.delete(card.id);
    }
  };

  const gravarPerda = async (card, reason, frase) => {
    // Renovações e Vencidos: a recusa do cliente, com o motivo escolhido. A
    // pessoa segue cliente, nada de Perda no status.
    if (card._renewalCard || card._expiredCard) {
      setLossModalLeadId(null);
      if (card._renewalCard) declineRenewal(card, reason, frase);
      else declineExpired(card, reason, frase);
      return;
    }
    // Cliente no funil Upgrade: a Perda é "não quis o upgrade". Só pelo card
    // projetado da aba Upgrade — o doc cru da coluna Venda é barrado antes.
    if (card._upgradeCard) {
      const upLoss = planLoss(card);
      setLossModalLeadId(null);
      if (!upLoss.ok) { toast.warning(stageMoveBlockMessage(card, upLoss.reason)); return; }
      await declineUpgrade(card, reason, frase);
      return;
    }
    let lead;
    try {
      lead = await rereadLead(card);
    } catch (err) {
      console.error(err);
      toast.error('Não foi possível registrar a perda. Tente novamente.');
      return;
    }
    if (!lead) { setLossModalLeadId(null); return; }
    const loss = planLoss(lead);
    if (!loss.ok) { setLossModalLeadId(null); toast.warning(stageMoveBlockMessage(lead, loss.reason)); return; }
    if (loss.kind === 'upgrade') {
      setLossModalLeadId(null);
      toast.warning(stageMoveBlockMessage(lead, STAGE_MOVE_BLOCK.CLIENTE_NAO_VIRA_PERDA));
      return;
    }
    try {
      await logInteraction(
        db, lead, appUser,
        { text: `Lead perdido. Motivo: ${frase ? motivoComFrase(reason, frase) : reason}`, type: 'status_change', ...loss.stageChange },
        withStageEntered(
          withBucket(
            {
              status: 'Perda',
              lossReason: reason,
              nextFollowUp: null,
              lostAt: serverTimestamp(),
              // Limpa resquício caso o lead viesse da coluna Venda.
              isConverted: false,
              convertedAt: null
            },
            lead
          ),
          loss.stageChange,
          serverTimestamp()
        )
      );
      // Só lead chega aqui: cliente é barrado antes (planLoss). Por isso não há
      // conversão histórica de aula a desfazer.

      setLossModalLeadId(null);
      avisarMovido(lead, 'Perda');
      // A coluna Perda não é ao vivo: refaz fetch+contagem, pelo ref (a consulta de agora, se o
      // quadro mudou de mês ou de funil enquanto a gravação esperava a internet).
      reloadsRef.current.refreshLost();
    } catch (err) {
      console.error(err);
      toast.error('Não foi possível registrar a perda. Tente novamente.');
    }
  };

  const handleDragStart = useCallback((e, leadId) => {
    e.dataTransfer.setData('leadId', leadId);
    e.dataTransfer.effectAllowed = 'move';
    // Timeout to prevent the browser from capturing the modified styles in the drag ghost
    setTimeout(() => setDraggingLeadId(leadId), 0);
  }, []);

  const handleDragEnd = useCallback(() => {
    setDraggingLeadId(null);
    setDraggedOverColumn(null);
  }, []);

  // Callbacks estáveis p/ colunas/cards memoizados. O set funcional com
  // bail-out (prev === name) reproduz o guard antigo "if (draggedOverColumn
  // !== name)" sem depender do valor no closure.
  const onColumnDragOver = useCallback((name) => {
    setDraggedOverColumn(prev => (prev === name ? prev : name));
  }, []);
  const onColumnDragLeave = useCallback((name) => {
    setDraggedOverColumn(prev => (prev === name ? null : prev));
  }, []);
  // Despacho único de drop: limpa o estado de drag (mesma ordem do código
  // antigo) e roteia por tipo de coluna.
  const onDropLead = useCallback((e, name, special) => {
    setDraggedOverColumn(null);
    setDraggingLeadId(null);
    if (special === 'win') return handleWinDrop(e);
    if (special === 'loss') return handleLossDrop(e);
    return handleDrop(e, name);
  }, [handleDrop, handleWinDrop, handleLossDrop]);
  const onMoveRequest = useCallback((lead) => setMoveLead(lead), []);

  // Particiona o board inteiro numa passada (lib/kanban.js, coberto por
  // teste), memoizado: só recalcula quando o recorte de leads muda — não
  // em cada mudança de estado de drag/filtro/modal. O fallback EMPTY_LEADS
  // (constante de módulo) mantém a prop columnLeads estável em colunas
  // vazias — um [] literal novo por render anularia o React.memo delas.
  // No funil Renovações o agrupamento já vem pronto por coluna (cada coluna tem
  // sua própria query), então não há o que particionar.
  const leadsByStatus = useMemo(
    () => (isRenewalView ? renewalSplit.cardsByColumn : partitionLeadsByStatus(kanbanLeads)),
    [isRenewalView, renewalSplit, kanbanLeads]
  );
  const getLeadsByStatus = (statusName) => leadsByStatus.get(statusName) || EMPTY_LEADS;

  // No funil Renovações as colunas NÃO vêm de stronix_statuses: são derivadas
  // dos marcos, em memória. Nos demais, seguem sendo as etapas do funil.
  const pipelineColumns = isRenewalView
    ? renewalColumns
    : (statuses || []).filter(s => isItemInFunnel(s, selectedFunnelId, defaultFunnelId));
  // A carteira padrão do papel não conta como filtro: o consultor abre na
  // própria e a pílula fica apagada, como a do gestor na equipe inteira.
  const respIsDefault = isDefaultRespFilter(appUser, respFilter);
  // O período vale nos funis de leads (mês de cadastro) e em Vencidos (mês de
  // vencimento); Renovações e Upgrade não têm mês.
  const showPeriod = !isClientFunnelView || isExpiredView;
  const hasActiveFilters = !respIsDefault || onlyOverdue || (showPeriod && Boolean(safra));

  // Lista do filtro: o próprio usuário primeiro (é a carteira que ele mais
  // procura), o resto em ordem alfabética.
  const respOptions = useMemo(() => {
    const list = sellers.filter(u => u?.id);
    return [...list].sort((a, b) => {
      if (a.id === appUser?.id) return -1;
      if (b.id === appUser?.id) return 1;
      return (a.name || '').localeCompare(b.name || '', 'pt-BR');
    });
  }, [sellers, appUser]);

  // Período: "Todos os meses" primeiro e os 12 últimos meses. A seta "mês
  // anterior" desce a lista (de todos os meses para o mês atual, e dele para
  // trás); a "próximo mês" sobe até o mês atual e para ali. Para voltar a todos
  // os meses, a lista.
  const monthOptions = useMemo(() => kanbanMonthOptions(currentKey), [currentKey]);
  const monthValue = monthKey || KANBAN_ALL_MONTHS;
  const monthIdx = Math.max(0, monthOptions.findIndex((o) => o.key === monthValue));
  const pickMonth = (key) => setParams({ monthKey: key === KANBAN_ALL_MONTHS ? null : key });

  // Linha de apoio do título: o total e a etapa mais cheia do que está no
  // quadro agora (com a carteira, a situação e o mês escolhidos).
  const boardParts = stageParts(pipelineColumns, (name) => getLeadsByStatus(name).length);
  const boardSummary = funnelSummary(boardParts, isClientFunnelView ? 'clientes' : 'leads');

  // Que tipo de quadro está aberto: decide os textos de saída (cada tela tem os
  // dela) e o que o "Vender" e o "Perder" fazem.
  const tipoDoFunil = isRenewalView ? 'renewal' : isExpiredView ? 'expired' : isUpgradeView ? 'upgrade' : 'lead';

  // Estado das colunas que dependem de uma leitura própria (ver KanbanColumn):
  // sem nada na lista, a primeira leitura no ar é 'loading' e a que falhou é
  // 'error'. Com cards na tela, a coluna segue com eles.
  const pagedState = (ready, error, items) => {
    if ((items || []).length > 0) return null;
    if (error) return 'error';
    return ready ? null : 'loading';
  };
  const renewalFailed = renewalFailedRaw || {};
  const renewalColState = (col) => (renewalPages[col.days] ? null : renewalFailed[col.days] ? 'error' : 'loading');
  const stageColumnState = (col) => {
    if (isRenewalView) return renewalColState(col);
    if (isExpiredView) return pagedState(expiredReady, expiredError, expiredDocs);
    if (isUpgradeView) return pagedState(upgradeReady, upgradeError, upgradeDocs);
    return null;
  };
  const perdaState = isRenewalView
    ? (renewalSplit.declined.length > 0 ? null
      : renewalColumns.some((c) => renewalFailed[c.days]) ? 'error'
        : renewalColumns.some((c) => !renewalPages[c.days]) ? 'loading' : null)
    : isExpiredView ? pagedState(expiredReady, expiredError, expiredDocs)
      : isUpgradeView || onlyOverdue ? null
        : pagedState(lostReady, lostError, lostDocs);
  const vendaState = onlyOverdue ? null : pagedState(wonReady, wonError, wonDocs);

  // Trocar de funil guarda a escolha no navegador (é ela que vale quando o
  // link não traz funil) e escreve no endereço.
  const pickFunnel = (id) => { rememberFunnel(id); setParams({ funnel: id }); };

  // As perdas de cada quadro: em Renovações e Vencidos, quem recusou; o Upgrade
  // não guarda ninguém na Perda.
  const perdaLeads = isRenewalView ? renewalSplit.declined
    : isExpiredView ? expiredSplit.declined
      : isUpgradeView ? EMPTY_LEADS
        : lostLeads;

  return {
    // filtros e endereço
    selectedFunnelId, monthKey, respFilter, onlyOverdue, setParams, pickFunnel, pickMonth,
    respIsDefault, respOptions, showPeriod, hasActiveFilters, monthOptions, monthValue, monthIdx, safra,
    // permissões
    canMudarFase, canPerda, canContrato,
    // o quadro
    tipoDoFunil, isRenewalView, isExpiredView, isUpgradeView, isClientFunnelView,
    pipelineColumns, getLeadsByStatus, wonLeads, perdaLeads, interactionIndex, boardSafra, month,
    lostFunnelId, safraKey, perdaHeaderCount,
    expiredHasMore, expiredLoadMore, lostHasMore, lostLoadMore, lostLoading, wonLoading,
    stageColumnState, vendaState, perdaState, expiredError, upgradeError,
    boardParts, boardSummary, partsByFunnel, funnelCounts, contractThresholdDays,
    // arrasto e rolagem
    draggingLeadId, draggedOverColumn, handleDragStart, handleDragEnd, onColumnDragOver, onColumnDragLeave, onDropLead,
    kanbanScrollRef, hiddenSides, updateHiddenSides, isPanning, handleKanbanMouseDown, handleKanbanMouseMove, stopKanbanPan,
    // mover, vender e perder
    moveLead, setMoveLead, onMoveRequest, moveLeadToStatus, moveFocusRef, aviso,
    lossModalLeadId, setLossModalLeadId, perdendo: lossModalLeadId ? draggableById.get(lossModalLeadId) || null : null, confirmKanbanLoss,
    matriculaLead, setMatriculaLead, setUpgradeCountEpoch, reloadsRef,
  };
}
