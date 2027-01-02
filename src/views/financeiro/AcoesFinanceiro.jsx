// Abre a janela da ação escolhida na tela Financeiro, com as parcelas do
// cliente lidas na hora (useLeadTitulos), porque as listas da tela só têm as
// vencidas e as do período. A tela monta este componente com uma key por
// abertura, então a leitura de um cliente nunca aparece na janela de outro.
// Enquanto as parcelas ou o lead não chegam, nada abre (um aviso diz que está
// carregando). O lead que a tela ainda não leu é lido aqui (getDoc): a gravação
// precisa dele inteiro, senão a interação sai com o dono errado. Se as
// parcelas chegaram e a da ação não existe mais (recebida ou cancelada em
// outra aba), a ação fecha com aviso. A leitura que falha fecha com outro.
import { donoFiltro } from '../../lib/acesso.js';
import { useEffect, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useLeadTitulos } from '../../hooks/useLeadTitulos.js';
import { appId, LEADS_PATH } from '../../lib/firebase.js';
import { normalizeLeadDoc } from '../../lib/leads.js';
import { comNomeNaTela } from '../../lib/financeiro/cobranca.js';
import { ReceberTitulosModal } from '../../modals/ReceberTitulosModal.jsx';
import { CancelarTituloModal } from '../../modals/CancelarTituloModal.jsx';
import { TrocarVencimentoModal } from '../../modals/TrocarVencimentoModal.jsx';
import { RenegociarModal } from '../../modals/RenegociarModal.jsx';
import { VerRecebimentoModal } from '../../modals/VerRecebimentoModal.jsx';
import { NovaCobrancaModal } from '../../modals/NovaCobrancaModal.jsx';
import { LinkPagamentoModal } from '../../modals/LinkPagamentoModal.jsx';
import { CartaoDoAlunoModal } from '../../modals/CartaoDoAlunoModal.jsx';
import { cancelarLinksDasParcelas } from '../../lib/pay/chamarPay.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';

// O lead da ação: o da tela, ou lido uma vez aqui. { lead, erro }; lead é null
// enquanto lê (e sem leadId).
function useLeadDaAcao({ db, leadId, daTela }) {
  const [lido, setLido] = useState({ lead: null, erro: false });
  const precisa = Boolean(leadId && !daTela);
  useEffect(() => {
    if (!precisa || !db) return undefined;
    let vivo = true;
    // Dentro do then, para o erro de montar a referência também cair no catch.
    Promise.resolve().then(() => getDoc(doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, leadId)))
      .then((snap) => { if (vivo) setLido(snap.exists() ? { lead: normalizeLeadDoc(snap), erro: false } : { lead: null, erro: true }); })
      .catch((e) => { console.error('financeiro: lead da ação', e); if (vivo) setLido({ lead: null, erro: true }); });
    return () => { vivo = false; };
  }, [precisa, db, leadId]);
  return daTela ? { lead: daTela, erro: false } : lido;
}

export function AcoesFinanceiro({ acao, db, appUser, leadsById, contratosById, contratos, onFechar }) {
  const { titulos: titulosDoLead, erro: erroTitulos } = useLeadTitulos({ db, leadId: acao.leadId || null, dono: donoFiltro(appUser, 'financeiro'), active: Boolean(acao.leadId) });
  const { lead, erro: erroLead } = useLeadDaAcao({ db, leadId: acao.leadId || null, daTela: acao.leadId ? leadsById.get(acao.leadId) || null : null });
  const fechar = () => onFechar(false);
  const feito = () => onFechar(true);
  const toast = useToast();
  const { financeiro: configFinanceiro } = useGeneralConfig();
  const nova = acao.tipo === 'nova';
  // O link do cartão é do contrato, não de uma parcela.
  const doCartao = acao.tipo === 'cartao';
  const titulo = titulosDoLead?.find((t) => t.id === acao.tituloId) || null;
  // Ver o recebimento de uma nota cujo recebimento foi desfeito: a parcela
  // existe, mas não há mais o que ver.
  const desfeito = acao.tipo === 'ver' && titulo != null && titulo.status !== 'pago';
  const sumiu = desfeito || (!nova && !doCartao && titulosDoLead != null && !titulo);
  // Na falha, a frase é outra: a parcela pode estar lá, só não deu para ler.
  const falhou = (!nova && erroTitulos) || (Boolean(acao.leadId) && erroLead);
  // O ref segura o aviso único, também no efeito em dobro do StrictMode.
  const avisou = useRef(false);
  useEffect(() => {
    if ((!sumiu && !falhou) || avisou.current) return;
    avisou.current = true;
    if (falhou) toast.error(erroLead ? 'Não deu para ler o cliente. Tente de novo.' : 'Não deu para ler as parcelas. Tente de novo.');
    else if (desfeito) toast.info('Esse recebimento foi desfeito.');
    else toast.info('Essa parcela mudou. A lista já foi atualizada.');
    onFechar(false);
  }, [sumiu, falhou, desfeito, erroLead, toast, onFechar]);
  if (falhou || sumiu) return null;
  const carregando = (acao.leadId && !lead) || (!nova && (doCartao ? titulosDoLead == null : !titulo));
  if (carregando) {
    return (
      <p role="status" className="fixed bottom-4 left-1/2 z-[220] -translate-x-1/2 rounded-full bg-foreground px-4 py-2 text-[13px] text-background shadow-lg">
        Carregando…
      </p>
    );
  }
  if (nova) return <NovaCobrancaModal db={db} lead={lead} appUser={appUser} contratos={contratos} onClose={fechar} onDone={feito} />;
  if (doCartao) {
    return <CartaoDoAlunoModal lead={lead} appUser={appUser} contratoId={acao.contratoId} titulos={titulosDoLead.filter((t) => t.contratoId === acao.contratoId)} plano={contratosById.get(acao.contratoId)?.planName || ''} onClose={fechar} />;
  }
  const doMesmo = titulosDoLead.filter((t) => t.status === 'aberto' && (t.contratoId ?? null) === (acao.contratoId ?? null));
  const contrato = acao.contratoId ? contratosById.get(acao.contratoId) || null : null;
  const comum = { db, lead, appUser, onClose: fechar, onDone: feito };
  // A parcela que saiu do aberto à mão não precisa mais do link nem prende o cartão do aluno.
  const mudou = { ...comum, onDone: () => { cancelarLinksDasParcelas(doMesmo); feito(); } };
  if (acao.tipo === 'receber') return <ReceberTitulosModal {...mudou} titulo={titulo} titulos={doMesmo} contrato={contrato} marcados={acao.marcados} />;
  if (acao.tipo === 'ver') return <VerRecebimentoModal {...comum} titulo={comNomeNaTela(titulo)} titulos={titulosDoLead} contrato={contrato} />;
  if (acao.tipo === 'trocar') return <TrocarVencimentoModal {...comum} titulo={titulo} contrato={contrato} />;
  if (acao.tipo === 'renegociar') return <RenegociarModal {...mudou} contrato={contrato} titulos={doMesmo} marcados={acao.marcados} />;
  if (acao.tipo === 'link') return <LinkPagamentoModal {...comum} titulo={titulo} contrato={contrato} config={configFinanceiro} />;
  if (acao.tipo === 'cancelar') return <CancelarTituloModal {...mudou} titulo={titulo} contrato={contrato} />;
  return null;
}
