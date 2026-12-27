import { ACTIONS, can } from '../../lib/acesso.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { SettingsSectionHeader } from '../../components/ui/SettingsCard.jsx';
import { buildSetupState, railCounts, railSummaries } from '../../lib/settingsSetup.js';
import { usePagedLeads } from '../../hooks/usePagedLeads.js';
import { allLeadsQuerySpec } from '../../lib/leadQueries.js';
import { LEADS_PATH } from '../../lib/firebase.js';
import { normalizeLeadDoc } from '../../lib/leads.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { OverviewSection } from './OverviewSection.jsx';
import { TeamAccessSection } from './TeamAccessSection.jsx';
import { TransferirCarteiraSection } from './transferir/TransferirCarteiraSection.jsx';
import { ReferralOwnersSection } from './ReferralOwnersSection.jsx';
import { getReferralFunnel, pendingReferralOwners } from '../../lib/referrals.js';
import { PaceSection } from './PaceSection.jsx';
import { SchedulingSection } from './SchedulingSection.jsx';
import { payLigado } from '../../lib/pay/link.js';
import { ContratosSection } from './contratos/ContratosSection.jsx';
import { ModelosContratoSection } from './modelosContrato/ModelosContratoSection.jsx';
import { MetasSection } from './metas/MetasSection.jsx';
import { ComissoesSection } from './comissoes/ComissoesSection.jsx';
import { FinanceiroSection } from './financeiro/FinanceiroSection.jsx';
import { FunnelsSection } from './FunnelsSection.jsx';
import { CatalogsSection } from './CatalogsSection.jsx';
import { MotivosFixos } from './MotivosFixos.jsx';
import { ImportClientsSection } from './ImportClientsSection.jsx';
import { ZapIntegrationSection } from './ZapIntegrationSection.jsx';
import { ZapLojaSection } from './ZapLojaSection.jsx';
import { lojaLiberada } from '../../lib/loja.js';
import { CatracaSection } from './CatracaSection.jsx';
import { CoachSection } from './CoachSection.jsx';
import { TvSection } from './TvSection.jsx';
import { PaySection } from './PaySection.jsx';
import { CadastroObrigatorioSection } from './cadastro/CadastroObrigatorioSection.jsx';
import { CarreiraSettingsSection } from './carreira/CarreiraSettingsSection.jsx';
import { PerfisSection } from './perfis/PerfisSection.jsx';
import { GymProfileTab } from './GymProfileTab.jsx';
import { PlanInvoicesTab } from './PlanInvoicesTab.jsx';
import { SettingsRail } from './SettingsRail.jsx';
import { settingsRailGroups, settingsSection, temStronix2 } from '../../lib/settingsRail.js';
import { hrefFor, parseAppPath } from '../../lib/routes.js';
import { leadFunnelsOf } from '../../lib/crm/scope.js';

// ==========================================
// CONFIGURAÇÕES — sem o Stronix 2.0, doze seções em sete blocos
//
// Redesign 2026-10 (mockup A, trilho em grupos): Visão geral, Academia (perfil e
// plano), Equipe, Dia a dia, Funil, Conexões e Manutenção da base. O trilho é
// recolhível, cada item é um link, e o número ao lado de um item diz quantos
// itens dele pedem ação.
//
// Com o Stronix 2.0 (spec 2026-11-28-contratos-e-configuracoes) o trilho fica
// aberto, com a busca, sem a Visão geral e sem o Plano & faturas, e ganha o
// Plano de carreira, o Administrativo (Contratos, Modalidades e unidades) e o
// CRM (Funis & etapas e um item por catálogo).
//
// Cada seção renderiza o próprio cabeçalho e as próprias ações; aqui ficam só o
// trilho, o roteamento e os dados compartilhados. A tabela do trilho (ordem,
// rótulo e id de cada destino) mora em src/lib/settingsRail.js, porque o id é
// também o segmento do endereço e precisa bater com a tabela de rotas. Os
// ícones moram em settingsRailIcons.js.
// ==========================================

function SettingsView({
  section, onSection, db, statuses, sources, usersList, appUser, tags, lossReasons,
  dores, funnels, modalities, planos, trialClassOptions, freepassTypes, adicionais, units, metaWeekdays,
  trilhaId, trilhaAba, onCarreiraAba, listenersActive, pessoaId, pessoaAba, tenantName = '', contratosEstado = 'pronto', modeloContratoId = null
}) {
  // Fonte de leads das Configurações (G1-flip): TODOS os buckets por query
  // própria em vez do prop global (que virou só 'ativo' no flip). As seções
  // contam uso e fazem cascata de renomear/excluir sobre clientes e perdas
  // também, então precisam da base COMPLETA — senão contagens (motivo de perda,
  // plano por cliente) zeram e a cascata deixa clientes/perdas com valor antigo.
  const settingsLeadsSpec = useMemo(() => allLeadsQuerySpec(), []);
  // reload relê a base depois de uma escrita em massa (migrar, trazer funil,
  // renomear com cascata), para as contagens da tela não ficarem na foto velha.
  const { items: leads, reload: reloadLeads } = usePagedLeads({
    db, path: LEADS_PATH, spec: settingsLeadsSpec, specKey: 'settings-all-leads',
    mapDoc: normalizeLeadDoc, enabled: !!db,
  });

  const { slaOverdueDays } = useGeneralConfig();

  // A seção vem do endereço (/configuracoes/<secao>), então trocar de seção é
  // navegar. Antes ela era lida uma vez só no inicializador do useState, e por
  // isso o "Configurar agora" de uma novidade não trocava a seção com a tela
  // já aberta. O `focus` continua aqui: ele aponta um item dentro da seção, é
  // apagado assim que a seção o usa, e não tem o que fazer num link.
  const [focus, setFocus] = useState(null);

  // Na Gestão os motivos são fixos (src/lib/motivos.js): não há o que cadastrar.
  const motivosFixos = temStronix2(appUser?.tenantModules);
  const setup = useMemo(() => buildSetupState({
    funnels, statuses, sources, modalities, planos, lossReasons, motivosFixos,
    metaWeekdays, slaOverdueDays, usersList,
  }), [funnels, statuses, sources, modalities, planos, lossReasons, motivosFixos, metaWeekdays, slaOverdueDays, usersList]);

  // Atalhos da Visão geral: trocam a seção e, quando dá, apontam o item citado.
  const goTo = useCallback((next, focusId = null) => {
    setFocus(focusId);
    onSection(next);
  }, [onSection]);
  const clearFocus = useCallback(() => setFocus(null), []);

  const catalogTotal = (tags || []).length + (sources || []).length + (planos || []).length
    + (lossReasons || []).length + (dores || []).length;

  // Indicações antigas ainda sem quem indicou: a fila da seção e o número do
  // trilho saem da MESMA lista, com o funil de Indicações e sem os resolvidos
  // nesta sessão (o lead resolvido só some da base no próximo recarregar).
  // Memo: a varredura passa pela base inteira.
  const referralFunnelId = getReferralFunnel(funnels)?.id || null;
  const [resolvedReferrals, setResolvedReferrals] = useState(() => new Set());
  const markReferralResolved = useCallback((id) => setResolvedReferrals((prev) => new Set(prev).add(id)), []);
  const pendingReferrals = useMemo(
    () => pendingReferralOwners(leads, referralFunnelId).filter((l) => !resolvedReferrals.has(l.id)),
    [leads, referralFunnelId, resolvedReferrals],
  );
  const pendingOwnersCount = pendingReferrals.length;

  // Importação de clientes: só na sessão assumida do super console (spec
  // 2026-09-03). Em dev local não existe "Entrar como" (a /api dá 404 no
  // vite), então o admin vê a seção para conseguir testar; em produção a
  // condição é só o claim. É trava de tela, não de permissão: as regras já
  // deixam o admin criar lead e contrato um a um.
  const canImport = Boolean(appUser?.impersonating) || import.meta.env.DEV;
  // Seção que a tela realmente desenha e trilho desta sessão, os dois de
  // src/lib/settingsRail.js.
  const secao = settingsSection(section, canImport, appUser?.tenantModules, appUser);
  const groups = settingsRailGroups(canImport, appUser?.tenantModules, appUser);
  const dois = temStronix2(appUser?.tenantModules);

  // O número de cada item do trilho é quanto dele pede ação, e o resumo de cada
  // grupo diz o que há nele (src/lib/settingsSetup.js).
  const counts = railCounts(setup, pendingOwnersCount, dois);
  const summaries = railSummaries(setup, {
    teamSize: (usersList || []).length,
    // Os funis de clientes (Renovações, Vencidos, Upgrade) são do sistema e ficam fora da conta, como no passo Funil criado.
    funnelCount: leadFunnelsOf(funnels).length,
    catalogTotal,
    pendingOwners: pendingOwnersCount,
  });

  // Os links do trilho levam o identificador da academia, lido do endereço como
  // na tela de Relatórios. Rotinas é outra tela do menu.
  const { pathname } = useLocation();
  const tenantSlug = parseAppPath(pathname).tenantSlug;
  const hrefOf = (item) => (item.screen
    ? hrefFor(tenantSlug, item.screen)
    : hrefFor(tenantSlug, 'settings', { sub: item.id })) || pathname;

  // O trilho rola por dentro no computador. Ao trocar de seção (ou chegar por
  // link), ele mostra o item aceso, rolando só o necessário e só ele: o
  // scrollIntoView mexeria também na área de conteúdo.
  const railRef = useRef(null);
  useEffect(() => {
    const box = railRef.current;
    const cur = box?.querySelector('[aria-current="page"]');
    if (!cur) return;
    const b = box.getBoundingClientRect();
    const c = cur.getBoundingClientRect();
    if (c.top < b.top) box.scrollTop -= b.top - c.top + 8;
    else if (c.bottom > b.bottom) box.scrollTop += c.bottom - b.bottom + 8;
  }, [secao]);

  return (
    <div className="animate-fade-in font-sans flex flex-col gap-8 lg:flex-row lg:items-start">
      {/* Preso no topo da área que rola (o cabeçalho do app fica fora dela, então o desvio é só o do anel). Aberto, o trilho passa da altura de uma tela de notebook: ele rola por dentro (7rem = 4rem do cabeçalho do app, 2rem de respiro da área e 1rem de folga embaixo). O pt, o px e o pb de 2 a 4px, com a margem e o top negativos do mesmo tamanho (o top é `top-[-2px]` e não `-top-0.5` para o `fundoDaPagina.test.js` não tomar a lateral por uma barra que cobre o conteúdo), deixam à vista o anel do foco, que o overflow cortaria, sem mexer no alinhamento com o cabeçalho da seção. */}
      <aside ref={railRef} className="shrink-0 lg:sticky lg:top-[-2px] lg:-mx-1 lg:-mt-0.5 lg:w-[292px] lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:overscroll-y-contain lg:px-1 lg:py-0.5">
        <SettingsRail
          groups={groups}
          section={secao}
          summaries={summaries}
          counts={counts}
          hrefOf={hrefOf}
          onSection={goTo}
          aberto={dois}
        />
      </aside>

      <div className="flex-1 min-w-0">
        {secao === 'overview' && (
          <OverviewSection
            setup={setup}
            leads={leads}
            usersList={usersList}
            funnels={funnels}
            tags={tags}
            sources={sources}
            onNavigate={goTo}
          />
        )}
        {secao === 'team' && (
          <TeamAccessSection
            db={db} appUser={appUser} usersList={usersList} leads={leads}
            focusId={focus} onFocusHandled={clearFocus} onLeadsChanged={reloadLeads}
            listenersActive={listenersActive} pessoaId={pessoaId} pessoaAba={pessoaAba}
          />
        )}
        {secao === 'carreira' && (
          <CarreiraSettingsSection
            db={db} appUser={appUser} usersList={usersList} listenersActive={listenersActive}
            tenantSlug={tenantSlug} trilhaId={trilhaId} trilhaAba={trilhaAba} onAba={onCarreiraAba}
          />
        )}
        {secao === 'perfis' && (
          <PerfisSection db={db} usersList={usersList} listenersActive={listenersActive} />
        )}
        {secao === 'transfer' && (
          <TransferirCarteiraSection db={db} usersList={usersList} appUser={appUser} leads={leads} onLeadsChanged={reloadLeads} />
        )}
        {secao === 'referral-owners' && (
          <ReferralOwnersSection
            db={db} leads={leads} funnels={funnels} statuses={statuses} appUser={appUser}
            pendentes={pendingReferrals} onResolved={markReferralResolved} onLeadsChanged={reloadLeads}
          />
        )}
        {secao === 'import' && canImport && (
          <ImportClientsSection db={db} appUser={appUser} usersList={usersList} funnels={funnels} planos={planos} />
        )}
        {secao === 'pace' && (
          <PaceSection db={db} usersList={usersList} metaWeekdays={metaWeekdays} appUser={appUser} />
        )}
        {secao === 'sched' && (
          <SchedulingSection
            db={db} modalities={modalities} units={units}
            trialClassOptions={trialClassOptions} freepassOn={dois} leads={leads} onLeadsChanged={reloadLeads}
          />
        )}
        {secao === 'contratos' && (
          <ContratosSection db={db} planos={planos} freepassTypes={freepassTypes} adicionais={adicionais} modalities={modalities} payOn={payLigado(appUser)} onLeadsChanged={reloadLeads} />
        )}
        {secao === 'modelosContrato' && (
          <ModelosContratoSection
            db={db} appUser={appUser} tenantSlug={tenantSlug} modeloContratoId={modeloContratoId}
            planos={planos} modalities={modalities} tenantName={tenantName} listenersActive={listenersActive}
          />
        )}
        {secao === 'metas' && (
          <MetasSection db={db} appUser={appUser} planos={planos} usersList={usersList} listenersActive={listenersActive !== false} contratosEstado={contratosEstado} />
        )}
        {secao === 'comissoes' && (
          <ComissoesSection db={db} appUser={appUser} planos={planos} usersList={usersList} listenersActive={listenersActive !== false} academy={tenantName} contratosEstado={contratosEstado} />
        )}
        {secao === 'financeiro' && <FinanceiroSection db={db} appUser={appUser} notaFiscalHref={hrefFor(tenantSlug, 'loja', { sub: 'notaFiscal' })} bloqueadosHref={can(appUser, ACTIONS.TELA_RELATORIOS) ? hrefFor(tenantSlug, 'relatorios', { sub: 'bloqueados' }) : null} />}
        {secao === 'modalidades' && (
          <SchedulingSection
            title="Modalidades e unidades" hint="As modalidades que a academia oferece, onde ela funciona e os horários de aula experimental e de visita."
            db={db} modalities={modalities} units={units}
            trialClassOptions={trialClassOptions} freepassOn leads={leads} onLeadsChanged={reloadLeads}
          />
        )}
        {secao === 'funnels' && (
          <FunnelsSection
            db={db} funnels={funnels} statuses={statuses} leads={leads}
            focusId={focus} onFocusHandled={clearFocus} onLeadsChanged={reloadLeads}
          />
        )}
        {secao === 'catalogs' && (
          <CatalogsSection
            db={db} tags={tags} sources={sources} planos={planos}
            lossReasons={lossReasons} dores={dores} modalities={modalities} leads={leads}
            focusId={focus} onFocusHandled={clearFocus} onLeadsChanged={reloadLeads}
          />
        )}
        {secao === 'loss' && motivosFixos && <MotivosFixos />}
        {['tags', 'sources', 'loss', 'dores'].includes(secao) && !(secao === 'loss' && motivosFixos) && (
          <CatalogsSection
            // A key faz cada catálogo começar sem a linha de criação de outro.
            key={secao} only={secao}
            db={db} tags={tags} sources={sources} planos={planos}
            lossReasons={lossReasons} dores={dores} modalities={modalities} leads={leads}
            onLeadsChanged={reloadLeads}
          />
        )}
        {/* Com a Loja aberta, o Stronilead liga o Stronizap sem chave na tela
            (Johnny, 11/12/2026). A Gestão segue com a chave. */}
        {secao === 'zap' && (lojaLiberada(appUser)
          ? <ZapLojaSection appUser={appUser} />
          : <ZapIntegrationSection db={db} appUser={appUser} />)}
        {secao === 'catraca' && (
          <CatracaSection db={db} appUser={appUser} leads={leads} listenersActive={listenersActive !== false} />
        )}
        {secao === 'coach' && (
          <CoachSection db={db} appUser={appUser} listenersActive={listenersActive !== false} />
        )}
        {secao === 'tv' && (
          <TvSection db={db} appUser={appUser} listenersActive={listenersActive !== false} />
        )}
        {secao === 'pay' && <PaySection />}
        {secao === 'cadastro' && <CadastroObrigatorioSection db={db} appUser={appUser} />}
        {secao === 'profile' && (
          <div className="flex flex-col gap-5">
            <SettingsSectionHeader
              title="Perfil da academia"
              hint="Nome, documento e endereço que aparecem na cobrança."
            />
            <GymProfileTab />
          </div>
        )}
        {secao === 'billing' && (
          <div className="flex flex-col gap-5">
            <SettingsSectionHeader
              title="Plano & faturas"
              hint="Seu plano, as faturas e a troca de plano."
            />
            <PlanInvoicesTab />
          </div>
        )}
      </div>
    </div>
  );
}

export { SettingsView };
