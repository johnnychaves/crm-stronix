// O "Cancelar parcela": só quem tem a permissão abre, e o motivo é obrigatório.
// A parcela sai do que o cliente deve, e o motivo fica ao lado dela.
import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { fmtBRL } from '../lib/format.js';
import { tituloLegivel } from '../lib/financeiro/titulos.js';
import { cancelarTitulo } from '../lib/financeiro/titulosWrites.js';
import { CampoDaJanela } from '../views/ficha/CamposDaJanela.jsx';
import { JanelaDaFicha, Muda } from '../views/ficha/JanelaDaFicha.jsx';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

export function CancelarTituloModal({ db, lead, appUser, titulo, contrato, onClose, onDone }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);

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
    <JanelaDaFicha
      titulo="Cancelar parcela"
      sub={[lead?.name, contrato?.planName, `${tituloLegivel(titulo?.rotulo)}, vence ${ddmmaaaa(titulo?.vencimento)}`].filter(Boolean).join(' · ')}
      assunto="grave"
      Icone={X}
      botao="Cancelar parcela"
      falta={motivo.trim() ? '' : 'Escreva o motivo.'}
      salvando={busy}
      salvandoTexto="Cancelando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      <Muda nome={`${brl(titulo?.valorCentavos)} deixam de ser cobrados`}>
        A parcela sai do que {lead?.name || 'o cliente'} deve, e o motivo fica ao lado dela no Financeiro.{contrato ? ' O contrato continua valendo.' : ''}
      </Muda>
      <div data-falta={!motivo.trim() || undefined}>
        <CampoDaJanela nome="Motivo" maxLength={200} value={motivo} onChange={(e) => { setErro(''); setMotivo(e.target.value); }} placeholder="Por que a parcela está sendo cancelada" />
      </div>
    </JanelaDaFicha>
  );
}
