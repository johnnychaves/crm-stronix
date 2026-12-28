// Cancelar uma nota fiscal emitida, ou deixar de emitir a que ainda não saiu
// (spec 2026-12-16-nota-fiscal-design). O motivo é obrigatório e fica na nota
// e no Registro geral. Cancelar a nota não mexe no recebimento: quem desfaz o
// recebimento é o Ver recebimento, e ele cancela a nota junto.
import { useRef, useState } from 'react';
import { FileX } from 'lucide-react';
import { CampoDaJanela, Pilulas } from '../views/ficha/CamposDaJanela.jsx';
import { Grupo, JanelaDaFicha } from '../views/ficha/JanelaDaFicha.jsx';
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
  return (
    <JanelaDaFicha
      titulo={emitida ? `Cancelar a nota ${seloDaNota(nota).texto.toLowerCase()}` : 'Não emitir esta nota'}
      sub={[lead?.name, `${detalheDaNota(nota)}. ${brl(nota.valorCentavos)}, ${ddmmaaaa(nota.emitirEm)}`].filter(Boolean).join(' · ')}
      assunto="grave"
      Icone={FileX}
      botao={emitida ? 'Cancelar nota' : 'Não emitir'}
      onConfirmar={confirmar}
      falta={motivo ? '' : escolha === 'outro' ? 'Escreva o motivo.' : 'Escolha o motivo.'}
      salvando={busy}
      salvandoTexto={emitida ? 'Cancelando…' : 'Salvando…'}
      erro={erro}
      acima
      onVoltar={onClose}
      onFechar={onClose}
    >
      <Grupo titulo="Motivo" falta={!motivo} className="p-3">
        <Pilulas nome="Motivo" itens={MOTIVOS_DA_NOTA.map((m) => [m.id, m.label])} valor={escolha} onMudar={(v) => { setErro(''); setEscolha(v); }} />
      </Grupo>
      {escolha && (
        <CampoDaJanela
          Como="textarea"
          nome={escolha === 'outro' ? 'Qual?' : 'Observação (opcional)'}
          rows={2}
          maxLength={200}
          value={obs}
          onChange={(e) => { setErro(''); setObs(e.target.value); }}
        />
      )}
      <p className="px-1 text-[14px] leading-5 text-muted-foreground">
        {emitida
          ? `O recebimento continua no Caixa. ${avisoDoPrazo(nota, hojeEmBrasilia())} Se a prefeitura recusar, a nota segue valendo e você vê o motivo aqui.`
          : 'O recebimento continua no Caixa, sem nota.'}
      </p>
    </JanelaDaFicha>
  );
}
