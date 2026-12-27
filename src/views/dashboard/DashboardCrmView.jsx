// Tela CRM (Visão geral · CRM): o funil de leads por mês de competência, do
// cadastro até a matrícula, igual para todos os perfis, com comparativo,
// filtro de pessoa e filtro de funil. Visual e textos: handoff do Claude
// Design (docs/superpowers/specs/handoff-crm/). A matemática vem de
// src/lib/crm/ (metricsOf); aqui é só estado, carga e orquestração, no molde
// do DashboardOperacionalView.

import { useContext, useEffect, useMemo, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { TooltipProvider } from '../../components/ui/tooltip.jsx';
import { useCrmSources } from '../../hooks/useCrmSources.js';
import { monthKeyOf, addMonthsToKey, comparisonCut, compareOptions, monthLabel } from '../../lib/operacional/month.js';
import { metricsOf, OTHERS_ID } from '../../lib/crm/metrics.js';
import { crmMonthKeys } from '../../lib/crm/queries.js';
import { leadFunnelsOf, APPTS_COMPLETE_MONTH } from '../../lib/crm/scope.js';
import { monthName } from '../../lib/crm/format.js';
import { regimeTexts, joinPt } from '../../lib/crm/texts.js';
import { cn } from '../../lib/utils.js';
import { CrmToolbar } from './CrmToolbar.jsx';
import { CrmDashboard } from './CrmDashboard.jsx';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { isSeller } from '../../lib/acesso.js';
import { nomeDoMotivoDe } from '../../lib/motivos.js';
import { CascaDaGestao } from '../../components/layout/cascaDaGestao.js';

// Aviso sob a barra, quando algum mês não carregou (mesmo do Operacional).
function Notice({ children }) {
  return (
    <p role="status" className="flex items-center gap-1.5 px-4 md:px-8 pt-3 text-[12px] text-amber-700 dark:text-amber-300">
      <CircleAlert size={13} strokeWidth={2.2} className="flex-none" />
      {children}
    </p>
  );
}

// A faixa de números não desenha a tendência dos meses: as 30 contas das
// séries rodavam a cada minuto à toa. Os meses continuam carregados, porque a
// passagem entre etapas depende deles.
const NO_SERIES = {};

export function DashboardCrmView({ usersList, liveLeads, interactions, db, listenersActive = true, funnels, statuses }) {
  const nomeDoMotivo = nomeDoMotivoDe(useContext(CascaDaGestao));
  // Relógio da tela: vira o minuto (mês em andamento, pró-rata, carteira de agora).
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const currentKey = monthKeyOf(now);
  // A conversão por pessoa e o seletor de pessoa são de quem vende: o
  // professor não é dono de lead.
  const users = useMemo(() => (usersList || []).filter((u) => u?.id && isSeller(u)), [usersList]);
  const leadFunnels = useMemo(() => leadFunnelsOf(funnels), [funnels]);
  // Mês, comparativo, pessoa e funil vêm do endereço. Pessoa ou funil que saiu
  // da lista (usuário removido, funil apagado) já chega como "todos", que é o
  // mesmo saneamento de antes, agora no módulo puro.
  const paramsCtx = useMemo(() => ({ currentKey, users, funis: leadFunnels }), [currentKey, users, leadFunnels]);
  const [{ monthKey, compareOn, compareKey, person, funnel }, setParams] = useScreenParams('dashCrm', paramsCtx);
  const userId = person === 'all' ? null : person;
  const funnelId = funnel === 'all' ? null : funnel;
  const cmpKey = compareKey || addMonthsToKey(monthKey, -1);
  // A lista de meses vai até 11 meses atrás; a seta não passa dela.
  const oldestKey = addMonthsToKey(currentKey, -11);

  const monthKeys = useMemo(
    () => crmMonthKeys({ monthKey, compareOn, compareKey: cmpKey, currentKey }),
    [monthKey, compareOn, cmpKey, currentKey]
  );
  const sources = useCrmSources({ db, enabled: listenersActive, now, monthKeys, liveInteractions: interactions, liveLeads });

  const ctx = useMemo(() => ({
    now, users, funnels: funnels || [], statuses: statuses || [], liveLeads, nomeDoMotivo,
    leadsById: sources.leadsById,
    months: sources.months
  }), [now, users, funnels, statuses, liveLeads, nomeDoMotivo, sources.leadsById, sources.months]);

  const curLoaded = useMemo(() => metricsOf(ctx, { monthKey, userId, funnelId }), [ctx, monthKey, userId, funnelId]);
  const cmpLoaded = useMemo(
    // Corte pró-rata só com o mês exibido em andamento. Mês fechado compara
    // inteiro, e as duas safras são acompanhadas até agora.
    () => (compareOn ? metricsOf(ctx, { monthKey: cmpKey, userId, funnelId, cutEnd: monthKey === currentKey ? comparisonCut(monthKey, cmpKey, now) : null }) : null),
    [compareOn, ctx, cmpKey, userId, funnelId, monthKey, currentKey, now]
  );
  // Uma linha por pessoa (só a escolhida, com filtro) e a de quem está fora da equipe.
  const teamLoaded = useMemo(() => ({
    rows: (userId ? users.filter((u) => u.id === userId) : users)
      .map((u) => ({ user: u, m: metricsOf(ctx, { monthKey, userId: u.id, funnelId }) })),
    others: userId ? null : metricsOf(ctx, { monthKey, userId: OTHERS_ID, funnelId })
  }), [ctx, monthKey, userId, funnelId, users]);

  // Enquanto o mês novo não tem fonte, fica na tela o último retrato completo,
  // sob a opacidade de 35% e o fio de progresso. Ajuste de estado durante o
  // render, guardado por condição, como no Operacional: efeito com setState e
  // ref lido no render são recusados pelo lint react-hooks v7.
  const ready = curLoaded.hasSource && (!compareOn || Boolean(cmpLoaded?.hasSource));
  const [lastGood, setLastGood] = useState(null);
  if (ready && (lastGood?.cur !== curLoaded || lastGood?.cmp !== cmpLoaded)) {
    setLastGood({ cur: curLoaded, cmp: cmpLoaded, series: NO_SERIES, team: teamLoaded });
  }
  const { cur, cmp, series, team } = ready || !lastGood
    ? { cur: curLoaded, cmp: cmpLoaded, series: NO_SERIES, team: teamLoaded }
    : lastGood;

  // O cabeçalho e a barra descrevem o que está escolhido, mesmo enquanto carrega.
  const pickedName = monthLabel(monthKey, { capitalized: false, withYear: false });
  const { subline } = regimeTexts({
    running: monthKey === currentKey, compareOn, dayN: now.getDate(), shownName: pickedName,
    cmpName: monthName(cmpKey, monthKey), apptsPartial: monthKey < APPTS_COMPLETE_MONTH
  });
  // O corpo, sob o véu enquanto o mês novo carrega, fala do retrato que está
  // nele, então os nomes saem de cur e cmp. Com o mês novo pronto, são os
  // mesmos da escolha.
  const shownName = monthLabel(cur.monthKey, { capitalized: false, withYear: false });
  const cmpName = cmp ? monthName(cmp.monthKey, cur.monthKey) : monthName(cmpKey, monthKey);
  const monthOptions = useMemo(
    () => Array.from({ length: 12 }, (_, i) => addMonthsToKey(currentKey, -i))
      .map((k) => ({ key: k, label: monthLabel(k), note: k === currentKey ? 'em andamento' : undefined })),
    [currentKey]
  );
  const cmpOptions = compareOptions(monthKey).map((k) => ({ key: k, label: monthLabel(k) }));
  const people = users.map((u) => ({ id: u.id, name: u.name || 'Sem nome' }));
  const personUser = userId ? users.find((u) => u.id === userId) : null;
  const funnelObj = funnelId ? leadFunnels.find((f) => f.id === funnelId) : null;
  const changeMonth = (k) => setParams({ monthKey: k, compareKey: null });
  // Clicar na linha da pessoa filtra; clicar de novo na mesma linha limpa.
  const pickPerson = (id) => setParams((v) => ({ person: v.person === id ? 'all' : id }));
  // Qualquer mês carregado que falhou avisa: a safra do mês exibido também
  // depende dos meses seguintes (matrículas, perdas e agendamentos).
  const failedNames = sources.failedKeys.map((k) => monthName(k, monthKey));

  return (
    <TooltipProvider delayDuration={150}>
      <div className="-m-4 md:-m-8 font-sans">
        <CrmToolbar
          title="CRM" subline={subline}
          monthKey={monthKey} monthOptions={monthOptions} onMonth={changeMonth}
          canPrev={monthKey > oldestKey} onPrev={() => { if (monthKey > oldestKey) changeMonth(addMonthsToKey(monthKey, -1)); }}
          canNext={monthKey < currentKey} onNext={() => { if (monthKey < currentKey) changeMonth(addMonthsToKey(monthKey, 1)); }}
          compareOn={compareOn}
          compareKey={cmpKey} compareOptions={cmpOptions} onCompare={(k) => setParams(k ? { compareOn: true, compareKey: k } : { compareOn: false })}
          person={userId || 'all'} people={people} onPerson={(id) => setParams({ person: id })}
          funnel={funnelId || 'all'} funnels={leadFunnels} onFunnel={(id) => setParams({ funnel: id })}
        />
        {failedNames.length > 0 && (
          <Notice>{`Não foi possível carregar os dados de ${joinPt(failedNames)}. Recarregue a página para tentar de novo.`}</Notice>
        )}
        <div className="relative">
          {sources.loading && (
            <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-brand-100 dark:bg-brand-500/25" aria-hidden="true">
              <span className="block h-full w-2/5 bg-brand-600 motion-safe:animate-pulse" />
            </div>
          )}
          <div className={cn('transition-opacity', sources.loading && 'opacity-35')} aria-busy={sources.loading}>
            <CrmDashboard
              cur={cur}
              cmp={cmp}
              series={series}
              team={team}
              compareOn={compareOn}
              shownName={shownName}
              cmpName={cmpName}
              person={userId}
              personName={personUser?.name || 'Sem nome'}
              funnelId={funnelId}
              funnelName={funnelObj?.name || ''}
              onPick={pickPerson}
              onClear={() => setParams({ person: 'all' })}
            />
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
