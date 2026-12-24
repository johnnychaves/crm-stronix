// "Quer cancelar" da ficha: o cliente disse que pensa em sair. Abre a conversa
// da coordenação na Meta do STRONIX Coach, com o motivo. Não mexe no contrato:
// quem encerra é o Cancelar da aba Contratos.
import { useId, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { ChoiceChips, PopupButton, PopupLabel, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { MOTIVOS_DE_CANCELAR } from '../lib/faltosos/metaProfessor.js';
import { marcarQuerCancelar } from '../lib/cancelamentoApi.js';
import { cn } from '../lib/utils.js';

const MOTIVOS = Object.entries(MOTIVOS_DE_CANCELAR).map(([value, label]) => ({ id: value, label }));

export function QuerCancelarModal({ lead, onClose }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [observacao, setObservacao] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const id = useId();

  const confirmar = async () => {
    if (enviando.current || !motivo) return;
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
      hint={erro || (motivo ? '' : 'Escolha o motivo.')}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || !motivo}>{busy ? 'Avisando...' : 'Avisar a coordenação'}</PopupButton>
        </>
      )}
    >
      <p className="text-[13.5px] leading-snug">A coordenação e o gestor são avisados e conversam com o aluno. O contrato não muda.</p>
      <div>
        <PopupLabel id={`${id}-motivo`}>Por que quer cancelar</PopupLabel>
        <ChoiceChips
          options={MOTIVOS}
          value={motivo}
          onChange={(v) => { setErro(''); setMotivo(v); }}
          labelledBy={`${id}-motivo`}
          autoFocusFirst
        />
      </div>
      <div>
        <PopupLabel htmlFor={`${id}-obs`}>O que o aluno disse (opcional)</PopupLabel>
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
