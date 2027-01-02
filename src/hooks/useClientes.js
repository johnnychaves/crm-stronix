// As regras da lista de Clientes: o que lê, o que cada filtro corta e o que a
// faixa da situação conta. São as mesmas nas duas telas, a do Stronilead
// (ClientsView.jsx) e a da STRONIX Gestão (views/clientes/ClientesGestao.jsx):
// mexeu numa regra, ela muda nas duas.
import { useMemo, useState } from 'react';
import { usePagedLeads } from './usePagedLeads.js';
import { useScreenParams } from './useScreenParams.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { isSeller } from '../lib/acesso.js';
import { ehTeste } from '../lib/clienteTeste.js';
import { CONTRACT_STATUS, CONTRACT_STATUS_LABEL, deriveLeadContractStatus } from '../lib/contracts.js';
import { getSafeDateOrNull } from '../lib/dates.js';
import { hojeEmBrasilia } from '../lib/faltosos/dias.js';
import { LEADS_PATH } from '../lib/firebase.js';
import { clientsAllQuerySpec } from '../lib/leadQueries.js';
import { LIST_PAGE_SIZE } from '../lib/leadStatus.js';
import { isClientLead } from '../lib/leads.js';
import { MODULES, hasModule } from '../lib/modules.js';
import { catracaParada, riscoNaLista } from '../lib/riscoNaLista.js';
import { SEM_CONTRATO } from '../lib/screenParams.js';

// Status "vivo" do CLIENTE a partir do resumo denormalizado no lead. Legados
// (Venda antiga sem contrato) não têm endsAt → 'sem_contrato'. O sentinela vem
// do screenParams porque é ele quem lê e escreve a situação no endereço: duas
// escritas do mesmo literal, e um dia o filtro do endereço deixa de casar com
// a lista sem ninguém reclamar.
const clientStatus = (lead, now, threshold) =>
  deriveLeadContractStatus(lead, now, threshold) || SEM_CONTRATO;

export const STATUS_LABEL = { ...CONTRACT_STATUS_LABEL, [SEM_CONTRATO]: 'Sem contrato' };

// Ordem das situações na faixa da carteira, na legenda e no filtro.
export const STATUS_OPTIONS = [
  CONTRACT_STATUS.ATIVO,
  CONTRACT_STATUS.A_VENCER,
  CONTRACT_STATUS.AGENDADO,
  CONTRACT_STATUS.TRANCADO,
  CONTRACT_STATUS.VENCIDO,
  CONTRACT_STATUS.CANCELADO,
  SEM_CONTRATO
];

export function useClientes({ appUser, usersList, db }) {
  const { contractThresholdDays, faltosos } = useGeneralConfig();
  // Responsável por cliente é quem vende. O professor não é dono de lead
  // (isSeller, em src/lib/acesso.js), então fica fora do filtro e do endereço.
  const sellers = useMemo(() => (usersList || []).filter(isSeller), [usersList]);

  // Situação e responsável vêm do endereço. O filtro de responsável é de toda
  // a equipe, como o do gestor (decisão do Johnny, 07/10/2026), então o link
  // com responsável abre igual para quem receber. O filtro de plano fica fora
  // desta entrega, porque o dado guarda o nome do plano e não o id.
  // O risco de abandono (coluna e filtro) é da Gestão. Com a catraca parada ele
  // some inteiro, e a tela diz por quê.
  const naGestao = hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  const avisoDaCatraca = naGestao ? catracaParada(faltosos, hojeEmBrasilia()) : null;
  const riscoOn = naGestao && !avisoDaCatraca;
  const paramsCtx = useMemo(() => ({
    users: sellers, situacoes: STATUS_OPTIONS, podeResp: true, respPadrao: [], riscoOn,
  }), [sellers, riscoOn]);
  const [{ status: statusFilters, resp: consultantFilters, risco: riscoFilters }, setParams] = useScreenParams('clientes', paramsCtx);
  const [planFilters, setPlanFilters] = useState([]);         // plano (multi)
  const [visibleCount, setVisibleCount] = useState(LIST_PAGE_SIZE);

  // Fonte dos clientes (E1b): query própria em vez do prop global de leads.
  // clientsAllQuerySpec traz TODOS os leads com lifecycleBucket=='cliente' de
  // uma vez (getDocs, SEM orderBy — ver leadQueries). Não é ao vivo: ao trocar
  // de aba a tela remonta e refaz o fetch. Paginação real fica pro H.
  const spec = useMemo(() => clientsAllQuerySpec(), []);
  const { items: clientDocs, loading: clientsLoading } = usePagedLeads({
    db, path: LEADS_PATH, spec, specKey: 'clientes-all', enabled: !!db,
  });
  // Clientes = matriculados. Leads 'Venda' legados também entram (aparecem como
  // "Sem contrato"); a timeline é preservada (mesmo doc). Rede de segurança
  // (D4): lifecycleBucket=='cliente' é, por construção, exatamente isClientLead
  // (ver deriveLeadBucket) — refiltra client-side pra casar a semântica da aba
  // mesmo se algum doc vier com bucket divergente. Refiltro sai na PR G.
  const clientes = useMemo(
    () => (clientDocs || []).filter(l => isClientLead(l)),
    [clientDocs]
  );

  // Um relógio só por carga: o selo da situação e o texto da vigência de cada
  // linha saem do mesmo instante, então nunca discordam (a lista não é ao vivo).
  const now = useMemo(() => new Date(), [clientes, contractThresholdDays]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cada cliente com a situação do contrato e o risco, calculados uma vez por carga.
  const withStatus = useMemo(() => {
    const hojeDia = hojeEmBrasilia(now);
    return clientes.map((c) => {
      const st = clientStatus(c, now, contractThresholdDays);
      return { c, st, risco: riscoOn ? riscoNaLista(c, st, hojeDia) : null };
    });
  }, [clientes, now, contractThresholdDays, riscoOn]);

  // Planos distintos presentes nos clientes (para o filtro de plano).
  const planItems = useMemo(() => {
    const set = new Set();
    clientes.forEach(c => { if (c.currentPlanName) set.add(c.currentPlanName); });
    return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((p) => ({ id: p, name: p }));
  }, [clientes]);
  // Plano escolhido que deixou de existir na lista (os clientes dele mudaram de
  // plano) sai do filtro, em vez de esvaziar a lista sem aparecer na pílula.
  const planSel = useMemo(() => planFilters.filter((p) => planItems.some((i) => i.id === p)), [planFilters, planItems]);

  // A carteira que a faixa conta: o que passa pelo responsável e pelo plano, e
  // ainda não pela situação. Assim os números dizem quanto de cada situação
  // sobra no recorte, e escolher uma situação não zera as outras.
  const base = useMemo(() => withStatus.filter(({ c, risco }) => (
    (consultantFilters.length === 0 || consultantFilters.includes(c.consultantId))
    && (planSel.length === 0 || planSel.includes(c.currentPlanName))
    && (riscoFilters.length === 0 || riscoFilters.includes(risco?.id))
  )), [withStatus, consultantFilters, planSel, riscoFilters]);

  // Os números não contam o cliente de teste (clienteTeste.js), que continua na
  // lista para dar para testar.
  const baseQueConta = useMemo(() => base.filter(({ c }) => !ehTeste(c)), [base]);
  const counts = useMemo(() => {
    const out = {};
    baseQueConta.forEach(({ st }) => { out[st] = (out[st] || 0) + 1; });
    return out;
  }, [baseQueConta]);

  const filtered = useMemo(() => {
    // Ordena por vencimento mais próximo primeiro; quem não tem vai ao fim.
    const endOf = (c) => getSafeDateOrNull(c.currentContractEndsAt)?.getTime() ?? Infinity;
    return base
      .filter(({ st }) => statusFilters.length === 0 || statusFilters.includes(st))
      .sort((a, b) => endOf(a.c) - endOf(b.c));
  }, [base, statusFilters]);

  const visible = filtered.slice(0, visibleCount);

  const toggleStatus = (s) => setParams((v) => ({ status: v.status.includes(s) ? v.status.filter(x => x !== s) : [...v.status, s] }));
  const limparFiltros = () => { setPlanFilters([]); setParams({ status: [], resp: [], risco: [] }); };
  // O ponto do botão do celular só fala dos filtros que moram no balão.
  const hasPillFilters = consultantFilters.length + planSel.length + riscoFilters.length > 0;

  return {
    sellers, riscoOn, avisoDaCatraca, planItems, planSel, setPlanFilters, setParams,
    statusFilters, consultantFilters, riscoFilters, toggleStatus, limparFiltros,
    hasPillFilters, hasActiveFilters: hasPillFilters || statusFilters.length > 0,
    now, base, counts, total: baseQueConta.length, filtered, visible,
    mostrarMais: () => setVisibleCount((n) => n + LIST_PAGE_SIZE),
    // Quantos contam no cabeçalho, com e sem os filtros.
    contaFiltrados: filtered.filter(({ c }) => !ehTeste(c)).length,
    contaTodos: clientes.filter((c) => !ehTeste(c)).length,
    loadingFirst: clientsLoading && clientes.length === 0,
  };
}
