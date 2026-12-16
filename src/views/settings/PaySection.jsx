import { useCallback, useEffect, useState } from 'react';
import { Copy, CreditCard, Webhook } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext.jsx';
import { SettingsPanel, SettingsSectionHeader } from '../../components/ui/SettingsCard.jsx';
import { PanelNote, SettingsBtn } from './settingsBits.jsx';
import { chamarPay } from '../../lib/pay/chamarPay.js';

// Configurações → Conexões → STRONIX Pay: liga o link de pagamento da parcela
// pelo Pagar.me (api/_pay.js, ações pay-situacao, pay-ligar e pay-desligar). A
// chave secreta mora só na Vercel e nunca aparece aqui; a tela só diz se ela
// existe e se é de teste. O endereço do aviso vai no painel do Pagar.me
// (Webhooks, evento "Pedido pago"). Ligar e desligar valem no próximo login.
function Linha({ rotulo, children }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 border-b border-border last:border-0">
      <span className="text-[12.5px] text-muted-foreground">{rotulo}</span>
      <span className="text-[13px] font-semibold text-right">{children}</span>
    </div>
  );
}

export function PaySection() {
  const toast = useToast();
  const [sit, setSit] = useState(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const ler = useCallback(async () => {
    try {
      setSit(await chamarPay('pay-situacao'));
      setErro('');
    } catch (err) {
      setErro(err.message);
    }
  }, []);

  useEffect(() => {
    let vivo = true;
    chamarPay('pay-situacao')
      .then((s) => { if (vivo) setSit(s); })
      .catch((err) => { if (vivo) setErro(err.message); });
    return () => { vivo = false; };
  }, []);

  const executar = async (acao, sucesso) => {
    setOcupado(true);
    try {
      await chamarPay(acao);
      toast.success(sucesso);
      await ler();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setOcupado(false);
    }
  };

  const copiar = async (texto) => {
    try { await navigator.clipboard.writeText(texto); toast.success('Copiado!'); } catch { toast.info('Copie manualmente.'); }
  };

  const cabecalho = (
    <SettingsSectionHeader
      title="STRONIX Pay"
      hint="Link de pagamento da parcela pelo Pagar.me. O aluno paga no Pix ou no cartão, e a parcela fica paga sozinha."
    />
  );
  if (erro) {
    return (
      <div className="flex flex-col gap-5">
        {cabecalho}
        <p role="alert" className="text-[13px] text-muted-foreground">{erro}</p>
      </div>
    );
  }
  if (!sit) return <div className="text-center text-[13px] text-muted-foreground py-12">Carregando o STRONIX Pay…</div>;

  const ambiente = sit.ambiente === 'teste' ? 'Teste (nenhum dinheiro de verdade)' : sit.ambiente === 'producao' ? 'Produção' : '—';
  return (
    <div className="flex flex-col gap-5">
      {cabecalho}
      <SettingsPanel
        icon={<CreditCard size={16} />}
        title="Situação"
        hint={sit.ligado ? 'Quem recebe parcela já vê "Link para pagar" no Financeiro (depois de entrar de novo).' : 'Desligado: ninguém gera link.'}
        action={sit.ligado
          ? <SettingsBtn kind="danger" size={36} onClick={() => executar('pay-desligar', 'STRONIX Pay desligado.')} disabled={ocupado}>Desligar</SettingsBtn>
          : <SettingsBtn kind="primary" size={36} onClick={() => executar('pay-ligar', 'STRONIX Pay ligado.')} disabled={ocupado || !sit.chave}>Ligar</SettingsBtn>}
      >
        <div className="px-5 pb-4">
          <Linha rotulo="Situação">{sit.ligado ? 'Ligado' : 'Desligado'}</Linha>
          <Linha rotulo="Chave do Pagar.me na Vercel">{sit.chave ? 'Posta' : 'Falta pôr'}</Linha>
          <Linha rotulo="Ambiente">{ambiente}</Linha>
        </div>
        {!sit.chave && (
          <PanelNote>
            Ponha a chave secreta do Pagar.me na Vercel, no projeto crm-stronix, com o nome PAGARME_SECRET_KEY. Nunca mande a chave por mensagem.
          </PanelNote>
        )}
      </SettingsPanel>
      <SettingsPanel
        icon={<Webhook size={16} />}
        title="Aviso de pagamento"
        hint='No painel do Pagar.me, em Configurações, Webhooks, crie um webhook com o evento "Pedido pago" (order.paid) e este endereço.'
      >
        <div className="px-5 pb-5 flex items-center gap-2">
          <code className="min-w-0 flex-1 text-[12.5px] num truncate block select-all">{sit.avisoUrl || '—'}</code>
          {sit.avisoUrl && <SettingsBtn size={34} icon={<Copy size={13} />} onClick={() => copiar(sit.avisoUrl)}>Copiar</SettingsBtn>}
        </div>
        <PanelNote>O aviso não precisa de senha: antes de dar baixa, a Gestão confere o pedido no próprio Pagar.me.</PanelNote>
      </SettingsPanel>
    </div>
  );
}
