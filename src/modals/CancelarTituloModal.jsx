// O "Cancelar parcela" do gestor (spec 2026-11-29-financeiro-do-cliente,
// seção 4): uma parcela em aberto, com o motivo, que aparece na aba ao lado
// da parcela cancelada. O cancelamento junto com o contrato é outro caminho
// (ContractOutcomeModal).
import { useId, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { PopupButton, PopupLabel, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { fmtBRL } from '../lib/format.js';
import { tituloLegivel } from '../lib/financeiro/titulos.js';
import { cancelarTitulo } from '../lib/financeiro/titulosWrites.js';
import { cn } from '../lib/utils.js';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

export function CancelarTituloModal({ db, lead, appUser, titulo, contrato, onClose, onDone }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const motivoId = useId();
  const enviando = useRef(false);
  const contexto = [contrato?.planName, `${tituloLegivel(titulo?.rotulo)}, ${brl(titulo?.valorCentavos)}, vence ${ddmmaaaa(titulo?.vencimento)}`].filter(Boolean).join(' · ');

  const confirmar = async () => {
    if (enviando.current || busy || !motivo.trim()) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await cancelarTitulo({ db, lead, appUser, titulo, motivo: motivo.trim() });
      toast.success('Parcela cancelada.');
      onDone?.();
    } catch (e) {
      if (!e?.code) console.error('Erro ao cancelar a parcela:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      enviando.current = false;
      setBusy(false);
    }
  };

  return (
    <PopupShell
      title="Cancelar parcela"
      lead={lead}
      context={contexto}
      busy={busy}
      onClose={onClose}
      hint={erro || (motivo.trim() ? '' : 'Escreva o motivo.')}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton kind="danger" onClick={confirmar} disabled={busy || !motivo.trim()}>
            {busy ? 'Cancelando...' : 'Cancelar parcela'}
          </PopupButton>
        </>
      )}
    >
      <p className="text-[13.5px] leading-snug">A parcela sai do que o cliente deve, e o motivo fica ao lado dela na aba Financeiro.</p>
      <div>
        <PopupLabel htmlFor={motivoId}>Motivo</PopupLabel>
        <textarea
          id={motivoId}
          data-autofocus=""
          rows={2}
          value={motivo}
          onChange={(e) => { setErro(''); setMotivo(e.target.value); }}
          placeholder="Por que a parcela está sendo cancelada"
          className={cn(POPUP_FIELD, 'h-auto w-full resize-none py-2.5 leading-[1.45]')}
        />
      </div>
    </PopupShell>
  );
}
