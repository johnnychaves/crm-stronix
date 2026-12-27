/* eslint-disable react-refresh/only-export-components */
// O que cada página das Configurações da Gestão desenha, pelo id da seção
// (lib/settingsRail.js).
import { TeamAccessSection } from '../settings/TeamAccessSection.jsx';
import { CarreiraSettingsSection } from '../settings/carreira/CarreiraSettingsSection.jsx';
import { PerfisSection } from '../settings/perfis/PerfisSection.jsx';
import { TransferirCarteiraSection } from '../settings/transferir/TransferirCarteiraSection.jsx';
import { ImportClientsSection } from '../settings/ImportClientsSection.jsx';
import { SchedulingSection } from '../settings/SchedulingSection.jsx';
import { ContratosSection } from '../settings/contratos/ContratosSection.jsx';
import { ModelosContratoSection } from '../settings/modelosContrato/ModelosContratoSection.jsx';
import { MetasSection } from '../settings/metas/MetasSection.jsx';
import { ComissoesSection } from '../settings/comissoes/ComissoesSection.jsx';
import { FinanceiroSection } from '../settings/financeiro/FinanceiroSection.jsx';
import { FunnelsSection } from '../settings/FunnelsSection.jsx';
import { CatalogsSection } from '../settings/CatalogsSection.jsx';
import { CadastroObrigatorioSection } from '../settings/cadastro/CadastroObrigatorioSection.jsx';
import { ZapIntegrationSection } from '../settings/ZapIntegrationSection.jsx';
import { CatracaSection } from '../settings/CatracaSection.jsx';
import { CoachSection } from '../settings/CoachSection.jsx';
import { TvSection } from '../settings/TvSection.jsx';
import { PaySection } from '../settings/PaySection.jsx';
import { PlanInvoicesTab } from '../settings/PlanInvoicesTab.jsx';
import { DadosPagina } from './paginas/DadosPagina.jsx';
import { MarcaPagina } from './paginas/MarcaPagina.jsx';
import { RitmoPagina } from './paginas/RitmoPagina.jsx';
import { RenovacaoPagina } from './paginas/RenovacaoPagina.jsx';
import { FaltasPagina } from './paginas/FaltasPagina.jsx';
import { ACTIONS, can } from '../../lib/acesso.js';
import { payLigado } from '../../lib/pay/link.js';
import { hrefFor } from '../../lib/routes.js';

const LISTAS = ['sources', 'dores', 'tags', 'loss'];

// As páginas que contam uso ou renomeiam em cascata leem a base inteira de leads.
export const LE_A_BASE = new Set(['team', 'transfer', 'modalidades', 'contratos', 'funnels', 'catraca', ...LISTAS]);

export function ConteudoDaPagina({
  secao, canImport, leads, reloadLeads, focus, clearFocus, tenantSlug, tenantName,
  db, appUser, usersList, listenersActive, contratosEstado,
  pessoaId, pessoaAba, trilhaId, trilhaAba, onCarreiraAba, modeloContratoId,
  sources, statuses, tags, lossReasons, dores, funnels, modalities, planos,
  trialClassOptions, freepassTypes, adicionais, units, metaWeekdays,
}) {
  const vivo = listenersActive !== false;
  if (LISTAS.includes(secao)) {
    return <CatalogsSection key={secao} only={secao} db={db} tags={tags} sources={sources} planos={planos} lossReasons={lossReasons} dores={dores} modalities={modalities} leads={leads} onLeadsChanged={reloadLeads} />;
  }
  switch (secao) {
    case 'profile': return <DadosPagina />;
    case 'logo': return <MarcaPagina />;
    case 'modalidades': return <SchedulingSection title="Modalidades e unidades" hint="O que a academia oferece e onde." db={db} modalities={modalities} units={units} trialClassOptions={trialClassOptions} freepassOn leads={leads} onLeadsChanged={reloadLeads} />;
    case 'financeiro': return (
      <FinanceiroSection
        db={db} appUser={appUser}
        notaFiscalHref={hrefFor(tenantSlug, 'loja', { sub: 'notaFiscal' })}
        bloqueadosHref={can(appUser, ACTIONS.TELA_RELATORIOS) ? hrefFor(tenantSlug, 'relatorios', { sub: 'bloqueados' }) : null}
      />
    );
    case 'team': return <TeamAccessSection db={db} appUser={appUser} usersList={usersList} leads={leads} focusId={focus} onFocusHandled={clearFocus} onLeadsChanged={reloadLeads} listenersActive={listenersActive} pessoaId={pessoaId} pessoaAba={pessoaAba} />;
    case 'perfis': return <PerfisSection db={db} usersList={usersList} listenersActive={listenersActive} />;
    case 'carreira': return <CarreiraSettingsSection db={db} appUser={appUser} usersList={usersList} listenersActive={listenersActive} tenantSlug={tenantSlug} trilhaId={trilhaId} trilhaAba={trilhaAba} onAba={onCarreiraAba} />;
    case 'transfer': return <TransferirCarteiraSection db={db} usersList={usersList} appUser={appUser} leads={leads} onLeadsChanged={reloadLeads} />;
    case 'contratos': return <ContratosSection db={db} planos={planos} freepassTypes={freepassTypes} adicionais={adicionais} modalities={modalities} payOn={payLigado(appUser)} onLeadsChanged={reloadLeads} />;
    case 'modelosContrato': return <ModelosContratoSection db={db} appUser={appUser} tenantSlug={tenantSlug} modeloContratoId={modeloContratoId} planos={planos} modalities={modalities} tenantName={tenantName} listenersActive={listenersActive} />;
    case 'metas': return <MetasSection db={db} appUser={appUser} planos={planos} usersList={usersList} listenersActive={vivo} contratosEstado={contratosEstado} />;
    case 'comissoes': return <ComissoesSection db={db} appUser={appUser} planos={planos} usersList={usersList} listenersActive={vivo} contratosEstado={contratosEstado} academy={tenantName} />;
    case 'funnels': return <FunnelsSection db={db} funnels={funnels} statuses={statuses} leads={leads} focusId={focus} onFocusHandled={clearFocus} onLeadsChanged={reloadLeads} />;
    case 'cadastro': return <CadastroObrigatorioSection db={db} appUser={appUser} />;
    case 'pace': return <RitmoPagina db={db} usersList={usersList} metaWeekdays={metaWeekdays} />;
    case 'renovacao': return <RenovacaoPagina db={db} usersList={usersList} metaWeekdays={metaWeekdays} />;
    case 'faltas': return <FaltasPagina db={db} appUser={appUser} />;
    case 'import': return canImport ? <ImportClientsSection db={db} appUser={appUser} usersList={usersList} funnels={funnels} planos={planos} /> : null;
    case 'zap': return <ZapIntegrationSection db={db} appUser={appUser} />;
    case 'catraca': return <CatracaSection db={db} appUser={appUser} leads={leads} listenersActive={vivo} />;
    case 'coach': return <CoachSection db={db} appUser={appUser} listenersActive={vivo} />;
    case 'tv': return <TvSection db={db} appUser={appUser} listenersActive={vivo} />;
    case 'pay': return <PaySection />;
    case 'billing': return <PlanInvoicesTab />;
    default: return null;
  }
}
