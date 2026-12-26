// Devolver ao aluno um pagamento do STRONIX Pay (Johnny, 25/12/2026: pela
// Gestão, só o gestor, com motivo). A devolução é sempre do valor inteiro e
// não tem volta, por isso a janela diz antes o que acontece com a parcela, com
// o saldo e com a taxa. Quem devolve e reabre a parcela é o servidor.
import { useId, useRef, useState } from 'react';
import { ChoiceChips, PopupButton, PopupLabel, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { cn } from '../lib/utils.js';
import { ddmmaaaa } from '../lib/financeiro/telaFinanceiro.js';
import { MOTIVOS_DA_DEVOLUCAO, avisosDaDevolucao, devolucaoDaLinha, dinheiro } from '../lib/pay/conta.js';

export function DevolverPagamentoModal({ linha, nome, detalhe, livreCentavos = null, onConfirmar, onClose }) {
  const terminar = devolucaoDaLinha(linha) === 'terminar';
  const [escolha, setEscolha] = useState('');
  const [obs, setObs] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const motivoId = useId();
  const obsId = useId();
  const extra = obs.trim();
  const rotulo = MOTIVOS_DA_DEVOLUCAO.find((m) => m.id === escolha)?.label;
  const motivo = escolha === 'outro' ? extra : rotulo && extra ? `${rotulo}: ${extra}` : rotulo || '';
  const confirmar = async () => {
    if (enviando.current || !motivo) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await onConfirmar(motivo);
      onClose();
    } catch (e) {
      setErro(e?.message || 'Não deu para devolver agora. Tente de novo.');
      enviando.current = false;
      setBusy(false);
    }
  };
  const valor = dinheiro(linha.valorCentavos);
  return (
    <PopupShell
      title={terminar ? 'Acertar a parcela devolvida' : 'Devolver ao aluno'}
      lead={{ name: nome }}
      context={[detalhe, valor, linha.forma, ddmmaaaa(linha.dia)].filter(Boolean).join(' · ')}
      busy={busy}
      onClose={onClose}
      hint={erro || (motivo ? '' : escolha === 'outro' ? 'Escreva o motivo.' : 'Escolha o motivo.')}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton kind="danger" onClick={confirmar} disabled={busy || !motivo}>
            {terminar ? (busy ? 'Acertando…' : 'Acertar a parcela') : busy ? 'Devolvendo…' : `Devolver ${valor}`}
          </PopupButton>
        </>
      )}
    >
      <div>
        <PopupLabel id={motivoId}>Motivo</PopupLabel>
        <ChoiceChips options={MOTIVOS_DA_DEVOLUCAO} value={escolha} onChange={(v) => { setErro(''); setEscolha(v); }} labelledBy={motivoId} autoFocusFirst />
      </div>
      {escolha && (
        <div>
          <PopupLabel htmlFor={obsId}>{escolha === 'outro' ? 'Qual?' : <>Observação <span className="font-medium text-muted-foreground">(opcional)</span></>}</PopupLabel>
          <textarea id={obsId} rows={2} maxLength={160} value={obs} onChange={(e) => { setErro(''); setObs(e.target.value); }} className={cn(POPUP_FIELD, 'h-auto w-full resize-none py-2.5 leading-[1.45]')} />
        </div>
      )}
      <PopupNote>
        <ul className="grid gap-1.5">
          {avisosDaDevolucao(linha, { livreCentavos }).map((a) => <li key={a}>{a}</li>)}
        </ul>
      </PopupNote>
    </PopupShell>
  );
}
