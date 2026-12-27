// A lógica dos Relatórios, dividida pelas duas telas: a do Stronilead
// (RelatoriosView) e a da STRONIX Gestão (RelatoriosGestao). Aqui moram o
// período e os filtros do endereço, as leituras, a conta de cada relatório, o
// que falta carregar, a planilha e a folha impressa. Mexeu numa regra, ela muda
// nas duas; o desenho é de cada uma.
//
// - Os de Leads usam a carga do painel CRM (useCrmSources), com os meses do
//   início do comparado até o mês atual. Leads parados é retrato de agora: lê os
//   leads em aberto que o app já tem (liveLeads) e as interações do mês.
// - Os de Clientes saem dos contratos, que o app já tem (useGeneralConfig), e a
//   tela só busca os leads deles. Sem vir lê também a catraca e os faltosos, e
//   Bloqueados, os contratos para assinar, os inadimplentes e quem veio
//   bloqueado da Next Fit.
// - Os do Financeiro saem das parcelas (useTitulosFinanceiro).
//
// O Stronilead pede um relatório por vez; a Gestão, o grupo inteiro, porque a
// primeira tela mostra o número de cada um. Cada relatório fica pronto ou falha
// sozinho.
import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'react-router';
import { ACTIONS, can, donoFiltro, isSeller } from '../lib/acesso.js';
import { hojeEmBrasilia } from '../lib/faltosos/dias.js';
import { nomeDoMotivoDe } from '../lib/motivos.js';
import { ehGestao } from '../lib/produto.js';
import { useScreenParams } from './useScreenParams.js';
import { useCrmSources } from './useCrmSources.js';
import { screenParamsQuery } from '../lib/screenParams.js';
import { periodFromParams, previousPeriod } from '../lib/period.js';
import { addMonthsToKey, dayKeyOf, monthKeyOf } from '../lib/operacional/month.js';
import { leadFunnelsOf } from '../lib/crm/scope.js';
import { relatoriosGroup } from '../lib/relatoriosRail.js';
import { hrefFor, parseAppPath } from '../lib/routes.js';
import { loadState, reportMonthKeys } from '../lib/relatorios/leads/janela.js';
import { exportFileName, snapshotFileName } from '../lib/relatorios/leads/base.js';
import { entradaReport } from '../lib/relatorios/leads/entrada.js';
import { conversaoReport } from '../lib/relatorios/leads/conversao.js';
import { visitasReport } from '../lib/relatorios/leads/visitas.js';
import { perdasReport } from '../lib/relatorios/leads/perdas.js';
import { paradosReport } from '../lib/relatorios/leads/parados.js';
import { printSheetOf } from '../lib/relatorios/leads/impressao.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useLeadsDosContratos } from './useLeadsDosContratos.js';
import { useFaltandoAgora, useIntegracaoDaCatraca } from './useRetratoDosClientes.js';
import { useBloqueadosPorAssinatura } from './useBloqueadosPorAssinatura.js';
import { useBloqueadosPorInadimplencia } from './useBloqueadosPorInadimplencia.js';
import { leParcelas } from '../lib/financeiro/permissoes.js';
import { useBloqueadosNextFit } from './useBloqueadosNextFit.js';
import { useTitulosAbertosEntre, useTitulosPagosEntre, useTitulosVencidos } from './useTitulosFinanceiro.js';
import { normalizeContracts } from '../lib/operacional/base.js';
import { baseReport } from '../lib/relatorios/clientes/base.js';
import { renovacoesReport } from '../lib/relatorios/clientes/renovacoes.js';
import { saidasReport } from '../lib/relatorios/clientes/saidas.js';
import { leadIdsDosAtivos, semVirReport } from '../lib/relatorios/clientes/semVir.js';
import { bloqueadosReport, leadIdsDosBloqueados } from '../lib/relatorios/clientes/bloqueados.js';
import { diasDosRecebimentos, leadIdsDosTitulos, recebimentosReport } from '../lib/relatorios/financeiro/recebimentos.js';
import { inadimplenciaReport } from '../lib/relatorios/financeiro/inadimplencia.js';
import { aReceberReport, SEM_FIM } from '../lib/relatorios/financeiro/aReceber.js';
import { leadIdsDoPeriodo, nomeDoArquivo } from '../lib/relatorios/clientes/comum.js';
import { downloadCsv, toCsv } from '../lib/csvExport.js';

// A conta de cada relatório, pelo id do endereço (RELATORIOS_SUBS).
const REPORTS = Object.freeze({
  entrada: entradaReport,
  conversao: conversaoReport,
  'visitas-e-aulas': visitasReport,
  perdas: perdasReport,
  parados: paradosReport,
  base: baseReport,
  renovacoes: renovacoesReport,
  saidas: saidasReport,
  'sem-vir': semVirReport,
  bloqueados: bloqueadosReport,
  recebimentos: recebimentosReport,
  inadimplencia: inadimplenciaReport,
  'a-receber': aReceberReport,
});
// O retrato de agora: sem período na barra, sem mês para carregar e com o dia de hoje no nome do arquivo.
export const RETRATOS = Object.freeze(['parados', 'sem-vir', 'bloqueados', 'inadimplencia', 'a-receber']);
// A presença e o último contato mudam o dia todo: estes releem os leads ao abrir e de hora em hora.
const RELIDOS = Object.freeze(['sem-vir', 'bloqueados', 'inadimplencia']);
// Renovações olha para a frente: os contratos que ainda vão vencer.
const mesesAFrente = (secao) => (secao === 'renovacoes' ? 6 : 0);
const NADA = Object.freeze([]);
// O plano e o professor que saíram de uso continuam no filtro: ainda têm cliente.
const emOrdem = (lista) => (lista || []).filter((x) => x?.id && x.name)
  .map((x) => ({ id: x.id, name: x.name }))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

/**
 * O período, os filtros, as leituras e as contas.
 *
 * @param {object} p As props da tela.
 * @param {string|null} p.secao O relatório aberto; null na tela do grupo.
 * @param {string[]} p.secoes Os relatórios a carregar, todos do mesmo grupo.
 */
export function useRelatorios({
  db, appUser, usersList, funnels, sources, liveLeads, interactions, listenersActive = true, contratosEstado = 'pronto', secao, secoes,
}) {
  // Relógio da tela: vira o minuto (período em andamento e corte do comparado).
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const currentKey = monthKeyOf(now);
  const todayKey = dayKeyOf(now);

  // Quem vende entra no filtro de consultores e nos nomes dos recortes.
  const users = useMemo(() => (usersList || []).filter((u) => u?.id && isSeller(u)), [usersList]);
  const people = useMemo(() => users.map((u) => ({ id: u.id, name: u.name || 'Sem nome' })), [users]);
  const leadFunnels = useMemo(() => leadFunnelsOf(funnels), [funnels]);
  const origens = useMemo(
    () => [...new Set((sources || []).map((s) => String(s?.name || '').trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [sources]
  );
  const { contratos, planos, professores, renewalGraceDays, financeiro: configFinanceiro } = useGeneralConfig();
  const planosDaBarra = useMemo(() => emOrdem(planos), [planos]);
  const profsDaBarra = useMemo(() => emOrdem(professores), [professores]);
  const paramsCtx = useMemo(
    () => ({
      currentKey, todayKey, users, podeResp: true, respPadrao: [], funis: leadFunnels, origens,
      planos: planosDaBarra, profs: profsDaBarra, mesesAFrente: mesesAFrente(secao),
    }),
    [currentKey, todayKey, users, leadFunnels, origens, planosDaBarra, profsDaBarra, secao]
  );
  const [params, setParams] = useScreenParams('relatorios', paramsCtx);
  const { monthKey, periodo, de, ate, dias, resp, origem, funnel, planoIds, profIds } = params;

  const carrega = (id) => secoes.includes(id);
  const grupo = relatoriosGroup(secoes[0]);
  // Clientes e Financeiro saem dos contratos e dos leads deles; Leads, dos meses do CRM.
  const dosContratos = grupo !== 'leads';
  const semVir = carrega('sem-vir');
  const bloqueados = carrega('bloqueados');
  const recebimentos = carrega('recebimentos');
  const inadimplencia = carrega('inadimplencia');
  const aReceber = carrega('a-receber');
  const retrato = semVir || bloqueados;
  const comPeriodo = secoes.some((id) => !RETRATOS.includes(id));
  const period = useMemo(() => periodFromParams({ periodo, de, ate, monthKey }, now), [periodo, de, ate, monthKey, now]);
  const cmp = useMemo(() => previousPeriod(period, now), [period, now]);
  // A lista vira texto antes do useMemo: o relógio refaz o período a cada
  // minuto, e a carga só pode mudar quando os meses mudam. Com a lista vazia
  // (Leads parados, Clientes e Financeiro), a carga fica pronta na hora.
  const keysText = comPeriodo && !dosContratos ? reportMonthKeys(period, cmp, currentKey).join(',') : '';
  const monthKeys = useMemo(() => (keysText ? keysText.split(',') : []), [keysText]);
  const src = useCrmSources({ db, enabled: listenersActive, now, monthKeys, liveInteractions: interactions, liveLeads });
  const load = loadState(src.months, monthKeys);

  const contracts = useMemo(() => (dosContratos ? normalizeContracts(contratos || []) : NADA), [dosContratos, contratos]);
  // Quem não abre o Financeiro não vê a dívida, e quem tem "Só os dele" vê só a dos dele.
  const veParcelas = can(appUser, ACTIONS.TELA_FINANCEIRO);
  const hojeTexto = hojeEmBrasilia(now);
  const dono = donoFiltro(appUser, 'financeiro');
  const catraca = useIntegracaoDaCatraca({ db, active: listenersActive && semVir });
  const faltando = useFaltandoAgora({ db, active: listenersActive && semVir });
  const paraAssinar = useBloqueadosPorAssinatura({ db, active: listenersActive && bloqueados });
  const naNextFit = useBloqueadosNextFit({ db, active: listenersActive && bloqueados });
  const devendo = useBloqueadosPorInadimplencia({ db, config: configFinanceiro, hoje: hojeTexto, dono, active: listenersActive && bloqueados && leParcelas(appUser) });
  const vencidas = useTitulosVencidos({ db, hoje: inadimplencia ? hojeTexto : null, dono, active: listenersActive && inadimplencia });
  const diasPagos = recebimentos ? diasDosRecebimentos(period, cmp) : null;
  const pagas = useTitulosPagosEntre({ db, de: diasPagos?.de, ate: diasPagos?.ate, dono, active: listenersActive && recebimentos });
  const aVencer = useTitulosAbertosEntre({ db, de: aReceber ? hojeTexto : null, ate: SEM_FIM, dono, active: listenersActive && aReceber });

  // O que cada relatório espera antes dos leads. A multa e os juros da
  // Inadimplência saem da configuração da academia.
  const configFalhou = Boolean(configFinanceiro?.erro);
  const leituras = {
    'sem-vir': [catraca.erro || faltando.erro, catraca.integracao && faltando.faltas],
    bloqueados: [
      paraAssinar.erro || naNextFit.erro || devendo.erro || configFalhou,
      paraAssinar.docs && naNextFit.leads && configFinanceiro?.pronta && (devendo.linhas || !leParcelas(appUser)),
    ],
    recebimentos: [pagas.erro, pagas.titulos],
    inadimplencia: [vencidas.erro || configFalhou, vencidas.titulos && configFinanceiro?.pronta],
    'a-receber': [aVencer.erro, aVencer.titulos],
  };
  const lido = (id) => Boolean(!leituras[id] || leituras[id][1]);

  const doRetrato = useMemo(
    () => (retrato ? {
      contracts,
      now,
      catraca: catraca.integracao,
      faltas: faltando.faltas,
      assinaturas: paraAssinar.docs || NADA,
      nextFit: naNextFit.leads || NADA,
      inadimplentes: devendo.linhas || NADA,
      regraDoBloqueio: configFinanceiro?.bloqueio ? { ...configFinanceiro.bloqueio, semParcelas: !leParcelas(appUser) } : null,
      dono,
      veDivida: veParcelas,
    } : null),
    [retrato, contracts, now, catraca.integracao, faltando.faltas, paraAssinar.docs, naNextFit.leads, devendo.linhas, configFinanceiro, appUser, veParcelas, dono]
  );
  // De quem são os leads que cada relatório lê, só depois do que vem antes deles.
  const desdeMs = cmp.start.getTime();
  const ateMs = period.fullEnd.getTime();
  const prontas = secoes.filter(lido).join(',');
  const idsDe = useMemo(() => {
    const doPeriodo = () => leadIdsDoPeriodo(contracts, { start: new Date(desdeMs), end: new Date(ateMs) });
    const contas = {
      base: doPeriodo, renovacoes: doPeriodo, saidas: doPeriodo,
      'sem-vir': () => leadIdsDosAtivos(contracts, doRetrato.now),
      bloqueados: () => leadIdsDosBloqueados(doRetrato),
      recebimentos: () => leadIdsDosTitulos(pagas.titulos),
      inadimplencia: () => leadIdsDosTitulos(vencidas.titulos),
      'a-receber': () => leadIdsDosTitulos(aVencer.titulos),
    };
    return Object.fromEntries((prontas ? prontas.split(',') : []).map((id) => [id, contas[id]?.() ?? NADA]));
  }, [prontas, contracts, doRetrato, desdeMs, ateMs, pagas.titulos, vencidas.titulos, aVencer.titulos]);
  const leadsDosContratos = useLeadsDosContratos({
    db,
    ids: useMemo(() => Object.values(idsDe).flat(), [idsDe]),
    liveLeads,
    enabled: listenersActive && dosContratos,
    geracao: secoes.some((id) => RELIDOS.includes(id)) ? `${todayKey}-${now.getHours()}` : null,
  });

  const mesFalhou = load.failed || (src.failedKeys || []).length > 0;
  const estadoDe = (id) => {
    if (!dosContratos) {
      // Leads parados não espera mês nenhum.
      if (id === 'parados') return { falhou: false, pronto: true };
      return { falhou: mesFalhou, pronto: !mesFalhou && !src.loading && load.ready };
    }
    const falhou = Boolean(contratosEstado === 'erro' || leadsDosContratos.failed || leituras[id]?.[0]);
    return { falhou, pronto: !falhou && contratosEstado === 'pronto' && lido(id) && (idsDe[id] || NADA).every(leadsDosContratos.tem) };
  };

  const nomeDoMotivo = nomeDoMotivoDe(ehGestao(appUser?.tenantModules));
  const leadsCtx = useMemo(
    () => ({
      now, users, funnels: funnels || [], sources: sources || [], months: src.months, leadsById: src.leadsById, liveLeads, interactions, nomeDoMotivo,
    }),
    [now, users, funnels, sources, src.months, src.leadsById, liveLeads, interactions, nomeDoMotivo]
  );
  const clientesCtx = useMemo(
    () => ({
      now, users, planos: planos || [], professores: professores || [], graceDays: renewalGraceDays, contracts, leadsById: leadsDosContratos.byId, nomeDoMotivo,
      ...doRetrato,
    }),
    [doRetrato, now, users, planos, professores, renewalGraceDays, contracts, leadsDosContratos.byId, nomeDoMotivo]
  );
  const contextos = useMemo(() => {
    const comParcelas = (titulos) => ({ ...clientesCtx, titulos: titulos || NADA, financeiro: configFinanceiro, soOsDele: Boolean(dono) });
    return {
      recebimentos: comParcelas(pagas.titulos),
      inadimplencia: comParcelas(vencidas.titulos),
      'a-receber': comParcelas(aVencer.titulos),
    };
  }, [clientesCtx, pagas.titulos, vencidas.titulos, aVencer.titulos, configFinanceiro, dono]);
  const ctxDe = (id) => (dosContratos ? contextos[id] ?? clientesCtx : leadsCtx);

  // Os filtros da barra, como a conta os recebe.
  const recorteDaBarra = useMemo(
    () => ({ period, cmp, userIds: resp, funnelId: funnel === 'all' ? null : funnel, origem, planoIds, profIds, dias }),
    [period, cmp, resp, funnel, origem, planoIds, profIds, dias]
  );

  // Trocar de relatório leva o período e os filtros junto, sem o que é só da
  // lista. O mês que ainda não chegou só existe em Renovações: os outros abrem
  // no atual.
  const queryOf = (id, extra = {}) => screenParamsQuery(
    'relatorios', { ...params, recorte: null, lista: false, ...extra }, { ...paramsCtx, mesesAFrente: mesesAFrente(id) }
  );
  const { pathname } = useLocation();
  const tenantSlug = parseAppPath(pathname).tenantSlug;
  const hrefOf = (id, extra) => `${hrefFor(tenantSlug, 'relatorios', { sub: id }) || pathname}${queryOf(id, extra)}`;

  const newestKey = addMonthsToKey(currentKey, mesesAFrente(secao));
  const shownMonth = period.monthKey || currentKey;
  const meses = useMemo(
    () => Array.from({ length: 12 + mesesAFrente(secao) }, (_, i) => addMonthsToKey(newestKey, -i)),
    [newestKey, secao]
  );
  const controleDoPeriodo = {
    period,
    todayKey,
    currentKey,
    monthKey: shownMonth,
    meses,
    canPrev: shownMonth > addMonthsToKey(currentKey, -11),
    canNext: shownMonth < newestKey,
    onPeriod: (kind) => setParams(kind === 'mes'
      ? { periodo: null, de: null, ate: null, monthKey: currentKey }
      : { periodo: kind, de: null, ate: null }),
    onRange: (d, a) => setParams({ periodo: null, de: d, ate: a }),
    onMonth: (k) => setParams({ periodo: null, de: null, ate: null, monthKey: k }),
    onPrev: () => setParams({ monthKey: addMonthsToKey(shownMonth, -1) }),
    onNext: () => setParams({ monthKey: addMonthsToKey(shownMonth, 1) }),
  };

  return {
    now, todayKey, params, setParams, paramsCtx, people, leadFunnels, origens, planosDaBarra, profsDaBarra,
    grupo, dosContratos, veParcelas, period, cmp, estadoDe, ctxDe, recorteDaBarra, queryOf, hrefOf, tenantSlug, controleDoPeriodo,
  };
}

// O resultado de um relatório, com a tabela de contas daqui.
export const contaDoRelatorio = (id, ctx, opcoes) => REPORTS[id](ctx, opcoes);

/**
 * O relatório aberto. Enquanto o período novo carrega, o último resultado do
 * mesmo relatório fica na tela sob o véu, junto com o período e o comparado
 * dele: o "vs. agosto" e o aviso dos agendamentos falam dos números que estão
 * na tela, e não do que foi escolhido agora, como no painel CRM. Ajuste de
 * estado no render, guardado por condição: o lint react-hooks v7 recusa efeito
 * com setState e ref lido no render. Ele só roda quando o report muda, e isso só
 * acontece quando o endereço, a carga ou o relógio de um minuto mudam: a
 * useCrmSources entrega os mesmos months e leadsById enquanto nada mudou, e sem
 * isso este ajuste não pararia de rodar.
 */
export function useRelatorioAberto(dados, secao) {
  const { params, period, cmp, recorteDaBarra } = dados;
  const { falhou: failed, pronto: ready } = dados.estadoDe(secao);
  const ctx = dados.ctxDe(secao);
  const { recorte } = params;
  // Refeito a cada clique num número, a cada minuto e a cada período novo. A
  // parte pesada, o índice das interações, fica guardada pelo reportIndex.
  const report = useMemo(
    () => (ready ? contaDoRelatorio(secao, ctx, { ...recorteDaBarra, recorte }) : null),
    [ready, secao, ctx, recorteDaBarra, recorte]
  );
  // O mesmo relatório de período sem o recorte da lista: dá as linhas do
  // gráfico por dia, que é o total distribuído e não muda quando um número ou
  // uma linha de recorte filtra a lista. Os de Clientes não têm gráfico; dos do
  // Financeiro, só Recebimentos.
  const semRecorte = ready && !RETRATOS.includes(secao) && dados.grupo !== 'clientes';
  const uncutReport = useMemo(
    () => (semRecorte ? contaDoRelatorio(secao, ctx, recorteDaBarra) : null),
    [semRecorte, secao, ctx, recorteDaBarra]
  );
  const current = report ? { secao, report, period, cmp, allRows: (uncutReport ?? report).rows } : null;
  const [lastGood, setLastGood] = useState(null);
  if (current && lastGood?.report !== report) setLastGood(current);
  const shown = current || (!failed && lastGood?.secao === secao ? lastGood : null);
  return { failed, shown, veiled: !current && Boolean(shown) };
}

/**
 * A planilha e a folha impressa da lista que está na tela. O Imprimir monta a
 * folha (ReportPrint) só durante a impressão: o clique preenche a ficha, a
 * folha entra no body na hora (flushSync) e o afterprint a tira.
 */
export function useSaidaDoRelatorio({ dados, secao, shown, veiled, appUser, tenantName = '' }) {
  const { now, grupo, dosContratos, params, people, leadFunnels, planosDaBarra, profsDaBarra } = dados;
  const { resp, origem, funnel, planoIds, profIds } = params;
  const snapshot = RETRATOS.includes(secao);
  const canExport = can(appUser, ACTIONS.RELATORIOS_EXPORTAR);
  const exportable = Boolean(shown) && !veiled && shown.report.exportRows.length > 0;
  // O arquivo leva as datas que a lista cobre: as do período, ou as da janela das
  // Visitas e aulas, que vai até o fim do período; no retrato de agora, o dia de hoje.
  const doExport = () => {
    if (!exportable) return;
    const datas = shown.report.window || shown.period;
    const fileName = snapshot ? snapshotFileName(secao, now, grupo) : dosContratos ? nomeDoArquivo(secao, datas, grupo) : exportFileName(secao, datas);
    downloadCsv(fileName, toCsv(shown.report.exportRows, shown.report.exportColumns));
  };

  // A hora do clique em Imprimir, enquanto a folha impressa existe.
  const [printAt, setPrintAt] = useState(null);
  useEffect(() => {
    const done = () => setPrintAt(null);
    window.addEventListener('afterprint', done);
    return () => window.removeEventListener('afterprint', done);
  }, []);
  const doPrint = () => {
    if (!exportable) return;
    flushSync(() => setPrintAt(new Date()));
    window.print();
  };
  const nomesDe = (lista, ids) => lista.filter((x) => ids.includes(x.id)).map((x) => x.name).join(', ');
  const printSheet = printAt && shown
    ? printSheetOf({
      secao,
      report: shown.report,
      period: snapshot ? null : shown.period,
      listWindow: shown.report.window,
      baseTotal: snapshot || grupo === 'clientes' ? shown.report.total : shown.allRows.length,
      consultor: nomesDe(people, resp) || 'Equipe toda',
      origem,
      funil: funnel === 'all' ? null : leadFunnels.find((f) => f.id === funnel)?.name || null,
      filtros: dosContratos ? [
        { label: 'Plano', value: nomesDe(planosDaBarra, planoIds) || 'Todos' },
        { label: 'Professor', value: nomesDe(profsDaBarra, profIds) || 'Todos' },
      ] : null,
      academy: tenantName,
      author: appUser?.name || '',
      at: printAt,
      gestao: ehGestao(appUser?.tenantModules),
    })
    : null;
  return { canExport, exportable, doExport, doPrint, printSheet };
}
