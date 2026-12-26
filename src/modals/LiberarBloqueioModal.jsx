// O Liberar por alguns dias do bloqueio por inadimplência, na ficha e no
// relatório Clientes bloqueados. A parcela continua vencida: quando o prazo passa, o
// cliente volta a ficar bloqueado sozinho.
import { useId, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { ChoiceChips, PopupButton, PopupLabel, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { LIBERAR_DIAS, MOTIVO_DO_LIBERAR_MAX, problemaDoLiberar, textoDoBloqueio } from '../lib/bloqueioInadimplencia.js';
import { liberarBloqueio } from '../lib/bloqueioInadimplenciaWrites.js';
import { ddmm, somarDias } from '../lib/faltosos/dias.js';
import { cn } from '../lib/utils.js';

const OPCOES = LIBERAR_DIAS.map((n) => ({ id: String(n), label: n === 1 ? '1 dia' : `${n} dias` }));

export function LiberarBloqueioModal({ db, lead, appUser, bloqueio, hoje, onClose }) {
  const toast = useToast();
  const [prazo, setPrazo] = useState('3');
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const prazoId = useId();
  const motivoId = useId();
  const ate = somarDias(hoje, Number(prazo));
  const problema = problemaDoLiberar({ ate, motivo, hoje });

  const confirmar = async () => {
    if (enviando.current || problema) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await liberarBloqueio({ db, lead, appUser, ate, motivo, hoje });
      toast.success(`Cliente liberado até ${ddmm(ate)}.`);
      onClose(true);
    } catch (e) {
      const nossa = e?.code === 'invalido' || e?.code === 'sumiu';
      if (!nossa) console.error('Erro ao liberar o cliente:', e?.code);
      setErro(nossa ? e.message : 'Não foi possível liberar. Tente de novo.');
      enviando.current = false;
      setBusy(false);
    }
  };

  return (
    <PopupShell
      title="Liberar por alguns dias"
      lead={lead}
      context={textoDoBloqueio(bloqueio)}
      busy={busy}
      onClose={() => onClose(false)}
      hint={erro || problema}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={() => onClose(false)} disabled={busy}>Voltar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || Boolean(problema)}>{busy ? 'Liberando...' : `Liberar até ${ddmm(ate)}`}</PopupButton>
        </>
      )}
    >
      <div>
        <PopupLabel id={prazoId}>Por quanto tempo</PopupLabel>
        <ChoiceChips options={OPCOES} value={prazo} onChange={setPrazo} labelledBy={prazoId} autoFocusSelected />
      </div>
      <div>
        <PopupLabel htmlFor={motivoId}>Motivo</PopupLabel>
        <textarea
          id={motivoId}
          rows={2}
          maxLength={MOTIVO_DO_LIBERAR_MAX}
          value={motivo}
          onChange={(e) => { setErro(''); setMotivo(e.target.value); }}
          placeholder="Ex.: vai pagar na sexta"
          className={cn(POPUP_FIELD, 'h-auto w-full resize-none py-2.5 leading-[1.45]')}
        />
      </div>
      <p className="text-[13px] leading-snug text-muted-foreground">
        A parcela continua vencida. Depois de {ddmm(ate)}, se ela não for paga, o bloqueio volta sozinho.
      </p>
    </PopupShell>
  );
}
