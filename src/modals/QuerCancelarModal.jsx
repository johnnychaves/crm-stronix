// "Quer cancelar" da ficha: o cliente disse que pensa em sair. Abre a conversa
// da coordenação na Meta do STRONIX Coach, com o motivo. Não mexe no contrato:
// quem encerra é o Cancelar da aba Contratos.
import { useId, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { ChoiceChips, PopupButton, PopupLabel, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { MOMENTOS, OUTRO_PEDE_FRASE, faltaFrase, opcoesDe } from '../lib/motivos.js';
import { marcarQuerCancelar } from '../lib/cancelamentoApi.js';
import { cn } from '../lib/utils.js';

const MOTIVOS = opcoesDe('cancelar');

export function QuerCancelarModal({ lead, onClose }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [observacao, setObservacao] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const id = useId();

  const falta = !motivo ? 'Escolha o motivo.' : faltaFrase(motivo, observacao) ? OUTRO_PEDE_FRASE : '';

  const confirmar = async () => {
    if (enviando.current || falta) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await marcarQuerCancelar({ leadId: lead.id, motivo, observacao: observacao.trim() });
      toast.success('A coordenação foi avisada.');
      onClose();
    } catch (e) {
      setErro(e.message);
      enviando.current = false;
      setBusy(false);
    }
  };

  return (
    <PopupShell
      title="Quer cancelar"
      lead={lead}
      context={lead.currentPlanName || ''}
      busy={busy}
      onClose={onClose}
      hint={erro || falta}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || Boolean(falta)}>{busy ? 'Avisando...' : 'Avisar a coordenação'}</PopupButton>
        </>
      )}
    >
      <p className="text-[13.5px] leading-snug">A coordenação e o gestor são avisados e conversam com o aluno. O contrato não muda.</p>
      <div>
        <PopupLabel id={`${id}-motivo`}>{MOMENTOS.cancelar.pergunta}</PopupLabel>
        <ChoiceChips
          options={MOTIVOS}
          value={motivo}
          onChange={(v) => { setErro(''); setMotivo(v); }}
          labelledBy={`${id}-motivo`}
          autoFocusFirst
        />
      </div>
      <div>
        <PopupLabel htmlFor={`${id}-obs`}>O que o aluno disse{motivo === 'outro' ? '' : ' (opcional)'}</PopupLabel>
        <textarea
          id={`${id}-obs`}
          rows={3}
          maxLength={500}
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          className={cn(POPUP_FIELD, 'h-auto w-full resize-none py-2.5 leading-[1.45]')}
        />
      </div>
    </PopupShell>
  );
}
