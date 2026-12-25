// O Liberar do relatório Clientes bloqueados: tira a marca do bloqueio que veio da
// Next Fit. A catraca ainda obedece à Next Fit, então a janela lembra de
// desbloquear lá também.
import { useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { PopupButton, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { liberarBloqueioNextFit } from '../lib/bloqueioNextFitWrites.js';

export function LiberarNextFitModal({ db, lead, appUser, context, onClose }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);

  const confirmar = async () => {
    if (enviando.current) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await liberarBloqueioNextFit({ db, lead, appUser });
      toast.success('Cliente liberado. Desbloqueie também na Next Fit.');
      onClose(true);
    } catch (e) {
      if (e?.code !== 'ja-liberado') console.error('Erro ao liberar o bloqueio:', e?.code);
      setErro(e?.code === 'ja-liberado' ? e.message : 'Não foi possível liberar. Tente de novo.');
      enviando.current = false;
      setBusy(false);
    }
  };

  return (
    <PopupShell
      title="Liberar cliente"
      lead={lead}
      context={context}
      busy={busy}
      onClose={() => onClose(false)}
      hint={erro}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={() => onClose(false)} disabled={busy}>Voltar</PopupButton>
          <PopupButton data-autofocus="" onClick={confirmar} disabled={busy}>{busy ? 'Liberando...' : 'Liberar'}</PopupButton>
        </>
      )}
    >
      <p className="text-[13.5px] leading-snug">
        O cliente sai da lista de bloqueados da Next Fit, e a linha do tempo guarda quem liberou.
      </p>
      <p className="text-[13.5px] leading-snug">
        A catraca ainda obedece à Next Fit: para ele entrar, desbloqueie lá também.
      </p>
    </PopupShell>
  );
}
