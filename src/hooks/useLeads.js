// As regras de Todos os leads, sem desenho: quem entra na lista, os filtros do
// endereço, a ordem e as contagens. A tela do Stronilead (LeadsView) e a da
// STRONIX Gestão (LeadsGestao) usam as mesmas.
import { useMemo, useState } from 'react';
import { normalizeLeadDoc } from '../lib/leads.js';
import { isSeller } from '../lib/acesso.js';
import { LIST_PAGE_SIZE, buildInteractionIndex, lastInteractionDateOf } from '../lib/leadStatus.js';
import { usePagedLeads } from './usePagedLeads.js';
import { useMinuteClock } from './useMinuteClock.js';
import { useScreenParams } from './useScreenParams.js';
import { allLeadsQuerySpec } from '../lib/leadQueries.js';
import { LEADS_PATH } from '../lib/firebase.js';
import { getDefaultFunnel, isItemInFunnel } from '../lib/funnels.js';
import { isClientFunnel } from '../lib/crm/scope.js';
import { sortLeads } from '../lib/leadsList.js';

export function useLeads({ interactions, statuses, usersList, funnels: allFunnels, sources, selectedFunnelId: savedFunnelId, setSelectedFunnelId: rememberFunnel, db }) {
  // Funil de clientes (Renovações, Vencidos, Upgrade) não guarda lead: o Pipeline
  // projeta os clientes dele por consulta. Aqui ele só daria lista vazia, então
  // fica fora do seletor e do endereço. O de Indicações também é de sistema,
  // mas é funil de lead e fica: quem decide é o isClientFunnel, nunca um atalho solto.
  const funnels = useMemo(() => (allFunnels || []).filter(f => !isClientFunnel(f)), [allFunnels]);
  // Responsável é quem vende: o professor não é dono de lead e fica fora do
  // filtro e do endereço (isSeller, em src/lib/acesso.js).
  const sellers = useMemo(() => (usersList || []).filter(isSeller), [usersList]);

  // Fonte dos leads (G1a): query própria em vez do prop global. allLeadsQuerySpec
  // traz TODOS os leads de TODOS os buckets (Venda/Perda inclusive) de uma vez;
  // a tela segue filtrando/ordenando/paginando client-side EXATAMENTE como antes
  // — só muda a fonte. getDocs (não ao vivo): ao trocar de aba, remonta e refaz o
  // fetch. mapDoc = normalizeLeadDoc pro shape bater com o que o App entregava
  // (mesma normalização de App.jsx). Paginação real (server-side) fica pro H.
  const leadsSpec = useMemo(() => allLeadsQuerySpec(), []);
  const { items: leads, loading: leadsLoading } = usePagedLeads({
    db, path: LEADS_PATH, spec: leadsSpec, specKey: 'leads-all', mapDoc: normalizeLeadDoc, enabled: !!db,
  });

  const defaultFunnelId = useMemo(() => getDefaultFunnel(funnels)?.id || null, [funnels]);

  // Funil, fase, responsável, origem e ordem vêm do endereço. A fase viaja
  // como CÓDIGO (o id da etapa, mais venda e perda nas duas colunas terminais)
  // e a tela recebe o nome, que é o que ela guarda: renomear a etapa em
  // Configurações não quebra um link guardado. As etapas vão como função do
  // funil, porque o funil é lido antes da fase na mesma passada, e é isso que
  // apaga sozinha a fase de um funil que deixou de ser o escolhido.
  // O funil guardado vem do Pipeline também, e lá pode ser um funil de sistema:
  // quando não serve aqui, vale o funil padrão.
  const funilPadrao = (funnels || []).some(f => f.id === savedFunnelId) ? savedFunnelId : defaultFunnelId;
  // Origem: as do catálogo mais as que algum lead guarda, que o catálogo pode ter perdido.
  const origens = useMemo(() => {
    const names = new Set((sources || []).map(s => s?.name).filter(Boolean));
    (leads || []).forEach(l => { if (l.source) names.add(l.source); });
    return [...names].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [sources, leads]);
  const paramsCtx = useMemo(() => ({
    users: sellers,
    funis: funnels,
    funilPadrao,
    podeResp: true,
    respPadrao: [],
    origens,
    etapas: (fid) => (statuses || []).filter(s => isItemInFunnel(s, fid, defaultFunnelId)),
  }), [sellers, funnels, funilPadrao, origens, statuses, defaultFunnelId]);
  const [{ funnel, stage: statusFilters, resp: consultantFilters, origem: origemFilter, order }, setParams] =
    useScreenParams('leads', paramsCtx);
  const selectedFunnelId = funnel;

  // "Carregar mais" volta às primeiras linhas quando o recorte ou a ordem mudam:
  // a contagem guarda o recorte a que pertence, sem effect para zerá-la.
  const recorte = [selectedFunnelId, statusFilters.join(), consultantFilters.join(), origemFilter || '', order].join('|');
  const [shown, setShown] = useState({ recorte, n: LIST_PAGE_SIZE });
  const visibleCount = shown.recorte === recorte ? shown.n : LIST_PAGE_SIZE;

  // Trocar de funil guarda a escolha no navegador e limpa a fase na mesma
  // navegação: as etapas do funil novo são outras.
  const pickFunnel = (id) => { rememberFunnel(id); setParams({ funnel: id, stage: [] }); };

  // Índice leadId → última interação (O(interações)); alimenta o 🔥 da tabela e
  // a ordem por tempo sem contato sem recomputar interactions.filter() por linha.
  const interactionIndex = useMemo(() => buildInteractionIndex(interactions), [interactions]);

  // O relógio da tela, por minuto: a ordem por ação depende da hora (o lead novo
  // passa a atrasado quando a janela de 24h fecha), e a linha usa o mesmo instante.
  const now = useMinuteClock();

  // Filtragem 100% pelas pílulas da barra (sem busca textual — removida no redesign 6a).
  const filteredLeads = useMemo(() => {
    const matched = (leads || []).filter(l => {
      const matchFunnel = isItemInFunnel(l, selectedFunnelId, defaultFunnelId);
      const matchStatus = statusFilters.length === 0 || statusFilters.includes(l.status);
      const matchConsultant = consultantFilters.length === 0 || consultantFilters.includes(l.consultantId);
      const matchOrigem = !origemFilter || l.source === origemFilter;
      return matchFunnel && matchStatus && matchConsultant && matchOrigem;
    });
    return sortLeads(matched, order, (l) => lastInteractionDateOf(l, interactionIndex), now);
  }, [leads, interactionIndex, statusFilters, origemFilter, order, consultantFilters, selectedFunnelId, defaultFunnelId, now]);

  const visibleLeads = filteredLeads.slice(0, visibleCount);

  // Quantos leads há em cada fase, com consultor e origem e ainda sem a fase:
  // é a conta da faixa da Gestão, que também é o filtro da fase.
  const { contaPorFase, naFaixa } = useMemo(() => {
    const conta = {};
    let total = 0;
    (leads || []).forEach(l => {
      if (!isItemInFunnel(l, selectedFunnelId, defaultFunnelId)) return;
      if (consultantFilters.length > 0 && !consultantFilters.includes(l.consultantId)) return;
      if (origemFilter && l.source !== origemFilter) return;
      conta[l.status] = (conta[l.status] || 0) + 1;
      total += 1;
    });
    return { contaPorFase: conta, naFaixa: total };
  }, [leads, selectedFunnelId, defaultFunnelId, consultantFilters, origemFilter]);

  // Contagem por funil (nota de cada opção do seletor de funil).
  const funnelCounts = useMemo(() => {
    const map = new Map();
    (funnels || []).forEach(f => map.set(f.id, (leads || []).filter(l => isItemInFunnel(l, f.id, defaultFunnelId)).length));
    return map;
  }, [funnels, leads, defaultFunnelId]);

  const baseLeads = useMemo(
    () => (leads || []).filter(l => isItemInFunnel(l, selectedFunnelId, defaultFunnelId)),
    [leads, selectedFunnelId, defaultFunnelId]
  );

  const statusesForFunnel = (statuses || []).filter(s => isItemInFunnel(s, selectedFunnelId, defaultFunnelId));
  // O trilho tem uma barra por fase aberta do funil, na ordem das etapas.
  const stageNames = statusesForFunnel.map(s => s.name);

  const funnelName = (funnels || []).find(f => f.id === selectedFunnelId)?.name || '';
  const funnelOptions = (funnels || []).map(f => ({ key: f.id, label: f.name, note: String(funnelCounts.get(f.id) ?? 0) }));

  const hasActiveFilters = statusFilters.length + consultantFilters.length + (origemFilter ? 1 : 0) > 0;
  // A ordem não é filtro, então não entra na contagem do cabeçalho, mas mora no balão do celular e acende o ponto dele.
  const hasPillState = hasActiveFilters || order !== 'cadastro';

  return {
    now, funnels, sellers, origens, selectedFunnelId, funnelName, funnelOptions, pickFunnel,
    statusFilters, consultantFilters, origemFilter, order, setParams, stageNames, statusesForFunnel,
    baseLeads, filteredLeads, visibleLeads, visibleCount, interactionIndex, hasActiveFilters, hasPillState,
    loadingFirst: leadsLoading && (leads || []).length === 0,
    contaPorFase, naFaixa,
    limparFiltros: () => setParams({ stage: [], resp: [], origem: null }),
    mostrarMais: () => setShown({ recorte, n: visibleCount + LIST_PAGE_SIZE }),
  };
}
