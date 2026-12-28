import { DarAcessoDialog } from '../../settings/equipe/DarAcessoDialog.jsx';
import { DesligarDialog } from '../../settings/equipe/DesligarDialog.jsx';
import { EditarAcessoDialog } from '../../settings/equipe/EditarAcessoDialog.jsx';
import { ReadmitirDialog } from '../../settings/equipe/ReadmitirDialog.jsx';

// As janelas da página da pessoa, as mesmas do Stronilead.
export function DialogosDaPessoa({ db, appUser, eq, usersList, onLeadsChanged }) {
  const { pessoa, seats, consultantCount } = eq;
  const semVaga = pessoa.funcao === 'consultor' && seats?.maxConsultants != null && consultantCount >= seats.maxConsultants;
  return (
    <>
      {eq.desligando && !pessoa.desligada && (
        <DesligarDialog
          open onOpenChange={eq.setDesligando} db={db} appUser={appUser} tenantId={eq.tenantId} pessoa={pessoa} professores={eq.professores}
          modalities={eq.modalities} planos={eq.planos} contratos={eq.contratos} agora={eq.agora} onDesligada={onLeadsChanged}
        />
      )}
      {eq.readmitindo && pessoa.desligada && (
        <ReadmitirDialog open onOpenChange={eq.setReadmitindo} db={db} appUser={appUser} pessoa={pessoa} agora={eq.agora} />
      )}
      {/* Fica montada depois do acesso criado: a senha só aparece aqui, e a
          pessoa ganha o login na lista antes de o gestor fechar. */}
      {eq.dandoAcesso && (
        <DarAcessoDialog
          open onOpenChange={eq.setDandoAcesso} db={db} appUser={appUser} pessoa={pessoa} professorEnabled={eq.professorEnabled}
          extra={semVaga ? seats.extraUserPrice ?? null : null}
        />
      )}
      {pessoa.user && (
        <EditarAcessoDialog db={db} appUser={appUser} user={pessoa.user} usersList={usersList} open={eq.editandoAcesso} onOpenChange={eq.setEditandoAcesso} />
      )}
    </>
  );
}
