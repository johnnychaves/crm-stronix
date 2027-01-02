import { useEffect, useRef } from 'react';
import { SettingsSectionHeader } from '../../components/ui/SettingsCard.jsx';
import { railCounts, railSummaries } from '../../lib/settingsSetup.js';
import { useConfiguracoes } from '../../hooks/useConfiguracoes.js';
import { OverviewSection } from './OverviewSection.jsx';
import { TeamAccessSection } from './TeamAccessSection.jsx';
import { TransferirCarteiraSection } from './transferir/TransferirCarteiraSection.jsx';
import { PaceSection } from './PaceSection.jsx';
import { SchedulingSection } from './SchedulingSection.jsx';
import { FunnelsSection } from './FunnelsSection.jsx';
import { CatalogsSection } from './CatalogsSection.jsx';
import { ImportClientsSection } from './ImportClientsSection.jsx';
import { ZapIntegrationSection } from './ZapIntegrationSection.jsx';
import { ZapLojaSection } from './ZapLojaSection.jsx';
import { lojaLiberada } from '../../lib/loja.js';
import { GymProfileTab } from './GymProfileTab.jsx';
import { PlanInvoicesTab } from './PlanInvoicesTab.jsx';
import { SettingsRail } from './SettingsRail.jsx';
import { leadFunnelsOf } from '../../lib/crm/scope.js';

// ==========================================
// CONFIGURAÇÕES do Stronilead: doze seções em sete blocos
//
// Redesign 2026-10 (mockup A, trilho em grupos): Visão geral, Academia (perfil e
// plano), Equipe, Dia a dia, Funil, Conexões e Manutenção da base. O trilho é
// recolhível, cada item é um link, e o número ao lado de um item diz quantos
// itens dele pedem ação.
//
// A STRONIX Gestão tem a tela dela (src/views/configuracoes/), escolhida no
// App.jsx; o que as duas dividem mora em src/hooks/useConfiguracoes.js.
//
// Cada seção renderiza o próprio cabeçalho e as próprias ações; aqui ficam só o
// trilho, o roteamento e os dados compartilhados. A tabela do trilho (ordem,
// rótulo e id de cada destino) mora em src/lib/settingsRail.js, porque o id é
// também o segmento do endereço e precisa bater com a tabela de rotas. Os
// ícones moram em settingsRailIcons.js.
// ==========================================

function SettingsView({
  section, onSection, db, statuses, sources, usersList, appUser, tags, lossReasons,
  dores, funnels, modalities, planos, trialClassOptions, units, metaWeekdays,
  listenersActive, pessoaId, pessoaAba,
}) {
  const { canImport, secao, groups, leads, reloadLeads, setup, focus, goTo, clearFocus, hrefOf } = useConfiguracoes({
    db, section, onSection, appUser, usersList, statuses, sources, lossReasons, funnels, modalities, planos, metaWeekdays,
  });

  const catalogTotal = (tags || []).length + (sources || []).length + (planos || []).length
    + (lossReasons || []).length + (dores || []).length;

  // O número de cada item do trilho é quanto dele pede ação, e o resumo de cada
  // grupo diz o que há nele (src/lib/settingsSetup.js).
  const counts = railCounts(setup);
  const summaries = railSummaries(setup, {
    teamSize: (usersList || []).length,
    // Os funis de clientes (Renovações, Vencidos, Upgrade) são do sistema e ficam fora da conta, como no passo Funil criado.
    funnelCount: leadFunnelsOf(funnels).length,
    catalogTotal,
  });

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
        {secao === 'transfer' && (
          <TransferirCarteiraSection db={db} usersList={usersList} appUser={appUser} leads={leads} onLeadsChanged={reloadLeads} />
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
            trialClassOptions={trialClassOptions} leads={leads} onLeadsChanged={reloadLeads}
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
        {/* Com a Loja aberta, o Stronilead liga o Stronizap sem chave na tela
            (Johnny, 11/12/2026). */}
        {secao === 'zap' && (lojaLiberada(appUser)
          ? <ZapLojaSection appUser={appUser} />
          : <ZapIntegrationSection db={db} appUser={appUser} />)}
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
