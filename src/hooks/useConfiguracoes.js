// O que as duas telas de Configurações dividem (SettingsView no Stronilead e
// ConfiguracoesGestao na STRONIX Gestão): a base inteira de leads, o que falta
// configurar, a seção que vale nesta sessão e os links de cada uma.
import { useCallback, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { usePagedLeads } from './usePagedLeads.js';
import { allLeadsQuerySpec } from '../lib/leadQueries.js';
import { normalizeLeadDoc } from '../lib/leads.js';
import { LEADS_PATH } from '../lib/firebase.js';
import { buildSetupState } from '../lib/settingsSetup.js';
import { settingsRailGroups, settingsSection, temStronix2 } from '../lib/settingsRail.js';
import { hrefFor, parseAppPath } from '../lib/routes.js';

// `lerBase` diz se a tela aberta precisa da base de leads. Ela é lida inteira
// (os três baldes, e não só os ativos do App) porque as seções contam uso e
// fazem cascata de renomear e excluir também sobre clientes e perdas.
export function useConfiguracoes({
  db, section, onSection, appUser, usersList, statuses, sources, lossReasons,
  funnels, modalities, planos, metaWeekdays, lerBase = () => true,
}) {
  const modules = appUser?.tenantModules;
  // Importação de clientes: só na sessão assumida do super console (spec
  // 2026-09-03). Em dev local não existe "Entrar como" (a /api dá 404 no
  // vite), então o admin vê a seção para conseguir testar; em produção a
  // condição é só o claim. É trava de tela, não de permissão: as regras já
  // deixam o admin criar lead e contrato um a um.
  const canImport = Boolean(appUser?.impersonating) || import.meta.env.DEV;
  const secao = settingsSection(section, canImport, modules, appUser);
  const groups = settingsRailGroups(canImport, modules, appUser);

  const spec = useMemo(() => allLeadsQuerySpec(), []);
  // reload relê a base depois de uma escrita em massa (transferir, renomear com
  // cascata), para as contagens da tela não ficarem na foto velha.
  // Uma vez pedida, a base fica: ir e voltar entre páginas não a lê de novo.
  const precisa = lerBase(secao);
  const [pedida, setPedida] = useState(precisa);
  if (precisa && !pedida) setPedida(true);
  const { items: leads, reload: reloadLeads } = usePagedLeads({
    db, path: LEADS_PATH, spec, specKey: 'settings-all-leads',
    mapDoc: normalizeLeadDoc, enabled: !!db && (pedida || precisa),
  });

  const { slaOverdueDays } = useGeneralConfig();
  // Na Gestão os motivos são fixos (src/lib/motivos.js): não há o que cadastrar.
  const motivosFixos = temStronix2(appUser?.tenantModules);
  const setup = useMemo(() => buildSetupState({
    funnels, statuses, sources, modalities, planos, lossReasons, motivosFixos,
    metaWeekdays, slaOverdueDays, usersList,
  }), [funnels, statuses, sources, modalities, planos, lossReasons, motivosFixos, metaWeekdays, slaOverdueDays, usersList]);

  // A seção vem do endereço. O `focus` aponta um item dentro dela, é apagado
  // assim que a seção o usa, e não tem o que fazer num link.
  const [focus, setFocus] = useState(null);
  const goTo = useCallback((next, focusId = null) => {
    setFocus(focusId);
    onSection(next);
  }, [onSection]);
  const clearFocus = useCallback(() => setFocus(null), []);

  // Os links levam o identificador da academia, lido do endereço como na tela de
  // Relatórios. Rotinas é outra tela do menu.
  const { pathname } = useLocation();
  const tenantSlug = parseAppPath(pathname).tenantSlug;
  const hrefOf = (item) => (item.screen
    ? hrefFor(tenantSlug, item.screen)
    : hrefFor(tenantSlug, 'settings', { sub: item.id })) || pathname;

  return { canImport, secao, groups, leads, reloadLeads, setup, focus, goTo, clearFocus, tenantSlug, hrefOf };
}
