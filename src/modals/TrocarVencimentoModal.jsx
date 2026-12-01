// O "Trocar vencimento" de uma parcela em aberto (spec
// 2026-12-01-financeiro-contas-a-receber, "As janelas"): o vencimento de hoje,
// o novo (hoje ou depois) e o motivo. Aberto pelo menu ⋯ da aba Financeiro da
// ficha e, no PR 2, pela tela Financeiro.
import { useId, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { PopupButton, PopupLabel, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_ALERT, POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { fmtBRL } from '../lib/format.js';
import { problemaTrocaVencimento } from '../lib/financeiro/cobranca.js';
import { hojeEmBrasilia, tituloLegivel } from '../lib/financeiro/titulos.js';
import { trocarVencimento } from '../lib/financeiro/titulosWrites.js';
import { cn } from '../lib/utils.js';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

export function TrocarVencimentoModal({ db, lead, appUser, titulo, contrato, onClose, onDone, agora = null }) {
  const toast = useToast();
  const hoje = hojeEmBrasilia(agora || new Date());
  const [para, setPara] = useState('');
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const paraId = useId();
  const atualId = useId();
  const enviando = useRef(false);
  const motivoId = useId();
  const nome = titulo?.contratoId ? tituloLegivel(titulo.rotulo) : titulo?.descricao || 'Avulsa';
  const problema = problemaTrocaVencimento({ titulo, para, motivo, hoje });

  const confirmar = async () => {
    if (enviando.current || problema) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await trocarVencimento({ db, lead, appUser, titulo, para, motivo: motivo.trim(), ...(agora ? { agora } : {}) });
      toast.success('Vencimento trocado.');
      onDone?.();
    } catch (e) {
      if (!e?.code) console.error('Erro ao trocar o vencimento:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      setBusy(false);
    } finally {
      enviando.current = false;
    }
  };

  return (
    <PopupShell
      title="Trocar vencimento"
      lead={lead}
      context={[contrato?.planName, `${nome}, ${brl(titulo?.valorCentavos)}`].filter(Boolean).join(' · ')}
      busy={busy}
      onClose={onClose}
      hint={problema}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Cancelar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || Boolean(problema)}>{busy ? 'Trocando...' : 'Trocar'}</PopupButton>
        </>
      )}
    >
      <p id={atualId} className="text-[13px] text-muted-foreground">
        <span className="font-semibold text-foreground">Vence em</span> <span className="num">{ddmmaaaa(titulo?.vencimento)}</span>
      </p>
      <div>
        <PopupLabel htmlFor={paraId}>Passa a vencer em</PopupLabel>
        <input
          id={paraId}
          type="date"
          data-autofocus=""
          aria-describedby={atualId}
          min={hoje}
          value={para}
          onChange={(e) => { setErro(''); setPara(e.target.value); }}
          className={cn(POPUP_FIELD, 'w-full')}
        />
      </div>
      <div>
        <PopupLabel htmlFor={motivoId}>Motivo</PopupLabel>
        <textarea
          id={motivoId}
          rows={2}
          maxLength={200}
          value={motivo}
          onChange={(e) => { setErro(''); setMotivo(e.target.value); }}
          placeholder="Por que o vencimento muda"
          className={cn(POPUP_FIELD, 'h-auto w-full resize-none py-2.5 leading-[1.45]')}
        />
      </div>
      {erro && <p role="alert" className={POPUP_ALERT}>{erro}</p>}
    </PopupShell>
  );
}
