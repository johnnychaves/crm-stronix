// Cancelar uma nota fiscal emitida, ou deixar de emitir a que ainda não saiu
// (spec 2026-12-16-nota-fiscal-design). O motivo é obrigatório e fica na nota
// e no Registro geral. Cancelar a nota não mexe no recebimento: quem desfaz o
// recebimento é o Ver recebimento, e ele cancela a nota junto.
import { useId, useRef, useState } from 'react';
import { ChoiceChips, PopupButton, PopupLabel, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { cn } from '../lib/utils.js';
import { brl, ddmmaaaa } from '../lib/financeiro/telaFinanceiro.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { avisoDoPrazo, MOTIVOS_DA_NOTA, detalheDaNota, motivoDaNota, seloDaNota } from '../lib/notaFiscalMes.js';

export function CancelarNotaModal({ lead, nota, onConfirmar, onClose }) {
  const emitida = nota.status === 'autorizada';
  const [escolha, setEscolha] = useState('');
  const [obs, setObs] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const motivoId = useId();
  const obsId = useId();
  const motivo = motivoDaNota(escolha, obs);
  const confirmar = async () => {
    if (enviando.current || !motivo) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await onConfirmar(motivo);
    } catch (e) {
      setErro(e?.message || 'Não deu para cancelar agora. Tente de novo.');
      enviando.current = false;
      setBusy(false);
    }
  };
  const acao = emitida ? 'Cancelar nota' : 'Não emitir';
  return (
    <PopupShell
      title={emitida ? `Cancelar a nota ${seloDaNota(nota).texto.toLowerCase()}` : 'Não emitir esta nota'}
      lead={lead}
      context={`${detalheDaNota(nota)}. ${brl(nota.valorCentavos)}, ${ddmmaaaa(nota.emitirEm)}`}
      busy={busy}
      onClose={onClose}
      hint={erro || (motivo ? '' : escolha === 'outro' ? 'Escreva o motivo.' : 'Escolha o motivo.')}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton kind="danger" onClick={confirmar} disabled={busy || !motivo}>{busy ? 'Cancelando…' : acao}</PopupButton>
        </>
      )}
    >
      <div>
        <PopupLabel id={motivoId}>Motivo</PopupLabel>
        <ChoiceChips options={MOTIVOS_DA_NOTA} value={escolha} onChange={(v) => { setErro(''); setEscolha(v); }} labelledBy={motivoId} autoFocusFirst />
      </div>
      {escolha && (
        <div>
          <PopupLabel htmlFor={obsId}>{escolha === 'outro' ? 'Qual?' : <>Observação <span className="font-medium text-muted-foreground">(opcional)</span></>}</PopupLabel>
          <textarea id={obsId} rows={2} maxLength={200} value={obs} onChange={(e) => { setErro(''); setObs(e.target.value); }} className={cn(POPUP_FIELD, 'h-auto w-full resize-none py-2.5 leading-[1.45]')} />
        </div>
      )}
      <PopupNote>
        {emitida
          ? `O recebimento continua no Caixa. ${avisoDoPrazo(nota, hojeEmBrasilia())} Se a prefeitura recusar, a nota segue valendo e você vê o motivo aqui.`
          : 'O recebimento continua no Caixa, sem nota.'}
      </PopupNote>
    </PopupShell>
  );
}
