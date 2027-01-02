// O Liberar do relatório Clientes bloqueados: tira a marca do bloqueio que veio da
// Next Fit. A catraca ainda obedece à Next Fit, então a janela lembra de
// desbloquear lá também.
import { useRef, useState } from 'react';
import { LockOpen } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { liberarBloqueioNextFit } from '../lib/bloqueioNextFitWrites.js';
import { Aviso, JanelaDaFicha, Muda } from '../views/ficha/JanelaDaFicha.jsx';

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
    <JanelaDaFicha
      titulo="Liberar cliente"
      sub={[lead.name, context].filter(Boolean).join(' · ')}
      assunto="tranquilo"
      Icone={LockOpen}
      botao="Liberar"
      salvando={busy}
      salvandoTexto="Liberando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={() => onClose(false)}
      onFechar={() => onClose(false)}
    >
      <Aviso titulo="Desbloqueie na Next Fit também" assunto="atencao">
        A catraca ainda obedece à Next Fit. Sem isso, o cliente continua sem entrar.
      </Aviso>
      <Muda nome="Sai da lista de bloqueados">A linha do tempo guarda quem liberou.</Muda>
    </JanelaDaFicha>
  );
}
