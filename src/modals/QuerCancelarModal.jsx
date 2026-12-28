// "Quer cancelar" da ficha: o cliente disse que pensa em sair. Abre a conversa
// da coordenação na Meta do STRONIX Coach, com o motivo. Não mexe no contrato:
// quem encerra é o Cancelar da aba Contratos.
import { useRef, useState } from 'react';
import { HeartHandshake } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { MOMENTOS, OUTRO_PEDE_FRASE, faltaFrase, opcoesDe } from '../lib/motivos.js';
import { marcarQuerCancelar } from '../lib/cancelamentoApi.js';
import { CampoDaJanela, Pilulas } from '../views/ficha/CamposDaJanela.jsx';
import { Grupo, JanelaDaFicha, Muda } from '../views/ficha/JanelaDaFicha.jsx';

const MOTIVOS = opcoesDe('cancelar').map((o) => [o.id, o.label]);

export function QuerCancelarModal({ lead, onClose }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [observacao, setObservacao] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);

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
    <JanelaDaFicha
      titulo="Quer cancelar"
      sub={[lead.name, lead.currentPlanName].filter(Boolean).join(' · ')}
      assunto="grave"
      Icone={HeartHandshake}
      botao="Avisar a coordenação"
      falta={falta}
      salvando={busy}
      salvandoTexto="Avisando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      <Grupo titulo={MOMENTOS.cancelar.pergunta} falta={!motivo}>
        <Pilulas nome={MOMENTOS.cancelar.pergunta} itens={MOTIVOS} valor={motivo} onMudar={(v) => { setErro(''); setMotivo(v); }} className="p-3" />
      </Grupo>
      <div data-falta={(motivo === 'outro' && Boolean(falta)) || undefined}>
        <CampoDaJanela
          nome={motivo === 'outro' ? 'O que o aluno disse' : 'O que o aluno disse, se quiser'}
          Como="textarea" rows={2} maxLength={500}
          value={observacao} onChange={(e) => setObservacao(e.target.value)}
        />
      </div>
      <Muda nome="O contrato continua valendo">A coordenação e o gestor são avisados e conversam com o aluno.</Muda>
    </JanelaDaFicha>
  );
}
