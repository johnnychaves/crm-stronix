// Devolver ao aluno um pagamento do STRONIX Pay (Johnny, 25/12/2026: pela
// Gestão, só o gestor, com motivo). A devolução é sempre do valor inteiro e
// não tem volta, por isso a janela diz antes o que acontece com a parcela, com
// o saldo e com a taxa. Quem devolve e reabre a parcela é o servidor.
import { useRef, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { CampoDaJanela, Pilulas } from '../views/ficha/CamposDaJanela.jsx';
import { Aviso, Grupo, JanelaDaFicha } from '../views/ficha/JanelaDaFicha.jsx';
import { ddmmaaaa } from '../lib/financeiro/telaFinanceiro.js';
import { MOTIVOS_DA_DEVOLUCAO, avisosDaDevolucao, devolucaoDaLinha, dinheiro } from '../lib/pay/conta.js';

export function DevolverPagamentoModal({ linha, nome, detalhe, livreCentavos = null, onConfirmar, onClose }) {
  const terminar = devolucaoDaLinha(linha) === 'terminar';
  const [escolha, setEscolha] = useState('');
  const [obs, setObs] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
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
    <JanelaDaFicha
      titulo={terminar ? 'Acertar a parcela devolvida' : 'Devolver ao aluno'}
      sub={[nome, detalhe, valor, linha.forma, ddmmaaaa(linha.dia)].filter(Boolean).join(' · ')}
      assunto="grave"
      Icone={Undo2}
      botao={terminar ? 'Acertar a parcela' : `Devolver ${valor}`}
      falta={motivo ? '' : escolha === 'outro' ? 'Escreva o motivo.' : 'Escolha o motivo.'}
      salvando={busy}
      salvandoTexto={terminar ? 'Acertando…' : 'Devolvendo…'}
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      <Grupo titulo="Motivo" falta={!motivo} className="p-3">
        <Pilulas nome="Motivo" itens={MOTIVOS_DA_DEVOLUCAO.map((m) => [m.id, m.label])} valor={escolha} onMudar={(v) => { setErro(''); setEscolha(v); }} />
      </Grupo>
      {escolha && (
        <CampoDaJanela Como="textarea" nome={escolha === 'outro' ? 'Qual?' : 'Observação (opcional)'} rows={2} maxLength={160} value={obs} onChange={(e) => { setErro(''); setObs(e.target.value); }} />
      )}
      <Aviso titulo="O que acontece">
        <ul className="mt-1 grid gap-1.5">{avisosDaDevolucao(linha, { livreCentavos }).map((a) => <li key={a}>{a}</li>)}</ul>
      </Aviso>
    </JanelaDaFicha>
  );
}
