// O fim do plano com recorrência, pela ficha (STRONIX Pay; Johnny, 24/12/2026):
// ligar ou desligar a renovação automática e desfazer o encerramento
// programado (que nasce na janela de cancelar, EncerrarRecorrenteModal). Quem
// grava é o servidor (api/_payRenovacao.js); aqui só se confirma, com as datas
// e o que muda para o aluno.
import { useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { PopupButton, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { chamarPay } from '../lib/pay/chamarPay.js';
import { avisoDoContrato } from '../lib/pay/recorrencia.js';

const data = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

// Um texto por ação: o título, o botão, o pedido ao servidor e o aviso de feito.
const ACOES = {
  renovar: { titulo: 'Renovar sozinho', botao: 'Ligar a renovação', acao: 'pay-rec-renova', extra: { renova: true }, feito: 'Renovação automática ligada.' },
  naoRenovar: { titulo: 'Não renovar', botao: 'Desligar a renovação', acao: 'pay-rec-renova', extra: { renova: false }, feito: 'Renovação automática desligada.' },
  desfazer: { titulo: 'Desfazer o encerramento', botao: 'Desfazer', acao: 'pay-rec-sair', extra: { sair: false }, feito: 'Encerramento desfeito. O contrato continua.' },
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
    <PopupShell
      title={a.titulo}
      lead={lead}
      context={contrato.planName || null}
      busy={busy}
      onClose={onClose}
      hint={erro}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy}>
            {busy ? 'Salvando...' : a.botao}
          </PopupButton>
        </>
      )}
    >
      {tipo === 'renovar' && (
        <p className="text-[13.5px] leading-snug">
          {fimDia ? `Em ${data(fimDia)}, o` : 'No fim, o'} plano começa de novo sozinho, no preço que estiver valendo. O aluno recebe o aviso com o valor {avisoDoContrato(contrato)} dias antes.
        </p>
      )}
      {tipo === 'naoRenovar' && (
        <p className="text-[13.5px] leading-snug">
          O contrato segue até {fimDia ? data(fimDia) : 'o fim'}, com as cobranças de sempre. Depois disso, nada mais é cobrado, e o aluno volta para a lista de renovações da equipe.
        </p>
      )}
      {tipo === 'desfazer' && (
        <p className="text-[13.5px] leading-snug">
          O contrato volta a valer até {fimDia ? data(fimDia) : 'o fim'}, com todas as parcelas no cartão.
        </p>
      )}
    </PopupShell>
  );
}
