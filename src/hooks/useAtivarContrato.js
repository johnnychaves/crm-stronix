import { useRef, useState } from 'react';
import { buildContractActivate, renewalStartProblem } from '../lib/contracts.js';
import { commitContractPatch } from '../lib/contractsWrites.js';
import { getSafeDateOrNull } from '../lib/dates.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';

// Ativar agora: o contrato que ainda não começou passa a começar hoje, com a
// duração vendida (buildContractActivate). Com o contrato em uso em vigor, ele
// passa a terminar ontem, e o modal mostra a data nova dele e os dias que se
// perdem. Vale para renovação marcada e para matrícula agendada.
//
// O que gravar vive em lib/contracts.js; o como, em lib/contractsWrites.js.
// Segue o molde do ContractEditModal: o contrato renovado sai da coleção
// assinada (contratos), e o que a tela mostra congela ao confirmar (`sent`),
// porque a escrita local chega à ficha antes de o servidor responder e o
// contrato passaria a "já começou" ao lado de "Ativando...".
// Mockup: docs/superpowers/specs/mockups/2026-09-30-aba-contratos-em-uso.html
//
// As regras são uma só para as duas janelas: a do Stronilead
// (ContractActivateModal) e a da Gestão (AtivarGestao).

export function useAtivarContrato({ lead, appUser, db, contract, onErro, onDone }) {
  const toast = useToast();
  const { contratos } = useGeneralConfig();
  const previous = contract?.renewedFromId
    ? (contratos || []).find((c) => c.id === contract.renewedFromId) || null
    : null;
  const [submitting, setSubmitting] = useState(false);
  const enviando = useRef(false);
  const [sent, setSent] = useState(null);
  const agora = new Date();
  // A regra de início da renovação, a mesma do Corrigir (renewalStartProblem,
  // em `correcting`): a renovação começa no mínimo dois dias depois do início
  // do contrato renovado. No dia seguinte ao início dele, o Ativar agora não
  // encurtaria nada, a renovação perderia a marca de emendada e os dois
  // contratos valeriam juntos (revisão final de 01/10/2026). Só o em uso
  // ligado (previous) tem a regra; a matrícula agendada ativa como sempre.
  const startProblem = previous
    ? renewalStartProblem({ startsAt: previous.startsAt || previous.createdAt }, agora, { correcting: true, now: agora })
    : null;
  const built = sent || buildContractActivate({ contract, previous, now: agora });
  const inicio = getSafeDateOrNull(built.contractPatch.startsAt);
  const fim = getSafeDateOrNull(built.contractPatch.endsAt);
  const anteriorFim = getSafeDateOrNull(built.previousPatch?.endsAt);
  const encurta = Boolean(anteriorFim && built.previousPatch?.shortenedById);
  const plano = contract?.planName || 'Plano';
  const planoAnterior = previous?.planName || 'O contrato em uso';

  const confirmar = async () => {
    if (startProblem || enviando.current) return;
    enviando.current = true;
    setSubmitting(true);
    setSent(built);
    try {
      // O fim novo do contrato em uso vai no mesmo batch.
      await commitContractPatch({
        db,
        lead,
        appUser,
        contractId: contract.id,
        contractPatch: built.contractPatch,
        leadPatch: built.leadPatch,
        interactionText: built.interactionText,
        linkedContractId: built.previousPatch ? previous.id : null,
        linkedContractPatch: built.previousPatch || null,
        registro: { acao: 'ativar', contract, linkedContract: previous || null }
      });
      toast.success('Contrato ativado.');
      onDone && onDone();
    } catch (e) {
      console.error('Erro ao ativar o contrato:', e);
      onErro('Não foi possível salvar. Tente novamente.');
      setSent(null);
    } finally {
      enviando.current = false;
      setSubmitting(false);
    }
  };

  return { anteriorFim, built, confirmar, encurta, fim, inicio, plano, planoAnterior, startProblem, submitting };
}
