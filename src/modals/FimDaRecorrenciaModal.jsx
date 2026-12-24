// O fim do plano com recorrência, pela ficha (STRONIX Pay; Johnny, 24/12/2026):
// ligar ou desligar a renovação automática e o aviso prévio de 30 dias, sem
// multa. Quem grava é o servidor (api/_payRenovacao.js); aqui só se confirma,
// com as datas e o que muda para o aluno.
import { useId, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { ChoiceChips, PopupButton, PopupLabel, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { fmtBRL } from '../lib/format.js';
import { CONTRACT_CANCEL_REASONS } from '../lib/contracts.js';
import { chamarPay } from '../lib/pay/chamarPay.js';
import { AVISO_PREVIO_DIAS, abertasDoContrato, avisoDoContrato, saidaNova } from '../lib/pay/recorrencia.js';

const data = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const MOTIVOS = CONTRACT_CANCEL_REASONS.map((m) => ({ id: m, label: m }));

// Um texto por ação: o título, o botão, o pedido ao servidor e o aviso de feito.
const ACOES = {
  renovar: { titulo: 'Renovar sozinho', botao: 'Ligar a renovação', acao: 'pay-rec-renova', extra: { renova: true }, feito: 'Renovação automática ligada.' },
  naoRenovar: { titulo: 'Não renovar', botao: 'Desligar a renovação', acao: 'pay-rec-renova', extra: { renova: false }, feito: 'Renovação automática desligada.' },
  sair: { titulo: 'Aviso prévio', botao: 'Começar o aviso prévio', acao: 'pay-rec-sair', extra: { sair: true }, feito: 'Aviso prévio marcado.' },
  desfazer: { titulo: 'Desfazer o aviso prévio', botao: 'Desfazer', acao: 'pay-rec-sair', extra: { sair: false }, feito: 'Aviso prévio desfeito. O contrato continua.' },
};

function Linhas({ itens }) {
  return (
    <dl className="divide-y divide-border rounded-xl border border-border">
      {itens.map(([rotulo, valor]) => (
        <div key={rotulo} className="flex items-baseline justify-between gap-3 px-3.5 py-2.5 text-[13.5px]">
          <dt className="text-muted-foreground">{rotulo}</dt><dd className="num text-right font-semibold">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

// `tipo` é uma chave de ACOES. `fimDia` é o fim do contrato em AAAA-MM-DD.
export function FimDaRecorrenciaModal({ tipo, lead, contrato, titulos, hoje, fimDia, onClose }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const motivoId = useId();
  const a = ACOES[tipo];
  const conta = tipo === 'sair' ? saidaNova({ contrato, fimDia, hoje, motivo }) : { problema: '' };
  const ate = conta.saida?.ate || '';
  const ainda = ate ? abertasDoContrato(contrato.id, titulos).filter((t) => t.vencimento <= ate) : [];
  const falta = conta.problema || (tipo === 'sair' && !motivo ? 'Escolha o motivo.' : '');

  const confirmar = async () => {
    if (enviando.current || falta) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await chamarPay(a.acao, { contratoId: contrato.id, ...a.extra, ...(tipo === 'sair' ? { motivo } : {}) });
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
      hint={erro || falta}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton kind={tipo === 'sair' ? 'danger' : 'primary'} onClick={confirmar} disabled={busy || Boolean(falta)}>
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
      {tipo === 'sair' && !conta.problema && (
        <>
          <p className="text-[13.5px] leading-snug">O aluno treina por mais {AVISO_PREVIO_DIAS} dias. Depois disso, o contrato é cancelado sozinho, sem multa.</p>
          <Linhas itens={[
            ['Último dia', data(ate)],
            ['Ainda será cobrado', ainda.length ? `${ainda.length === 1 ? '1 parcela' : `${ainda.length} parcelas`}, ${fmtBRL(ainda.reduce((s, t) => s + t.valorCentavos, 0) / 100)}` : 'Nada'],
          ]} />
          <div>
            <PopupLabel id={motivoId}>Motivo</PopupLabel>
            <ChoiceChips options={MOTIVOS} value={motivo} onChange={(v) => { setErro(''); setMotivo(v); }} labelledBy={motivoId} autoFocusFirst />
          </div>
        </>
      )}
    </PopupShell>
  );
}
