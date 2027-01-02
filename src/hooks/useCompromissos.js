// As regras de Aulas e Visitas, que as duas telas dividem: a do Stronilead
// (AppointmentTrackingView) e a da Gestão (views/leads/CompromissosGestao.jsx).
import { useEffect, useMemo, useState } from 'react';
import { collection, query, where, getCountFromServer } from 'firebase/firestore';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { isSeller } from '../lib/acesso.js';
import { DAY_MS, fromDateInput, startOfDay } from '../lib/compromissos.js';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { isPassActive } from '../lib/freePass.js';
import { appointmentsInWindowQuerySpec } from '../lib/leadQueries.js';
import { getLeadAppointmentDate, getLeadAppointmentType } from '../lib/leads.js';
import { LIST_PAGE_SIZE } from '../lib/leadStatus.js';
import { SOLO_TRAINING } from '../lib/professores.js';
import { diaAoLimparPeriodo } from '../lib/screenParams.js';
import { usePagedLeads } from './usePagedLeads.js';
import { useScreenParams } from './useScreenParams.js';

// Visitas não têm filtro de professor, então o valor nunca vem da tabela.
// Uma constante no módulo evita um array novo a cada render, que invalidaria
// os useMemo da lista à toa.
export const SEM_PROFESSOR = [];

export function useCompromissos({ usersList, db, appointmentType }) {
  const { professores, contratos } = useGeneralConfig();
  // Responsável é quem vende: o professor não é dono de lead e fica fora do
  // filtro, do endereço e da exportação (isSeller, em src/lib/acesso.js).
  const sellers = useMemo(() => (usersList || []).filter(isSeller), [usersList]);
  const isAula = appointmentType === 'aula_experimental';
  const pluralLabel = isAula ? 'aulas' : 'visitas';
  // Relógio do render, congelado na montagem. Só serve para ordenar
  // futuro-primeiro, então não precisa ticar — e chamar Date.now() solto no
  // render é impuro (react-hooks/purity barra).
  const [nowMs] = useState(() => Date.now());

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
  // Rascunho dos dois campos do popover. Começa com o período do endereço só
  // como semente: quem digita manda, e o filtro de verdade é o do endereço.
  const [draftStart, setDraftStart] = useState(() => de || '');
  const [draftEnd, setDraftEnd] = useState(() => ate || '');
  const [rangeErr, setRangeErr] = useState('');
  const [visibleCount, setVisibleCount] = useState(LIST_PAGE_SIZE);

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
  const { items: windowDocs, loading: carregando } = usePagedLeads({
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
  // Devolve se o período entrou, para a tela fechar o balão.
  const applyRange = () => {
    const start = fromDateInput(draftStart);
    const end = fromDateInput(draftEnd);
    if (!start || !end) { setRangeErr('Informe início e fim.'); return false; }
    if (end.getTime() < start.getTime()) { setRangeErr('O fim precisa ser depois do início.'); return false; }
    if ((end.getTime() - start.getTime()) / DAY_MS > 30) { setRangeErr('Período máximo de 30 dias.'); return false; }
    setRangeErr('');
    setParams({ de: draftStart, ate: draftEnd, day: null });
    return true;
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

  return {
    isAula, sellers, professores, contratos, setParams,
    dayTab, range, respFilter, profFilter,
    draftStart, setDraftStart, draftEnd, setDraftEnd, rangeErr, setRangeErr, applyRange, clearRange,
    typeTotal: typeTotal ?? typeLeads.length, filtered, visibleRows, visibleCount, setVisibleCount,
    dayTabs, hasActiveFilters, rangeLabel, filterSummary, pickDayTab, toggleResp, carregando,
  };
}
