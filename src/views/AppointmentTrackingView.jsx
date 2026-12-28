import { useState, useMemo, useRef, useEffect } from 'react';
import { ArrowUpRight, Ban, BookOpen, Building2, Calendar, Check, ChevronDown, Clock, Download, Phone, SlidersHorizontal, Timer, TrendingUp, Users } from 'lucide-react';
import { DAILY_GOAL_CATEGORIES, getAppointmentOutcomeMeta, getLeadAppointmentDate, getLeadAppointmentType, isLeadConverted } from '../lib/leads.js';
import { isSeller } from '../lib/acesso.js';
import { isUpgradeAppointment, upgradeClosed } from '../lib/apptUpgrade.js';
import { LIST_PAGE_SIZE } from '../lib/leadStatus.js';
import { usePagedLeads } from '../hooks/usePagedLeads.js';
import { useScreenParams } from '../hooks/useScreenParams.js';
import { diaAoLimparPeriodo } from '../lib/screenParams.js';
import { appointmentsInWindowQuerySpec } from '../lib/leadQueries.js';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { collection, query, where, getCountFromServer } from 'firebase/firestore';
import { SOLO_TRAINING, SOLO_TRAINING_LABEL } from '../lib/professores.js';
import { getTrialPassNote, isPassActive } from '../lib/freePass.js';
import { cn } from '@/lib/utils';
import { LeadLink } from '../components/nav/AppLink.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { Btn } from '../components/ui/Btn.jsx';
import { AppointmentExportModal } from '../modals/AppointmentExportModal.jsx';
import { ContactPhone } from '../components/profile/ContactPhone.jsx';

// Janela de confirmação rápida: da hora marcada até 15min depois. Fora dela o
// atalho continua clicável (sempre editável — decisão do Johnny), só perde o
// destaque de "confirmar agora".
const CONFIRM_WINDOW_MS = 15 * 60 * 1000;

// ==========================================
// APPOINTMENT TRACKING VIEW (AULAS EXPERIMENTAIS / VISITAS)
// ==========================================
// Tela SOMENTE LEITURA: lista os leads agendados para um tipo de
// compromisso ('aula_experimental' ou 'visita'), mostrando data marcada,
// situação e finalização. NADA é criado aqui — o cadastro e o
// acompanhamento continuam pela Linha do Tempo (LeadDetailsModal) e pela
// Meta Diária. Clicar numa linha apenas abre o perfil do lead p/ consulta.
// Os dados já chegam escopados por consultor (regra do Firestore): admin
// vê todos, consultor vê só os seus.
//
// Aulas (4a) e Visitas (5a) do handoff "Modernização de telas" compartilham
// o MESMO componente; a 4ª coluna é a única diferença estrutural (Passe
// livre nas aulas, Situação nas visitas).

// Estado de comparecimento derivado do appointmentOutcome persistido no lead
// (ou de conversão legada). Helpers puros, fora do componente.
function getApptAttendanceState(lead) {
  // BLINDAGEM: o desfecho persistido só vale para o compromisso ATUAL. Quando o
  // lead é remarcado, o desfecho antigo continua gravado no doc, e sem esta
  // checagem a tela mostrava "não veio" num compromisso que ainda nem
  // aconteceu. Só confia no desfecho registrado a partir do dia do compromisso
  // atual. Registro legado sem appointmentOutcomeAt segue valendo (não dá pra
  // datar, e mudar isso apagaria histórico verdadeiro da tela).
  const apptDate = getLeadAppointmentDate(lead);
  const outcomeAtMs = lead.appointmentOutcomeAt instanceof Date ? lead.appointmentOutcomeAt.getTime() : null;
  const outcomeIsCurrent =
    !apptDate || outcomeAtMs === null ||
    outcomeAtMs >= new Date(apptDate.getFullYear(), apptDate.getMonth(), apptDate.getDate()).getTime();
  const outcome = outcomeIsCurrent ? lead.appointmentOutcome : null;
  const meta = outcome ? getAppointmentOutcomeMeta(outcome) : null;
  if (meta) return { key: outcome, label: meta.label, icon: meta.icon, badgeClass: meta.badgeClass };
  // REMARCADO: existe desfecho, mas ele é anterior ao compromisso atual — ou
  // seja, a pessoa teve um resultado e o compromisso foi movido depois disso.
  // Antes isso caía em "Agendado" e a informação se perdia; dizer que foi
  // remarcado explica por que a linha voltou a ficar em aberto.
  if (!outcomeIsCurrent && lead.appointmentOutcome) {
    return { key: 'rescheduled', label: 'Remarcado', icon: '🔁', badgeClass: 'bg-brand-500/10 text-brand-700 dark:text-brand-300' };
  }
  // Sem desfecho explícito: se converteu, obviamente compareceu (legado). Não
  // vale para quem já era cliente na hora do compromisso (upgrade): ele ainda
  // pode nem ter vindo.
  if (isLeadConverted(lead) && !isUpgradeAppointment(lead)) {
    const a = getAppointmentOutcomeMeta('attended');
    return { key: 'attended', label: a.label, icon: a.icon, badgeClass: a.badgeClass };
  }
  const d = getLeadAppointmentDate(lead);
  if (d && d.getTime() < Date.now()) {
    return { key: 'pending', label: 'Aguardando desfecho', icon: '⏳', badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-400' };
  }
  return { key: 'scheduled', label: 'Agendado', icon: '📅', badgeClass: 'bg-brand-500/10 text-brand-700 dark:text-brand-300' };
}

function getApptFinalState(lead, contratos) {
  // Quem já era cliente na hora do compromisso não "matriculou": é upgrade, e só
  // vira "feito" quando há contrato vendido depois do compromisso.
  if (isUpgradeAppointment(lead)) {
    return upgradeClosed(lead, contratos)
      ? { label: 'Upgrade feito', Icon: TrendingUp, tone: 'emerald' }
      : { label: 'Upgrade', Icon: ArrowUpRight, tone: 'brand' };
  }
  if (lead.status === 'Venda' || isLeadConverted(lead)) return { label: 'Matriculado', Icon: TrendingUp, tone: 'emerald' };
  if (lead.status === 'Perda') return { label: 'Perdido', Icon: Ban, tone: 'rose', reason: lead.lossReason };
  return { label: 'Em andamento', Icon: Clock, tone: 'slate' };
}

function isApptSameDay(d, ref = new Date()) {
  if (!(d instanceof Date) || isNaN(d.getTime())) return false;
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth() && d.getDate() === ref.getDate();
}

const DAY_MS = 86400000;

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// "Hoje · 17:00" / "Amanhã · 08:00" / "Ontem · 10:00" / "10/07 · 15:00"
function fmtApptDateLine(d) {
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(new Date()).getTime()) / DAY_MS);
  const day = diff === 0 ? 'Hoje'
    : diff === 1 ? 'Amanhã'
      : diff === -1 ? 'Ontem'
        : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  return `${day} · ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

// Nota do passe livre (só Aulas): getTrialPassNote/isPassActive vivem em
// lib/freePass.js (extraído daqui — reusado pela aba "Em andamento" e pelo
// relatório exportável, sem duplicar a conta de dias).

// Quadrado de situação (12×12): verde compareceu · vermelho no-show ·
// amarelo agendado/aguardando (inclui remarcou/cancelou — o tooltip detalha).
const attSquareClass = (attKey) =>
  attKey === 'attended' ? 'bg-emerald-600'
    : attKey === 'no_show' ? 'bg-rose-600'
      : attKey === 'rescheduled' ? 'bg-brand-600'
        : 'bg-amber-500';

// Rótulo da coluna Situação (Visitas) — texto exato do handoff, na cor do quadrado.
const getSituacaoLabel = (attKey) =>
  attKey === 'attended' ? 'Compareceu'
    : attKey === 'no_show' ? 'Não compareceu'
      : attKey === 'rescheduled' ? 'Remarcado'
        : 'Agendado';

// Visitas não têm filtro de professor, então o valor nunca vem da tabela.
// Uma constante no módulo evita um array novo a cada render, que invalidaria
// os useMemo da lista à toa.
const SEM_PROFESSOR = [];

const fromDateInput = (s) => {
  const [y, m, d] = String(s || '').split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
};

function AppointmentTrackingView({ usersList, db, appointmentType }) {
  const { professores, contratos } = useGeneralConfig();
  // Responsável é quem vende: o professor não é dono de lead e fica fora do
  // filtro, do endereço e da exportação (isSeller, em src/lib/acesso.js).
  const sellers = useMemo(() => (usersList || []).filter(isSeller), [usersList]);
  const isAula = appointmentType === 'aula_experimental';
  // Relógio do render, congelado na montagem. Só serve para ordenar
  // futuro-primeiro, então não precisa ticar — e chamar Date.now() solto no
  // render é impuro (react-hooks/purity barra).
  const [nowMs] = useState(() => Date.now());

  // SOMENTE CONSULTA (decisão do Johnny, 2026-07-30). O atalho de presença que
  // existia aqui saiu: marcar comparecimento passou a ser exclusividade da Meta
  // Diária, onde ficam as regras (promoção de fase, exceção de cliente, pergunta
  // de remarcar quem não veio). Ter dois lugares gravando o mesmo desfecho com
  // regras diferentes era a fonte de incoerência entre as telas. Esta lista
  // continua mostrando a situação de cada compromisso, só não deixa mudá-la.

  // Rótulos que mudam entre Aulas (4a) e Visitas (5a).
  const pluralLabel = isAula ? 'aulas' : 'visitas';
  const col1Label = isAula ? 'Aluno' : 'Visitante';
  const col4Label = isAula ? 'Passe livre' : 'Situação';
  const EmptyIcon = isAula ? BookOpen : Building2;
  const emptyTitle = isAula ? 'Nenhuma aula experimental por aqui' : 'Nenhuma visita por aqui';
  const emptySub = isAula
    ? 'As aulas agendadas pela Linha do Tempo e Meta Diária aparecem aqui.'
    : 'As visitas agendadas pela Linha do Tempo e Meta Diária aparecem aqui.';

  // Atalho de dia, período, responsável e professor vêm do endereço. O atalho
  // de dia e o período continuam mutuamente exclusivos, e o período ganha:
  // período torto (data que não existe, fim antes do início, mais de 30 dias,
  // metade do par) cai fora inteiro e a tela abre no atalho padrão, sem erro.
  // O botão de filtros é de toda a equipe, como o do gestor (decisão do
  // Johnny, 07/10/2026), então responsável e professor do link valem para
  // quem abrir.
  const paramsCtx = useMemo(() => ({
    users: sellers,
    podeResp: true,
    respPadrao: [],
    professores,
    temAndamento: isAula,
  }), [sellers, professores, isAula]);
  const [{ day: dayTab, de, ate, resp: respFilter, prof: profFilter = SEM_PROFESSOR }, setParams] =
    useScreenParams(isAula ? 'aulas' : 'visitas', paramsCtx);
  // A tela trabalha com Date; o endereço guarda AAAA-MM-DD.
  const range = useMemo(
    () => (de && ate ? { start: fromDateInput(de), end: fromDateInput(ate) } : null),
    [de, ate],
  );
  const [rangeOpen, setRangeOpen] = useState(false);
  // Rascunho dos dois campos do popover. Começa com o período do endereço só
  // como semente: quem digita manda, e o filtro de verdade é o do endereço.
  const [draftStart, setDraftStart] = useState(() => de || '');
  const [draftEnd, setDraftEnd] = useState(() => ate || '');
  const [rangeErr, setRangeErr] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(LIST_PAGE_SIZE);
  const [exportOpen, setExportOpen] = useState(false);

  // Popovers fecham em clique fora / Esc (mesmo padrão do Kanban).
  const rangeWrapRef = useRef(null);
  const filterWrapRef = useRef(null);
  useEffect(() => {
    if (!rangeOpen && !filterOpen) return;
    const onPointerDown = (e) => {
      if (rangeWrapRef.current?.contains(e.target)) return;
      if (filterWrapRef.current?.contains(e.target)) return;
      setRangeOpen(false);
      setFilterOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setRangeOpen(false);
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [rangeOpen, filterOpen]);

  // Mês corrente (só Aulas) — janela da aba "Em andamento" (feature 2): mostra
  // as aulas cujo passe livre ainda está ativo dentro do mês. Calculado uma vez
  // (o componente remonta por dia, não fica horas aberto).
  const monthWindow = useMemo(() => {
    const now = new Date();
    return {
      start: new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
      end: new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime()
    };
  }, []);

  // 1) Leads do tipo de compromisso (com data marcada). FONTE (E2b): em vez de
  //    filtrar o prop global, busca por JANELA de datas via query (índice #5) — a
  //    janela sempre cobre [ontem, amanhã] (as tabs de dia mostram contagem
  //    sempre) e estende pra cobrir o range custom (≤30d) OU, na aba "Em
  //    andamento" (só Aulas), o mês corrente — mesmo mecanismo do range custom,
  //    só amplia quando a aba está de fato ativa. Contagens/filtro/ordenação
  //    seguem client-side sobre a janela. Não é ao vivo (getDocs); remonta ao
  //    trocar de aba/tipo. Agendamentos crescem sem limite no tempo, então NÃO
  //    trazer o histórico todo — só a janela vista.
  const loadWindow = useMemo(() => {
    const todayStart = startOfDay(new Date()).getTime();
    let start = todayStart - DAY_MS;    // ontem 00:00
    let end = todayStart + 2 * DAY_MS;  // depois de amanhã 00:00
    if (range) {
      start = Math.min(start, startOfDay(range.start).getTime());
      end = Math.max(end, startOfDay(range.end).getTime() + DAY_MS);
    }
    // Aulas: a janela cobre SEMPRE o mês (não só na aba "Em andamento"), pra o
    // contador de "Em andamento" e os das outras abas nascerem corretos já na
    // abertura da página — o mês já contém ontem/hoje/amanhã.
    if (isAula) {
      start = Math.min(start, monthWindow.start);
      end = Math.max(end, monthWindow.end);
    }
    return { start, end };
  }, [range, isAula, monthWindow]);
  const apptSpec = useMemo(
    () => appointmentsInWindowQuerySpec(appointmentType, loadWindow.start, loadWindow.end),
    [appointmentType, loadWindow.start, loadWindow.end]
  );
  const { items: windowDocs } = usePagedLeads({
    db, path: LEADS_PATH, spec: apptSpec,
    specKey: `appt:${appointmentType}:${loadWindow.start}:${loadWindow.end}`,
    enabled: !!db,
  });
  // Refiltro D4: a query casa pelo CAMPO appointmentType; refiltra client-side
  // pelo getLeadAppointmentType (cobre o fallback nextFollowUpType) e exige data,
  // como antes. Só remove.
  const typeLeads = useMemo(
    () => (windowDocs || []).filter(l => getLeadAppointmentType(l) === appointmentType && getLeadAppointmentDate(l)),
    [windowDocs, appointmentType]
  );
  // Total do tipo (todos os agendamentos, não só a janela) p/ o resumo "X de Y",
  // via getCountFromServer — sem baixar tudo. Enquanto carrega, cai no tamanho da
  // janela. Conta pelo campo appointmentType (índice automático).
  const [typeTotal, setTypeTotal] = useState(null);
  useEffect(() => {
    if (!db) return;
    let cancelled = false;
    const col = collection(db, 'artifacts', appId, 'public', 'data', LEADS_PATH);
    getCountFromServer(query(col, where('appointmentType', '==', appointmentType)))
      .then(s => { if (!cancelled) setTypeTotal(s.data().count); })
      .catch(e => { if (!cancelled) { console.error('appt type count', e); setTypeTotal(null); } });
    return () => { cancelled = true; };
  }, [db, appointmentType]);

  // 2) Escopo por responsável (multi-seleção da bubble) + professor (só Aulas).
  const scopedLeads = useMemo(() => {
    let list = respFilter.length > 0 ? typeLeads.filter(l => respFilter.includes(l.consultantId)) : typeLeads;
    if (isAula && profFilter.length > 0) {
      list = list.filter(l => {
        if (l.appointmentSoloTraining) return profFilter.includes(SOLO_TRAINING);
        return l.appointmentProfessorId && profFilter.includes(l.appointmentProfessorId);
      });
    }
    return list;
  }, [typeLeads, respFilter, profFilter, isAula]);

  // 3) Contagem das tabs Hoje/Ontem/Amanhã (sobre o escopo de responsável).
  const dayWindows = useMemo(() => {
    const today = startOfDay(new Date()).getTime();
    return {
      yesterday: [today - DAY_MS, today],
      today: [today, today + DAY_MS],
      tomorrow: [today + DAY_MS, today + 2 * DAY_MS]
    };
  }, []);
  // "Em andamento" (só Aulas): aula com data marcada dentro do mês corrente E
  // passe livre ainda ativo (isPassActive — mesma regra da coluna "Passe
  // livre"). A contagem só fica exata enquanto a aba está ativa (é quando a
  // janela de dados acima cobre o mês inteiro); fora dela reflete só o que já
  // está carregado, igual ao resumo do range custom.
  const dayCounts = useMemo(() => {
    const counts = { today: 0, yesterday: 0, tomorrow: 0, ongoing: 0 };
    const now = new Date();
    scopedLeads.forEach(l => {
      const t = getLeadAppointmentDate(l).getTime();
      for (const key of ['today', 'yesterday', 'tomorrow']) {
        const [ini, fim] = dayWindows[key];
        if (t >= ini && t < fim) counts[key]++;
      }
      if (isAula && t >= monthWindow.start && t < monthWindow.end && isPassActive(l, now)) counts.ongoing++;
    });
    return counts;
  }, [scopedLeads, dayWindows, isAula, monthWindow]);

  // 4) Recorte do período (tab de dia OU range personalizado OU "Em
  //    andamento") + ordenação (futuros mais próximos no topo; depois
  //    passados mais recentes).
  const filtered = useMemo(() => {
    let list = scopedLeads;
    if (range) {
      const ini = startOfDay(range.start).getTime();
      const fim = startOfDay(range.end).getTime() + DAY_MS;
      list = list.filter(l => { const t = getLeadAppointmentDate(l).getTime(); return t >= ini && t < fim; });
    } else if (isAula && dayTab === 'ongoing') {
      const passNow = new Date(nowMs);
      list = list.filter(l => {
        const t = getLeadAppointmentDate(l).getTime();
        return t >= monthWindow.start && t < monthWindow.end && isPassActive(l, passNow);
      });
    } else if (dayTab) {
      const [ini, fim] = dayWindows[dayTab];
      list = list.filter(l => { const t = getLeadAppointmentDate(l).getTime(); return t >= ini && t < fim; });
    }
    return [...list].sort((a, b) => {
      const da = getLeadAppointmentDate(a)?.getTime() ?? 0;
      const db2 = getLeadAppointmentDate(b)?.getTime() ?? 0;
      const aF = da >= nowMs, bF = db2 >= nowMs;
      if (aF !== bF) return aF ? -1 : 1;
      return aF ? (da - db2) : (db2 - da);
    });
  }, [scopedLeads, range, dayTab, dayWindows, monthWindow, isAula, nowMs]);

  const visibleRows = filtered.slice(0, visibleCount);

  const dayTabs = [
    { id: 'today', label: 'Hoje', count: dayCounts.today },
    { id: 'yesterday', label: 'Ontem', count: dayCounts.yesterday },
    { id: 'tomorrow', label: 'Amanhã', count: dayCounts.tomorrow },
    ...(isAula ? [{ id: 'ongoing', label: 'Em andamento', count: dayCounts.ongoing }] : [])
  ];

  const hasActiveFilters = respFilter.length > 0 || (isAula && profFilter.length > 0);
  const fmtShort = (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const rangeLabel = range ? `${fmtShort(range.start)} – ${fmtShort(range.end)}` : 'Período';

  // Resumo ao lado do filtro: recorte ativo ou "X de Y aulas/visitas".
  const filterSummary = useMemo(() => {
    if (!hasActiveFilters) return `${filtered.length} de ${typeTotal ?? typeLeads.length} ${pluralLabel}`;
    const parts = [];
    if (respFilter.length === 1) {
      const user = (usersList || []).find(u => u.id === respFilter[0]);
      parts.push(user?.name || '1 responsável');
    } else if (respFilter.length > 1) {
      parts.push(`${respFilter.length} responsáveis`);
    }
    if (isAula && profFilter.length > 0) {
      parts.push(`${profFilter.length} professor${profFilter.length > 1 ? 'es' : ''}`);
    }
    return parts.join(' · ') || `${filtered.length} de ${typeTotal ?? typeLeads.length} ${pluralLabel}`;
  }, [hasActiveFilters, filtered.length, typeLeads.length, typeTotal, respFilter, profFilter, isAula, usersList, pluralLabel]);

  const pickDayTab = (id) => setParams({ day: id, de: null, ate: null });

  // As três recusas continuam aparecendo no popover, com a mesma mensagem: é
  // aqui que a pessoa digita, e o aviso é o que ensina o limite. São as mesmas
  // três do módulo puro, senão o popover aceitaria uma data que o endereço joga
  // fora em seguida. O que vem pelo endereço não avisa nada, só cai no padrão.
  const applyRange = () => {
    const start = fromDateInput(draftStart);
    const end = fromDateInput(draftEnd);
    if (!start || !end) { setRangeErr('Informe início e fim.'); return; }
    if (end.getTime() < start.getTime()) { setRangeErr('O fim precisa ser depois do início.'); return; }
    if ((end.getTime() - start.getTime()) / DAY_MS > 30) { setRangeErr('Período máximo de 30 dias.'); return; }
    setRangeErr('');
    setRangeOpen(false);
    setParams({ de: draftStart, ate: draftEnd, day: null });
  };

  // Limpar apaga o período e devolve a aba de dia. Qual dia fica de pé é regra
  // do módulo puro (diaAoLimparPeriodo), para ser testável em node.
  const clearRange = () => {
    setDraftStart('');
    setDraftEnd('');
    setRangeErr('');
    setParams((v) => ({ de: null, ate: null, day: diaAoLimparPeriodo(v.day) }));
  };

  const toggleResp = (id) => {
    setParams((v) => ({ resp: v.resp.includes(id) ? v.resp.filter(x => x !== id) : [...v.resp, id] }));
  };

  return (
    <>
      {/* Full-bleed: mesmo padrão do Kanban — header de página colado no
          header global e conteúdo de borda a borda sobre paper-50. */}
      <div className="-m-4 md:-m-8 h-[calc(100%+2rem)] md:h-[calc(100%+4rem)] flex flex-col animate-fade-in">
        {/* Header da página: atalhos de dia + período + resumo + filtro */}
        <div className="h-16 shrink-0 relative z-20 bg-white dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-800 flex items-center gap-3 md:gap-5 px-4 md:px-7">
          <div className="h-full flex items-stretch gap-0.5">
            {dayTabs.map(t => {
              const active = !range && dayTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => pickDayTab(t.id)}
                  aria-current={active ? 'true' : undefined}
                  className={cn(
                    'h-full px-3 inline-flex items-center gap-[7px] text-[13px] font-semibold whitespace-nowrap transition-colors',
                    active
                      ? 'text-brand-700 dark:text-brand-300 shadow-[inset_0_-2px_0_var(--color-brand-600)]'
                      : 'text-gray-500 hover:text-gray-700 dark:text-neutral-400 dark:hover:text-neutral-200'
                  )}
                >
                  {t.label}
                  <span
                    className={cn(
                      'text-[10.5px] font-bold px-1.5 py-px rounded-md tabular-nums',
                      active
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-neutral-800 dark:text-neutral-400'
                    )}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Período personalizado (pílula premium + popover) */}
          <div ref={rangeWrapRef} className="relative flex items-center ml-1 shrink-0">
            <button
              type="button"
              onClick={() => setRangeOpen(o => !o)}
              aria-haspopup="dialog"
              aria-expanded={rangeOpen}
              className={cn(
                'h-[34px] px-3.5 rounded-full border text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-shadow duration-200',
                range
                  ? 'bg-[linear-gradient(135deg,#2B59FF,#1C3FC4)] text-white border-transparent shadow-[0_4px_14px_-4px_rgba(43,89,255,.5)]'
                  : 'bg-white dark:bg-neutral-800 border-slate-200 dark:border-neutral-700 text-gray-600 dark:text-neutral-300 shadow-sm hover:border-brand-200 dark:hover:border-brand-500/40'
              )}
            >
              <Calendar className="size-[13px]" />
              {rangeLabel}
              <ChevronDown className="size-3" strokeWidth={2.2} />
            </button>

            {rangeOpen && (
              <div className="absolute left-0 top-11 w-[288px] rounded-2xl bg-white dark:bg-ink-800 border border-slate-200 dark:border-ink-700 shadow-[0_24px_56px_-12px_rgba(14,26,64,.28)] overflow-hidden z-30">
                <div className="px-4 py-3.5 flex items-center gap-[11px] bg-[linear-gradient(135deg,#F5F8FF,#EAF0FF)] dark:bg-none dark:bg-white/[0.04] border-b border-[#E3EBFF] dark:border-white/10">
                  <span className="size-8 rounded-[10px] shrink-0 grid place-items-center bg-[linear-gradient(135deg,#2B59FF,#1C3FC4)] text-white shadow-[0_4px_10px_-2px_rgba(43,89,255,.45)]">
                    <Calendar className="size-[15px]" />
                  </span>
                  <div>
                    <div className="text-[13px] font-bold text-ink-900 dark:text-white">Período personalizado</div>
                    <div className="mt-px text-[11px] text-slate-500 dark:text-neutral-400">Selecione até 30 dias</div>
                  </div>
                </div>
                <div className="px-4 pt-3.5 pb-4">
                  <div className="flex gap-2">
                    <label className="flex-1 flex flex-col gap-1">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[.06em] text-gray-400 dark:text-neutral-500">Início</span>
                      <input
                        type="date"
                        value={draftStart}
                        max={draftEnd || undefined}
                        onChange={(e) => { setDraftStart(e.target.value); setRangeErr(''); }}
                        className="h-[34px] rounded-[9px] border border-slate-200 dark:border-neutral-700 bg-paper-50 dark:bg-neutral-800 outline-none text-[12px] px-2 text-gray-900 dark:text-white focus:border-brand-500"
                      />
                    </label>
                    <label className="flex-1 flex flex-col gap-1">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[.06em] text-gray-400 dark:text-neutral-500">Fim</span>
                      <input
                        type="date"
                        value={draftEnd}
                        min={draftStart || undefined}
                        onChange={(e) => { setDraftEnd(e.target.value); setRangeErr(''); }}
                        className="h-[34px] rounded-[9px] border border-slate-200 dark:border-neutral-700 bg-paper-50 dark:bg-neutral-800 outline-none text-[12px] px-2 text-gray-900 dark:text-white focus:border-brand-500"
                      />
                    </label>
                  </div>
                  {rangeErr && (
                    <div className="mt-2 text-[11px] font-semibold text-rose-600 dark:text-rose-400">{rangeErr}</div>
                  )}
                  <div className="mt-3 flex gap-2 justify-end">
                    <button
                      type="button"
                      onClick={clearRange}
                      className="h-[34px] px-3.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-slate-600 dark:text-neutral-300 text-[12px] font-semibold transition-colors"
                    >
                      Limpar
                    </button>
                    <button
                      type="button"
                      onClick={applyRange}
                      className="h-[34px] px-[18px] rounded-full bg-[linear-gradient(135deg,#2B59FF,#1C3FC4)] text-white text-[12px] font-bold shadow-[0_4px_14px_-4px_rgba(43,89,255,.5)] hover:shadow-[0_6px_18px_-4px_rgba(43,89,255,.65)] transition-shadow"
                    >
                      Aplicar período
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex-1" />

          <div className="hidden md:block text-[11.5px] text-slate-500 dark:text-neutral-400 whitespace-nowrap tabular-nums shrink-0">
            <span className="font-semibold text-gray-700 dark:text-neutral-200">{filterSummary}</span>
          </div>

          {/* Filtros (Responsável e, nas Aulas, Professor): toda a equipe usa, como o gestor. */}
          <div ref={filterWrapRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setFilterOpen(o => !o)}
              title="Filtros"
              aria-haspopup="dialog"
              aria-expanded={filterOpen}
              className={cn(
                'relative size-[38px] rounded-[11px] border grid place-items-center transition-colors',
                hasActiveFilters
                  ? 'bg-brand-50 border-brand-200 text-brand-700 dark:bg-brand-500/15 dark:border-brand-500/30 dark:text-brand-300'
                  : 'bg-paper-50 border-slate-200 text-gray-600 hover:border-brand-200 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-brand-500/40'
              )}
            >
              <SlidersHorizontal className="size-[17px]" />
              {hasActiveFilters && (
                <span className="absolute -top-[5px] -right-[5px] min-w-4 h-4 px-1 rounded-full bg-accent-500 text-white text-[9.5px] font-bold grid place-items-center ring-2 ring-white dark:ring-neutral-900 tabular-nums">
                  {respFilter.length + (isAula ? profFilter.length : 0)}
                </span>
              )}
            </button>

            {filterOpen && (
              <div className="absolute right-0 top-[46px] w-[264px] rounded-[14px] bg-white dark:bg-ink-800 border border-slate-200 dark:border-ink-700 shadow-[0_16px_40px_-8px_rgba(14,26,64,.22)] overflow-hidden z-30">
                <div className="px-3.5 pt-3 pb-2.5 flex items-center justify-between border-b border-slate-100 dark:border-white/10">
                  <span className="text-[12.5px] font-bold text-gray-900 dark:text-white">Filtros</span>
                  <button
                    type="button"
                    onClick={() => setParams({ resp: [], prof: [] })}
                    className="text-[11.5px] font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 transition-colors"
                  >
                    Limpar
                  </button>
                </div>
                <div className="pt-2.5 px-2 pb-3">
                  <div className="px-1.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[.07em] text-gray-400 dark:text-neutral-500">
                    Responsável
                  </div>
                  <button
                    type="button"
                    onClick={() => setParams({ resp: [] })}
                    className={cn(
                      'w-full flex items-center gap-[9px] px-2 py-[7px] rounded-[9px] text-left transition-colors',
                      respFilter.length === 0 ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-paper-50 dark:hover:bg-white/5'
                    )}
                  >
                    <span className="size-6 rounded-full grid place-items-center bg-paper-100 text-slate-500 dark:bg-neutral-800 dark:text-neutral-400 shrink-0">
                      <Users className="size-[13px]" />
                    </span>
                    <span className={cn('flex-1 text-[12.5px] text-gray-900 dark:text-white truncate', respFilter.length === 0 ? 'font-bold' : 'font-medium')}>
                      Toda a equipe
                    </span>
                    {respFilter.length === 0 && <Check className="size-3.5 text-brand-600 dark:text-brand-400 shrink-0" strokeWidth={2.6} />}
                  </button>
                  {sellers.map(u => {
                    const selected = respFilter.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleResp(u.id)}
                        className={cn(
                          'w-full flex items-center gap-[9px] px-2 py-[7px] rounded-[9px] text-left transition-colors',
                          selected ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-paper-50 dark:hover:bg-white/5'
                        )}
                      >
                        <Avatar name={u.name} size={24} />
                        <span className={cn('flex-1 text-[12.5px] text-gray-900 dark:text-white truncate', selected ? 'font-bold' : 'font-medium')}>
                          {u.name}
                        </span>
                        {selected && <Check className="size-3.5 text-brand-600 dark:text-brand-400 shrink-0" strokeWidth={2.6} />}
                      </button>
                    );
                  })}
                </div>

                {isAula && (
                  <div className="pt-2.5 px-2 pb-1 border-t border-slate-100 dark:border-white/10 mt-1">
                    <div className="px-1.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[.07em] text-gray-400 dark:text-neutral-500">
                      Professor
                    </div>
                    {(professores || []).map((p) => {
                      const selected = profFilter.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setParams((v) => {
                            const atual = v.prof || SEM_PROFESSOR;
                            return { prof: atual.includes(p.id) ? atual.filter(x => x !== p.id) : [...atual, p.id] };
                          })}
                          className={cn(
                            'w-full flex items-center gap-[9px] px-2 py-[7px] rounded-[9px] text-left transition-colors',
                            selected ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-paper-50 dark:hover:bg-white/5'
                          )}
                        >
                          <span className="flex-1 text-[12.5px] text-gray-900 dark:text-white truncate">{p.nome}</span>
                          {selected && <Check className="size-3.5 text-brand-600 dark:text-brand-400 shrink-0" strokeWidth={2.6} />}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setParams((v) => {
                        const atual = v.prof || SEM_PROFESSOR;
                        return { prof: atual.includes(SOLO_TRAINING) ? atual.filter(x => x !== SOLO_TRAINING) : [...atual, SOLO_TRAINING] };
                      })}
                      className={cn(
                        'w-full flex items-center gap-[9px] px-2 py-[7px] rounded-[9px] text-left transition-colors',
                        profFilter.includes(SOLO_TRAINING) ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-paper-50 dark:hover:bg-white/5'
                      )}
                    >
                      <span className="flex-1 text-[12.5px] text-gray-900 dark:text-white truncate">{SOLO_TRAINING_LABEL}</span>
                      {profFilter.includes(SOLO_TRAINING) && <Check className="size-3.5 text-brand-600 dark:text-brand-400 shrink-0" strokeWidth={2.6} />}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Exportar (PDF + CSV) — filtros próprios no modal, não usa o
              recorte da tela (aba de dia / range / filtro de responsável). */}
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            title="Exportar relatório"
            className="size-[38px] rounded-[11px] border grid place-items-center transition-colors bg-paper-50 border-slate-200 text-gray-600 hover:border-brand-200 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-brand-500/40 shrink-0"
          >
            <Download className="size-[17px]" />
          </button>
        </div>

        {/* Conteúdo: tabela em card + legenda */}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 md:px-7 pt-5 pb-7">
          <div className="bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,.06)]">
            <div className={cn('hidden md:grid px-5 py-3 border-b border-slate-100 dark:border-neutral-800 text-[10.5px] font-semibold uppercase tracking-[.07em] text-gray-400 dark:text-neutral-500', isAula ? 'md:grid-cols-[1.5fr_0.95fr_1fr_1fr_1.3fr_0.85fr]' : 'md:grid-cols-[1.5fr_0.95fr_1fr_1.3fr_0.85fr]')}>
              <span>{col1Label}</span><span>Objetivo</span><span>Data marcada</span>{isAula && <span>Professor</span>}<span>{col4Label}</span><span className="text-center">Finalizou</span>
            </div>

            {filtered.length === 0 ? (
              <div className="py-16 text-center grid place-items-center gap-2">
                <EmptyIcon className="size-[22px] opacity-40 text-slate-400" />
                <p className="text-[14px] font-semibold text-gray-700 dark:text-neutral-200">{emptyTitle}</p>
                <p className="text-[12.5px] text-slate-400 dark:text-neutral-500">{emptySub}</p>
              </div>
            ) : (
              visibleRows.map(l => {
                const d = getLeadAppointmentDate(l);
                const att = getApptAttendanceState(l);
                const fin = getApptFinalState(l, contratos);
                const pass = isAula ? getTrialPassNote(l) : null;
                const isToday = isApptSameDay(d);
                const isPending = att.key === 'pending';
                const consultantFirst = (l.consultantName || '').trim().split(/\s+/)[0] || '';
                const sitLabel = getSituacaoLabel(att.key);
                const sitTitle = att.key === 'pending' ? 'Agendado · aguardando desfecho' : sitLabel;
                return (
                  <LeadLink
                    key={l.id}
                    leadId={l.id}
                    draggable={false}
                    className={cn(
                      'grid grid-cols-1 gap-2 md:gap-0 md:items-center px-5 py-3 border-b border-slate-100 dark:border-neutral-800 last:border-b-0 cursor-pointer bg-white dark:bg-neutral-900 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors outline-none focus-visible:bg-slate-50 dark:focus-visible:bg-white/[0.03] focus-visible:ring-inset focus-visible:anel-foco',
                      isAula ? 'md:grid-cols-[1.5fr_0.95fr_1fr_1fr_1.3fr_0.85fr]' : 'md:grid-cols-[1.5fr_0.95fr_1fr_1.3fr_0.85fr]'
                    )}
                  >
                    {/* Aluno / Visitante */}
                    <div className="flex items-center gap-[11px] min-w-0">
                      <Avatar name={l.name} size={32} />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-slate-900 dark:text-white truncate">{l.name}</div>
                        <div className="mt-px flex items-center gap-1.5 text-[11.5px] text-slate-500 dark:text-neutral-400 tabular-nums">
                          <span className="inline-flex items-center gap-1"><Phone className="size-[11px]" /> <ContactPhone lead={l} /></span>
                          {consultantFirst && (
                            <>
                              <span className="size-1 rounded-full bg-slate-300 dark:bg-white/20" />
                              <span className="text-[11px] text-brand-600 dark:text-brand-300">@{consultantFirst}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Objetivo (dor/necessidade do cadastro) */}
                    <div className="min-w-0 md:pr-3">
                      <span className="block text-[12.5px] font-medium text-gray-700 dark:text-neutral-300 truncate" title={l.dor || ''}>
                        {l.dor || '—'}
                      </span>
                    </div>

                    {/* Data marcada */}
                    <div
                      className={cn(
                        'inline-flex items-center gap-1.5 text-[12.5px] tabular-nums whitespace-nowrap',
                        isPending
                          ? 'font-medium text-amber-700 dark:text-amber-400'
                          : isToday
                            ? 'font-bold text-brand-700 dark:text-brand-300'
                            : 'font-medium text-gray-700 dark:text-neutral-300'
                      )}
                    >
                      <Calendar className="size-[13px] shrink-0" />
                      {fmtApptDateLine(d)}
                    </div>

                    {/* Professor (só Aulas) */}
                    {isAula && (
                      <div className="min-w-0 text-[12.5px] font-medium text-gray-700 dark:text-neutral-300 truncate">
                        {l.appointmentSoloTraining ? SOLO_TRAINING_LABEL : (l.appointmentProfessorName || '—')}
                      </div>
                    )}

                    {/* 4ª coluna: Passe livre (Aulas) ou Situação (Visitas) */}
                    {isAula ? (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span title={att.label} className={cn('size-3 rounded shrink-0', attSquareClass(att.key))} />
                          <span className="text-[12.5px] font-semibold text-gray-700 dark:text-neutral-200 truncate">
                            {l.appointmentModality || '—'}
                          </span>
                        </div>
                        {pass && (
                          <div className={cn('mt-[3px] inline-flex items-center gap-[5px] text-[11px] tabular-nums', pass.cls)}>
                            <Timer className="size-[11px] shrink-0" />
                            {pass.text}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span title={sitTitle} className={cn('size-3 rounded shrink-0', attSquareClass(att.key))} />
                          <span className="text-[12.5px] font-semibold text-gray-700 dark:text-neutral-200 truncate">{sitLabel}</span>
                        </div>
                      </div>
                    )}

                    {/* Finalizou */}
                    <div className="md:text-center">
                      {fin.tone === 'emerald' ? (
                        <span className="inline-flex items-center gap-[5px] text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-600 text-white whitespace-nowrap shadow-[0_1px_2px_rgba(5,150,105,.35)]">
                          <TrendingUp className="size-[11px]" strokeWidth={2.4} />
                          {fin.label}
                        </span>
                      ) : fin.tone === 'brand' ? (
                        <span className="inline-flex items-center gap-[5px] text-[11px] font-semibold px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300 whitespace-nowrap">
                          <ArrowUpRight className="size-[11px]" strokeWidth={2.4} />
                          {fin.label}
                        </span>
                      ) : fin.tone === 'rose' ? (
                        <span
                          title={fin.reason || 'Perdido'}
                          className="inline-flex items-center gap-[5px] text-[11px] font-semibold px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300 whitespace-nowrap"
                        >
                          <Ban className="size-[11px]" strokeWidth={2.2} />
                          Perdido
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-[5px] text-[11px] font-medium text-slate-400 dark:text-neutral-500 whitespace-nowrap">
                          <Clock className="size-[11px]" strokeWidth={2.2} />
                          Em andamento
                        </span>
                      )}
                    </div>
                  </LeadLink>
                );
              })
            )}
          </div>

          {/* Legenda dos quadrados de situação */}
          <div className="mt-3 flex items-center gap-4 px-1 text-[11px] text-slate-400 dark:text-neutral-500">
            <span className="inline-flex items-center gap-[5px]"><span className="size-3 rounded bg-emerald-600" /> compareceu</span>
            <span className="inline-flex items-center gap-[5px]"><span className="size-3 rounded bg-rose-600" /> não compareceu</span>
            <span className="inline-flex items-center gap-[5px]"><span className="size-3 rounded bg-brand-600" /> remarcado</span>
            <span className="inline-flex items-center gap-[5px]"><span className="size-3 rounded bg-amber-500" /> agendado</span>
          </div>

          {filtered.length > visibleCount && (
            <div className="flex justify-center pt-4">
              <Btn kind="soft" onClick={() => setVisibleCount(c => c + LIST_PAGE_SIZE)}>
                Carregar mais ({visibleRows.length} de {filtered.length})
              </Btn>
            </div>
          )}
        </div>
      </div>

      {exportOpen && (
        <AppointmentExportModal
          open={exportOpen}
          onClose={() => setExportOpen(false)}
          db={db}
          appointmentType={appointmentType}
          isAula={isAula}
          usersList={sellers}
        />
      )}
    </>
  );
}
export { AppointmentTrackingView };
