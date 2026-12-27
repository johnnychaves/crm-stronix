import { LancarContrato } from '../../modals/LancarContrato.jsx';
import { hasLiveContract } from '../../lib/contracts.js';

// A venda do quadro do Pipeline (soltar em Venda ou escolher no menu Mover):
// abre o lançamento do contrato e, depois de gravado, recarrega as colunas que
// não são ao vivo. As duas telas do Pipeline usam esta, com o `board` do
// useKanbanBoard. O `onDone` fica em linha: é o da renderização em que a pessoa
// confirmou (contractModalChamadores.sweep.test.js).
export function LancarDoQuadro({ board, usersList, appUser, db }) {
  const { matriculaLead, setMatriculaLead, contractThresholdDays, reloadsRef, setUpgradeCountEpoch } = board;
  if (!matriculaLead) return null;
  return (
    <LancarContrato
      usersList={usersList}
      // Card do funil Renovações é renovação. Card do funil Upgrade é
      // renovação quando há contrato vivo (liga ao atual e emenda a
      // vigência) e nova matrícula quando o contrato venceu ou foi
      // cancelado. O modal em modo renovação NÃO carimba convertedAt.
      mode={
        matriculaLead._renewalCard || (matriculaLead._upgradeCard && hasLiveContract(matriculaLead, new Date(), contractThresholdDays))
          ? 'renovacao'
          : 'matricula'
      }
      lead={matriculaLead}
      appUser={appUser}
      db={db}
      onClose={() => setMatriculaLead(null)}
      onDone={({ stale } = {}) => {
        // `stale`: o modal já foi fechado pelo X (gravação pendente sem internet) e pode
        // ter sido reaberto. O quadro recarrega do mesmo jeito, porque a gravação valeu,
        // mas o modal de agora não fecha.
        // Matricular um lead que estava na Perda tira ele do bucket 'perda':
        // como a coluna Perda não é ao vivo, refaz a query+contagem senão
        // fica card fantasma / total inflado. Só quando veio da Perda.
        const wasPerda = matriculaLead?.status === 'Perda';
        // Renovação fechada: o ÚNICO desfecho de Renovações que ainda
        // recarrega o board — e aqui a recarga é a resposta certa, porque a
        // vigência nova tira o cliente da janela e ele precisa sumir de
        // verdade (patch local não daria conta). Sem ela o card ficaria no
        // mesmo marco com a vigência VELHA, o consultor acharia que não
        // gravou e repetiria o gesto — e o modal emendaria um SEGUNDO
        // contrato a partir da data antiga (seamStart, em lib/renewal.js).
        // Custa N queries, mas é uma vez por cliente por ciclo.
        const wasRenewal = Boolean(matriculaLead?._renewalCard);
        // Fechou pelo Upgrade: o contrato novo tirou o cliente do funil
        // (buildMatriculaWrites), então o board precisa recarregar.
        const wasUpgrade = Boolean(matriculaLead?._upgradeCard);
        if (!stale) setMatriculaLead(null);
        if (wasPerda) reloadsRef.current.refreshLost();
        if (wasRenewal) reloadsRef.current.renewalReload();
        if (wasUpgrade) reloadsRef.current.upgradeReload();
        if (wasUpgrade) setUpgradeCountEpoch((e) => e + 1);
        // A venda recém-fechada precisa aparecer na coluna do mês, que
        // também não é ao vivo.
        reloadsRef.current.wonReload();
      }}
    />
  );
}
