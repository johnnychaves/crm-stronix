// O Liberar por alguns dias do bloqueio por inadimplência, na ficha e no
// relatório Clientes bloqueados. A parcela continua vencida: quando o prazo passa, o
// cliente volta a ficar bloqueado sozinho.
import { useRef, useState } from 'react';
import { LockOpen } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { LIBERAR_DIAS, MOTIVO_DO_LIBERAR_MAX, problemaDoLiberar, textoDoBloqueio } from '../lib/bloqueioInadimplencia.js';
import { liberarBloqueio } from '../lib/bloqueioInadimplenciaWrites.js';
import { ddmm, somarDias } from '../lib/faltosos/dias.js';
import { CampoDaJanela, Pilulas } from '../views/ficha/CamposDaJanela.jsx';
import { Grupo, JanelaDaFicha, Muda } from '../views/ficha/JanelaDaFicha.jsx';

const OPCOES = LIBERAR_DIAS.map((n) => [String(n), n === 1 ? '1 dia' : `${n} dias`]);

export function LiberarBloqueioModal({ db, lead, appUser, bloqueio, hoje, onClose }) {
  const toast = useToast();
  const [prazo, setPrazo] = useState('3');
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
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
    <JanelaDaFicha
      titulo="Liberar por alguns dias"
      sub={[lead.name, textoDoBloqueio(bloqueio)].filter(Boolean).join(' · ')}
      assunto="tranquilo"
      Icone={LockOpen}
      botao={`Liberar até ${ddmm(ate)}`}
      falta={problema}
      salvando={busy}
      salvandoTexto="Liberando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={() => onClose(false)}
      onFechar={() => onClose(false)}
    >
      <Grupo titulo="Por quanto tempo">
        <Pilulas nome="Por quanto tempo" itens={OPCOES} valor={prazo} onMudar={setPrazo} className="p-3" />
      </Grupo>
      <div data-falta={!motivo.trim() || undefined}>
        <CampoDaJanela
          nome="Motivo" Como="textarea" rows={2} maxLength={MOTIVO_DO_LIBERAR_MAX}
          value={motivo} onChange={(e) => { setErro(''); setMotivo(e.target.value); }}
          placeholder="Ex.: vai pagar na sexta"
        />
      </div>
      <Muda nome="A parcela continua vencida">Depois de {ddmm(ate)}, se ela não for paga, o bloqueio volta sozinho.</Muda>
    </JanelaDaFicha>
  );
}
