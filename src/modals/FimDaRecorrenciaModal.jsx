// O fim do plano com recorrência, pela ficha (STRONIX Pay; Johnny, 24/12/2026):
// ligar ou desligar a renovação automática e desfazer o encerramento
// programado (que nasce na janela de cancelar, EncerrarRecorrenteModal). Quem
// grava é o servidor (api/_payRenovacao.js); aqui só se confirma, com as datas
// e o que muda para o aluno.
import { useRef, useState } from 'react';
import { CalendarX, RefreshCw, Undo2 } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { chamarPay } from '../lib/pay/chamarPay.js';
import { avisoDoContrato } from '../lib/pay/recorrencia.js';
import { JanelaDaFicha, Muda } from '../views/ficha/JanelaDaFicha.jsx';

const data = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

// Um texto por ação: o título, o que muda, o botão, o pedido ao servidor e o
// aviso de feito.
const ACOES = {
  renovar: {
    titulo: 'Renovar sozinho', Icone: RefreshCw, assunto: 'tranquilo', botao: 'Ligar a renovação',
    acao: 'pay-rec-renova', extra: { renova: true }, feito: 'Renovação automática ligada.', nome: 'Quando o plano acabar',
    texto: (fimDia, contrato) => `${fimDia ? `Em ${data(fimDia)}, o` : 'No fim, o'} plano começa de novo sozinho, no preço que estiver valendo. O aluno recebe o aviso com o valor ${avisoDoContrato(contrato)} dias antes.`,
  },
  naoRenovar: {
    titulo: 'Não renovar', Icone: CalendarX, assunto: 'atencao', botao: 'Desligar a renovação',
    acao: 'pay-rec-renova', extra: { renova: false }, feito: 'Renovação automática desligada.', nome: 'Quando o plano acabar',
    texto: (fimDia) => `O contrato segue até ${fimDia ? data(fimDia) : 'o fim'}, com as cobranças de sempre. Depois disso, nada mais é cobrado, e o aluno volta para a lista de renovações da equipe.`,
  },
  desfazer: {
    titulo: 'Desfazer o encerramento', Icone: Undo2, assunto: 'azul', botao: 'Desfazer',
    acao: 'pay-rec-sair', extra: { sair: false }, feito: 'Encerramento desfeito. O contrato continua.', nome: 'O contrato continua',
    texto: (fimDia) => `Ele volta a valer até ${fimDia ? data(fimDia) : 'o fim'}, com todas as parcelas no cartão.`,
  },
};

// `tipo` é uma chave de ACOES. `fimDia` é o fim do contrato em AAAA-MM-DD.
export function FimDaRecorrenciaModal({ tipo, lead, contrato, fimDia, onClose }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const a = ACOES[tipo];

  const confirmar = async () => {
    if (enviando.current) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await chamarPay(a.acao, { contratoId: contrato.id, ...a.extra });
      toast.success(a.feito);
      onClose();
    } catch (e) {
      setErro(e?.message || 'Não foi possível salvar. Tente de novo.');
      enviando.current = false;
      setBusy(false);
    }
  };

  return (
    <JanelaDaFicha
      titulo={a.titulo}
      sub={[lead?.name, contrato.planName].filter(Boolean).join(', ')}
      assunto={a.assunto}
      Icone={a.Icone}
      botao={a.botao}
      salvando={busy}
      erro={erro}
      acima
      onConfirmar={confirmar}
      onFechar={onClose}
    >
      <Muda nome={a.nome}>{a.texto(fimDia, contrato)}</Muda>
    </JanelaDaFicha>
  );
}
