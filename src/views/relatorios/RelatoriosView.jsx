// Tela dos Relatórios (spec docs/superpowers/specs/2026-10-09-relatorios-de-leads-design.md).
// O relatório de Leads, com cinco submenus (Entrada de leads, Conversão,
// Visitas e aulas experimentais, Perdas e Leads parados), o de Clientes, com
// cinco (Base de clientes, Renovações, Saídas e, só na STRONIX Gestão, Sem vir
// e Clientes bloqueados), e o Financeiro, com três (Recebimentos, Inadimplência
// e A receber), só na Gestão e para quem abre a tela Financeiro. O submenu vem do endereço (section, a sub-tela que o
// App lê) e o período e os filtros vêm da
// query (useScreenParams). As contas são as do painel CRM, em
// src/lib/relatorios/leads/, e a carga é a do painel (useCrmSources), com os
// meses do início do comparado até o mês atual. Leads parados é retrato de
// agora: não pede mês nenhum e lê os leads em aberto que o app já tem
// (liveLeads) e as interações do mês que chegam ao vivo. Os de Clientes saem
// dos contratos, que o app já tem (useGeneralConfig), com as contas do
// Operacional (src/lib/relatorios/clientes/): a tela só busca os leads deles.
// Sem vir e Bloqueados são retrato de agora: um lê também a catraca e os
// faltosos, o outro os contratos para assinar e os bloqueados na Next Fit, só
// com eles abertos. Os do Financeiro saem das parcelas (useTitulosFinanceiro), com as
// contas da tela Financeiro (src/lib/relatorios/financeiro/). Desenhada com a skill frontend-design, no molde do handoff em
// docs/superpowers/specs/handoff-relatorios/.
//
// A lista ao lado mostra só o nome de cada relatório, sem número (decisão do
// Johnny, 15/10/2026).
//
// O Imprimir monta a folha impressa (ReportPrint) só durante a impressão: o
// clique preenche a ficha, a folha entra no body na hora (flushSync) e o
// afterprint a tira.
import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'react-router';
import { cn } from '../../lib/utils.js';
import { ACTIONS, can, donoFiltro, isSeller } from '../../lib/acesso.js';
import { MODULES, hasModule } from '../../lib/modules.js';
import { nomeDoMotivoDe } from '../../lib/motivos.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { useCrmSources } from '../../hooks/useCrmSources.js';
import { screenParamsQuery } from '../../lib/screenParams.js';
import { periodFromParams, previousPeriod } from '../../lib/period.js';
import { addMonthsToKey, dayKeyOf, monthKeyOf, monthText } from '../../lib/operacional/month.js';
import { leadFunnelsOf } from '../../lib/crm/scope.js';
import { relatoriosGroup, relatoriosSection } from '../../lib/relatoriosRail.js';
import { hrefFor, parseAppPath } from '../../lib/routes.js';
import { loadState, reportMonthKeys } from '../../lib/relatorios/leads/janela.js';
import { exportFileName, snapshotFileName, compareTextOf, apptsPartialOf } from '../../lib/relatorios/leads/base.js';
import { entradaReport } from '../../lib/relatorios/leads/entrada.js';
import { conversaoReport } from '../../lib/relatorios/leads/conversao.js';
import { visitasReport } from '../../lib/relatorios/leads/visitas.js';
import { perdasReport } from '../../lib/relatorios/leads/perdas.js';
import { paradosReport } from '../../lib/relatorios/leads/parados.js';
import { ReportPrintContext, printSheetOf } from '../../lib/relatorios/leads/impressao.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useLeadsDosContratos } from '../../hooks/useLeadsDosContratos.js';
import { useFaltandoAgora, useIntegracaoDaCatraca } from '../../hooks/useRetratoDosClientes.js';
import { useBloqueadosPorAssinatura } from '../../hooks/useBloqueadosPorAssinatura.js';
import { useBloqueadosPorInadimplencia } from '../../hooks/useBloqueadosPorInadimplencia.js';
import { leParcelas } from '../../lib/financeiro/permissoes.js';
import { useBloqueadosNextFit } from '../../hooks/useBloqueadosNextFit.js';
import { useTitulosAbertosEntre, useTitulosPagosEntre, useTitulosVencidos } from '../../hooks/useTitulosFinanceiro.js';
import { normalizeContracts } from '../../lib/operacional/base.js';
import { baseReport } from '../../lib/relatorios/clientes/base.js';
import { renovacoesReport } from '../../lib/relatorios/clientes/renovacoes.js';
import { saidasReport } from '../../lib/relatorios/clientes/saidas.js';
import { leadIdsDosAtivos, semVirReport } from '../../lib/relatorios/clientes/semVir.js';
import { bloqueadosReport, leadIdsDosBloqueados } from '../../lib/relatorios/clientes/bloqueados.js';
import { diasDosRecebimentos, leadIdsDosTitulos, recebimentosReport } from '../../lib/relatorios/financeiro/recebimentos.js';
import { inadimplenciaReport } from '../../lib/relatorios/financeiro/inadimplencia.js';
import { aReceberReport, SEM_FIM } from '../../lib/relatorios/financeiro/aReceber.js';
import { leadIdsDoPeriodo, nomeDoArquivo } from '../../lib/relatorios/clientes/comum.js';
import { downloadCsv, toCsv } from '../../lib/csvExport.js';
import { DashedNote } from '../dashboard/CrmParts.jsx';
import { RelatoriosRail } from './RelatoriosRail.jsx';
import { RelatoriosToolbar } from './RelatoriosToolbar.jsx';
import { ExportButton, PrintButton } from './ReportParts.jsx';
import { EntradaSection } from './EntradaSection.jsx';
import { ConversaoSection } from './ConversaoSection.jsx';
import { VisitasSection } from './VisitasSection.jsx';
import { PerdasSection } from './PerdasSection.jsx';
import { ParadosSection } from './ParadosSection.jsx';
import { BaseSection } from './BaseSection.jsx';
import { RenovacoesSection } from './RenovacoesSection.jsx';
import { SaidasSection } from './SaidasSection.jsx';
import { SemVirSection } from './SemVirSection.jsx';
import { BloqueadosSection } from './BloqueadosSection.jsx';
import { RecebimentosSection } from './RecebimentosSection.jsx';
import { InadimplenciaSection } from './InadimplenciaSection.jsx';
import { AReceberSection } from './AReceberSection.jsx';
import { FiltrosDeClientes } from './FiltrosDeClientes.jsx';

// A conta e a tela de cada submenu, pelo id do endereço (RELATORIOS_SUBS).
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
const SECTIONS = Object.freeze({
  entrada: EntradaSection,
  conversao: ConversaoSection,
  'visitas-e-aulas': VisitasSection,
  perdas: PerdasSection,
  parados: ParadosSection,
  base: BaseSection,
  renovacoes: RenovacoesSection,
  saidas: SaidasSection,
  'sem-vir': SemVirSection,
  bloqueados: BloqueadosSection,
  recebimentos: RecebimentosSection,
  inadimplencia: InadimplenciaSection,
  'a-receber': AReceberSection,
});
// O retrato de agora: sem período na barra, sem mês para carregar e com o dia de hoje no nome do arquivo.
const SNAPSHOT = Object.freeze(['parados', 'sem-vir', 'bloqueados', 'inadimplencia', 'a-receber']);
// Renovações olha para a frente: os contratos que ainda vão vencer.
const mesesAFrente = (secao) => (secao === 'renovacoes' ? 6 : 0);
const NADA = Object.freeze([]);
// O plano e o professor que saíram de uso continuam no filtro: ainda têm cliente.
const emOrdem = (lista) => (lista || []).filter((x) => x?.id && x.name)
  .map((x) => ({ id: x.id, name: x.name }))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

export function RelatoriosView({
  db, appUser, usersList, funnels, sources, liveLeads, interactions, listenersActive = true, contratosEstado = 'pronto', section, onSection, tenantName = '',
}) {
  // Relógio da tela: vira o minuto (período em andamento e corte do comparado).
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const currentKey = monthKeyOf(now);
  const todayKey = dayKeyOf(now);
  // As datas da lista do ano de agora saem sem o ano.
  const year = now.getFullYear();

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
  const gestao = hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  const nomeDoMotivo = nomeDoMotivoDe(gestao);
  // O grupo Financeiro e a parcela em atraso são de quem abre a tela Financeiro.
  const veParcelas = can(appUser, ACTIONS.TELA_FINANCEIRO);
  const secao = relatoriosSection(section, gestao, veParcelas);
  const paramsCtx = useMemo(
    () => ({
      currentKey, todayKey, users, podeResp: true, respPadrao: [], funis: leadFunnels, origens,
      planos: planosDaBarra, profs: profsDaBarra, mesesAFrente: mesesAFrente(secao),
    }),
    [currentKey, todayKey, users, leadFunnels, origens, planosDaBarra, profsDaBarra, secao]
  );
  const [params, setParams] = useScreenParams('relatorios', paramsCtx);
  const { monthKey, periodo, de, ate, dias, resp, origem, funnel, planoIds, profIds, recorte } = params;

  const grupo = relatoriosGroup(secao);
  const clientes = grupo === 'clientes';
  const financeiro = grupo === 'financeiro';
  // Clientes e Financeiro saem dos contratos e dos leads deles; Leads, dos meses do CRM.
  const dosContratos = grupo !== 'leads';
  const snapshot = SNAPSHOT.includes(secao);
  const semVir = secao === 'sem-vir';
  const bloqueados = secao === 'bloqueados';
  const recebimentos = secao === 'recebimentos';
  const inadimplencia = secao === 'inadimplencia';
  const aReceber = secao === 'a-receber';
  const retrato = semVir || bloqueados;
  const period = useMemo(() => periodFromParams({ periodo, de, ate, monthKey }, now), [periodo, de, ate, monthKey, now]);
  const cmp = useMemo(() => previousPeriod(period, now), [period, now]);
  // A lista vira texto antes do useMemo: o relógio refaz o período a cada
  // minuto, e a carga só pode mudar quando os meses mudam. Leads parados não
  // pede mês, nem os de Clientes e do Financeiro: com a lista vazia, a carga fica pronta na hora.
  const keysText = snapshot || dosContratos ? '' : reportMonthKeys(period, cmp, currentKey).join(',');
  const monthKeys = useMemo(() => (keysText ? keysText.split(',') : []), [keysText]);
  const src = useCrmSources({ db, enabled: listenersActive, now, monthKeys, liveInteractions: interactions, liveLeads });
  const load = loadState(src.months, monthKeys);

  // Os de Clientes e do Financeiro: os contratos do app e, por id, os leads de quem teve
  // contrato valendo entre o começo do comparado e o fim do período.
  const contracts = useMemo(() => (dosContratos ? normalizeContracts(contratos || []) : NADA), [dosContratos, contratos]);
  // O retrato de agora dos clientes: a catraca e os faltosos em Sem vir, os
  // contratos para assinar, os inadimplentes e os que vieram da Next Fit em Bloqueados. Quem não
  // abre o Financeiro não vê a dívida, e quem tem "Só os dele" vê só a dos dele.
  const hojeTexto = hojeEmBrasilia(now);
  const dono = donoFiltro(appUser, 'financeiro');
  const catraca = useIntegracaoDaCatraca({ db, active: listenersActive && semVir });
  const faltando = useFaltandoAgora({ db, active: listenersActive && semVir });
  const paraAssinar = useBloqueadosPorAssinatura({ db, active: listenersActive && bloqueados });
  const naNextFit = useBloqueadosNextFit({ db, active: listenersActive && bloqueados });
  const devendo = useBloqueadosPorInadimplencia({ db, config: configFinanceiro, hoje: hojeTexto, dono, active: listenersActive && bloqueados && leParcelas(appUser) });
  const parcelas = useTitulosVencidos({
    db,
    hoje: inadimplencia ? hojeTexto : null,
    dono,
    active: listenersActive && inadimplencia,
  });
  const diasPagos = recebimentos ? diasDosRecebimentos(period, cmp) : null;
  const pagas = useTitulosPagosEntre({ db, de: diasPagos?.de, ate: diasPagos?.ate, dono, active: listenersActive && recebimentos });
  const aVencer = useTitulosAbertosEntre({ db, de: aReceber ? hojeTexto : null, ate: SEM_FIM, dono, active: listenersActive && aReceber });
  const doFinanceiro = recebimentos ? pagas : inadimplencia ? parcelas : aVencer;
  // A multa e os juros da Inadimplência saem da configuração da academia.
  const financeiroFalhou = financeiro && (doFinanceiro.erro || (inadimplencia && Boolean(configFinanceiro?.erro)));
  const financeiroPronto = !financeiro || Boolean(doFinanceiro.titulos && (!inadimplencia || configFinanceiro?.pronta));
  const retratoFalhou = semVir ? catraca.erro || faltando.erro : bloqueados && (paraAssinar.erro || naNextFit.erro || devendo.erro || Boolean(configFinanceiro?.erro));
  const retratoPronto = !retrato || Boolean(semVir ? catraca.integracao && faltando.faltas : paraAssinar.docs && naNextFit.leads && configFinanceiro?.pronta && (devendo.linhas || !leParcelas(appUser)));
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
  const financeiroCtx = useMemo(
    () => (financeiro ? { titulos: doFinanceiro.titulos || NADA, financeiro: configFinanceiro, soOsDele: Boolean(dono) } : null),
    [financeiro, doFinanceiro.titulos, configFinanceiro, dono]
  );
  const desdeMs = cmp.start.getTime();
  const ateMs = period.fullEnd.getTime();
  const leadIds = useMemo(
    () => (financeiroCtx ? leadIdsDosTitulos(financeiroCtx.titulos) : doRetrato
      ? (semVir ? leadIdsDosAtivos(contracts, doRetrato.now) : leadIdsDosBloqueados(doRetrato))
      : leadIdsDoPeriodo(contracts, { start: new Date(desdeMs), end: new Date(ateMs) })),
    [financeiroCtx, doRetrato, semVir, contracts, desdeMs, ateMs]
  );
  const leadsDosContratos = useLeadsDosContratos({
    db,
    ids: leadIds,
    liveLeads,
    enabled: listenersActive && dosContratos && retratoPronto && financeiroPronto,
    // A presença e o último contato mudam o dia todo: o retrato relê de hora em hora.
    geracao: retrato || inadimplencia ? `${todayKey}-${now.getHours()}` : null,
  });

  const failed = dosContratos
    ? contratosEstado === 'erro' || leadsDosContratos.failed || retratoFalhou || financeiroFalhou
    : load.failed || (src.failedKeys || []).length > 0;
  const ready = !failed && (dosContratos
    ? contratosEstado === 'pronto' && retratoPronto && financeiroPronto && leadsDosContratos.ready
    : !src.loading && load.ready);

  const leadsCtx = useMemo(
    () => ({
      now, users, funnels: funnels || [], sources: sources || [], months: src.months, leadsById: src.leadsById, liveLeads, interactions, nomeDoMotivo,
    }),
    [now, users, funnels, sources, src.months, src.leadsById, liveLeads, interactions, nomeDoMotivo]
  );
  const contratosCtx = useMemo(
    () => ({
      now, users, planos: planos || [], professores: professores || [], graceDays: renewalGraceDays, contracts, leadsById: leadsDosContratos.byId, nomeDoMotivo,
      ...doRetrato,
      ...financeiroCtx,
    }),
    [doRetrato, financeiroCtx, now, users, planos, professores, renewalGraceDays, contracts, leadsDosContratos.byId, nomeDoMotivo]
  );
  const ctx = dosContratos ? contratosCtx : leadsCtx;
  const funnelId = funnel === 'all' ? null : funnel;
  // O relatório se refaz a cada clique num número, a cada minuto e a cada período
  // novo. A parte pesada, o índice das interações, não vai junto: o reportIndex
  // o guarda pelo objeto de meses e só o refaz quando os meses mudam.
  const report = useMemo(
    () => (ready ? REPORTS[secao](ctx, { period, cmp, userIds: resp, funnelId, origem, planoIds, profIds, recorte, dias }) : null),
    [ready, secao, ctx, period, cmp, resp, funnelId, origem, planoIds, profIds, recorte, dias]
  );

  // Enquanto o período novo carrega, o último resultado do mesmo submenu fica
  // na tela sob o véu, junto com o período e o comparado dele: o "vs. agosto" e
  // o aviso dos agendamentos falam dos números que estão na tela, e não do que
  // foi escolhido agora, como no painel CRM. Ajuste de estado no render,
  // guardado por condição, como no painel: o lint react-hooks v7 recusa efeito
  // com setState e ref lido no render. Ele só roda quando o report muda, e isso
  // só acontece quando o endereço, a carga ou o relógio de um minuto mudam: a
  // useCrmSources entrega os mesmos months e leadsById enquanto nada mudou, e
  // sem isso este ajuste não pararia de rodar.
  // O mesmo relatório de período sem o recorte da lista: dá as linhas do
  // gráfico por dia, que é o total distribuído e não muda quando um número ou
  // uma linha de recorte filtra a lista. Os de Clientes não têm gráfico; dos do
  // Financeiro, só Recebimentos.
  const uncutReport = useMemo(
    () => (ready && !snapshot && !clientes ? REPORTS[secao](ctx, { period, cmp, userIds: resp, funnelId, origem, planoIds, profIds }) : null),
    [ready, snapshot, clientes, secao, ctx, period, cmp, resp, funnelId, origem, planoIds, profIds]
  );
  const current = report ? { secao, report, period, cmp, allRows: (uncutReport ?? report).rows } : null;
  const [lastGood, setLastGood] = useState(null);
  if (current && lastGood?.report !== report) setLastGood(current);
  const shown = current || (!failed && lastGood?.secao === secao ? lastGood : null);
  const veiled = !current && Boolean(shown);
  // O texto do comparado ("vs. os 14 primeiros dias de agosto de 2026") fala dos
  // números que estão na tela: sob o véu, é o do resultado velho.
  const compareText = shown ? compareTextOf(shown.period, shown.cmp) : null;

  // Que lista é esta: o submenu mais o endereço (período, filtros e o recorte da
  // lista). Quando muda, a lista volta aos 50 primeiros. Sai dos filtros do
  // endereço, e não do relógio de um minuto nem dos dados, então um lead novo
  // que chega ao vivo não fecha o "Mostrar mais". É texto de propósito (um array
  // seria outro a cada render), e nunca entra numa key: a lista tem de continuar
  // montada quando o filtro troca, para o foco ir ao número dela.
  const listId = `${secao}${screenParamsQuery('relatorios', params, paramsCtx)}`;

  // Trocar de submenu leva o período e os filtros junto, sem o recorte da
  // lista, que é de cada submenu. Clicar no submenu que já está aberto não
  // troca nada: o App navegaria para o mesmo endereço sem o recorte, e a lista
  // perderia o filtro sem ninguém ter pedido. O seletor do celular já só avisa
  // quando o valor muda. O link de cada item leva o mesmo endereço, para o
  // Ctrl+clique abrir o submenu em outra aba com o período e os filtros.
  // O mês que ainda não chegou só existe em Renovações: os outros abrem no atual.
  const queryOf = (id) => screenParamsQuery('relatorios', { ...params, recorte: null }, { ...paramsCtx, mesesAFrente: mesesAFrente(id) });
  const { pathname } = useLocation();
  const tenantSlug = parseAppPath(pathname).tenantSlug;
  const hrefOf = (id) => `${hrefFor(tenantSlug, 'relatorios', { sub: id }) || pathname}${queryOf(id)}`;
  const goSection = (id) => {
    if (id === secao) return;
    onSection(id, queryOf(id));
  };

  // O período da barra, no meio da frase da lista ("5 relatórios, outubro de
  // 2026"): o mês sem o "em andamento", que a barra já diz. Leads parados não tem período.
  const railPeriodLabel = snapshot ? null
    : period.kind === 'mes' ? monthText(period.monthKey, { capitalized: false }) : period.label.toLowerCase();
  const onCut = (code) => setParams({ recorte: code });
  const onPeriod = (kind) => setParams(kind === 'mes'
    ? { periodo: null, de: null, ate: null, monthKey: currentKey }
    : { periodo: kind, de: null, ate: null });
  const onRange = (d, a) => setParams({ periodo: null, de: d, ate: a });
  const shownMonth = period.monthKey || currentKey;
  const oldestKey = addMonthsToKey(currentKey, -11);
  const newestKey = addMonthsToKey(currentKey, mesesAFrente(secao));
  const monthOptions = useMemo(
    () => Array.from({ length: 12 + mesesAFrente(secao) }, (_, i) => addMonthsToKey(newestKey, -i))
      .map((k) => ({ key: k, label: `${monthText(k)}${k === currentKey ? ' · em andamento' : ''}` })),
    [currentKey, newestKey, secao]
  );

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
  const funnelName = funnel === 'all' ? null : leadFunnels.find((f) => f.id === funnel)?.name || null;
  const nomesDe = (lista, ids) => lista.filter((x) => ids.includes(x.id)).map((x) => x.name).join(', ');
  const printSheet = printAt && shown
    ? printSheetOf({
      secao,
      report: shown.report,
      period: snapshot ? null : shown.period,
      listWindow: shown.report.window,
      baseTotal: snapshot || clientes ? shown.report.total : shown.allRows.length,
      consultor: nomesDe(people, resp) || 'Equipe toda',
      origem,
      funil: funnelName,
      filtros: dosContratos ? [
        { label: 'Plano', value: nomesDe(planosDaBarra, planoIds) || 'Todos' },
        { label: 'Professor', value: nomesDe(profsDaBarra, profIds) || 'Todos' },
      ] : null,
      academy: tenantName,
      author: appUser?.name || '',
      at: printAt,
    })
    : null;
  const exportAction = canExport ? (
    <div className="flex flex-none items-center gap-2">
      <PrintButton onPrint={doPrint} disabled={!exportable} />
      <ExportButton onExport={doExport} disabled={!exportable} />
    </div>
  ) : null;
  // A tela do submenu do resultado que está na tela (o de agora ou o de sob o véu, que é sempre o mesmo submenu).
  const Section = SECTIONS[secao];

  return (
    <div className="animate-fade-in flex flex-col gap-6 font-sans lg:grid lg:grid-cols-[248px_minmax(0,1fr)] lg:items-start lg:gap-7">
      {/* A lista de relatórios sem título: o título da tela é o do cabeçalho do App. */}
      <aside className="lg:sticky lg:top-6">
        <RelatoriosRail section={secao} onSection={goSection} hrefOf={hrefOf} periodLabel={railPeriodLabel} gestao={gestao} financeiro={veParcelas} />
      </aside>
      <div className="min-w-0 flex-1">
        <RelatoriosToolbar
          showPeriod={!snapshot}
          showDias={secao === 'parados'}
          dias={dias}
          onDias={(v) => setParams({ dias: v })}
          period={period}
          todayKey={todayKey}
          onPeriod={onPeriod}
          onRange={onRange}
          monthKey={shownMonth}
          monthOptions={monthOptions}
          onMonth={(k) => setParams({ monthKey: k })}
          canPrev={shownMonth > oldestKey}
          canNext={shownMonth < newestKey}
          onPrev={() => setParams({ monthKey: addMonthsToKey(shownMonth, -1) })}
          onNext={() => setParams({ monthKey: addMonthsToKey(shownMonth, 1) })}
          resp={resp}
          people={people}
          onResp={(ids) => setParams({ resp: ids })}
          origem={origem}
          origens={origens}
          onOrigem={(v) => setParams({ origem: v })}
          funnel={funnel}
          funnels={leadFunnels}
          onFunnel={(v) => setParams({ funnel: v })}
          filters={dosContratos ? {
            on: planoIds.length > 0 || profIds.length > 0,
            controls: (compact) => (
              <FiltrosDeClientes
                planos={planosDaBarra}
                planoIds={planoIds}
                onPlanos={(ids) => setParams({ planoIds: ids })}
                profs={profsDaBarra}
                profIds={profIds}
                onProfs={(ids) => setParams({ profIds: ids })}
                compact={compact}
              />
            ),
          } : null}
        />
        {/* Uma região de estado só, sempre no DOM: o leitor de tela só anuncia o texto
            que entra numa região que já existia, então "carregando" e "não deu para
            carregar" aparecem aqui dentro, e não no lugar dela. */}
        <div role="status">
          {failed ? (
            <DashedNote title={retrato || financeiro ? 'Não deu para carregar o relatório.' : 'Não deu para carregar o período.'} text="Confira a internet e abra a tela de novo." />
          ) : !shown ? (
            <p className="py-12 text-center text-[13px] text-muted-foreground">{retrato ? 'Carregando os clientes.' : financeiro ? 'Carregando as parcelas.' : 'Carregando os números do período.'}</p>
          ) : null}
        </div>
        {!failed && shown && (
          // Sob o véu, o conteúdo velho não recebe foco nem leitura (inert), além de
          // ficar apagado e sem clique. O scroll-mt-32 vale para o que recebe foco
          // aqui dentro: quem volta com Shift+Tab faz o navegador rolar o item até o
          // topo da área que rola, e sem a margem ele ficava escondido atrás da barra
          // fixa (medido a 1280px: 15 de 40 paradas atrás da barra). Os 128px cobrem
          // a barra em uma ou duas linhas. A barra fica fora daqui: ela não rola.
          <div
            aria-busy={veiled}
            inert={veiled}
            className={cn(
              'transition-opacity motion-reduce:transition-none [&_:is(a,button,[tabindex])]:scroll-mt-32',
              veiled && 'pointer-events-none opacity-35'
            )}
          >
            <ReportPrintContext.Provider value={printSheet}>
              <Section
                report={shown.report}
                compareText={compareText}
                listId={listId}
                year={year}
                onCut={onCut}
                exportAction={exportAction}
                apptsPartial={apptsPartialOf(shown.period, shown.cmp)}
                allRows={shown.allRows}
                period={shown.period}
                now={now}
                db={db}
                appUser={appUser}
                configurarHref={can(appUser, ACTIONS.CFG_CONTRATOS) ? hrefFor(tenantSlug, 'settings', { sub: 'financeiro' }) : null}
              />
            </ReportPrintContext.Provider>
          </div>
        )}
      </div>
    </div>
  );
}
