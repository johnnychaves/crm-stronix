import { useState } from 'react';
import { Check, MessageCircle, PhoneOff, X } from 'lucide-react';
import { PopupShell, PopupButton, PopupLabel, ChoiceChips, NoteToggle } from '../popup/PopupShell.jsx';
import { OutcomeCards } from '../popup/OutcomeCards.jsx';
import { CANAIS, RESULTADOS, momentoDoContato } from '../../../lib/faltosos/metaProfessor.js';
import { TAREFA_MUDOU } from '../../../lib/faltosos/contatoDeFalta.js';
import { MOMENTOS, OUTRO_PEDE_FRASE, faltaFrase, motivoServe, opcoesDe } from '../../../lib/motivos.js';

const ICONES = { vai_voltar: Check, respondeu: MessageCircle, nao_respondeu: PhoneOff, quer_cancelar: X };
const OPCOES = RESULTADOS.map((r) => ({ ...r, Icon: ICONES[r.id] }));

export function RegistrarContatoDialog({ lead, contexto, onConfirm, onClose }) {
  const [canal, setCanal] = useState('whatsapp');
  const [resultado, setResultado] = useState('');
  const [motivo, setMotivo] = useState('');
  const [observacao, setObservacao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  // Sem conversa não há motivo; o "quer cancelar" troca a pergunta e a lista.
  const momento = momentoDoContato(resultado);
  const escolherResultado = (r) => {
    setResultado(r);
    if (motivo && !motivoServe(momentoDoContato(r), motivo)) setMotivo('');
  };
  const pedeFrase = Boolean(momento) && motivo === 'outro';
  const falta = !resultado ? 'Escolha o que aconteceu.'
    : momento && !motivo ? 'Escolha o motivo.'
      : momento && faltaFrase(motivo, observacao) ? OUTRO_PEDE_FRASE : '';
  const confirmar = async () => {
    if (falta) return;
    setSalvando(true);
    setErro('');
    try {
      await onConfirm({ canal, resultado, motivo: momento ? motivo : null, observacao });
      onClose();
    } catch (err) {
      setErro(err?.code === TAREFA_MUDOU
        ? 'A situação deste aluno mudou com a janela aberta. Feche e confira de novo.'
        : 'Não deu para registrar. Tente de novo.');
      setSalvando(false);
    }
  };
  return (
    <PopupShell
      title="Registrar contato"
      lead={lead}
      context={contexto}
      busy={salvando}
      onClose={onClose}
      hint={erro || falta}
      actions={<PopupButton onClick={confirmar} disabled={Boolean(falta) || salvando}>Registrar contato</PopupButton>}
    >
      <PopupLabel id="contato-canal">Como foi o contato</PopupLabel>
      <ChoiceChips options={CANAIS} value={canal} onChange={setCanal} labelledBy="contato-canal" />
      <OutcomeCards question="O que aconteceu" options={OPCOES} value={resultado} onChange={escolherResultado} />
      {momento && (
        <div>
          <PopupLabel id="contato-motivo">{MOMENTOS[momento].pergunta}</PopupLabel>
          <ChoiceChips options={opcoesDe(momento)} value={motivo} onChange={setMotivo} labelledBy="contato-motivo" />
        </div>
      )}
      <NoteToggle placeholder="Observação (opcional)" value={observacao} onChange={setObservacao} pede={pedeFrase ? OUTRO_PEDE_FRASE : ''} />
    </PopupShell>
  );
}
