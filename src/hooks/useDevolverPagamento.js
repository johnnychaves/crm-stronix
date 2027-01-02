// Devolver um pagamento do STRONIX Pay ao aluno (api/_payDevolver.js), pela
// janela da aba Pagamentos. A recusa sobe para a janela, que fica aberta com o
// motivo. Depois de devolver, a conta é lida de novo e a nota fiscal do
// recebimento é acertada.
import { useCallback } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { acertarNotasDoRecebimento } from '../lib/notaFiscalApi.js';
import { dinheiro } from '../lib/pay/conta.js';
import { chamarPay } from '../lib/pay/chamarPay.js';

export function useDevolverPagamento({ cfgNota, atualizar }) {
  const toast = useToast();
  return useCallback(async (linha, motivo) => {
    let r;
    try {
      r = await chamarPay('pay-devolver', { cobrancaId: linha.id, motivo });
    } catch (e) {
      // O dinheiro pode ter saído (faltou_gravar, sem_resposta): a tela relê.
      atualizar();
      throw e;
    }
    if (r.reabriu) acertarNotasDoRecebimento(cfgNota, r.tituloId);
    const fim = r.reabriu ? ' A parcela voltou para em aberto.' : '';
    toast.success(linha.devolvidoCentavos > 0 ? `Pronto.${fim}` : `${dinheiro(r.valorCentavos)} devolvidos ao aluno.${fim}`);
    atualizar();
  }, [cfgNota, atualizar, toast]);
}
