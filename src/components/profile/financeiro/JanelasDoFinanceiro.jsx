// As janelas da aba Financeiro da ficha, pela ação aberta no useFinanceiroDaFicha.
import { comNomeNaTela } from '../../../lib/financeiro/cobranca.js';
import { cancelarLinksDasParcelas } from '../../../lib/pay/chamarPay.js';
import { ReceberTitulosModal } from '../../../modals/ReceberTitulosModal.jsx';
import { VerRecebimentoModal } from '../../../modals/VerRecebimentoModal.jsx';
import { CancelarTituloModal } from '../../../modals/CancelarTituloModal.jsx';
import { TrocarVencimentoModal } from '../../../modals/TrocarVencimentoModal.jsx';
import { RenegociarModal } from '../../../modals/RenegociarModal.jsx';
import { NovaCobrancaModal } from '../../../modals/NovaCobrancaModal.jsx';
import { LinkPagamentoModal } from '../../../modals/LinkPagamentoModal.jsx';

export function JanelasDoFinanceiro({ financeiro }) {
  const { titulos, contratos, contratoDe, acao, db, lead, appUser, agora, configFinanceiro, fechar } = financeiro;
  if (!acao) return null;
  const base = { db, lead, appUser, onClose: fechar, onDone: fechar };
  if (acao.tipo === 'nova') return <NovaCobrancaModal {...base} contratos={contratos} agora={agora} />;
  const aberto = acao.id ? titulos.find((t) => t.id === acao.id) || null : null;
  if (!aberto) return null;
  // Recebida, cancelada ou renegociada à mão, a parcela não precisa mais do
  // link: o servidor cancela na Stripe só os das parcelas que mudaram.
  const fecharECancelarLinks = () => { cancelarLinksDasParcelas(titulos.filter((t) => t.status === 'aberto')); fechar(); };
  const props = { ...base, titulo: aberto, contrato: contratoDe(aberto.contratoId) };
  const emAbertoDoMesmo = titulos.filter((t) => t.status === 'aberto' && t.contratoId === aberto.contratoId);
  switch (acao.tipo) {
    case 'receber': return <ReceberTitulosModal {...props} onDone={fecharECancelarLinks} titulo={comNomeNaTela(aberto)} titulos={emAbertoDoMesmo.map(comNomeNaTela)} />;
    case 'ver': return <VerRecebimentoModal {...props} titulo={comNomeNaTela(aberto)} titulos={titulos} />;
    case 'cancelar': return <CancelarTituloModal {...props} onDone={fecharECancelarLinks} titulo={comNomeNaTela(aberto)} />;
    case 'link': return <LinkPagamentoModal {...props} config={configFinanceiro} agora={agora} />;
    case 'trocar': return <TrocarVencimentoModal {...props} agora={agora} />;
    case 'renegociar': return <RenegociarModal {...base} onDone={fecharECancelarLinks} contrato={contratoDe(aberto.contratoId)} titulos={emAbertoDoMesmo} marcados={[aberto.id]} agora={agora} />;
    default: return null;
  }
}
