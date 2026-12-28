import { FreepassLaunchModal } from '../../modals/FreepassLaunchModal.jsx';
import { EncerrarFreepassModal } from '../../modals/EncerrarFreepassModal.jsx';
import { FreepassAulaModal } from '../../modals/FreepassAulaModal.jsx';
import { reusablePendingAula } from '../../lib/freepassAgendaWrites.js';
import { ACTIONS, can } from '../../lib/acesso.js';
import { SAIDAS } from '../../lib/pipelineCartao.js';
import { MotivoDaPerda } from '../../views/pipeline/MotivoDaPerda.jsx';
import { birthIsoOf } from '../../lib/aniversario.js';
import { ehMenor } from '../../lib/comunidade/contas.js';
import { Btn } from '../ui/Btn.jsx';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../ui/dialog.jsx';
import { PhotoCaptureMenu } from './PhotoCaptureMenu.jsx';
import { ReferrerPicker } from './ReferrerPicker.jsx';
import { LossReasonModal } from '../../modals/LossReasonModal.jsx';
import { ReactivateLeadModal } from '../../modals/ReactivateLeadModal.jsx';
import { LancarContrato } from '../../modals/LancarContrato.jsx';
import { ContractOutcomeModal } from '../../modals/ContractOutcomeModal.jsx';
import { ContractEditModal } from '../../modals/ContractEditModal.jsx';
import { ContractActivateModal } from '../../modals/ContractActivateModal.jsx';
import { QuickReferralModal } from '../../modals/QuickReferralModal.jsx';
import { ComunidadeNomeModal } from '../../modals/ComunidadeNomeModal.jsx';
import { CartaoDoContratoModal } from '../../modals/CartaoDoContratoModal.jsx';
import { podeMarcarPedido } from '../../lib/coordenacao.js';
import { QuerCancelarModal } from '../../modals/QuerCancelarModal.jsx';
import { ExcluirCadastro, NaoDaParaExcluir, QuemIndicou, ReativarLead } from '../../views/ficha/JanelasDaPessoa.jsx';
import { IndicacaoDaFicha } from '../../views/ficha/IndicacaoDaFicha.jsx';
import { FotoDaFicha } from '../../views/ficha/FotoDaFicha.jsx';
import { Handshake } from 'lucide-react';

// As janelas que a ficha abre (contrato, freepass, indicação, perda, cartão…).
// `ficha` é o que o useFicha devolve; as duas telas da ficha montam esta peça.
// Com `agendaPropria` (a da Gestão), o freepass e a aula dele abrem no AgendarDaFicha, e
// a foto, a indicação, o reativar e o excluir são as janelas de src/views/ficha/.
function FichaJanelas({ ficha, lead, appUser, statuses, lossReasons, usersList, db, agendaPropria = false }) {
  const {
    freepassOn, freepassTypes, modalities, freepasses, pendingAula, financeiroOn, freepassOpen,
    setFreepassOpen, loading, lossModalOpen, setLossModalOpen, reactivateOpen, setReactivateOpen,
    matriculaOpen, setMatriculaOpen, matriculaMode, contractAction, setContractAction, editingContractId,
    setEditingContractId, activatingId, setActivatingId, aulaMove, setAulaMove, plannerDe, closeComposerIn,
    maisAcoesRef, setCartaoId, photoMenuOpen, setPhotoMenuOpen, handlePhotoPicked, handlePhotoRemove,
    referrerDialogOpen, setReferrerDialogOpen, exclusaoBarrada, setExclusaoBarrada, excluirOpen, setExcluirOpen, excluirDeVez, referrerPick,
    setReferrerPick, confirmFreepass, saveAulaMove, contractById, confirmLoss, handleReactivate,
    handleSaveReferral, handleRemoveReferral, firstName, isClient, reactivateFunnels, referralFunnel,
    titulos, titulosErro, hojeDia, referralEntry, quickReferralOpen, setQuickReferralOpen, querCancelarOpen,
    setQuerCancelarOpen, comunidadeOpen, setComunidadeOpen, contratoDoCartao, currentContract,
    reloadReferrals, querCancelarOn, faltoso, freepassAEncerrar, setFreepassAEncerrar, confirmEndFreepass, leadAulas,
  } = ficha;
  const Foto = agendaPropria ? FotoDaFicha : PhotoCaptureMenu;
  const Reativar = agendaPropria ? ReativarLead : ReactivateLeadModal;
  const Indicacao = agendaPropria ? IndicacaoDaFicha : QuickReferralModal;

  return (
    <>
      <Foto
        open={photoMenuOpen}
        onClose={() => setPhotoMenuOpen(false)}
        onPicked={handlePhotoPicked}
        onRemove={lead.photoUrl ? handlePhotoRemove : null}
      />
      {freepassAEncerrar && (
        <EncerrarFreepassModal
          nome={lead.name}
          freepass={freepassAEncerrar}
          aulas={leadAulas}
          salvando={loading}
          onConfirmar={confirmEndFreepass}
          onFechar={() => setFreepassAEncerrar(null)}
        />
      )}
      {reactivateOpen && (
        <Reativar
          lead={lead}
          funnels={reactivateFunnels}
          statuses={statuses}
          onClose={() => setReactivateOpen(false)}
          onConfirm={handleReactivate}
        />
      )}
      {lossModalOpen && freepassOn && (
        <MotivoDaPerda
          nome={lead.name}
          saida={isClient ? SAIDAS.upgrade : SAIDAS.lead}
          momento="lead"
          onFecha={() => setLossModalOpen(false)}
          onConfirma={confirmLoss}
        />
      )}
      {lossModalOpen && !freepassOn && <LossReasonModal lossReasons={lossReasons} onClose={() => setLossModalOpen(false)} onConfirm={confirmLoss} />}
      {quickReferralOpen && (
        <Indicacao
          db={db}
          appUser={appUser}
          referrer={lead}
          referralFunnelId={referralFunnel?.id}
          entryStageName={referralEntry?.name}
          onClose={() => setQuickReferralOpen(false)}
          onCreated={reloadReferrals}
        />
      )}
      {comunidadeOpen && <ComunidadeNomeModal lead={lead} menor={ehMenor({ ...lead, nascimento: birthIsoOf(lead.birthDate) }, hojeDia)} onClose={() => { setComunidadeOpen(false); maisAcoesRef.current?.focus(); }} />}
      {contratoDoCartao && (
        <CartaoDoContratoModal
          contrato={contratoDoCartao} titulos={titulos} titulosErro={titulosErro} lead={lead} appUser={appUser} comAcoes={Boolean(db)}
          onClose={() => { setCartaoId(null); maisAcoesRef.current?.focus(); }}
        />
      )}
      {querCancelarOpen && <QuerCancelarModal lead={lead} onClose={() => { setQuerCancelarOpen(false); maisAcoesRef.current?.focus(); }} />}
      {agendaPropria && exclusaoBarrada && <NaoDaParaExcluir nome={lead.name} pendencias={exclusaoBarrada} onFechar={() => { setExclusaoBarrada(null); maisAcoesRef.current?.focus(); }} />}
      {excluirOpen && <ExcluirCadastro nome={lead.name} cliente={isClient} salvando={loading} onConfirmar={excluirDeVez} onFechar={() => { setExcluirOpen(false); maisAcoesRef.current?.focus(); }} />}
      {!agendaPropria && exclusaoBarrada && (
        <Dialog open onOpenChange={(o) => { if (!o) setExclusaoBarrada(null); }}>
          <DialogContent className="max-w-[440px] rounded-2xl p-5 gap-0">
            <DialogTitle className="text-[16px] font-bold tracking-tight">
              Não dá para excluir {isClient ? 'este cliente' : 'este lead'}
            </DialogTitle>
            <DialogDescription className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-1">
              A exclusão é permanente, então só pode ser feita sem nada em aberto. Resolva antes:
            </DialogDescription>
            <ul className="mt-3 flex flex-col gap-1.5 text-[13.5px] text-foreground" data-slot="exclusao-pendencias">
              {exclusaoBarrada.map((p) => (
                <li key={p} className="flex items-center gap-2">
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-rose-500" />{p}
                </li>
              ))}
            </ul>
            <div className="mt-5 flex justify-end">
              <Btn onClick={() => setExclusaoBarrada(null)}>Entendi</Btn>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {agendaPropria && referrerDialogOpen && (
        <QuemIndicou
          db={db} lead={lead} pessoa={referrerPick} onEscolher={setReferrerPick} salvando={loading}
          onSalvar={handleSaveReferral} onTirar={handleRemoveReferral} onFechar={() => setReferrerDialogOpen(false)}
        />
      )}
      {!agendaPropria && referrerDialogOpen && (
        <Dialog open onOpenChange={(o) => { if (!o) setReferrerDialogOpen(false); }}>
          <DialogContent className="max-w-[440px] rounded-2xl p-5 gap-0">
            <DialogTitle className="text-[16px] font-bold tracking-tight">
              {lead.referredById ? 'Editar vínculo de indicação' : 'Vincular indicador'}
            </DialogTitle>
            <DialogDescription className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-1">
              {lead.referredByName
                ? <>Hoje: indicado por <strong className="text-slate-700 dark:text-slate-200">{lead.referredByName}</strong>. Escolha outro cliente para trocar.</>
                : 'Escolha o cliente que indicou esta pessoa.'}
            </DialogDescription>
            <div className="mt-4">
              <ReferrerPicker db={db} value={referrerPick} onSelect={setReferrerPick} excludeId={lead.id} autoFocus />
            </div>
            <div className="mt-5 flex items-center gap-2">
              {lead.referredById && (
                <Btn kind="danger" size="sm" disabled={loading} onClick={handleRemoveReferral}>Remover vínculo</Btn>
              )}
              <div className="flex-1"></div>
              <Btn kind="soft" size="sm" onClick={() => setReferrerDialogOpen(false)}>Cancelar</Btn>
              <Btn kind="success" size="sm" icon={<Handshake size={13} />} disabled={!referrerPick || loading} onClick={handleSaveReferral}>
                Salvar vínculo
              </Btn>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {contractAction && (
        <ContractOutcomeModal
          lead={lead}
          appUser={appUser}
          db={db}
          contract={contractById(contractAction.contractId)}
          action={contractAction.action}
          titulos={financeiroOn ? titulos : null}
          titulosErro={financeiroOn && titulosErro}
          titulosCarregando={financeiroOn && !titulosErro && titulos === null}
          onConversar={querCancelarOn && !podeMarcarPedido(lead, { estado: faltoso, agora: new Date(), hojeDia })
            ? () => { setContractAction(null); setQuerCancelarOpen(true); } : null}
          onClose={() => setContractAction(null)}
          onDone={() => setContractAction(null)}
        />
      )}
      {editingContractId && (
        <ContractEditModal
          lead={lead}
          appUser={appUser}
          db={db}
          contract={contractById(editingContractId)}
          titulos={financeiroOn ? titulos : null}
          titulosCarregando={financeiroOn && titulos === null}
          titulosErro={financeiroOn && titulosErro}
          onClose={() => setEditingContractId(null)}
          onDone={() => setEditingContractId(null)}
        />
      )}
      {activatingId && (
        <ContractActivateModal
          lead={lead}
          appUser={appUser}
          db={db}
          contract={contractById(activatingId)}
          onClose={() => setActivatingId(null)}
          onDone={() => setActivatingId(null)}
        />
      )}
      {freepassOpen && !agendaPropria && (
        <FreepassLaunchModal
          open={freepassOpen}
          onOpenChange={setFreepassOpen}
          firstName={firstName}
          types={freepassTypes}
          modalities={modalities}
          freepasses={freepasses ?? []}
          gestor={can(appUser, ACTIONS.FREEPASS_REPETIR)}
          loading={loading}
          onConfirm={confirmFreepass}
          reusableFor={(modalidadeName) => reusablePendingAula({ lead, pendingAula, modalidadeName })}
          plannerDe={plannerDe}
        />
      )}
      {aulaMove && !agendaPropria && (
        <FreepassAulaModal
          open
          onOpenChange={(o) => { if (!o) setAulaMove(null); }}
          aula={aulaMove.aula}
          number={aulaMove.number}
          taken={aulaMove.taken}
          firstName={firstName}
          loading={loading}
          onConfirm={saveAulaMove}
          plannerDe={plannerDe}
        />
      )}
      {matriculaOpen && (
        <LancarContrato
          usersList={usersList}
          lead={lead}
          appUser={appUser}
          db={db}
          mode={matriculaMode}
          currentContract={currentContract}
          renewedFromId={matriculaMode === 'renovacao' ? lead.currentContractId : null}
          onClose={() => setMatriculaOpen(false)}
          // `stale`: o modal já foi fechado pelo X (gravação pendente sem internet) e pode ter sido reaberto; não fecha o de agora.
          onDone={({ stale } = {}) => {
            // A venda que veio do Mudar fase fecha o compositor que estava nele.
            if (!stale) { setMatriculaOpen(false); closeComposerIn('status'); }
          }}
        />
      )}
    </>
  );
}

export { FichaJanelas };
