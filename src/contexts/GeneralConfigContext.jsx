/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext } from 'react';

// Config geral (modalidades + nº máx de aulas experimentais) exposta via
// Context para evitar threading por todos os componentes que renderizam o
// LeadDetailsModal / RescheduleModal. Funciona através de portais (createPortal
// mantém a posição na árvore React).
// `faltosos` é a configuração de stronix_config/faltosos, que o App assina só
// com o módulo ligado. Fora do Provider ela é null, e as telas usam o
// configDasTelas (src/lib/faltosos/configFaltosos.js), que cai no padrão.
// `financeiro` é a configuração de stronix_config/financeiro (Financeiro C),
// também só com o módulo. Fora do Provider ela é null, e o configFinanceiro
// (src/lib/financeiro/config.js) cai na configuração vazia.
// `pesquisas` é a chave das Pesquisas na Loja (src/lib/pesquisasLoja.js):
// { ligada, pronta, erro }, também só com o módulo.
const GeneralConfigContext = createContext({ modalities: [], trialClassOptions: [1, 2, 3], freepassTypes: [], adicionais: [], units: [], metaWeekdays: [1, 2, 3, 4, 5], slaOverdueDays: 3, dailyVolumeTarget: 0, planos: [], contratos: [], contractThresholdDays: 30, renewalCheckpoints: [90, 60, 30], renewalGraceDays: 15, professores: [], dores: [], sources: [], faltosos: null, financeiro: null, pesquisas: null, clube: null, cadastro: null });
function useGeneralConfig() {
  return useContext(GeneralConfigContext) || { modalities: [], trialClassOptions: [1, 2, 3], freepassTypes: [], adicionais: [], units: [], metaWeekdays: [1, 2, 3, 4, 5], slaOverdueDays: 3, dailyVolumeTarget: 0, planos: [], contratos: [], contractThresholdDays: 30, renewalCheckpoints: [90, 60, 30], renewalGraceDays: 15, professores: [], dores: [], sources: [], faltosos: null, financeiro: null, pesquisas: null, clube: null, cadastro: null };
}

export { GeneralConfigContext, useGeneralConfig };
