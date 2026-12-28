// O Registrar contato da Meta do professor: canal, resultado, motivo e
// observação, com o que falta e a recusa. Dividido pela janela do Stronilead
// (RegistrarContatoDialog) e pela da STRONIX Gestão.
import { useState } from 'react';
import { momentoDoContato } from '../lib/faltosos/metaProfessor.js';
import { TAREFA_MUDOU } from '../lib/faltosos/contatoDeFalta.js';
import { OUTRO_PEDE_FRASE, faltaFrase, motivoServe } from '../lib/motivos.js';

export function useRegistrarContato({ onConfirm, onClose }) {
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

  return {
    canal, setCanal, resultado, escolherResultado, momento, motivo, setMotivo, observacao, setObservacao, pedeFrase, falta, salvando, erro, confirmar,
  };
}
