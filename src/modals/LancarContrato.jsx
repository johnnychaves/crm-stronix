import { hasModule, MODULES } from '../lib/modules.js';
import { ContractModal } from './ContractModal.jsx';
import { LancarContratoGaveta } from './LancarContratoGaveta.jsx';

// Lançar contrato (matrícula ou renovação): com o módulo Stronix 2.0 abre a gaveta em passos;
// sem ele, o ContractModal de hoje. As duas telas recebem as MESMAS props e avisam o fim
// do mesmo jeito, `onDone({ stale })`, então a ficha, o Pipeline e a Meta Diária só trocam o
// componente que importam e o que fazem no `onDone` fica como está.
export function LancarContrato(props) {
  return hasModule(props.appUser?.tenantModules, MODULES.FALTOSOS)
    ? <LancarContratoGaveta {...props} />
    : <ContractModal {...props} />;
}
